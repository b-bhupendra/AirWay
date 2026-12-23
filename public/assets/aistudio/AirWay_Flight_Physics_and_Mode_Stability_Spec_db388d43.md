# AirWay — Flight Physics & Mode Stability Specification

**Version:** 3.0 (addendum to v2.0)
**Date:** 15 December 2026
**Status:** Proposed. Nothing here is implemented or playtested.
**Scope:** why the aircraft feels weightless, how to give it a real flight model, which physics engine to use and which not to, mode-by-mode fixes, and the eight root causes of the freeze/stuck bug.

---

## 0. Summary

Two separate problems are being reported, and they have different causes.

**"The jet doesn't feel real."** The aircraft is not simulated. Its position is smoothed toward an input target with an exponential filter, its forward motion comes from the world scrolling at a constant rate, its altitude is a four-unit band computed from throttle, and its pitch and bank are decoration derived from velocity. There are no forces, no mass, no inertia, no gravity acting on the aircraft, no angle of attack, no lift, no drag, no stall, and no vertical space to fly in. Nothing in the model can be tuned into realism because there is no model — there is a rail with a camera on it.

**"In some mode it gets stuck."** The render loop schedules its next frame at the *end* of the frame, with no error handling. Any exception thrown anywhere in the update path permanently kills the chain: the screen freezes on the last frame, the game reports nothing, and only a page reload recovers. There is a second, more specific freeze: the sector gate sets the world scroll to zero and the aircraft is leashed to the frozen camera, so if the primary objective cannot be reached from where the gate catches you, the run is dead with no timeout and no escape.

**The plan.** Write a real 6-DOF flight model — but **not** by putting the aircraft into a rigid-body solver. Aircraft aero forces are stiff, and general solvers integrate external forces explicitly, which diverges; a solver also fights you on the "graceful redirection" you want near canyon walls. Instead: a custom force model on a kinematic body, integrated at the fixed 1/60 step you already have, plus **Rapier** as a query-only layer for terrain collision, wall proximity, line-of-sight and debris. That is the recommendation of every credible source on arcade flight, and it is the cheapest path from what you have to something that feels like a jet.

---

## 1. Diagnosis: why the jet has no physics

The evidence below is read directly from the current `Warthog3DEngine`.

### 1.1 The seven mechanisms

| # | What the code does | Why the aircraft feels weightless |
|---|---|---|
| 1 | Lateral and longitudinal position are set by `THREE.MathUtils.damp(current, target, λ, dt)` with λ = 20 (X) and 18 (Z), where the target is the input direction times a max speed | This is a first-order lag, not motion. Acceleration is infinite at the instant of input and decays exponentially. There is no mass, so there is no inertia: release the key and the aircraft stops in about 150 ms. A jet should take seconds to change its flight path |
| 2 | Forward motion is `p.z -= scrollDz`, where `scrollDz = SCROLL_SPEED_3D × speedMultiplier × dt` and `SCROLL_SPEED_3D = 6.8` | The aircraft is not thrusting. The world slides past it. Forward speed is a global constant, not a property of the aircraft, so no amount of throttle changes how fast you actually travel — only how fast the scenery moves |
| 3 | `p.z` is then clamped to `[cameraZ − 3.5, cameraZ + 16.5]` | A 20-unit leash. The aircraft can never gain or lose ground against the camera. This is the single strongest "on a rail" cue a player can feel |
| 4 | Altitude is `p.y = damp(p.y, clamp(AIRCRAFT_BASE_ALTITUDE − (speedMultiplier − 1) × 4.8, 9.2, 13.4), 7, dt)` | Altitude is a function of throttle with a **4.2-unit** total range, in a canyon 172 units wide. There is no dive, no climb, no sink rate, no ground. Vertical space does not exist, so vertical skill does not exist |
| 5 | `pitchAngle` is derived from `(1 − speedMultiplier) × 0.42 + p.vz × 0.005`, clamped to ±0.18 rad. `bankAngle` is derived from `p.vx / 35` | Pitch and bank are *consequences of sliding*, not causes of turning. Real flight is the reverse: bank creates a horizontal lift component, which turns the aircraft. The current model can never produce a coordinated turn, so the aircraft never feels like a wing |
| 6 | The only genuine impulse in the whole flight path is `p.vx += evadeRollDir × 14` in the barrel roll | One real physics event in an entire flight model. That is why the barrel roll is the only manoeuvre that feels good |
| 7 | `speedMultiplier` is damped at 6.5/s toward the throttle target | Throttle response is instant. A turbofan spools over 2–4 seconds; that lag is most of what "a jet is heavy" means |

### 1.2 The scale problem underneath

The aircraft model is 7.6 units wide; an A-10's wingspan is 17.5 m, so **1 unit ≈ 2.3 m**. At that scale the current cruise speed of 6.8 units/s is **15.6 m/s — about 56 km/h**. The player is flying a gun platform at bicycle speed through a 143 m wide canyon. No amount of force modelling will feel like a jet until the world moves faster, so §3.1 fixes the scale and §3.10 keeps the run length intact while tripling the speed.

### 1.3 What the current model gets right, and must not be lost

