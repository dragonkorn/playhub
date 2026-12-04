// Plays the real app in headless Chrome against a running `wrangler dev`.
// Covers what unit tests can't see: wiring, translations, drag, layouts at 10 players.
// Run: node scripts/e2e-ui.mjs [baseUrl] [screenshotDir] [scenario]
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join as joinPath } from "node:path";
import { chromium } from "playwright-core";

const base = process.argv[2] ?? "http://localhost:8787";
const shots = process.argv[3] ?? joinPath(tmpdir(), "playhub-e2e");
const only = process.argv[4];
mkdirSync(shots, { recursive: true });

const browser = await chromium.launch({ channel: "chrome", headless: true });
const errors = [];
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const shot = (page, name) => page.screenshot({ path: joinPath(shots, `${name}.png`) });

function check(ok, label) {
  if (!ok) throw new Error(`Failed: ${label}`);
  console.log(`ok - ${label}`);
}

/** Playback runs fast by default, so whole games finish quickly. */
const PHONE = { width: 390, height: 844 };

async function device(label, fxSpeed = 20, viewport = { width: 1180, height: 820 }) {
  const context = await browser.newContext({ viewport, hasTouch: true });
  await context.addInitScript((speed) => localStorage.setItem("playhub.pref.fxSpeed", speed), String(fxSpeed));
  const page = await context.newPage();
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`${label}: ${m.text()} ${m.location().url}`);
  });
  page.on("pageerror", (e) => errors.push(`${label}: ${e.message}`));
  return page;
}

async function create(page, name, game) {
  await page.goto(base);
  if (game) await page.getByRole("button", { name: new RegExp(`^${game}`) }).click();
  await page.locator("input").fill(name);
  await page.getByRole("button", { name: "สร้างห้อง" }).click();
  await page.waitForURL(/\/room\//);
  await page.getByText("รหัสห้อง").waitFor();
  return page.url().split("/").pop();
}

async function join(page, code, name) {
  await page.goto(`${base}/join/${code}`);
  await page.locator("input").nth(1).fill(name);
  await page.getByRole("button", { name: "เข้าร่วม" }).click();
  await page.waitForURL(/\/room\//);
  await page.getByText("รหัสห้อง").waitFor();
}

async function start(host) {
  await host.getByRole("button", { name: "เริ่มเกม" }).click();
  await host.getByRole("heading", { name: "วางกองเรือ" }).waitFor();
}

async function ready(page) {
  await page.getByRole("button", { name: "สุ่ม" }).click();
  await page.getByRole("button", { name: "พร้อมแล้ว" }).click();
}

const myTurn = (page) => page.getByRole("heading", { name: "ตาคุณ" }).isVisible();
const shipCount = (page) => page.locator('main img[style*="position: absolute"]').count();

/** Fires once and waits for the turn to pass, so the next read isn't this turn's stale header. */
const aimAndFire = async (page) => {
  await page.getByRole("button", { name: /^[A-J]\d+$/ }).first().click();
  await page.getByRole("button", { name: /^ยิงที่/ }).click();
};

async function fire(page) {
  await aimAndFire(page);
  await page.getByRole("heading", { name: "ตาคุณ" }).waitFor({ state: "hidden" });
}

async function waitTurn(pages) {
  for (let i = 0; i < 200; i++) {
    for (const page of pages) if (await myTurn(page)) return page;
    await pause(25);
  }
  return null;
}

/** Real touch events, because Chromium's mouse path can hide touch-action bugs. */
async function touchDrag(page, from, to) {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, point) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: point ? [point] : [] });
  await touch("touchStart", from);
  for (let i = 1; i <= 8; i++) {
    await touch("touchMove", { x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 });
  }
  await touch("touchEnd");
  await pause(100);
}

async function fullGame() {
  const host = await device("host");
  const guest = await device("guest");
  const code = await create(host, "มีนา");
  await join(guest, code, "Arm");
  await host.getByText("Arm").waitFor();
  await shot(host, "lobby");
  check(!(await host.getByText("options.title").isVisible()), "game text is translated");
  await start(host);

  const carrier = await host.getByRole("button", { name: "เรือบรรทุกเครื่องบิน" }).boundingBox();
  await host.mouse.move(carrier.x + 100, carrier.y + 40);
  await host.mouse.down();
  await host.mouse.move(600, 400, { steps: 8 });
  await shot(host, "setup-dragging");
  await host.mouse.up();
  await pause(100);
  check((await shipCount(host)) === 1, "dragging with a mouse places a ship");

  const cruiser = await host.getByRole("button", { name: "เรือลาดตระเวน" }).boundingBox();
  await touchDrag(host, { x: cruiser.x + 100, y: cruiser.y + 40 }, { x: 600, y: 600 });
  check((await shipCount(host)) === 2, "dragging with touch places a ship");

  await host.getByRole("button", { name: "เรือประจัญบาน" }).click();
  await host.getByRole("button", { name: "A1", exact: true }).click();
  check((await shipCount(host)) === 3, "tap then tap places a ship");
  await host.getByRole("button", { name: "หมุน" }).click();

  await host.reload();
  await host.getByRole("heading", { name: "วางกองเรือ" }).waitFor();
  await pause(300);
  check((await shipCount(host)) === 3, "draft survives a reload");

  await ready(host);
  await ready(guest);

  let fired = 0;
  while (!(await host.getByText("กองสุดท้ายที่เหลืออยู่").isVisible()) && fired < 220) {
    const page = await waitTurn([host, guest]);
    if (!page) break;
    await fire(page);
    fired++;
    if (fired === 60) {
      await pause(150);
      await shot(host, "battle-host");
      await shot(guest, "battle-guest");
    }
    await pause(10);
  }
  await pause(300);
  await shot(host, "result");
  check(await host.getByRole("button", { name: "ดูกระดานทั้งหมด" }).isVisible(), `game finished after ${fired} shots`);
  await host.getByRole("button", { name: "ดูกระดานทั้งหมด" }).click();
  await pause(100);
  await shot(host, "all-boards");
  await host.getByRole("button", { name: "กลับไปหน้าผล" }).click();
  await host.getByRole("button", { name: "เล่นอีกครั้ง" }).click();
  await host.getByRole("button", { name: "เริ่มเกม" }).waitFor();
  check(true, "play again returns to the lobby");
  await host.context().close();
  await guest.context().close();
}

async function disconnect() {
  const host = await device("host");
  const one = await device("one");
  const two = await device("two");
  const code = await create(host, "Mina");
  await join(one, code, "Ploy");
  await join(two, code, "Ben");
  await host.getByRole("button", { name: /เรียงตามคิว/ }).click();
  await two.getByRole("button", { name: /เรียงตามคิว/, pressed: true }).waitFor();
  await start(host);
  for (const page of [one, two]) await page.getByRole("button", { name: "สุ่ม" }).waitFor();
  for (const page of [host, one, two]) await ready(page);

  let current = await waitTurn([host, one, two]);
  await shot(current, "battle-robin");
  if (current === host) {
    await fire(host);
    current = await waitTurn([one, two]);
  }
  const other = current === one ? two : one;
  await current.context().close();
  await pause(32_000);
  await shot(host, "disconnect-host");
  await shot(other, "disconnect-guest");
  check(await other.getByText("เจ้าห้องกำลังตัดสินใจ").isVisible(), "non-host sees the host is deciding");
  await host.getByRole("button", { name: "รอ", exact: true }).click();
  await host.getByRole("button", { name: "ให้แพ้" }).click();
  await shot(host, "disconnect-confirm");
  await host.locator("button.bg-hit", { hasText: "ให้แพ้" }).click();
  await pause(300);
  await shot(host, "disconnect-after");
  check(await host.getByText("ออกแล้ว").isVisible(), "marking lost removes the player and resumes");
  await host.context().close();
  await other.context().close();
}

