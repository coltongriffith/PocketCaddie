# ⛳ Pocket Caddie

Mini golf + roguelike cards + arcade physics. Three weird holes, two minutes, one more run.

A fully playable browser game built mobile-first — no frameworks, no build step, no server, no assets to download. Open it and play.

## Play it

```bash
# any static server works
npx serve .
# or
python3 -m http.server 8080
```

Then open `http://localhost:8080`. It also works opened directly as a file (`index.html`), and it's installable as a PWA-style fullscreen app on a phone (portrait, touch-first).

## How it plays

- **One control.** Touch anywhere, pull back, aim, release. Longer pull = more power.
- **Caddie cards.** Before *every* shot you pick one of three cards that bend the physics of that single shot:
  - 🌀 **Backspin** — ball brakes hard once it slows
  - 🥊 **Punch Shot** — completely ignores wind (only dealt on windy holes)
  - 🍀 **Lucky Bounce** — first bounce is boosted and steers toward the cup
  - 🧲 **Magnet Pin** — the cup pulls the ball when it gets close
  - ↩️ **Mulligan** — no effect now, but you can undo the shot afterward
  - 💥 **Power Drive** — +45% power, slightly wild aim
  - 🏖️ **Sand Cutter** — bunkers don't slow you (only dealt when there's sand)
  - 🧭 **Wind Read** — live true-trajectory preview while aiming
- **3-hole runs.** Procedurally generated from six hole archetypes (fairway, dogleg, water carry, pinball alley, ice rink, slalom squeeze), with difficulty ramping inside the run.
- **Tour Mode.** Match play with coins at stake against three AI caddies — 🐢 Putt-Putt Pete, 🤖 Birdie Bot, 🦅 Ace Iverson — across three tours (Willow Meadow Open → Dune Drift Classic → Caldera Championship). Pay the entry stake, win the pot, take 3 rounds to claim the trophy and unlock the next tour. Tour courses are *fixed* (seeded), so they're learnable. Bots plan by simulating candidate shots with the real physics engine and execute with skill-based noise; their turn plays out as an animated ghost ball.
- **Progression.** Four interlocking ladders, so there is always a number to push:
  - **Skills** — five trainable stats (💪 Power, 🎯 Accuracy, 🌀 Spin, 🛟 Recovery, 🤏 Touch), all mapped to real physics multipliers.
  - **Clubs** — rarity-tiered equipment upgradeable Lv1–5 (Starter Sticks → Fairway Forged / Aero Carbon → Tour Blades).
  - **Caddie cards** — every card upgrades Lv1–5 with scaling physics: Magnet's pull radius grows, Power Drive's wobble shrinks, Sand Cutter Lv3+ ignores ice too, Wind Read previews longer.
  - **Player level** — XP from every run; level-ups pay coins and raise the card-upgrade cap (card Lv5 needs player Lv8).
- **Weekly League.** A 20-player division with promotion/relegation across six tiers (🥉→👑 Legend). Every run earns league points; offline rivals accrue points deterministically through the week (seeded per week+tier), so the standings move between sessions. Top 5 promote with coin rewards, bottom 5 relegate, division champion gets a bonus. Online later = swap the simulated division for a server one; the screen and scoring are identical.
- **Hazards.** Sand, water/lava (+1 penalty), ice, slopes, bumpers, *moving* bumpers, and per-hole wind that pushes every rolling ball.
- **Economy.** Coins for finishing holes, big bonuses for birdies/eagles/aces and under-par runs. Spend them in the Pro Shop on:
  - **Balls** with real physics differences (bouncier, wind-resistant, lower friction, bigger cup sweet-spot)
  - **Trails** (cosmetic: flame, rainbow, bubbles)
  - **Courses** — 5 themes that change palette, hazard mix, and physics (Lunar Links has low traction and brutal solar wind)
- **Daily Challenge.** Seeded from the calendar date, so everyone on Earth gets the same 3 holes. Tracks your best score per day and your completion streak. Wordle, but golf.
- **Retention hooks.** Per-course personal bests ("Course best: -2 — tied it!"), hot-streak coin multipliers for consecutive under-par runs, splash-free bonuses, near-miss feedback ("Lipped out!"), screen shake, and haptics on mobile.

- **Monetization-ready.** An ad abstraction layer (`js/ads.js`) with four designed rewarded placements — double coins at results, reroll dealt cards, undo a shot, free tour entry when broke — plus capped interstitials (every 3rd run). In dev it shows a simulated ad; on a CrazyGames domain (or with `?cgsdk=1`) it auto-loads their SDK and serves real ads. Adding Poki/AdMob is one more adapter, zero game-code changes.
- **FTUE.** First-ever run starts on a hand-authored tutorial hole with step hints (pick a card → pull back and release). Portal players bounce in seconds; this is the polish bar submissions need.

Everything persists in `localStorage` — fully offline.

## Architecture

Plain ES5-compatible scripts under a single `PC` namespace, loaded in order — runs from `file://` with zero tooling:

| File | Role |
|---|---|
| `js/rng.js` | Seeded RNG (mulberry32) — powers deterministic dailies |
| `js/audio.js` | WebAudio synth SFX (no audio files) |
| `js/storage.js` | Save data + ball/trail catalogs |
| `js/ads.js` | Ad abstraction: stub adapter (dev) + CrazyGames SDK adapter |
| `js/cards.js` | Caddie card definitions & dealing |
| `js/progress.js` | Skills, clubs, tours, XP/levels, card upgrades; computes physics multipliers from the loadout |
| `js/league.js` | Weekly league: simulated divisions, promotion/relegation, league points |
| `js/themes.js` | 5 course themes: palette, hazard weights, physics flavor |
| `js/holes.js` | Procedural hole generator (6 templates + sanitizer) |
| `js/physics.js` | Ball sim: friction surfaces, wind, slopes, collisions, cup, all card effects, shot simulator |
| `js/bot.js` | Versus AI: plans shots via physics simulation, executes with skill noise |
| `js/render.js` | Canvas renderer: course, hazards, particles, aim UI |
| `js/ui.js` | DOM screens: HUD, card picker, shop, scorecard |
| `js/main.js` | State machine, input, run/economy logic, game loop |

The world is a fixed 720×1080 logical space scaled to any screen, so the same hole plays identically on a phone and a desktop.

## Roadmap (online layer)

The offline game is structured so the online features bolt on cleanly:

- **Leaderboards** — daily runs are already deterministic per date; submitting `{date, score, strokes[]}` to any tiny backend is enough.
- **Ghost balls** — record `{t, x, y}` samples per shot during a run, replay a friend's ghost translucently. The Versus mode's ghost-ball turn (an opponent playing shots on the same hole after you) is exactly this structure — swap the bot's planner for a recorded shot list and it's online async play.
- **Async match play** — share a seed; both players play the same generated holes whenever they want. Match-play scoring, HUD, and results are already built for Versus.
- **Weekly tournaments** — a seed + a rules modifier (e.g. "all wind doubled", "magnet always on").

## Mobile

Designed portrait-first: big touch targets, safe-area insets, `touch-action: none`, pointer events, capped devicePixelRatio. Wrapping it with Capacitor or TWA is the path to app stores.