- The `damp` helper is frame-rate independent, which is the right instinct even though the wrong tool.
- `FixedClock` already exists and is already wired to a 5-step catch-up cap — the correct substrate for a real integrator.
- A spatial hash (`soldierHash`, `tankHash`, `bunkerHash`, `depotHash`) is already in place, which is exactly what ground and wall queries need.
- Barrel roll, precision focus and the CCIP bomb arc already have their own timing constants, so they can be re-expressed in force terms without redesign.

---

## 2. The physics decision

### 2.1 The options, measured

| Engine | Language | Maintenance | Measured cost | Verdict |
|---|---|---|---|---|
| **Rapier** | Rust → WASM | Actively maintained, best documentation in the ecosystem | **0.38 ms/step at 30 dynamic bodies; 2.76 ms/step at 300** on a trimesh terrain, with no tunnelling up to 1208 m/s even with CCD off | **Adopt** — as a query and collision layer |
| **Jolt** | C++ → WASM | Actively maintained; ships in Horizon Forbidden West, Death Stranding 2, and Godot | 20 fps vs Rapier's 30 fps on a Pixel 4a in the three.js instancing demos, though partly because Jolt was configured to take 2 substeps where Rapier took 1 | Viable alternative; heavier integration, no reason to prefer it here |
| **cannon-es** | Pure JS | No longer maintained | 76.9 ms/step on a trimesh (197× slower than Rapier), 3.2 ms on a heightfield (8.3×) | Reject — cannot afford it and cannot rely on it |
| **Ammo.js** | C++ → WASM | Effectively unmaintained | 7 fps on the same Pixel 4a test | Reject |

The performance gap is not marginal. At 300 bodies Rapier is two orders of magnitude faster than cannon-es on the same terrain, and its speculative contacts prevent tunnelling without CCD — which matters for bombs and wreckage at 26 units/s.

### 2.2 The ruling

**The aircraft is a kinematic body with a custom force model. Rapier is used only for queries and for non-aircraft dynamics.**

Split the responsibilities exactly like this:

| Concern | Owner |
|---|---|
| Aircraft position, velocity, attitude, forces | **Custom `FlightModel`** — plain arithmetic on the fixed 1/60 step |
| Terrain height under the aircraft, wall proximity, ground clearance | **Rapier raycasts** against a heightfield collider |
| Bomb, debris and wreck rigid bodies | **Rapier dynamic bodies** with CCD |
| Projectile hit detection | Existing spatial hash, unchanged |
| Line-of-sight for enemy targeting | **Rapier raycast** |

### 2.3 Why the aircraft must not go into the solver

Four reasons, in order of importance.

1. **Aero force fields are stiff, and solvers integrate external forces explicitly.** The PhysX engineering position is explicit: the semi-implicit integrator applies to constraint forces only; external forces are integrated with plain explicit Euler, so a stiff force field "diverges after a few hundred timesteps", and this is expected behaviour rather than a bug. A lift curve that collapses at the stall angle is exactly such a field.
2. **Arcade handling is hand-tuned response, not emergent behaviour.** The credible guidance for arcade flight is to "fake as much as possible" with simple formulas and tuned parameters, because per-surface airflow is intractable and the tuned model is both faster and easier to reason about.
3. **A solver fights deliberate cheat.** You want the aircraft to be gently pushed away from canyon walls rather than bounced by them. With a dynamic body, contact response is the solver's; with a kinematic body it is yours. The consistent report from developers who have tried both is that scripted motion gives "precise and controlled movement", while rigid-body contact "totally messed up" the rotation on impact.
4. **Determinism and replay.** A custom integrator on a fixed step is reproducible to the bit, which is what the golden-run and ghost-replay tests in the v2 spec need. A WASM solver is deterministic per build but much harder to reason about across versions.

### 2.4 What Rapier buys you, concretely

- One `heightfield` collider for the canyon floor, sampled from the same noise the terrain mesh uses, so the aircraft can never fly through a hill.
- `castRay` from the aircraft down and forward: ground clearance, wall clearance, and the CCIP bomb impact point, all in one call per frame instead of a hand-rolled march.
- `castShape` for a swept sphere along the flight path at high speed — this is what stops the 26 units/s boost from tunnelling through a ridge.
- Dynamic bodies for bombs, wreckage and props, so a bunker collapse scatters instead of playing a canned animation.

### 2.5 Integration rules — non-negotiable

1. **One fixed step: 1/60 s.** Never step physics with the raw frame delta. A browser hiccup that hands you a 1-second delta will explode any simulation; clamp the delta to 1/60 before it reaches the integrator.
2. **Order per step:** read input → update control surface rates → integrate attitude → compute forces → integrate velocity → integrate position → resolve ground/wall queries → emit events.
3. **Semi-implicit Euler**, not explicit: update velocity from forces first, then position from the new velocity. It is stable at 1/60 for these force magnitudes and costs nothing extra.
4. **Units:** 1 world unit = 2.3 m; mass normalised to 1.0 so every force is expressed directly as an acceleration in units/s². This avoids an entire class of scale bugs and keeps the numbers in the tuning table readable.
5. **No `Math.random()` in the flight path.** Turbulence comes from a seeded noise function so a recorded run replays identically.
6. **Rapier initialises once**, asynchronously, behind the existing loading state; the engine must not start a run before the WASM module resolves. If it fails, fall back to the heightfield sampled from the terrain mesh directly (the raycast path is optional, the ground clamp is not).