async function tenPlayers() {
  const names = ["Mina", "Arm", "Ploy", "Ben", "Tee", "Nan", "Joe", "Fah", "Pim", "Kit"];
  const pages = await Promise.all(names.map((n) => device(n)));
  const [host] = pages;
  const code = await create(host, names[0]);
  for (let i = 1; i < 10; i++) await join(pages[i], code, names[i]);
  await host.getByText("Kit").waitFor();
  await shot(host, "ten-lobby");
  await start(host);
  await shot(host, "ten-setup");
  for (const page of pages.slice(1)) await page.getByRole("button", { name: "สุ่ม" }).waitFor();
  for (const page of pages) await ready(page);

  const first = await waitTurn(pages);
  await shot(first, "ten-your-turn");
  await pause(100);
  await fire(first);
  await pause(200);
  await shot(first, "ten-waiting");
  for (const page of pages) await page.context().close();
}

async function elimination() {
  const pages = await Promise.all(["Mina", "Arm", "Ploy"].map((n) => device(n)));
  const [host, one, two] = pages;
  const code = await create(host, "Mina");
  await join(one, code, "Arm");
  await join(two, code, "Ploy");
  await start(host);
  for (const page of [one, two]) await page.getByRole("button", { name: "สุ่ม" }).waitFor();
  for (const page of pages) await ready(page);

  const sunk = (page) => page.getByRole("heading", { name: "กองเรือจม" }).isVisible();
  for (let i = 0; i < 500; i++) {
    const page = await waitTurn(pages);
    if (!page) break;
    await fire(page);
    if (await host.getByText("ออกแล้ว").first().isVisible()) break;
  }
  // The overlay waits for playback to finish on that screen.
  await pause(800);
  let out = null;
  for (const page of pages) if (await sunk(page)) out = page;
  check(out !== null, "a player can be eliminated");
  await shot(out, "eliminated");
  await out.getByRole("button", { name: "ดูต่อ" }).click();
  await pause(100);
  await shot(out, "eliminated-watching");
  check(!(await sunk(out)), "an eliminated player can keep watching");
  await out.getByRole("button", { name: "ดูต่อ" }).waitFor({ state: "detached" });
  for (const page of pages) await page.context().close();
}

/** Real speed, because this checks what each screen shows during a shot (B30 to B35). */
async function feedback() {
  const names = ["Mina", "Arm", "Ploy"];
  const pages = await Promise.all(names.map((n) => device(n, 1)));
  const [host, one, two] = pages;
  const code = await create(host, names[0]);
  await join(one, code, names[1]);
  await join(two, code, names[2]);
  await start(host);
  for (const page of [one, two]) await page.getByRole("button", { name: "สุ่ม" }).waitFor();
  for (const page of pages) await ready(page);

  const shooter = await waitTurn(pages);
  const title = (page) => page.locator("section h2").nth(1).innerText();
  const targetName = (await title(shooter)).replace("น่านน้ำของ", "").trim();
  const nameOf = (page) => names[pages.indexOf(page)];
  const target = pages.find((page) => nameOf(page) === targetName);
  const bystander = pages.find((page) => page !== shooter && page !== target);

  const shipImages = (page) => page.locator('main img[style*="position: absolute"]').count();
  check((await shipImages(bystander)) === 5, "a waiting player sees their own fleet");

  await bystander.getByRole("button", { name: nameOf(shooter), exact: false }).click();
  await pause(100);
  check((await title(bystander)).includes(nameOf(shooter)), "a waiting player can browse another board");
  check((await shipImages(bystander)) === 0, "browsing shows no hidden ships");

  await aimAndFire(shooter);
  await bystander.locator(".fx-flight").waitFor();
  check((await title(bystander)).includes(targetName), "shot camera moves a bystander to the target's board");
  check((await title(target)).includes("กองเรือของคุณ"), "the target stays on their own fleet");
  check((await bystander.locator("ol li").count()) === 0, "the result stays hidden during flight");
  await shot(bystander, "feedback-flight");

  await bystander.locator("ol li").first().waitFor();
  await shot(bystander, "feedback-result");
  await bystander.locator(".fx-flight").waitFor({ state: "hidden" });
  await pause(1100);
  check((await title(bystander)).includes(nameOf(shooter)), "camera returns to the browsed board");

  const next = await waitTurn(pages);
  check(next !== null, "the next shooter gets their turn after playback");
  await shot(next, "feedback-your-turn");

  await bystander.getByRole("button", { name: "เสียง: เปิด" }).click();
  await bystander.reload();
  await bystander.getByRole("button", { name: "เสียง: ปิด" }).waitFor();
  check(true, "mute survives a reload");
  for (const page of pages) await page.context().close();
}

async function languageAndScale() {
  const page = await device("en");
  await page.goto(base);
  check(await page.getByRole("button", { name: /^เรียงสี่/ }).isVisible(), "every game is listed");
  check(await page.getByRole("button", { name: /^ใบ้เรียง/ }).isVisible(), "ใบ้เรียง is listed");
  check((await page.getByText(/connect\s*four/i).count()) === 0, "the trademark name never shows");
  await page.getByRole("button", { name: "English" }).click();
  check(await page.getByRole("button", { name: "Create room" }).isVisible(), "English switch works");
  await page.reload();
  check(await page.getByRole("button", { name: "Create room" }).isVisible(), "language choice is remembered");
  await page.setViewportSize({ width: 1024, height: 768 });
  await pause(100);
  await shot(page, "small-ipad");
  await page.context().close();
}

/** Spec C6: after the first visit, nothing the app needs comes over the network. */
async function caching() {
  const page = await device("cache");
  await page.goto(base);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await pause(2000);
  await page.reload({ waitUntil: "networkidle" });
  await pause(1000);

  const responses = [];
  page.on("response", (r) => responses.push(r));
  await page.reload({ waitUntil: "networkidle" });

  const isApp = (url) => url.startsWith(base) || /fonts\.(googleapis|gstatic)\.com/.test(url);
  const assets = responses.filter((r) => isApp(r.url()) && !r.url().includes("/rooms"));
  const network = assets.filter((r) => !r.fromServiceWorker());
  for (const r of network) console.error(`  from network: ${r.url()}`);
  check(assets.length > 0 && network.length === 0, `repeat visit served ${assets.length} assets with no downloads`);
  check(assets.some((r) => /fonts\.gstatic\.com/.test(r.url())), "fonts come from the service worker");

  const precachedSounds = await page.evaluate(async () => {
    const lists = await Promise.all((await caches.keys()).map(async (name) => (await caches.open(name)).keys()));
    return lists.flat().filter((request) => request.url.includes(".m4a")).length;
  });
  check(precachedSounds === 19, `all 19 sounds are precached (${precachedSounds})`);

  const hashed = assets.find((r) => r.url().includes("/assets/"));
  const headers = (await fetch(hashed.url(), { method: "HEAD" })).headers.get("cache-control") ?? "";
  check(headers.includes("immutable"), `hashed files are immutable (${headers})`);
  const html = (await fetch(base, { method: "HEAD" })).headers.get("cache-control") ?? "";
  check(!html.includes("immutable"), "HTML still revalidates, so deploys reach players");
  await page.context().close();
}

