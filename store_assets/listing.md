# CrazyGames listing — Orbital Tether: Zero-G Salvage

## Title
Orbital Tether: Zero-G Salvage

## Short description (≤ 160 chars)
Grapple space junk with a magnetic tether, tow it home or slingshot it into turrets, and dive into deeper zones for richer salvage before your fuel runs out.

## Description
Space is full of treasure, if you can drag it home.

In **Orbital Tether**, you pilot a salvage tug with a magnetic grappling tether. Hold to latch onto derelict cargo, haul it back into your carrier's tractor beam, and cash it in for credits. Real physics drive every move: cargo has mass, the tether stretches and swings, and building sideways speed lets you **slingshot** a payload into enemy turrets or crack open locked vaults.

- **Physics tether action:** grapple, reel in, tow and throw. Heavy cargo swings and drifts in zero gravity.
- **Slingshot combat:** whip cargo at 260+ px/s to smash turrets, drones and armored vaults.
- **Four zones, rising rewards:** Debris Ring (1×), Scrapyard Defense (2×) with turrets, Mag-Storm Belt (3.5×) with hunter drones and storms, and the Singularity Wreck (5×) around a black hole.
- **Eight kinds of salvage:** alloy scrap, cryo canisters, armored vaults, volatile fuel drums, quantum cores, fuel cells, repair nanites and the legendary Titan Reactor Core.
- **Sortie contracts:** two bonus objectives every launch (deliver, sling, combo, destroy turrets, crack vaults, reach a zone and more).
- **Upgrade your tug:** thrusters, winch, multi-tether (up to 4 lines), fuel reserve, hull and salvage scanner.
- **Push your luck:** fuel burns and hazards hurt. Go deeper for bigger payouts, but make it back to the carrier.

## Controls
**Keyboard and mouse**
- Thrust: W A S D or arrow keys
- Tether: hold left mouse button on cargo (aim with the mouse)
- Slingshot: release the mouse button while swinging
- Boost: Shift or Space
- Cut all lines: Q or right click
- Dock: E (inside the carrier's beam)
- Pause: P or Esc · Mute: M

**Touch**
- Thrust: floating joystick on the left
- Tether: hold the TETHER button (auto lock-on), release to throw
- BOOST, RELEASE ALL, DOCK and pause buttons on screen

## Tags (suggested)
Physics, Space, Action, Arcade, Upgrade, Grappling Hook, Casual, Singleplayer, Mobile, Sci-Fi

## Category
Action (secondary: Arcade)

## Orientation / devices
Desktop and mobile. 16:9 landscape layout that adapts to the screen; the touch layout follows the CrazyGames device type.

## Submission settings to choose
- Progress save: **Yes, using the Data module from the CrazyGames SDK** (enable the Data module in the developer portal). One JSON save under the key `orbital_tether_save_v1` via `SDK.data` (localStorage fallback outside the portal): credits, upgrade levels, best payout, best zone, totals, mute and the Titan flag. Corrupted or tampered saves are sanitized on load.
- Uses the CrazyGames SDK v3 (HTML5): yes (`loadingStart/Stop`, `gameplayStart/Stop`, `happytime`, `requestAd`, `data`, `systemInfo.locale` and device type).
- Ads: midgame (on LAUNCH SORTIE after two docked sorties) and rewarded (Emergency Tow when cargo is lost, 2× Payout, Overdrive Magnet on the dock screen). Every rewarded offer has a same-size non-ad option (PAY FEE / ABANDON, CLAIM 1×, BUY 150 CR).
- In-game purchases: none.
- Multiplayer / chat: none.
- Languages: English (default), Korean (auto-selected from the CrazyGames locale).

## Cover files (in this folder)
| File | Size | Use |
|---|---|---|
| cover_landscape_1920x1080.png | 1920×1080 (16:9) | Landscape cover (required) |
| cover_portrait_800x1200.png | 800×1200 (2:3) | Portrait cover (required) |
| cover_square_800x800.png | 800×800 (1:1) | Square cover (required) |

The covers show the title over a real in-flight moment drawn by the game's own renderer: the tug towing a Quantum Core on its tether through a field of salvage, with world labels hidden. No "Play" text, borders, store icons or logos.

## Preview videos (in this folder)
| File | Size | Content |
|---|---|---|
| preview_landscape_1920x1080.mp4 | 1920×1080, 17.6 s, 30 fps, H.264, no audio, 15.4 MB | Cover → "Grapple space salvage" (first crate tethered and hauled into the carrier beam, +credits) → "Tow it · slingshot it" (Zone 2 cargo field) → "Dodge turrets & hunter drones" (next to a Zone 2 laser turret) → "Dive deeper for richer loot" (black-hole Zone 4) → cover |
| preview_portrait_1080x1620.mp4 | 1080×1620 (2:3), 17.4 s, 30 fps, H.264, no audio, 7.0 MB | Same scenes in a portrait card: title on top, the gameplay view in the middle, a caption per scene below |

All footage is real gameplay from the production build in real time, played with real mouse and keyboard input (QA hooks only move between zones and top up fuel). Regenerate with `npm run build && npm run store_assets`.

## Upload file
`release/orbital-tether-salvage-v1.1.0.zip` (66.5 KB, `index.html` at the zip root, relative asset paths). Build it again with `npm run build && npm run package`.