---

## 3. The flight model — full specification

### 3.1 Scale and speed

| Parameter | Current | New | Why |
|---|---|---|---|
| Unit scale | undefined | 1 unit = 2.3 m | Derived from the 7.6-unit model against a 17.5 m wingspan; makes every other number meaningful |
| Cruise airspeed | 6.8 u/s (56 km/h) | **17 u/s (141 km/h)** | 2.5× faster; the scenery now moves like flight |
| Boost | 6.8 × 1.38 | **26 u/s** | A committed speed increase with a real energy cost |
| Airbrake | 6.8 × 0.70 | **11 u/s** | Slow enough to line up a bunker, not so slow the world stops |
| Sector length | 64 u | **160 u** = one chunk | Keeps a sector at 9.4 s at cruise, so an 8-sector sortie is still 75 s |
| Playable half width | 31 u | **31 u** (unchanged) | The corridor already works; do not touch it while changing speed |
| Vertical band | 9.2 – 13.4 u | **10 – 45 u** | The single biggest change. 35 units of vertical space (80 m) means dive, climb and canyon-floor attack become real decisions |
| HUD airspeed display | raw units | **× 2 display factor, shown in knots** | The physics is honest; the HUD number is fiction. State this in the Armory screen rather than pretending |

### 3.2 State

The flight model owns exactly these, as plain numbers, not Three.js objects:

position (3), velocity (3), attitude as a quaternion, angular velocity (3), throttle (0–1), engine spool (0–1), angle of attack, sideslip, load factor in g, stall flag, ground-contact flag, airspeed, vertical speed.

### 3.3 Forces — the complete set

All values are accelerations in units/s², since mass is 1.0.

| Force | Formula in words | Constant |
|---|---|---|
| Thrust | engine spool × max thrust, along the nose | max **14** u/s² |
| Spool | throttle changes the *target* spool; the actual spool slews at 0.4/s (2.5 s idle→full) | 0.4 /s |
| Drag | k_d × v², opposing velocity | k_d = **0.021** |
| Induced drag | k_i × (lift/g)², opposing velocity; grows sharply in hard turns | k_i = **0.004** |
| Lift | k_L × v² × CL(α), perpendicular to velocity in the aircraft's vertical plane | k_L = **0.13** |
| Gravity | constant, world down | **9.81** u/s² |
| Ground effect | below 6 units of clearance, lift +12%, tapering to 0 at 6 | +12% |
| Turbulence | seeded Perlin acceleration, 0.15 base, 0.5 in canyon turns, 1.2 in storm sectors | 0.15 / 0.5 / 1.2 |
| Airbrake | −9 u/s² opposing velocity when deployed | 9 |

**Calibration check (do this in a test):** at cruise 17 u/s with α = 3°, lift = 0.13 × 289 × 0.262 = **9.84** u/s² against gravity 9.81 — level flight, as intended. At full thrust 14 u/s², terminal speed solves 0.021 v² = 14 → v = **25.8**, matching the 26 u/s boost target. These two identities must hold, or the constants are wrong.

### 3.4 Lift curve, stall, and the limiters

| α (angle of attack) | CL | Behaviour |
|---|---|---|
| 0° | 0 | no lift; the aircraft falls |
| 3° | 0.26 | level flight at cruise |
| 15° | 1.31 | CL max — the most lift the wing can make |
| 15° → 20° | falls to 0.79 | the wing is losing it |
| > 20° | 0.45 flat | **stalled**: lift collapses, the nose drops, control authority halves |

- **Stall speed: 8.7 u/s.** Below it, even CL max cannot hold 1 g. The stall must be *audible and visible*: buffet shake, a stall horn, and the AoA readout turning red.
- **Recovery rule:** below stall speed with α over 20°, apply a nose-down moment proportional to the deficit, and restore full control at 11 u/s. A stall you cannot recover from is a bug, not a mechanic.
- **AoA limiter at 25°** — hard clamp, so the aircraft cannot be held in a permanent stall by a player leaning on the stick.
- **G limiter: +9 g / −3 g, slewed at 14 g/s.** Full aft stick asks for 9 g and gets it over 0.64 s, not instantly. This is what makes a hard pull feel heavy, and it is the standard fly-by-wire behaviour.
- **Corner speed ~17 u/s** — below it, turn rate is limited by control authority; above it, by the G limiter. Cruise speed and corner speed being the same number is deliberate: it means the aircraft turns best exactly where the player naturally flies.

### 3.5 Controls

**The stick is a rate, not an attitude.** Holding back stick keeps pitching until the clamp; it does not snap to a pitch angle. This is the single most common flight-model mistake and the reason many web flight games feel like a mouse-look camera.