/** Four in a Row at real speed: whoever moves first stacks column 1 and wins (F7, F13, F18, F19). */
async function fourInARow() {
  const host = await device("host", 1);
  const guest = await device("guest", 1);
  const code = await create(host, "มีนา", "เรียงสี่");
  await join(guest, code, "Arm");
  await host.getByText("Arm").waitFor();
  await host.getByRole("button", { name: "เริ่มเกม" }).click();

  const first = await waitTurn([host, guest]);
  const second = first === host ? guest : host;
  await shot(first, "four-your-turn");
  for (let move = 0; move < 7; move++) {
    const page = move % 2 === 0 ? first : second;
    if (move > 0) await page.getByRole("heading", { name: "ตาคุณ" }).waitFor({ timeout: 10_000 });
    const column = move % 2 === 0 ? 1 : 2;
    await page.getByRole("button", { name: `ช่อง ${column}`, exact: true }).click();
    if (move === 0) {
      check(await page.locator("main span.opacity-60").isVisible(), "picking a column shows a ghost disc");
      await shot(page, "four-picked");
    }
    await page.getByRole("button", { name: `ปล่อยที่ช่อง ${column}` }).click();
    if (move === 0) {
      await second.locator(".fir-fall").waitFor();
      check(true, "the other screen plays the fall");
      await shot(second, "four-falling");
    }
  }
  await second.getByText("ชนะ!").waitFor();
  await shot(second, "four-win-banner");
  check((await second.locator(".fir-line").count()) === 4, "the winning line is marked");
  await host.getByText("เรียงสี่ได้ก่อน").waitFor({ timeout: 10_000 });
  await shot(host, "four-result");
  await host.getByRole("button", { name: "ดูกระดานทั้งหมด" }).click();
  check((await host.locator(".fir-line").count()) === 4, "the final board keeps the line");
  await host.getByRole("button", { name: "กลับไปหน้าผล" }).click();
  await host.getByRole("button", { name: "เล่นอีกครั้ง" }).click();
  await host.getByRole("button", { name: "เริ่มเกม" }).waitFor();
  check(true, "play again returns to the lobby");
  await host.context().close();
  await guest.context().close();
}

/** Fills the board with no line, so the result screen shows a draw (F9, L6). */
async function fourInARowDraw() {
  const DRAW = [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 4, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 5, 5, 5, 5, 5, 6, 6, 6, 6, 6, 6, 5];
  const host = await device("host");
  const guest = await device("guest");
  const code = await create(host, "มีนา", "เรียงสี่");
  await join(guest, code, "Arm");
  await host.getByText("Arm").waitFor();
  await host.getByRole("button", { name: "เริ่มเกม" }).click();
  for (const column of DRAW) {
    const page = await waitTurn([host, guest]);
    if (!page) break;
    await page.getByRole("button", { name: `ช่อง ${column + 1}`, exact: true }).click();
    await page.getByRole("button", { name: `ปล่อยที่ช่อง ${column + 1}` }).click();
    await page.getByRole("heading", { name: "ตาคุณ" }).waitFor({ state: "hidden" });
  }
  await host.getByText("กระดานเต็ม ไม่มีใครเรียงสี่ได้").waitFor({ timeout: 10_000 });
  check(await host.getByRole("heading", { name: "เสมอ" }).isVisible(), "a full board is a draw");
  check((await host.locator("ol li").filter({ hasText: /^1\./ }).count()) === 2, "both players share first place");
  await shot(host, "four-draw");
  await host.context().close();
  await guest.context().close();
}

/** Two players on one device with the network off (O2 to O7, F23). */
async function localPlay() {
  const page = await device("local");
  await page.goto(base);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload({ waitUntil: "networkidle" });
  // A device that has used the app holds every font face. Fonts are cached on first use (C6).
  await page.evaluate(() => Promise.all([...document.fonts].map((face) => face.load().catch(() => null))));
  await pause(500);
  await page.context().setOffline(true);

  await page.getByRole("button", { name: /^เรียงสี่/ }).click();
  await page.getByRole("button", { name: "เล่นในเครื่องนี้" }).click();
  const inputs = page.locator("input");
  await inputs.nth(0).fill("มีนา");
  await inputs.nth(1).fill("มีนา");
  await page.getByRole("button", { name: "เริ่มเล่น" }).click();
  check(await page.getByText("มีคนใช้ชื่อนี้แล้ว").isVisible(), "repeated names are refused");
  await inputs.nth(1).fill("Arm");
  await page.getByRole("button", { name: "เริ่มเล่น" }).click();

  const heading = page.getByRole("heading", { name: /^ตาของ / });
  await heading.waitFor();
  const first = (await heading.innerText()).replace("ตาของ", "").trim();
  const second = first === "มีนา" ? "Arm" : "มีนา";
  await shot(page, "local-turn");
  for (let move = 0; move < 7; move++) {
    const name = move % 2 === 0 ? first : second;
    await page.getByRole("heading", { name: `ตาของ ${name}` }).waitFor();
    const column = move % 2 === 0 ? 1 : 2;
    await page.getByRole("button", { name: `ช่อง ${column}`, exact: true }).click();
    await page.getByRole("button", { name: `ปล่อยที่ช่อง ${column}` }).click();
    if (move === 2) {
      await page.getByRole("heading", { name: `ตาของ ${second}` }).waitFor();
      await page.reload();
      await page.getByRole("heading", { name: `ตาของ ${second}` }).waitFor();
      check((await page.locator("ol li").count()) === 3, "a reload resumes the local game offline");
      move++;
      await page.getByRole("button", { name: "ช่อง 2", exact: true }).click();
      await page.getByRole("button", { name: "ปล่อยที่ช่อง 2" }).click();
    }
  }
  check((await page.getByText("คุณ").count()) === 0, "local play names players instead of saying you");
  await page.getByText("เรียงสี่ได้ก่อน").waitFor({ timeout: 10_000 });
  check(await page.getByRole("heading", { name: `${first} ชนะ` }).isVisible(), "the first player wins on one device");
  await shot(page, "local-result");
  await page.getByRole("button", { name: "เล่นอีกครั้ง" }).click();
  await heading.waitFor();
  check((await page.locator("ol li").count()) === 0, "play again starts a fresh local game");
  await page.context().close();
}

/** Every element that matters sits inside the viewport (C5, criterion 28). */
async function fits(page, label) {
  const size = page.viewportSize();
  const outside = await page.evaluate(({ width, height }) => {
    const items = [...document.querySelectorAll("main button, main h1, main h2, main input, main li")];
    return items
      .map((el) => ({ el, box: el.getBoundingClientRect() }))
      .filter(({ box }) => box.width > 0 && (box.left < -1 || box.top < -1 || box.right > width + 1 || box.bottom > height + 1))
      .map(({ el }) => el.textContent?.trim().slice(0, 30));
  }, size);
  check(outside.length === 0, `${label} fits the ${size.width}x${size.height} frame${outside.length ? `: ${outside.join(", ")}` : ""}`);
}

/** Holds the reveal button for the full second (N16). */
async function holdReveal(page, ms = 1150) {
  const box = await page.getByRole("button", { name: /กดค้างเพื่อเปิด/ }).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await pause(ms);
  await page.mouse.up();
}

/** The number on a player's large card, or null when they hold none. */
async function nextNumber(page) {
  const label = await page.getByRole("button", { name: /กดค้างเพื่อเปิด|เปิดเลขของคุณครบแล้ว/ }).textContent();
  const match = label?.match(/เปิดเลข (\d+)/);
  return match ? Number(match[1]) : null;
}

