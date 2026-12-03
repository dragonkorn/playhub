# Local play may hold hidden information as pass-and-play

ADR-0006 allowed local play only for games with no hidden information. คำใกล้ needs every player's secret word on one shared phone, so a local game may now hold secrets when its view shows one only to the current seat, after a handover screen that names who should hold the phone. The rest of ADR-0006 still holds: the browser runs the game's `logic`.

A curious player could read every secret from the saved state in browser storage. We accept that, because the players share one device face to face, and an online room would need a connection and a phone for each player, which is the friction this game exists to avoid.