| Input | Rate at 17 u/s | Scaling | Response time constant |
|---|---|---|---|
| Pitch | 1.6 rad/s | × (v/17), clamped 0.45–1.35 | 0.25 s |
| Roll | 3.4 rad/s | × (v/17), clamped 0.5–1.3 | 0.18 s |
| Yaw (rudder) | 0.32 rad/s | × (v/17), clamped 0.4–1.2 | 0.40 s |
| Weathervane | velocity aligns toward the nose | — | 0.35 s |

Control authority must scale with airspeed — that is the physical fact that makes a fast jet feel crisp and a slow one feel mushy, and it is what makes the stall legible.

**Mapping on keyboard:** A/D = roll (not strafe), W/S = pitch, Q/E = rudder, Shift = precision focus (reduces control rates 40%, does not slow the aircraft), Space = fire, F = bomb, C = barrel roll, E/Q throttle becomes **R/F** (freeing Q/E for rudder).

**This is a breaking change to muscle memory and it must be made once, not twice.** Ship it behind a one-time "flight controls updated" card on first launch after the change, with a 30-second tutorial that teaches bank-to-turn.

### 3.6 What the HUD gains

Because these values are now real, they earn their place on the diagnostic tier:

| Readout | Source | Why it matters |
|---|---|---|
| Airspeed (kt, fictional) | velocity magnitude | Stall warning, turn performance |
| AoA (°) | velocity vs nose | The stall warning that teaches |
| G | lift / gravity | The limiter made visible |
| Vertical speed | velocity.y | Dive and climb |
| Altitude (ft, fictional) | position.y | Canyon floor attack |
| Energy (kt + ft) | combined | The one number that summarises a dogfight |

The combo multiplier stays the largest element on screen. Physics telemetry is the *second* tier: visible when the player asks, never competing with the objective.

### 3.7 Assists — three presets, one codebase

| Preset | What changes | Who it is for |
|---|---|---|
| **Arcade** (default) | Auto-trim holds altitude when no pitch input (0.4 s authority); wings auto-level at 1.2 rad/s when roll input is released; stall onset delayed to 7.5 u/s; no spin | First 30 minutes, and mobile |
| **Standard** | Auto-trim only; no auto-level; full stall model | The default after sortie 5 |
| **Sim** | No assists; AoA limiter at 25°; turbulence at full strength; crosswind in storm sectors | Records and challenges |

The preset is a setting, it is visible on the HUD, and it is **recorded in the run record** so a leaderboard entry can state which assist level produced it. Assisted runs post to a separate board — the same fairness rule the v2 spec applies to upgrades.

### 3.8 Camera and feel

Physics alone does not sell weight; the camera and the feedback do. Five changes, all cheap:

1. **Chase camera with lag, not lock.** The camera follows a target position 0.12 s behind the aircraft and rolls to 35% of the aircraft's bank. Locked cameras make flight look like a slideshow.
2. **FOV from speed.** 62° at stall, 78° at boost, damped over 0.3 s. This is the strongest single speed cue available and it costs one line.
3. **Camera shake scaled by G and by buffet.** 0.02 units at 1 g, 0.18 at 9 g, plus continuous low-amplitude shake inside 3° of the stall.
4. **Control-surface animation.** Ailerons, elevator and rudder deflect with the actual rates. The player reads their own input on the airframe, which is half of why flight sims feel real.
5. **Audio tied to state, not to input.** Engine pitch follows spool and airspeed; wind noise follows v²; a distinct whoosh on stall onset; a low rumble inside the canyon. The current audio is event-driven only.

### 3.9 Per-mode presets

| Mode | Cruise | Boost | Vertical band | G limit | Notes |
|---|---|---|---|---|---|
| **Sortie** | 17 | 26 | 10–45 | +9 / −3 | Full model, Arcade assist by default |
| **Endless** | 17 → 21 by sector 12 | 26 → 32 | 10–50 | +9 / −3 | Speed rises with sector; the escalation is now physical, not just denser |
| **Canyon Strike** | 22 | 34 | 12–55 | +11 / −4 | Tighter, faster dogfighter; stall at 6 u/s; roll 4.2 rad/s; no auto-trim |
| **Training** | 17 | 26 | 10–45 | +9 / −3 | Same as sortie, no damage, no timer |

### 3.10 How a forward-scrolling strafer gets real forward dynamics

The current architecture is a world that scrolls past a leashed aircraft. That architecture is fine — it is how most rail shooters work — but it must be **driven by the aircraft's airspeed** rather than by a constant:

1. The flight model produces a true airspeed from thrust, drag and gravity.
2. The world scroll rate equals that airspeed. Forward motion is now physical: diving accelerates you, climbing slows you, and the airbrake visibly slows the world.
3. The camera follows at a fixed offset behind the aircraft, and the aircraft's *leash* is removed — instead the aircraft is clamped to a generous box (camera ± 40 units in Z) so it can visibly gain and lose ground against the camera during acceleration and braking.
4. **The gate no longer freezes the scroll.** It clamps the *camera* at the gate plane and lets the aircraft keep flying inside the sector, so a gate hold is a dogfight in a box rather than a frozen picture (§5, cause S2).

This preserves every existing system — the chunk recycler, the sector gate, the finish line, the encounter director — while making the aircraft's motion the cause of the world's motion rather than a decoration on top of it.

---

