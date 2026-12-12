# Orbital Tether — Zero-G Salvage

A 2D zero-gravity **physics tether action & extraction** web game built for CrazyGames
(Desktop Web & Mobile Web, 16:9). Grapple derelict cargo, sling it into turrets, haul it
back to the carrier's tractor beam, and push deeper for richer salvage before the fuel runs
out.

- **Stack:** TypeScript 5 + Vite 5 (`base: './'`), HTML5 Canvas 2D, Web Audio API (all SFX
  synthesised at runtime — no audio assets), CrazyGames HTML5 SDK v3.
- **Physics:** custom deterministic 60 Hz fixed-timestep rigid bodies + hooke's-law tether,
  no external physics library.
- **Bundle:** ~107 KiB raw / ~35 KiB zipped (initial download far under the 4 MB target).

![Orbital Tether — title](docs/title.png)

| Tether & tow | Deep-zone salvage |
| --- | --- |
| ![Tethering a crate](docs/tether.png) | ![Zone 3 debris field](docs/deep-zone.png) |

![Carrier dock](docs/dock.png)

> ⚠️ This repository contains the game source and build tooling only. It has **not** been
> uploaded or submitted to the CrazyGames portal.

## Play

```bash
npm install
npm run dev          # http://127.0.0.1:5173
npm run build        # type-check + production build into dist/
npm run preview      # serve dist/
npm run package      # dist/ -> release/orbital-tether-salvage-v1.1.0.zip (committed, ready to upload)
npm run store_assets # covers + preview videos -> store_assets/ (needs CHROME=<path to Chrome>)
```

Open the built game from a static file server (the SDK script and ES modules need HTTP).

## Controls

| Action | Desktop | Touch |
| --- | --- | --- |
| Thrust | `W A S D` / arrow keys | left floating joystick |
| Tether (fire / hold) | hold left mouse | hold **TETHER** (auto lock-on) |
| Throw (slingshot) | release left mouse | release **TETHER** |
| Boost | `Shift` / `Space` | **BOOST** |
| Cut all lines | `Q` / right click | **RELEASE ALL** |
| Dock | `E` (in the beam) | **DOCK** button |
| Pause | `P` / `Esc` | `❚❚` button |
| Mute | `M` / speaker button | speaker button |

The wire reels in while attached; keep thrusting sideways to build tangential speed and the
release turns the payload into a 1.25× projectile (≥ 260 px/s) that smashes turrets and
locked vaults.

## Game loop

1. **Launch** — one click from the title screen; 200 px ahead a golden crate waits with the
   `HOLD CLICK TO TETHER` → `DRAG TO CARRIER` guide.
2. **Salvage** — seven cargo types (Alloy Scrap, Cryo Canister, Armored Vault, Volatile Fuel
   Drum, Quantum Core, Fuel Cell Pod, Repair Nanites) plus Zone 4's Titan Reactor Core.
3. **Extract** — drag cargo into the carrier's green tractor beam to settle it for credits.
   Fuel burns, the hull takes turret/drone/mine/storm damage; fail with cargo on the line and
   the emergency-tow offer appears.
4. **Upgrade** — spend credits in the dock on six permanent upgrades (thrusters, winch,
   multi-tether 1→4 lines, fuel reserve, reinforced hull, salvage scanner).

Zones are seamless radial bands from the carrier: `Debris Ring 1×` (0–1,500 px),
`Scrapyard Defense 2×` (1,500–3,000), `Mag-Storm Belt 3.5×` (3,000–4,500),
`Singularity Wreck 5×` (4,500–6,000).

## Architecture