/** ใบ้เรียง on phones in portrait, with an iPad in landscape: a mistake, then a full win (N5 to N22, L8, C5). */
async function baiRiang() {
  const host = await device("br-host", 1, PHONE);
  await host.goto(base);
  await fits(host, "home");
  const code = await create(host, "มีนา", "ใบ้เรียง");
  await fits(host, "lobby");
  const arm = await device("br-arm", 1, PHONE);
  await arm.goto(`${base}/join/${code}`);
  await fits(arm, "join");
  await join(arm, code, "Arm");
  const ipad = await device("br-ipad", 1);
  await join(ipad, code, "ต้น");
  const pages = [host, arm, ipad];
  await host.getByText("ต้น").waitFor();
  await host.getByRole("button", { name: "เริ่มเกม" }).click();
  for (const page of pages) await page.getByRole("button", { name: /กดค้างเพื่อเปิด/ }).waitFor();
  check((await host.locator("[data-frame=portrait]").count()) === 1, "a phone plays in the portrait frame");
  check((await ipad.locator("[data-frame=landscape]").count()) === 1, "an iPad plays in the landscape frame");
  await fits(host, "phone game screen");
  await fits(ipad, "iPad game screen");
  await shot(ipad, "bai-riang-ipad");

  const numbers = async () => Promise.all(pages.map(nextNumber));
  let level = await numbers();
  const highest = level.indexOf(Math.max(...level));

  // A short tap reveals nothing (N16).
  await holdReveal(pages[highest], 300);
  await pause(500);
  check(JSON.stringify(await numbers()) === JSON.stringify(level), "releasing early cancels the reveal");

  // Revealing the highest first skips the other two: 2 lives (N7, N21).
  await holdReveal(pages[highest]);
  await host.getByRole("alert").getByText("พลาด!").waitFor();
  check(await host.getByText("−2 · เหลือ 1 ชีวิต").isVisible(), "a mistake costs a life per skipped number");
  await shot(host, "bai-riang-mistake");
  await host.getByRole("button", { name: "ไปด่าน 2" }).waitFor({ timeout: 10_000 });
  await fits(host, "cleared level");

  for (let next = 2; next <= 3; next++) {
    await arm.getByRole("button", { name: `ไปด่าน ${next}` }).click();
    for (const page of pages) await page.getByRole("button", { name: /กดค้างเพื่อเปิด/ }).waitFor();
    check((await host.locator("main ol li").count()) === next, `level ${next} deals ${next} numbers each (N2, N15)`);
    if (next === 3) await shot(host, "bai-riang-level3");
    for (let reveal = 0; reveal < pages.length * next; reveal++) {
      level = await numbers();
      const lowest = Math.min(...level.filter((n) => n !== null));
      await holdReveal(pages[level.indexOf(lowest)]);
      await pause(400);
    }
    if (next === 2) await host.getByRole("button", { name: "ไปด่าน 3" }).waitFor({ timeout: 10_000 });
  }

  await host.getByText("ผ่านครบ 3 ด่าน").waitFor({ timeout: 10_000 });
  check(await host.getByRole("heading", { name: "ทีมชนะ!" }).isVisible(), "the team result says the team won (L8, L9)");
  await fits(host, "team result");
  await shot(host, "bai-riang-result");
  await host.getByRole("button", { name: "ดูลำดับที่เปิด" }).click();
  await host.getByRole("button", { name: "กลับไปหน้าผล" }).click();
  await host.getByRole("heading", { name: "ทีมชนะ!" }).waitFor();
  for (const page of pages) await page.context().close();
}

/** The home page fits both frames however many games there are (C7, C8). */
async function home() {
  for (const [label, viewport] of [["phone", PHONE], ["iPad", undefined]]) {
    const page = await device(`home-${label}`, 20, viewport);
    await page.goto(base);
    await page.getByRole("button", { name: "สร้างห้อง" }).waitFor();
    await fits(page, `home on ${label === "phone" ? "a phone" : "an iPad"}`);
    await page.getByRole("button", { name: /^สลับร่าง/ }).click();
    check(await page.getByText("สลับการ์ดตัวละครลับ").isVisible(), `the picked game's tagline shows on ${label}`);
    await page.context().close();
  }
}

/** The page whose player is on turn, waiting until one is. */
async function onTurn(pages) {
  for (let i = 0; i < 100; i++) {
    for (const page of pages) if (await page.getByText("ตาของคุณ · เลือก 1 ท่า").isVisible()) return page;
    await pause(100);
  }
  throw new Error("Nobody is on turn");
}