## 4. Mode-by-mode improvements

Each item is one change, one owner, and one acceptance test.

### 4.1 Sortie

1. **Adopt the flight model of §3** — forces, spool, stall, vertical band. *Test:* from a standing start at cruise, a full dive from 45 to 12 units gains 4 u/s of airspeed; a full climb from 17 to 40 loses 5 u/s.
2. **Sector length 160 units** (one chunk), so 8 sectors at 17 u/s is 75 s. *Test:* an idle-cruise sortie completes in 72–78 s.
3. **Gate becomes a dogfight box, not a freeze.** The camera clamps at the gate; the aircraft flies within ±40 units of it; the primary objective is guaranteed reachable (see §5 S2). *Test:* every sector's primary objective is within the box at gate time, asserted in dev builds.
4. **Gate timeout of 25 s.** If the objective is still incomplete, the gate opens with a 30% score penalty on that sector and the run continues. *Test:* a deliberately uncompleted sector cannot hold the player for more than 25 s.
5. **Terrain collision kills, and it must be visible.** Contact at a vertical speed below −18 u/s is a crash; above that it is a scrape that costs 25 hull and 3 u/s. *Test:* flying into a canyon wall at cruise ends the run with the cause "TERRAIN".
6. **Bombs get a real trajectory from real velocity.** The current bomb inherits a hand-authored forward offset; it must inherit the aircraft's actual velocity vector plus gravity. *Test:* a bomb dropped while diving lands 35–45% further forward than one dropped in level flight.
7. **Wind in the last two sectors** of each operation, as a lateral acceleration of 1.5 u/s² with a visible dust plume. *Test:* the same input path drifts measurably across a stormy sector.

### 4.2 Endless

1. **Speed escalation instead of density escalation.** Cruise rises 17 → 21 by sector 12, and the threat budget rises with it (§v2 4.3). *Test:* sector 12 takes the same wall-clock time as sector 1, but covers more ground.
2. **Altitude escalation.** The vertical band widens to 10–50 and flak gains altitude-fused shells from sector 6, so flying high stops being safe. *Test:* a player who holds maximum altitude from sector 6 takes measurably more damage.
3. **Fuel as a soft clock, not a hard fail.** The current mode ends only on aircraft destruction; add a fuel burn of 1 unit per 2 s at cruise, 1 per 0.8 s at boost, refilled by the ordnance pickup. Running dry forces an airbrake glide to the next depot rather than ending the run. *Test:* a boost-only player runs dry inside 90 s and must change behaviour.
4. **Remove the dead `SQUADS_LOST` outcome.** It is declared in the outcome union and never produced. Either implement it (squads are a real objective) or delete it. *Test:* no unreachable branch in the outcome enum.
5. **A visible milestone at every 5th sector** with a score payout and a name, so the endless mode has a shape rather than only a slope. *Test:* the HUD shows "SECTOR 15 — DEEP CANYON" and pays 2,000.

### 4.3 Canyon Strike

1. **Separate flight preset (§3.9).** A 3v3 arena needs a dogfighter, not a strafer: faster cruise, tighter roll, no auto-trim, no stall below 6 u/s. *Test:* a 180° reversal at cruise completes in 1.9 s ± 0.2 s.
2. **Killcam must not be able to stall the round.** The killcam is a recorded ring buffer played back; if the playback never signals completion the round cannot advance. *Test:* force a killcam with an empty buffer and confirm the round advances within 1 s.
3. **Every phase gets a watchdog.** `BUY`, `LIVE`, `PLANTED`, `KILLCAM` and round end each get a hard maximum duration (12 s, 105 s, 45 s, 6 s, 3 s). A phase that exceeds it advances and logs a warning. *Test:* a phase with all bots frozen still resolves.
4. **Room reconnect must be idempotent.** The SSE stream can drop and reconnect; the client must resync the full snapshot rather than replay deltas, and a member whose `lastSeenMs` is older than 20 s must be replaced by bot backfill and marked as such on the scoreboard. *Test:* kill the stream mid-round; within 2 s the round continues with backfilled bots.
5. **Buy-phase readiness must be visible to every member.** One player idling must not hold the round; the 12 s timer already resolves this, so make the timer prominent and add "READY" as an accelerator, not a gate.
6. **The arena must share the flight model's ground query.** Same Rapier heightfield, same clearance rule, so wall behaviour is identical across modes. *Test:* a wall scrape in Strike produces the same hull loss as in Sortie.

### 4.4 Daily and training

1. **Daily runs must use the same physics constants as the recorded seed's version.** The run record carries a physics version integer; a daily seeded under v3 is not scored against v2 constants. *Test:* changing a flight constant bumps the physics version and invalidates the affected daily.
2. **Training must expose the physics.** Three drills: a straight-and-level hold, a 45° banked turn at constant altitude, and a canyon-floor pass. Each measures and grades, because the new model needs teaching. *Test:* a new player can complete the level-flight drill within three attempts.

### 4.5 Global

1. **A physics debug overlay** (behind a dev flag, and available in Settings for interested players): airspeed, AoA, G, throttle, spool, stall flag, ground clearance, force vectors. You cannot tune a flight model you cannot see.
2. **A headless flight test harness.** The model must run with no renderer, stepping a scripted input sequence and asserting the resulting state. This is the precondition for every acceptance test in §4.