```text
src/
├── main.ts                     # SDK.init() -> SaveManager.load() -> Engine.start()
├── core/
│   ├── Engine.ts               # fixed 60 Hz loop, tether play, extraction, ads, lifecycle
│   ├── InputManager.ts         # keyboard + mouse aim + touch stick/buttons
│   ├── AudioManager.ts         # procedural SFX + compressor + convolution reverb bus
│   ├── Music.ts                # generative sequencer (pad/bass/arp/drums, intensity layers)
│   └── SaveManager.ts          # SDK.data wrapper + localStorage fallback
├── sdk/CrazyGamesAdapter.ts    # SDK v3 boundary (local / crazygames / disabled / AdBlock)
├── physics/
│   ├── PhysicsWorld.ts         # rigid integration, circle/OBB contacts, 256 px spatial hash
│   └── TetherConstraint.ts     # spring-damper rope, inverse-mass reaction, sling release
├── game/
│   ├── WorldGenerator.ts       # zone-weighted procedural slots + pooling/respawn
│   ├── Carrier.ts              # airlock, tractor beam, dock geometry
│   ├── Hazards.ts              # turrets, hunter/guardian drones, mines, EM storm, gravity well
│   └── data/                   # cargo, upgrades, zones, contracts, locales (en/ko)
└── ui/
    ├── Sprites.ts              # pre-rendered painted sprite atlas (ship, cargo, carrier, nebula)
    ├── WorldRenderer.ts        # parallax backdrop, additive lighting, particles, radar
    └── DockOverlay.ts          # HUD, title, dock, pause, ad modals, mobile controls
```

Physics constants: `FIXED_DT = 1/60`, `MAX_FRAME_DT = 0.05`, `GRID_CELL = 256`,
`SLING_THRESHOLD = 260 px/s`, `SLING_BOOST = 1.25`, 45 ms hitstop on heavy impacts.

## CrazyGames SDK v3 integration

- `index.html` loads `https://sdk.crazygames.com/crazygames-sdk-v3.js` before anything else.
- `loadingStart()` → `loadingStop()` around boot; `gameplayStart()` on launch;
  `gameplayStop()` on dock, pause, payout and emergency modals.
- `happytime()` on Titan Reactor Core recovery and on a new best payout.
- **Ads** (`CrazyGamesAdapter.requestAd`):
  - Midgame — on `LAUNCH SORTIE` after two docked sorties (the SDK paces it further).
  - Rewarded #1 `EMERGENCY TOW` — cargo ≥ 100 CR lost, once per sortie; alternatives
    `PAY FEE` (20 %, min 100 CR) and `ABANDON CARGO`.
  - Rewarded #2 `2× PAYOUT` — payout ≥ 300 CR; `CLAIM 1×` is always the same size/font.
  - Rewarded #3 `OVERDRIVE MAGNET` — dock screen only; alternative `BUY 150 CR`.
  - Ad request shows a blocking spinner; `adStarted` mutes audio and freezes physics;
    `adFinished` / `adError` restore both. No custom fullscreen or external links.
- **Cloud save:** `orbital_tether_save_v1` via `SDK.data.setItem/getItem`, with
  `localStorage` as the fallback (credits, upgrade levels, best payout, best zone, totals,
  mute, titan flag).
- **Locale:** English by default, Korean when `SDK.user.systemInfo.locale` starts with `ko`.
- **Fallback:** if the SDK is absent, refused to init, blocked by an ad blocker or returns an
  `adError`, the game keeps playing; rewarded buttons show `AD UNAVAILABLE` and the free
  alternatives stay active.

### QA switches (development only)

| Query | Effect |
| --- | --- |
| `?sdk=off` | never touch the network SDK (offline QA) |
| `?ads=disabled` / `?adblock=1` | behave like Basic Launch / AdBlock |
| `?ads=sim` | simulate a portal that serves ads (exercises rewarded/midgame paths) |
| `?lang=ko` | force the Korean locale |
| `?qa=1` | expose `window.__OT.qa` hooks used by the automated suite |

## Store assets (ready to submit)

Everything the CrazyGames submission form asks for is in [`store_assets/`](store_assets/):

| File | Use |
| --- | --- |
| `cover_landscape_1920x1080.png`, `cover_portrait_800x1200.png`, `cover_square_800x800.png` | The three required covers |
| `preview_landscape_1920x1080.mp4`, `preview_portrait_1080x1620.mp4` | Preview videos (~18 s, H.264, no audio) |
| `listing.md` | Title, descriptions, controls, tags, category and the submission settings to pick |

The upload file is `release/orbital-tether-salvage-v1.1.0.zip`. Covers and videos are generated
from the production build by `scripts/make_store_assets.mjs` (real gameplay with real mouse and
keyboard input; the `?qa=1` hooks only move between zones, top up fuel and hide world labels).