/** สลับร่าง on three phones and an iPad: lobby check, memorize, swap, claim and challenge, peeks to the end (W1 to W41, L11). */
async function salabRang() {
  const host = await device("sr-host", 1, PHONE);
  const code = await create(host, "มีนา", "สลับร่าง");
  const others = await Promise.all([0, 1, 2].map((i) => device(`sr-${i}`, 1, i === 2 ? undefined : PHONE)));
  for (const [i, name] of ["Arm", "เบียร์ช้างน้อยมาก", "ต้น"].entries()) await join(others[i], code, name);
  const ipad = others[2];
  const pages = [host, ...others];
  await host.getByText("ต้น", { exact: true }).waitFor();
  check(await host.getByText("เบียร์ช้างน้อย", { exact: true }).isVisible(), "a long name stops at 10 characters (R6)");

  await host.getByRole("radio", { name: /^กำหนดเอง/ }).click();
  await host.getByText("เลือกตัวละครให้ครบ 4 ใบก่อนเริ่ม").waitFor();
  check(await host.getByRole("button", { name: "เริ่มเกม" }).isDisabled(), "a short custom deck can't start (L11, W6)");
  await fits(host, "lobby with a custom set");
  await shot(host, "salab-rang-lobby");
  await host.getByRole("radio", { name: /^เริ่มต้น/ }).click();
  await host.getByRole("button", { name: "เริ่มเกม" }).click();

  for (const page of pages) await page.getByRole("button", { name: "ซ่อนการ์ด" }).waitFor();
  check((await host.locator("main article").count()) === 1, "each phone shows its own card face up before hiding (W9)");
  await fits(host, "memorize on a phone");
  await fits(ipad, "memorize on an iPad");
  await shot(ipad, "salab-rang-ipad");
  await shot(host, "salab-rang-memorize");
  for (const page of pages) await page.getByRole("button", { name: "ซ่อนการ์ด" }).click();
  await onTurn(pages);
  check((await host.locator("main article").count()) === 0, "no card face shows after hiding (W9)");

  // Swap: pick a player on the strip, fake it (W11, W33).
  let page = await onTurn(pages);
  await fits(page, "turn actions");
  await shot(page, "salab-rang-turn");
  await page.getByRole("button", { name: /^สลับ/ }).click();
  await page.locator("main ul button:not([disabled])").first().click();
  await page.getByRole("radio", { name: "แกล้งสลับ" }).check();
  await page.getByRole("button", { name: /^ยืนยัน สลับกับ/ }).click();

  // Claim and challenge, with one player changing their mind (W13 to W17, W35).
  page = await onTurn(pages);
  await page.getByRole("button", { name: /^อ้าง/ }).click();
  await page.getByRole("radio", { name: /^หมอดู/ }).click();
  await page.getByRole("button", { name: "ประกาศ: ฉันคือหมอดู" }).click();
  const answering = pages.filter((p) => p !== page);
  for (const p of answering) await p.getByRole("button", { name: "ฉันต่างหาก!" }).waitFor();
  await fits(answering[0], "challenge on a phone");
  await shot(answering[0], "salab-rang-challenge");
  await answering[0].getByRole("button", { name: "ฉันต่างหาก!" }).click();
  await answering[0].getByText(/คุณเลือก ฉันต่างหาก!/).waitFor();
  await answering[0].getByRole("button", { name: "ผ่าน" }).click();
  await answering[0].getByText(/คุณเลือก ผ่าน/).waitFor();
  await answering[1].getByRole("button", { name: "ฉันต่างหาก!" }).click();
  await answering[1].getByText(/คุณเลือก/).waitFor();
  await answering[2].getByRole("button", { name: "ผ่าน" }).click();
  await page.getByRole("heading", { name: /ตัวจริง|ตัวปลอม/ }).waitFor();
  await answering[1].getByRole("heading", { name: /ตัวจริง|ตัวปลอม/ }).waitFor();
  check(!(await answering[0].getByRole("heading", { name: /ตัวจริง|ตัวปลอม/ }).isVisible()), "only claimants fill their phone with the card (W36)");
  await pause(300);
  await shot(page, "salab-rang-reveal");
  await shot(answering[0], "salab-rang-reveal-table");
  const actor = (await page.getByRole("button", { name: /ใช้พลังหมอดู|จบตา/ }).isVisible()) ? page : answering[1];
  await actor.getByRole("button", { name: /ใช้พลังหมอดู|จบตา/ }).click();
  await pause(800);
  if (await actor.getByRole("button", { name: "ไม่ใช้พลัง" }).isVisible()) {
    await fits(actor, "power panel");
    await actor.getByRole("button", { name: "ไม่ใช้พลัง" }).click();
  }

  // An unchallenged seer picks two players on the strip and looks in private (W16, W21, W33, W34).
  page = await onTurn(pages);
  await page.getByRole("button", { name: /^อ้าง/ }).click();
  await page.getByRole("radio", { name: /^หมอดู/ }).click();
  await page.getByRole("button", { name: "ประกาศ: ฉันคือหมอดู" }).click();
  for (const p of pages.filter((x) => x !== page)) await p.getByRole("button", { name: "ผ่าน" }).click();
  await page.getByRole("button", { name: "ใช้พลัง", exact: true }).waitFor();
  const targets = page.locator("main ul button:not([disabled])");
  await targets.nth(0).click();
  await targets.nth(1).click();
  await fits(page, "power with two picks");
  await shot(page, "salab-rang-power");
  await page.getByRole("button", { name: "ใช้พลัง", exact: true }).click();
  const look = page.getByRole("button", { name: "กดค้างเพื่อดู", exact: true });
  const lookBox = await look.boundingBox();
  await page.mouse.move(lookBox.x + lookBox.width / 2, lookBox.y + lookBox.height / 2);
  await page.mouse.down();
  await page.locator("main article").nth(1).waitFor();
  await shot(page, "salab-rang-secret");
  await page.mouse.up();
  check((await page.locator("main article").count()) === 0, "the seer's look hides on release (W21, W34)");
  check((await pages.find((x) => x !== page).locator("main article").count()) === 0, "nobody else sees the seer's look (W21)");
  await page.getByRole("button", { name: "ดูแล้ว จบตา" }).click();

  // Everyone else peeks until the market closes (W12, W26).
  for (let turn = 0; turn < 16; turn++) {
    if (await host.getByRole("button", { name: "ดูการ์ดสุดท้าย" }).isVisible()) break;
    page = await onTurn(pages);
    await page.getByRole("button", { name: /^แอบดู/ }).click();
    const hold = page.getByRole("button", { name: "กดค้างเพื่อดูการ์ด" });
    const box = await hold.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.locator("main article").waitFor();
    await page.mouse.up();
    check((await page.locator("main article").count()) === 0, "a peek shows the card only while held (W34)");
    await page.getByRole("button", { name: "ดูแล้ว จบตา" }).click();
    await pause(150);
  }
  await host.getByText("ตลาดปิด · ครบ 4 รอบ").waitFor({ timeout: 10_000 });
  await fits(host, "result");
  await shot(host, "salab-rang-result");
  await host.getByRole("button", { name: "ดูการ์ดสุดท้าย" }).click();
  await host.getByRole("heading", { name: "การ์ดสุดท้ายของทุกคน" }).waitFor();
  check((await host.locator("main ol li").count()) === 4, "the final board lists every player's card (W41)");
  for (const p of pages) await p.context().close();
}

/** คำใกล้ on one phone: local-only home card, player count, dealing in any order, votes to the end (O2, O9, K5, K19 to K23). */
async function khamKlai() {
  const page = await device("kham-klai", 20, PHONE);
  await page.goto(base);
  await page.getByRole("button", { name: /^คำใกล้/ }).click();
  check((await page.getByRole("button", { name: "สร้างห้อง" }).count()) === 0, "a local-only game offers no room (O9)");
  await page.getByRole("button", { name: "เล่นในเครื่องนี้" }).click();
  const count = page.getByTestId("local-count");
  check((await count.innerText()) === "5", "local play starts at the game's minimum count (O2)");
  await page.getByRole("button", { name: "เพิ่มผู้เล่น" }).click();
  check((await page.locator("input").count()) === 6, "more players adds a name field (O2)");
  await page.getByRole("button", { name: "ลดผู้เล่น" }).click();
  check((await page.getByRole("button", { name: "ลดผู้เล่น" }).isDisabled()), "the count can't go below the minimum (O2)");
  await khamKlaiSetupFits(page, "the คำใกล้ setup screen");
  await shot(page, "kham-klai-setup");
  const names = ["มีนา", "Arm", "ต้น", "Bee", "ปอ"];
  for (const [i, name] of names.entries()) await page.locator("input").nth(i).fill(name);
  await page.getByRole("button", { name: "เริ่มเล่น" }).click();

  // K5: the phone goes round however people sit, so deal out of seat order.
  const order = ["Bee", "มีนา", "ปอ", "Arm", "ต้น"];
  const claim = async (name) => {
    await page.getByRole("listitem").filter({ hasText: name }).getByRole("button", { name: "ฉันเอง" }).click();
    await page.getByRole("button", { name: "ใช่ ฉันเอง" }).click();
  };
  let blanks = 0;
  for (const [i, name] of order.entries()) {
    await page.getByRole("heading", { name: "ส่งเครื่องให้คนถัดไป" }).waitFor();
    check((await page.getByRole("button", { name: "ฉันเอง" }).count()) === order.length - i, `the handover lists the ${order.length - i} still waiting`);
    if (i === 0) {
      await fits(page, "the handover list");
      await shot(page, "kham-klai-handover");
      await page.getByRole("listitem").filter({ hasText: "ต้น" }).getByRole("button", { name: "ฉันเอง" }).click();
      await shot(page, "kham-klai-claim");
      await page.getByRole("button", { name: "ไม่ใช่", exact: true }).click();
      await claim("ต้น");
      await page.getByRole("button", { name: "ไม่ใช่ ต้น ย้อนกลับ" }).click();
      check((await page.getByRole("button", { name: "ฉันเอง" }).count()) === 5, "a wrong name goes back before a card is picked (K5)");
    }
    if (i === 1) {
      await page.reload();
      await page.getByRole("heading", { name: "ส่งเครื่องให้คนถัดไป" }).waitFor();
      check((await page.getByRole("button", { name: "ฉันเอง" }).count()) === 4, "a reload mid-deal keeps who has already looked");
    }
    await claim(name);
    if (i === 0) await shot(page, "kham-klai-pick");
    await page.getByRole("button", { name: /^การ์ดใบที่ \d+$/ }).first().click();
    await page.getByTestId("word").waitFor();
    if ((await page.getByTestId("word").innerText()) === "คุณคือคนไม่รู้เรื่อง") blanks++;
    if (i === 0) {
      await fits(page, "a turned-over card");
      await shot(page, "kham-klai-card");
    }
    await page.getByRole("button", { name: "จำแล้ว ซ่อนการ์ด" }).click();
  }
  check(blanks === 1, "exactly one player is clueless (K2)");

  await page.getByRole("heading", { name: "ใบ้แล้วโหวต" }).waitFor();
  await fits(page, "the vote screen");
  await shot(page, "kham-klai-play");
  for (let round = 0; round < 5; round++) {
    if (await page.getByRole("button", { name: "ดูผล" }).isVisible()) break;
    await page.getByRole("button", { name: "โหวตออก" }).first().click();
    if (round === 0) await shot(page, "kham-klai-confirm");
    await page.getByRole("button", { name: "เอาออก" }).click();
    await page.getByRole("button", { name: /^(เล่นต่อ|ส่งคำตอบ|ดูผล)$/ }).first().waitFor();
    if (await page.getByRole("button", { name: "ส่งคำตอบ" }).isVisible()) {
      await shot(page, "kham-klai-guess");
      await page.locator("input").fill("ไม่ใช่คำนี้แน่");
      await page.getByRole("button", { name: "ส่งคำตอบ" }).click();
      await page.getByRole("button", { name: /^(เล่นต่อ|ดูผล)$/ }).first().waitFor();
    }
    if (round === 0) await shot(page, "kham-klai-reveal");
    if (await page.getByRole("button", { name: "เล่นต่อ" }).isVisible()) await page.getByRole("button", { name: "เล่นต่อ" }).click();
  }
  await page.getByRole("button", { name: "ดูผล" }).waitFor();
  check((await page.locator("main li").count()) === 5, "the end shows every player's role (K22)");
  await fits(page, "the answers screen");
  await shot(page, "kham-klai-answers");
  await page.getByRole("button", { name: "ดูผล" }).click();
  await page.getByRole("heading", { name: /^(ฝ่ายคนดีชนะ|ฝ่ายคนร้ายชนะ|คนไม่รู้เรื่องชนะ)$/ }).waitFor();
  check(true, "the result names the winning side (L12)");
  await fits(page, "the คำใกล้ result");
  await shot(page, "kham-klai-result");
  await page.getByRole("button", { name: "เล่นอีกครั้ง" }).click();
  await page.getByRole("heading", { name: "ส่งเครื่องให้คนถัดไป" }).waitFor();
  check((await page.getByRole("button", { name: "ฉันเอง" }).count()) === 5, "play again deals straight away with the same names (K23)");
  await page.context().close();
}