---

## 5. The stuck bug — eight root causes

The freeze is not one bug. These are the eight mechanisms that can produce it, in order of how likely they are to be what you are seeing.

### S1. Any exception kills the render loop permanently — **most likely**

**Mechanism.** The frame ends with `if (this.running) this.scheduleNextTick();`. There is no `try/catch` anywhere between the start of the frame and that line. Any throw inside `update()`, inside the fixed-clock callback, inside `syncSceneVisuals()`, or inside a React callback such as `onGameOver` (which writes progression and can throw on a storage quota error) skips the schedule call. `running` stays true, the last frame stays on screen, and the game is dead with no error shown. The React error boundary cannot catch it because it is not a render error.

**Fix.** Wrap the entire frame body in `try/catch/finally`, and put the `scheduleNextTick()` call in the `finally` block so the loop always continues. Count consecutive failures; after three, stop the loop, emit a `runtime_fault` event with the stack, and show a recoverable modal offering "resume from sector start" or "end run and keep score". Never a silent freeze.

**Regression test.** Inject a deliberate throw into the middle of `update()` and assert that (a) the loop survives, (b) the HUD still updates, (c) after three throws the modal appears, (d) the score is preserved.

### S2. The gate freezes the world, and nothing guarantees the objective is reachable

**Mechanism.** When the primary objective is incomplete and the camera reaches `sectorGateDistance`, `gateHolding` is set and `holdFactor` becomes 0, so `scrollDz` is 0 and `cameraZ` stops. In endless mode, sector streaming is driven by `cameraZ` (`neededSector = floor(−cameraZ / SECTOR_LEN) + 3`), so while the gate holds, **nothing new spawns**. If the primary objective needs an entity that has not spawned yet, or is out of reach from the gate position, the run is dead: no timeout, no skip, no escape, and the only message is a 2.6 s subtitle.

**Fix.** Four parts, all required: (1) the camera clamps at the gate but the aircraft keeps flying within ±40 units, so the player can hunt; (2) at gate time the engine asserts that the objective entity exists and is inside that box — a dev-build assert and a production fallback that spawns a replacement target inside the box; (3) in endless, streaming continues two sectors ahead regardless of the gate; (4) a 25 s gate timeout opens the gate with a 30% sector penalty.

**Regression test.** Enter a sector, ignore the objective, fly to the gate, and confirm: the world does not stop, a target exists inside the reachable box, and after 25 s the gate opens with the penalty applied.

### S3. The aircraft's leash collapses when the camera stops

**Mechanism.** `p.z` is clamped to `[cameraZ − 3.5, cameraZ + 16.5]`. With `cameraZ` frozen at the gate, the aircraft's entire legal Z range becomes 20 units of a stationary world. Even with the scroll fixed, the player has nowhere to go.

**Fix.** Replace the leash with a box relative to the *camera target* rather than the frozen camera, and widen it to ±40 units in Z and the full corridor in X. The leash exists to keep the aircraft on screen; it should never be able to zero the play space.

**Regression test.** With the gate held, fly forward 30 units and confirm the aircraft moves and stays visible.

### S4. The upgrade draft can orphan the pause

**Mechanism.** The engine calls `setPaused(true)` and then hands control to React via `onUpgradeDraft`. React sets `gameState = 'UPGRADE_SELECTION'` and renders the modal. If the modal never resolves — a thrown render, a tab hidden at the wrong moment, a state update ordering problem — the engine stays paused with no UI. There is no watchdog and no way back except reloading.

**Fix.** The engine exposes a `pendingDraft` flag and a 30 s watchdog that auto-selects the first option. Escape is bound to "pick the first option" rather than "close". React clearing the draft on unmount must also call `clearPendingDraft()`.

**Regression test.** Mount the draft, unmount the modal without selecting, and assert the run resumes within 30 s.

### S5. Pause is owned by two systems

**Mechanism.** The engine has `paused`; React has `gameState`. `handlePause` returns early unless `gameState === 'PLAYING'`, while the engine can pause itself (draft, hit-stop, visibility). Two owners of one truth is how you get an engine that is paused while the UI says playing — which looks exactly like a freeze.

**Fix.** The engine owns `paused` and publishes it in every HUD snapshot. React mirrors it and never sets it independently except through an explicit command. Any disagreement is reconciled in favour of the engine, and a mismatch is logged.

**Regression test.** Pause from the engine, then press Escape in the UI, and confirm both agree and the game resumes.

### S6. Held inputs leak

**Mechanism.** `touchMoveActive`, `mouseDown`, `keys` are cleared in `stop()` but not on `pointercancel`, `lostpointercapture`, window `blur`, or `visibilitychange`. A touch that is cancelled by the browser leaves `touchMoveActive` true, and the aircraft steers itself into a wall forever. The same applies to a held key when the window loses focus.

**Fix.** One `releaseAllInputs()` method, called from `pointercancel`, `pointerup` outside the canvas, `lostpointercapture`, `blur`, `visibilitychange` (hidden), and `contextmenu`. It clears keys, mouse and touch state in one place.