![Landscape cover](store_assets/cover_landscape_1920x1080.png)

## Verification

`tests/e2e.py` (Python + Playwright, runs against `dist/`) checks:

- one-click launch, tether capture, tow, settle, sling release, dock, upgrades, payout and
  emergency modals at **821×462, 907×510, 1920×1080, 800×450** and a touch layout at 800×450;
- HUD elements inside the viewport, pairwise non-overlapping, legible font sizes, dock panel
  scrollable rather than clipped;
- AdBlock/Basic-Launch fallback, simulated rewarded + midgame ads, 2× payout accounting;
- a mocked CrazyGames SDK recording `loadingStart/Stop`, `gameplayStart/Stop`, `happytime`,
  `requestAd('midgame'|'rewarded')` and `data:orbital_tether_save_v1`;
- zero console errors.

```bash
npm run build
python3 tests/e2e.py          # needs: pip install playwright, then playwright install chromium
python3 tests/e2e_extra.py    #   or CHROME=<path to an installed Chrome>
```

`tests/e2e_extra.py` adds 26 edge-case checks: sortie contracts, a long-flight soak (no body or
particle leaks), resize spam, corrupted / tampered save data, touch input and input spam.

Supporting probes: `tests/smoke.py` (boot + screenshots), `tests/flow.py` (tether/tow/sling),
`tests/deep_zone.py` (zones 2-4 hazards), `tests/fps.py` (active-body count and frame rate at
1920×1080), `tests/persist.py` (save round-trip and pause), `tests/subpath.py` (served from a
nested folder, as the portal does) and `tests/shots.py` (docs screenshots).

## Notes

- No third-party art or audio is bundled; every sprite, the music and all SFX are generated at
  runtime, which keeps the package tiny and licensing clean. The only bundled asset is the
  **Oxanium** font (`src/assets/oxanium.woff2`, SIL Open Font License 1.1, by Severin Meyer).

## v1.1 art & polish pass

- Painted sprite atlas baked at start-up (2× supersampled): shaded tug with grapple claws,
  12 rock variants, wreck hulls, per-cargo sprites (crates, cryo capsule, vault, drum,
  quantum core, fuel cell, nanites, Titan reactor), turrets, drones, mines, the carrier.
- Parallax backdrop: tileable fBm nebula, two star layers, a ringed gas giant, zone tinting,
  animated zone boundaries with buoys, accretion-disk gravity well, vignette.
- Additive lighting: engine plumes, tether energy pulses, explosions (flash, fireball,
  smoke, debris, sparks), tractor-beam rings, screen flash and low-hull warning frame.
- UI skin: Oxanium font, chamfered steel panels, hazard trims, SVG icons, zone banners.
- Audio: generative music (calm on dock, full groove in flight, filter opens with danger),
  reverb bus, new grapple / sling / launch / pickup / purchase / zone stinger SFX.
- Gameplay: two **sortie contracts** per launch (deliver, sling, combo, turret, vault,
  drone, zone, payout) with bonus credits, scaled to the furthest zone reached.
- Touch layout now follows `SDK.user.systemInfo.device.type` (fallback: primary coarse
  pointer, or a real touch), so touchscreen laptops keep the desktop layout.
- Destruction is machinery-only (turrets, drones, crates), in line with PEGI 12.
- Never committed: `node_modules/`, `dist/`, test artifacts (see `.gitignore`). The release zip in `release/` is committed so the upload file is versioned with the source.

### 한국어 요약

무중력 우주 폐기장에서 자석 와이어로 잔해를 낚아채 모선까지 끌고 와 정산하고, 더 깊은
구역(최대 5배 가치)에 도전하는 2D 물리 익스트랙션 액션입니다. 커스텀 60Hz 강체·스프링
물리, 화물 7종 + 타이탄 리액터 코어, 구역 4단계, 도크 영구 업그레이드 6종, 크레이지게임즈
SDK v3(광고 4종·클라우드 세이브·라이프사이클)를 포함합니다. 크레이지게임즈 포털에는
업로드하지 않았습니다.