/** The saved local game, read to steer votes: who holds which role (O6). */
async function khamKlaiRoles(page) {
  const record = await page.evaluate(() => JSON.parse(localStorage.getItem("playhub.local")));
  const { state, names } = record;
  return Object.fromEntries(state.order.map((id, i) => [names[i], state.cards[state.held[id]]]));
}

/** Deals every waiting seat in the given order, returning each player's word ("" for none). */
async function khamKlaiDeal(page, order) {
  const words = {};
  for (const name of order) {
    await page.getByRole("heading", { name: "ส่งเครื่องให้คนถัดไป" }).waitFor();
    await page.getByRole("listitem").filter({ hasText: name }).getByRole("button", { name: "ฉันเอง" }).click();
    await page.getByRole("button", { name: "ใช่ ฉันเอง" }).click();
    await page.getByRole("button", { name: /^การ์ดใบที่ \d+$/ }).first().click();
    const word = await page.getByTestId("word").innerText();
    words[name] = word === "คุณคือคนไม่รู้เรื่อง" ? "" : word;
    await page.getByRole("button", { name: "จำแล้ว ซ่อนการ์ด" }).click();
  }
  await page.getByRole("heading", { name: "ใบ้แล้วโหวต" }).waitFor();
  return words;
}

/** K24: the starter banner names a seat still in, never the blank player. */
async function khamKlaiStarter(page, label) {
  const roles = await khamKlaiRoles(page);
  const text = await page.getByTestId("starter").innerText();
  const name = text.replace(/^🎤\s*/, "").replace(/ เริ่มใบ้ แล้ววนต่อกันไป$/, "");
  check(name in roles && roles[name] !== "blank", `${label}: the first clue goes to ${name}, who is not the blank player (K24)`);
  return name;
}

/** K25, K26: one player looks at their word again mid-game, then hides it. */
async function khamKlaiPeek(page, name, word) {
  await page.getByRole("button", { name: "ลืมคำ? ดูคำของฉัน" }).click();
  await page.getByRole("heading", { name: "ใครจะดูคำ" }).waitFor();
  await page.getByRole("listitem").filter({ hasText: name }).getByRole("button", { name: "ฉันเอง" }).click();
  await page.getByRole("button", { name: "ใช่ ฉันเอง" }).click();
  const shown = await page.getByTestId("word").innerText();
  check(shown === (word || "คุณคือคนไม่รู้เรื่อง"), `${name} sees their own word again mid-game (K25)`);
  await page.getByRole("button", { name: "ซ่อนแล้ว กลับไปโหวต" }).click();
  await page.getByRole("heading", { name: "ใบ้แล้วโหวต" }).waitFor();
}

/** Votes one player out and answers what follows: a guess for the blank player, or the reveal. */
async function khamKlaiVote(page, name, guess) {
  await page.getByRole("listitem").filter({ hasText: name }).getByRole("button", { name: "โหวตออก" }).click();
  await page.getByRole("button", { name: "เอาออก" }).click();
  await page.getByRole("button", { name: /^(เล่นต่อ|ส่งคำตอบ|ดูผล)$/ }).first().waitFor();
  if (await page.getByRole("button", { name: "ส่งคำตอบ" }).isVisible()) {
    await page.locator("input").fill(guess);
    await page.getByRole("button", { name: "ส่งคำตอบ" }).click();
    await page.getByRole("button", { name: /^(เล่นต่อ|ดูผล)$/ }).first().waitFor();
  }
  if (await page.getByRole("button", { name: "เล่นต่อ" }).isVisible()) {
    if (!guess) check(await page.getByText("คำจะเฉลยตอนจบเกม").isVisible(), `voting out ${name} reveals the role but not the word (K18, K20)`);
    await page.getByRole("button", { name: "เล่นต่อ" }).click();
  }
}

/** Checks the final board and result screen, and returns the result heading. */
async function khamKlaiResult(page, count, heading, line) {
  await page.getByRole("button", { name: "ดูผล" }).waitFor();
  check((await page.locator("main li").count()) === count, `the answers list all ${count} players`);
  await page.getByRole("button", { name: "ดูผล" }).click();
  await page.getByRole("heading", { name: heading, exact: true }).waitFor();
  if (line) check(await page.getByText(line).isVisible(), `the result line says "${line}"`);
  else check((await page.getByText("คนไม่รู้เรื่องรอดจนจบ").count()) === 0, "no survival line when the blank player is out");
}