**Regression test.** Hold a drag, fire `pointercancel`, and assert the aircraft stops steering within one frame.

### S7. The clock bursts after a resume

**Mechanism.** `FixedClock` accumulates elapsed time. After a backgrounded tab or a long stall, the first frame back carries a large delta. The 5-step cap protects the simulation from exploding, but if the accumulator is not reset the first frames after resume run at maximum catch-up, which reads as a lurch or a freeze depending on the machine.

**Fix.** Reset the accumulator and `lastTs` on resume, on `visibilitychange`, and whenever the raw delta exceeds 250 ms. Log the event; it is a useful signal about device performance.

**Regression test.** Suspend the tab for 10 s, resume, and assert the first frame advances exactly one step.

### S8. Canyon Strike phases wait on conditions instead of timers

**Mechanism.** The buy phase advances on its timer, which is safe. But `KILLCAM` plays back a recorded buffer, and round end depends on state that can be empty; if the buffer is empty or the round-end condition is never satisfied, the phase never advances and the match is stuck mid-round with no visible cause.

**Fix.** Every phase gets a hard maximum duration and a watchdog that advances and logs. The killcam checks buffer length before entering playback and skips to round end if it is empty.

**Regression test.** Force an empty killcam buffer and a round with no live pilots, and assert both resolve within 1 s.

---

## 6. Build plan

### Phase P0 — Stabilise (3 days, do this first, before any physics work)

- S1 frame `try/catch/finally` plus the runtime fault modal.
- S6 `releaseAllInputs()` wiring.
- S5 single ownership of `paused`.
- S7 accumulator reset on resume.
- Ship: the freeze stops happening. This is a release blocker on its own.

**Gate:** an injected exception mid-run does not freeze the game; a cancelled touch does not steer the aircraft; a 10 s tab suspend does not lurch.

### Phase P1 — Flight model (2 weeks)

- `FlightModel` module, headless, with the force set, lift curve, stall, limiters and spool from §3.
- Replace the `damp`-to-target position update; remove the Z leash; drive scroll from airspeed.
- Sector length 160, vertical band 10–45, speed set 17/26/11.
- Camera lag, FOV from speed, G shake, control-surface animation.
- Physics debug overlay.

**Gate:** the two calibration identities hold (level flight at 17 u/s with α = 3°; terminal 25.8 u/s at full thrust); a dive gains airspeed and a climb loses it within the stated tolerances; a stall is entered and recovered; a new player completes the level-flight drill in three attempts.

### Phase P2 — Collision and queries (1 week)

- Rapier heightfield from the terrain sampler; raycast ground and wall clearance; swept-sphere cast at boost speed.
- Terrain crash and scrape rules; ground effect.
- Bombs inherit real velocity and get real trajectories.
- Rapier dynamic bodies for wreckage and props.

**Gate:** no tunnelling through a ridge at 26 u/s over 500 randomised runs; bomb range differs by 35–45% between a dive and level flight; a wall strike ends the run with cause "TERRAIN".

### Phase P3 — Mode fixes (1 week)

- S2 gate rework and timeout; S3 leash box; S4 draft watchdog; S8 strike watchdogs and room resync.
- Endless speed escalation and fuel.
- Strike flight preset.

**Gate:** no mode can hold the player for more than 25 s without a resolution path; every phase in Strike resolves with frozen bots; every acceptance test in §4 passes.

### Phase P4 — Feel and teach (1 week)

- Audio tied to state (spool, airspeed, stall).
- Three assist presets with the fairness rule.
- The 30-second bank-to-turn tutorial and the control remap.
- HUD physics tier.

**Gate:** the tutorial is completed by 80% of new players on first offer; assisted and unassisted runs post to separate boards.

---

## 7. Appendix A — every parameter

| Parameter | Value | Unit |
|---|---|---|
| Unit scale | 1 unit = 2.3 m | — |
| Mass | 1.0 (normalised) | — |
| Gravity | 9.81 | u/s² |
| Fixed step | 1/60 | s |
| Catch-up cap | 5 steps | — |
| Cruise / boost / airbrake | 17 / 26 / 11 | u/s |
| Stall speed | 8.7 (arcade 7.5, strike 6.0) | u/s |
| Max thrust | 14 | u/s² |
| Spool slew | 0.4 (2.5 s idle→full) | /s |
| Airbrake decel | 9 | u/s² |
| Drag k_d | 0.021 | — |
| Induced drag k_i | 0.004 | — |
| Lift k_L | 0.13 | — |
| CL at 3° / 15° | 0.26 / 1.31 | — |
| Post-stall CL | 0.45 above 20° | — |
| AoA limiter | 25 | ° |
| G limits | +9 / −3, slew 14 g/s | g |
| Corner speed | ~17 | u/s |
| Pitch / roll / yaw rate at 17 u/s | 1.6 / 3.4 / 0.32 | rad/s |
| Response constants | 0.25 / 0.18 / 0.40 | s |
| Weathervane constant | 0.35 | s |
| Turbulence | 0.15 base / 0.5 canyon / 1.2 storm | u/s² |
| Ground effect | +12% lift below 6 units | — |
| Vertical band | 10–45 (endless 10–50, strike 12–55) | units |
| Crash threshold | vertical speed below −18 on contact | u/s |
| Scrape penalty | −25 hull, −3 u/s | — |
| Sector length | 160 (= one chunk) | units |
| Leash box | ±40 Z, full corridor X | units |
| Gate timeout | 25 s, 30% sector penalty | — |
| Sector time at cruise | 9.4 | s |
| Sortie length | 75 | s |
| HUD speed factor | ×2, displayed in knots | — |
| Rapier | `@dimforge/rapier3d-compat`, heightfield + raycasts + CCD bodies | — |

