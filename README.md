# lantern-coast-courier

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/taichiino2012-prog/lantern-coast-courier/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/taichiino2012-prog/lantern-coast-courier/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**Lantern Coast Courier** — a little flight game about the evening shift on a
lantern-lit island coast. You fly a cream-and-coral courier plane (chase view
or a lit cockpit, press C) over a heightfield island with a harbour town,
lighthouse, wind turbines, boats, gulls and a proper marked runway with
approach lights and PAPI boxes, and work three jobs before dark:

1. **Lantern Rings** — thread five glowing rings in an S over the coast.
2. **Parcel Drop** — slow down over the beacon meadow and drop the parcel
   (SPACE) into the target; it falls under a parachute and drifts with the
   harbour breeze.
3. **Home Before Dark** — line up with the strip, flare gently and land.

Fuel and hull carry across the whole shift, so the throttle/turn trade-off is
real: steep banks bleed speed, slow flight stalls, and the sky, lanterns and
runway lights all deepen toward dusk as the clock runs. The HUD shows a
compass tape, speed and altitude tapes, AGL, vertical speed, fuel/hull/
throttle bars, a coast minimap and an objective arrow; the cockpit has an
artificial horizon and lit gauges. Sound is synthesised with WebAudio — a
puttering engine, wind, and chimes — and the whole game is static files with
no network requests and no build step.

Controls: ↑↓ / W S pitch, ←→ / A D bank, Shift / Ctrl throttle, SPACE drop,
C camera, P pause, M mute, H help. Mouse-drag steering works too.

## Run it

```sh
node serve.ts
# then open http://localhost:8080 in a desktop browser
```

To hand the entry in (copies `game/` and `screenshots/` out and writes
`dossier.json`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