/** คำใกล้ played round after round: every way to win, play again with the same people, then a new group, with no pair repeated (K3a, K11 to K14, K23, O10). */
async function khamKlaiRounds() {
  const page = await device("kham-klai-rounds", 20, PHONE);
  await page.goto(`${base}/local/kham-klai`);
  const first = ["มีนา", "Arm", "ต้น", "Bee", "ปอ"];
  for (const [i, name] of first.entries()) await page.locator("input").nth(i).fill(name);
  await page.getByRole("button", { name: "เริ่มเล่น" }).click();

  // Game 1: vote out the bad player, the blank player survives and shares the win (K12, K13).
  const words1 = await khamKlaiDeal(page, ["ปอ", "Bee", "ต้น", "Arm", "มีนา"]);
  const roles1 = await khamKlaiRoles(page);
  check(Object.values(words1).filter((w) => w === "").length === 1, "game 1 deals one blank card");
  await khamKlaiStarter(page, "game 1");
  await khamKlaiPeek(page, "ต้น", words1["ต้น"]);
  await page.getByRole("button", { name: "ลืมคำ? ดูคำของฉัน" }).click();
  await page.getByRole("button", { name: "ยกเลิก" }).click();
  check(await page.getByRole("heading", { name: "ใบ้แล้วโหวต" }).isVisible(), "cancelling the peek goes back to the vote list (K26)");
  const bad1 = first.filter((n) => roles1[n] === "bad");
  for (const name of bad1) await khamKlaiVote(page, name, "");
  await khamKlaiResult(page, 5, "ฝ่ายคนดีชนะ", "คนไม่รู้เรื่องรอดจนจบ ชนะด้วย");
  await shot(page, "kham-klai-round1-result");

  // Game 2, same people in new seats: vote out good players until they no longer outnumber the bad (K12, K23).
  await page.getByRole("button", { name: "เล่นอีกครั้ง" }).click();
  const words2 = await khamKlaiDeal(page, ["Arm", "ปอ", "มีนา", "ต้น", "Bee"]);
  const roles2 = await khamKlaiRoles(page);
  check(JSON.stringify(roles2) !== JSON.stringify(roles1) || JSON.stringify(words2) !== JSON.stringify(words1), "play again deals fresh cards");
  check((await page.getByText("ออกแล้ว").count()) === 0, "nobody starts game 2 voted out");
  await khamKlaiStarter(page, "game 2");
  const good2 = first.filter((n) => roles2[n] === "good");
  await khamKlaiVote(page, good2[0], "");
  await khamKlaiStarter(page, "game 2 after a vote");
  const board2 = await page.locator("main").innerText();
  check(Object.values(words2).every((w) => !w || !board2.includes(w)), "no word shows on the board before the game ends (K18)");
  await khamKlaiVote(page, good2[1], "");
  await khamKlaiResult(page, 5, "ฝ่ายคนร้ายชนะ", "คนไม่รู้เรื่องรอดจนจบ ชนะด้วย");

  // Game 3: the blank player guesses wrong, play goes on, then the good side wins without them (K11, K13).
  await page.getByRole("button", { name: "เล่นอีกครั้ง" }).click();
  await khamKlaiDeal(page, first);
  const roles3 = await khamKlaiRoles(page);
  const blank3 = first.find((n) => roles3[n] === "blank");
  await khamKlaiVote(page, blank3, "ไม่ใช่คำนี้แน่");
  check(await page.getByRole("heading", { name: "ใบ้แล้วโหวต" }).isVisible(), "a wrong guess keeps the game going");
  for (const name of first.filter((n) => roles3[n] === "bad")) await khamKlaiVote(page, name, "");
  await khamKlaiResult(page, 5, "ฝ่ายคนดีชนะ", null);

  // Game 4: the blank player guesses the good word right and wins alone, at once (K11, K14).
  await page.getByRole("button", { name: "เล่นอีกครั้ง" }).click();
  const words4 = await khamKlaiDeal(page, first);
  const roles4 = await khamKlaiRoles(page);
  const blank4 = first.find((n) => roles4[n] === "blank");
  const good4 = words4[first.find((n) => roles4[n] === "good")];
  await khamKlaiVote(page, blank4, ` ${good4} `);
  await khamKlaiResult(page, 5, "คนไม่รู้เรื่องชนะ", `ทายถูก: ${good4}`);
  await shot(page, "kham-klai-round4-result");

  // A new group: leave, set up 6 different people, and play to the end (O2, O7).
  await page.getByRole("button", { name: "กลับไปหน้าเกม" }).click();
  await page.waitForURL(`${base}/`);
  await page.getByRole("button", { name: /^คำใกล้/ }).click();
  await page.getByRole("button", { name: "เล่นในเครื่องนี้" }).click();
  check((await page.locator("input").count()) === 5 && (await page.locator("input").first().inputValue()) === "", "a new group starts from empty names");
  await page.getByRole("button", { name: "เพิ่มผู้เล่น" }).click();
  const second = ["ฟ้า", "Nok", "แบงค์", "Jay", "ใบเตย", "Mint"];
  for (const [i, name] of second.entries()) await page.locator("input").nth(i).fill(name);
  await page.getByRole("button", { name: "เริ่มเล่น" }).click();
  await page.getByRole("heading", { name: "ส่งเครื่องให้คนถัดไป" }).waitFor();
  check((await page.getByRole("button", { name: "ฉันเอง" }).count()) === 6, "the new group of 6 is waiting to deal");
  check((await page.getByText("มีนา").count()) === 0, "nobody from the old group is listed");
  await khamKlaiDeal(page, [...second].reverse());
  const roles5 = await khamKlaiRoles(page);
  check(Object.values(roles5).filter((r) => r === "bad").length === 1, "6 players deal 1 bad card (K2)");
  await khamKlaiStarter(page, "the new group");
  for (const name of second.filter((n) => roles5[n] === "bad")) await khamKlaiVote(page, name, "");
  await khamKlaiResult(page, 6, "ฝ่ายคนดีชนะ", "คนไม่รู้เรื่องรอดจนจบ ชนะด้วย");
  const recent = await page.evaluate(() => JSON.parse(localStorage.getItem("playhub.local")).state.recent);
  check(recent.length === 5 && new Set(recent).size === 5, "five games in a row, across leaving, use five different pairs (K3a, O10)");
  await page.context().close();
}

/** K27: a table of 20 on a phone: names, dealing, the vote list and the answers all work. */
async function khamKlaiTwenty() {
  const page = await device("kham-klai-twenty", 20, PHONE);
  await page.goto(`${base}/local/kham-klai`);
  for (let i = 5; i < 20; i++) await page.getByRole("button", { name: "เพิ่มผู้เล่น" }).click();
  check((await page.getByTestId("local-count").innerText()).includes("20"), "the count goes up to 20 (K27)");
  check(await page.getByRole("button", { name: "เพิ่มผู้เล่น" }).isDisabled(), "no more than 20 players");
  const names = Array.from({ length: 20 }, (_, i) => `ผู้เล่น${String(i + 1).padStart(2, "0")}`);
  for (const [i, name] of names.entries()) await page.locator("input").nth(i).fill(name);
  check(await page.getByRole("button", { name: "เริ่มเล่น" }).isVisible(), "the start button stays on screen with 20 names");
  await page.getByRole("button", { name: "เริ่มเล่น" }).click();
  await page.getByRole("heading", { name: "ส่งเครื่องให้คนถัดไป" }).waitFor();
  await shot(page, "kham-klai-twenty-handover");
  const order = [...names].reverse();
  for (const [i, name] of order.entries()) {
    await page.getByRole("heading", { name: "ส่งเครื่องให้คนถัดไป" }).waitFor();
    await page.getByRole("listitem").filter({ hasText: new RegExp(`^${name}`) }).getByRole("button", { name: "ฉันเอง" }).click();
    await page.getByRole("button", { name: "ใช่ ฉันเอง" }).click();
    if (i === 0) await shot(page, "kham-klai-twenty-cards");
    const last = page.getByRole("button", { name: /^การ์ดใบที่ \d+$/ }).last();
    await last.scrollIntoViewIfNeeded();
    await last.click();
    await page.getByRole("button", { name: "จำแล้ว ซ่อนการ์ด" }).click();
  }
  await page.getByRole("heading", { name: "ใบ้แล้วโหวต" }).waitFor();
  const roles = await khamKlaiRoles(page);
  const count = (r) => Object.values(roles).filter((x) => x === r).length;
  check(count("good") === 13 && count("bad") === 6 && count("blank") === 1, "20 players deal 13 good, 6 bad and 1 blank (K2)");
  await khamKlaiStarter(page, "20 players");
  check(await page.getByRole("button", { name: "ลืมคำ? ดูคำของฉัน" }).isVisible(), "the peek button stays on screen with 20 seats (K26)");
  await shot(page, "kham-klai-twenty-play");
  for (const name of names.filter((n) => roles[n] === "bad")) await khamKlaiVote(page, name, "");
  await khamKlaiResult(page, 20, "ฝ่ายคนดีชนะ", "คนไม่รู้เรื่องรอดจนจบ ชนะด้วย");
  await page.context().close();
}