---

## 8. Appendix B — sources consulted

- `js-physics-benchmarks` (isaac-mason) — single-threaded, SIMD-enabled comparison methodology for JS physics engines.
- three.js pull request #28023 (Jolt example) — device measurements on a Pixel 4a: Ammo 7 fps, Rapier 30 fps, Jolt 20 fps, with the caveat that the engines were configured with different substep policies; the maintainer's warning that a raw frame delta can make any physics engine explode, and that the delta must be clamped to 1/60.
- BuildMidas three.js lab, "Ashfall Station" — measured Rapier vs cannon-es on identical terrain at a 1/60 fixed step: 0.38 / 1.02 / 2.76 ms per step at 30 / 120 / 300 bodies for Rapier, against 76.9 / 309 / 971 ms for cannon-es on a trimesh and 3.2 / 13.0 / 27.1 ms on a heightfield; no tunnelling in Rapier up to 1208 m/s without CCD.
- three.js manual, Physics chapter — WASM engines (Rapier, Jolt, PhysX, Ammo) recommended for stability and performance; cannon-es described as no longer maintained; fixed-step advice for physics updates.
- three.js forum threads on engine choice (2024, 2025) — Rapier recommended for documentation and active maintenance; Jolt for AAA-proven behaviour; cannon-es described as readable but not battle-tested at scale.
- three.js demos, "Flight Simulator (Arcade Flight Model)" — the reference arcade model: control rates scaled by airspeed, then thrust, lift ∝ v² × AoA, drag ∝ v² and gravity integrated per sub-step; stall above ~20° AoA; weathervaning to align velocity with the nose.
- VAZGRIZ, "Creating a Flight Simulator in Unity3D Part 1" — lift/drag/AoA/induced drag/G-force/corner speed/energy management, and the explicit guidance to fake as much as possible with tuned parameters rather than simulating airflow.
- gama docs, "Flight: the arcade-honest model" — "throttle buys speed, speed buys lift", bank-to-turn, stall recovery, and the rule that the stick is a rate, not an attitude.
- viperoneone.com, "Fly-by-wire in a browser" — full aft stick requests 9 g, slewed at 14 g/s, with an AoA limiter holding the jet below 25°.
- ruben3d/retroflightsim flight-model notes (via DeepWiki) — F-22-derived constants: 20,000 kg mass, 78 m² wing area, 20 m/s² max thrust, CD 0.15, 1.225 kg/m³ air density.
- NVIDIA developer forums, "PhysX 4 Aerodynamic simulation stability" — the definitive statement that semi-implicit integration covers constraints only, external forces are integrated with explicit Euler, and stiff aero fields therefore diverge.
- GameDev StackExchange, "Arcade Flight Simulator — physics-based or translation/rotation" — the arcade argument for velocity-level modelling and the warning that solver behaviour is hard to tune into good game feel.
- Unity discussions on custom motion vs rigidbodies for flying shooters — scripted motion preferred for precise control; graceful redirection near obstacles is easier without solver contact response.
- Project digest (`digest-2.md`) — current flight model, tick loop, gate logic, upgrade draft, mode definitions, world constants (playable half width 31, chunk length 160, base altitude 11.5, scroll 6.8), spatial hashes and `FixedClock`.

---

## 9. Appendix C — how this merges into v2

| v2 section | What changes |
|---|---|
| §3.2 session shape | Run length target stays 75–110 s; it is now produced by 160-unit sectors at 17 u/s |
| §4.5 weapons and heat | Unchanged; heat now interacts with energy (firing does not slow you, but climbing while firing does) |
| §5.1 fixed clock | Confirmed as already implemented; adds the accumulator-reset rule (S7) |
| §5.3 spatial index | Unchanged for units; Rapier takes over terrain and wall queries |
| §5.4 caps | Unchanged |
| **new §5.6** | **Flight model** — the whole of §3 above |
| §6.2 HUD | Adds the physics diagnostic tier (airspeed, AoA, G, vertical speed, energy) |
| §6.4 touch | Unchanged gestures; drag now commands roll and pitch, not lateral slide |
| §9.4 anti-cheat | Adds the physics version to the run record, and the assist preset to the leaderboard row |
| §12 testing | Adds the headless flight harness and the eight stuck-bug regression tests |
| §13 roadmap | Inserts P0 (stabilise) before Phase 0, and P1–P4 alongside the existing phases |

**One sentence to carry into the v2 document:** the aircraft must be the thing that moves, and the world must be the thing that responds — until that is true, every other system is decoration on a rail.