/** The mode choices and Start sit on screen; scrolled names may not (O2, O11). */
async function khamKlaiSetupFits(page, label) {
  const size = page.viewportSize();
  for (const name of [/^มีคนไม่รู้เรื่อง/, /^ไม่มีคนไม่รู้เรื่อง/, "เริ่มเล่น"]) {
    const box = await page.getByRole("button", { name }).boundingBox();
    check(box && box.y >= 0 && box.y + box.height <= size.height && box.height >= 56, `${label}: ${name} is on screen at full height`);
  }
}

/** K1, K28, O11: the no-blank mode is chosen on setup, kept on play again, and remembered after leaving. */
async function khamKlaiNoBlank() {
  const page = await device("kham-klai-no-blank", 20, PHONE);
  await page.goto(`${base}/local/kham-klai`);
  const withBlank = page.getByRole("button", { name: /^มีคนไม่รู้เรื่อง/ });
  const noBlank = page.getByRole("button", { name: /^ไม่มีคนไม่รู้เรื่อง/ });
  check((await withBlank.getAttribute("aria-pressed")) === "true", "setup starts with the blank player on (K1)");
  await noBlank.click();
  check((await noBlank.getAttribute("aria-pressed")) === "true", "the no-blank mode can be chosen on setup (O11)");
  await shot(page, "kham-klai-modes");
  await khamKlaiSetupFits(page, "phone setup");
  const names = ["มีนา", "Arm", "ต้น", "Bee", "ปอ"];
  for (const [i, name] of names.entries()) await page.locator("input").nth(i).fill(name);
  await page.getByRole("button", { name: "เริ่มเล่น" }).click();

  // Game 1: everyone gets a word, and voting out the bad player is a good win with no survivor line.
  const words1 = await khamKlaiDeal(page, names);
  check(Object.values(words1).every((w) => w !== ""), "every player gets a word with no blank player (K2)");
  check(await page.getByTestId("mode").isVisible(), "the play screen says there is no clueless player (K28)");
  await shot(page, "kham-klai-no-blank-play");
  const roles1 = await khamKlaiRoles(page);
  check(Object.values(roles1).filter((r) => r === "good").length === 4 && Object.values(roles1).filter((r) => r === "bad").length === 1, "5 players deal 4 good and 1 bad (K2)");
  await khamKlaiStarter(page, "no-blank game 1");
  for (const name of names.filter((n) => roles1[n] === "bad")) await khamKlaiVote(page, name, "");
  await khamKlaiResult(page, 5, "ฝ่ายคนดีชนะ", null);

  // Game 2: play again keeps the mode; voting out good players gives the bad side the win.
  await page.getByRole("button", { name: "เล่นอีกครั้ง" }).click();
  const words2 = await khamKlaiDeal(page, [...names].reverse());
  check(Object.values(words2).every((w) => w !== ""), "play again keeps the no-blank mode (O11)");
  const roles2 = await khamKlaiRoles(page);
  for (const name of names.filter((n) => roles2[n] === "good").slice(0, 3)) await khamKlaiVote(page, name, "");
  await khamKlaiResult(page, 5, "ฝ่ายคนร้ายชนะ", null);

  // Leaving and coming back starts setup from the mode last chosen.
  await page.getByRole("button", { name: "กลับไปหน้าเกม" }).click();
  await page.waitForURL(`${base}/`);
  await page.goto(`${base}/local/kham-klai`);
  check((await page.getByRole("button", { name: /^ไม่มีคนไม่รู้เรื่อง/ }).getAttribute("aria-pressed")) === "true", "the next setup remembers the no-blank mode (O11)");
  await page.context().close();
  const ipad = await device("kham-klai-modes-ipad");
  await ipad.goto(`${base}/local/kham-klai`);
  for (let i = 5; i < 10; i++) await ipad.getByRole("button", { name: "เพิ่มผู้เล่น" }).click();
  await shot(ipad, "kham-klai-modes-ipad");
  await khamKlaiSetupFits(ipad, "iPad setup with 10 names");
  await ipad.context().close();
}

/** K1a, O11: the bad count is chosen on setup, capped so good stays ahead, dealt as chosen and kept on play again. */
async function khamKlaiBadCount() {
  const page = await device("kham-klai-bad-count", 20, PHONE);
  await page.goto(`${base}/local/kham-klai`);
  const count = () => page.getByTestId("bad-count").innerText();
  const more = page.getByRole("button", { name: "เพิ่มคนร้าย" });
  check((await count()) === "1" && (await more.isDisabled()), "5 players with a blank player allow only 1 bad (K1a)");
  for (let i = 5; i < 10; i++) await page.getByRole("button", { name: "เพิ่มผู้เล่น" }).click();
  check((await count()) === "3", "10 players start at the recommended 3 bad (K1a)");
  await more.click();
  check((await count()) === "4" && (await more.isDisabled()), "10 players go up to 4 bad, so good stays ahead (K1a)");
  await shot(page, "kham-klai-bad-count");
  await khamKlaiSetupFits(page, "phone setup with the bad count");
  const names = Array.from({ length: 10 }, (_, i) => `คน${String(i + 1).padStart(2, "0")}`);
  for (const [i, name] of names.entries()) await page.locator("input").nth(i).fill(name);
  await page.getByRole("button", { name: "เริ่มเล่น" }).click();
  await khamKlaiDeal(page, names);
  const roles = await khamKlaiRoles(page);
  const tally = (r) => Object.values(roles).filter((x) => x === r).length;
  check(tally("bad") === 4 && tally("good") === 5 && tally("blank") === 1, "10 players deal the chosen 4 bad, 5 good and 1 blank (K1a)");
  for (const name of names.filter((n) => roles[n] === "bad")) await khamKlaiVote(page, name, "");
  await khamKlaiResult(page, 10, "ฝ่ายคนดีชนะ", "คนไม่รู้เรื่องรอดจนจบ ชนะด้วย");
  await page.getByRole("button", { name: "เล่นอีกครั้ง" }).click();
  await khamKlaiDeal(page, [...names].reverse());
  const again = await khamKlaiRoles(page);
  check(Object.values(again).filter((x) => x === "bad").length === 4, "play again keeps the chosen bad count (O11)");
  await page.context().close();
}

const scenarios = { home, caching, feedback, fullGame, tenPlayers, elimination, languageAndScale, disconnect, fourInARow, fourInARowDraw, localPlay, baiRiang, salabRang, khamKlai, khamKlaiRounds, khamKlaiTwenty, khamKlaiNoBlank, khamKlaiBadCount };
for (const [name, run] of Object.entries(scenarios)) {
  if (!only || only === name) await run();
}
await browser.close();

for (const error of errors.slice(0, 10)) console.error(`  ${error}`);
check(errors.length === 0, "no console errors");
console.log(`All UI checks passed. Screenshots: ${shots}`);
