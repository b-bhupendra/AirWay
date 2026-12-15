# AirWay / "TimeOut: Warthog" — Unified Design & Architecture Specification

**Version:** 2.0 — merged
**Date:** 15 December 2026
**Supersedes:** `AirWay_Critique_and_Retention_Redesign.docx` (v1) and `timeout_warthog_design_architecture.md` (engineering spec, referred to below as **ES**)
**Status:** Proposed. Nothing here is implemented or playtested.
**Audience:** gameplay engineering, front-end, back-end, QA, design, and coding agents

---

## 0. What this document is

Two specifications now exist for this game. They agree on the diagnosis and disagree on almost everything about the order of work.

- **v1 (mine)** argued the game is *technically finished and product-incomplete*: the loop has no reason to be played twice, the combo multiplies nothing, the game cannot run on a phone, and failure ends in a spreadsheet. Its plan front-loads the feel changes.
- **ES (yours)** argues the game is *product-complete and technically fragile*: the simulation scans the world every tick, the clock is tied to the renderer, the backend keeps scores in memory, and there is no token verification. Its plan front-loads the engineering.

Both are right about their own half and wrong to sequence the other half last. This document is the merge: one canonical product definition, one canonical architecture, and a **two-track roadmap** that runs product work and engine work in parallel so neither can be deferred forever.

**Merge rules used throughout:**

1. Where ES and v1 specify the same thing, ES wins on internals (it is more precise and closer to the code), v1 wins on player-facing numbers (it commits to values where ES says "tune later").
2. Where they conflict, the conflict is named in §2 with a ruling and a reason. Nothing is silently averaged.
3. Every requirement in this document has an acceptance criterion that can be checked by a person in one sitting, or a number that can be read off a dashboard.
4. No implementation code. Structural trees, state lists and thresholds only.

---

## 1. Critique of the engineering specification

### 1.1 What ES gets right, and better than v1

| # | ES contribution | Why it matters |
|---|---|---|
| 1 | Names the real backend defects: in-memory leaderboard maps (lost on restart), user-supplied UID accepted as identity, and a `Verified` flag computed from a NaN check | These are not "hardening later" items. The leaderboard is currently either fake or forgeable, and a player who notices either one stops trusting every number in the product |
| 2 | Identifies that sector spawning uses `Math.random()` while the Go service already has a deterministic blueprint generator | Two generators for one world. This is the root cause of "my run was different" bug reports and of daily-challenge impossibility |
| 3 | Identifies that sortie mode initialises all eight sectors at run start | Explains the memory growth and the frame drops in the second half of a run, which players read as "the game lags when it gets good" |
| 4 | Names the specific hot paths: nearest-opponent scans per soldier, tank scans of the soldier array, projectile-vs-everything collision, terrain height lookups before range checks | This is the difference between "optimise it" and a work order |
| 5 | Fixed-timestep clock with an explicit overload policy and a catch-up cap | Correct, and the single change that makes the simulation testable at all |
| 6 | Spatial hash with a two-stage broad/narrow collision and explicit collision masks | Standard, right, and it also gives you the graze query for free |
| 7 | The `EncounterDirector` concept and the seven-encounter catalogue | This is the missing variety engine. It converts "more enemies" into "different problems", which is the only scalable difficulty currency |
| 8 | Responsibility contracts, including what each module **must not** own | Rare and valuable. "`SpatialHash` must not own damage rules" prevents the exact class of bug that makes a codebase unmaintainable |
| 9 | "Do not attempt to move the entire Three.js simulation to Go as the first anti-cheat measure" | Correct restraint. Server-side full re-simulation is the wrong first move and would cost months |
| 10 | Data-driven sector definitions with a named field list | Turns content into data, which is the precondition for a 40-sortie ladder |
| 11 | Phase 0 = baseline and observability before any refactor | Right instinct. You cannot claim an improvement you did not measure |
| 12 | The product test in §18: after each sector the player can name the objective, the threat, the decision and the next attempt | This is a genuinely good comprehension test, and the current build fails it |

### 1.2 Where ES is wrong, vague, or incomplete

**C1. It has no retention design, and it schedules the little it has last.**
ES mentions a "replay loop" in §1 and a career loop in §4.3, then defers daily challenges, achievements and career progression to **Phase 7 — Polish and live operations**. Phase 7 is the phase that never ships. A game with a fixed-timestep clock and a spatial hash and no reason to be opened on day two is a well-engineered demo. *Ruling: retention systems are moved into Phase 2 of this document's roadmap, and they are the same work as the objective/sector work ES already schedules — the star conditions and the sector objectives are the same data structure.*

**C2. Its priority order is entirely internal, so nothing in it is player-visible until Phase 5.**
Six of the eight P0/P1 items are things no player can feel. Under ES's own sequence, the first change a player notices arrives after five phases of refactoring — and the combo multiplier, the cheapest high-impact fix in either document, sits in Phase 4. *Ruling: two tracks, running concurrently, described in §13. The engine track is ES's order; the product track is v1's order; both must pass a gate each phase.*

**C3. The combo thresholds are given as an example to be tuned, which is exactly the ambiguity to avoid.**
ES §8.3 offers 5/10/20/35/50 with ×1.25 → ×2.0 and the words "tune through playtesting". A multiplier that peaks at ×2.0 is too flat: in Subway Surfers the multiplier is the visible measure of a good run, and a 2× ceiling means a great run and a good run differ by less than a factor of two. *Ruling: v1's ladder wins — 10/25/50/100 at ×1.5/×2.0/×2.5/×3.0, with a 0.75 s grace tail and a 25-point-per-step end-of-run combo bank. ES's contribution is kept: the multiplier must live in the authoritative evaluator, not the HUD.*

**C4. ES leaves the combo-break rule as a menu.**
"Friendly fire, taking damage, or long inactivity **can** reduce/reset combo according to documented rules." Three options in one sentence is not a decision, and the choice changes how the game feels more than any other single rule. *Ruling: friendly fire resets to zero instantly; 3.8 s of no scoring action breaks it after the grace tail; **taking damage does not break combo**. Punishing a player who is already losing compounds the loss and teaches them to play safe instead of well.*

**C5. Its touch scheme is a console layout on glass.**
ES §10.4 asks for a dedicated movement/aim area, a separate fire control, dedicated bomb and EMP controls, and a dedicated evade control — five simultaneous touch targets, multitouch required. That is a twin-stick shooter with four buttons. It is a defensible scheme for a premium mobile shooter and the wrong scheme for the audience you named in your brief. *Ruling: one-thumb default — drag anywhere to steer, auto-fire on, tap right third for bombs, swipe up to evade, two-thumb/twin-stick available as an advanced option. ES's non-negotiable requirements are kept: pointer capture and cancellation, no browser scroll/zoom during play, left- and right-handed mirroring, configurable size and opacity, and a tutorial before the first mobile run.*

**C6. Seven upgrade picks per run is too many interruptions for a 90-second loop.**
ES §9.3 offers a three-choice upgrade at every sector completion. In an eight-sector sortie that is seven modal interruptions in about eighty seconds of flying, and it turns a reflex game into a menu game. It also says "avoid stacking upgrades into an unbounded power curve" without stating a cap. *Ruling: exactly two upgrade picks per sortie, at the end of sectors 2 and 5, each from a seeded three-choice draft; no upgrade may be taken twice; and the draft is replaced in-flight by the Overdrive choice (§4.7), which costs no time.*

**C7. The mission-completion rule has an undefined branch.**
ES §4.2 requires "primary objective achieved **and** extraction boundary reached". It never says what happens when a player reaches extraction with the objective incomplete, which is the single most likely thing a new player will do. *Ruling: the extraction boundary is physically closed until the primary objective is met — a visible wall of dust and warning strobes, not an invisible rule. A player who reaches it early is told "OBJECTIVE INCOMPLETE — COMMAND BUNKER", and the sector continues. No run can be lost to a rule the player could not see.*

**C8. Its determinism claim is stronger than its anti-cheat design can deliver.**
ES correctly declines full server-side simulation, then lists "valid mission seed" as a validation step. A seed proves the layout was the intended one; it proves nothing about what the player did inside it. *Ruling: state the guarantee precisely — the server validates **identity, run token, seed and layout hash, and counter plausibility**, and does not claim to validate the play. Determinism is a debugging and daily-challenge feature, not an anti-cheat feature. Anti-cheat comes from tokens, checkpoints and bounds (§9.4).*

**C9. It calls persistence undecided and then specifies a Firestore-shaped schema.**
ES §12.3 says "choose one authoritative model, Option A or Option B", and §12.6 then gives `leaderboards/{seasonId}/entries/{entryId}` — a Firestore document path, with Firestore query constraints mentioned in the same breath. That is a decision wearing the costume of an open question. *Ruling: decided in §9.2 — Firebase Auth for identity, the Go service and its own durable database for everything else. Rationale and migration in that section.*

**C10. Every phase exit criterion is qualitative, so no phase can be declared done or not done.**
"The team can reproduce a run and measure the current bottlenecks" is not falsifiable. Neither is "a new player can launch and understand the objective". *Ruling: every phase in §13 has at least one numeric gate. Where a number cannot be measured yet, Phase 0 builds the measurement.*

**C11. No product telemetry, only performance instrumentation.**
ES §13.3 instruments frame time and entity counts. It never defines a single product event, then asks in Phase 7 to tune from "measurable player/performance data". You cannot tune a retention curve you do not record. *Ruling: §11 defines nineteen events and a six-step funnel, and they ship in Phase 0 alongside the performance counters — the cost is one afternoon.*

**C12. No session-shape targets anywhere.**
Neither document states how long a run should be, how many runs a session should contain, or how fast a retry must be. Without those, "the loop is satisfying" is an opinion. *Ruling: §3.2 sets them, and §13 gates on them.*

**C13. Two smaller gaps worth naming.** ES has no photosensitivity flash cap (its §10.7 covers contrast, motion and focus, not flash frequency), and no content pipeline: sector definitions become data, but nothing says who authors 40 of them or how they are validated. Both are addressed in §6.4 and §13.

### 1.3 Verdict on ES

It is a better engineering document than v1 and a weaker product document, and it is honest about being the former. Adopt it almost wholesale on internals. Reject its sequencing, its touch scheme, its upgrade cadence, and its vague thresholds. Its best single insight is one v1 missed: **the score and the mission are two different things, and the current build only has the second one** — the finish line is a distance, not an objective. That insight is what makes the star ladder in §7 possible, and it is why the two documents merge cleanly rather than competing.

---

## 2. Conflict register — where the two documents disagreed

| # | Question | v1 said | ES said | Ruling | Reason |
|---|---|---|---|---|---|
| 1 | What ships first | Combo multiplier, instant retry, touch controls | Fixed clock, cleanup, spatial hash | **Two tracks, parallel** (§13) | Each document's "first" is the other's "later", and neither ordering survives contact with a real player or a real profiler |
| 2 | Combo ladder | 10/25/50/100 → ×1.5/×2.0/×2.5/×3.0 | 5/10/20/35/50 → ×1.25/×1.5/×2.0 | **v1's ladder** | A ×2.0 ceiling makes a great run barely distinguishable from a good one |
| 3 | What breaks combo | Friendly fire and timeout only | Friendly fire, damage, or inactivity ("can") | **v1, with ES's list as a menu to reject** | Damage-breaks-combo punishes the losing player and teaches caution over skill |
| 4 | Per-shot score penalty | Keep at −2, add accuracy bonus | Remove it; use ammo/heat instead | **Heat gauge, no score tax** (§4.5) | ES is right that a hidden tax on the core verb is bad; v1 is right that firing should cost something. Heat makes the cost visible and playable |
| 5 | Per-second time penalty | Remove entirely | Implicitly remove ("continuous time penalties punish exploration") | **Removed** | Both documents agree; the sector timer replaces it |
| 6 | Mission completion | Grade-based, finish line | Primary objective **and** extraction | **ES, with the branch closed** (§C7) | An objective makes the sector a mission; the closed gate makes the rule visible |
| 7 | Touch scheme | Drag-steer, auto-fire, tap-bomb, swipe-evade | Five dedicated controls, multitouch | **v1 default, ES advanced** (§6.4) | The named reference games are one-thumb games |
| 8 | Upgrades | Overdrive at 100 flow, in-flight | Three-choice draft every sector | **Both, capped** (§4.7) | In-flight choice for tempo, draft twice per run for build identity |
| 9 | Persistence | Go + Postgres canonical, Auth only from Firebase | Undecided (A or B), Firestore-shaped schema | **Option B** (§9.2) | ES's own schema is already a decision; make it explicit |
| 10 | Retention scope | Core of the design | Phase 7 polish | **Core, Phase 2** | Phase 7 is the phase that never ships |
| 11 | Entity caps | Mobile tier cuts listed | Caps required, values from profiling | **Both**: v1's mobile numbers as the Low tier, ES's caps as hard limits | They are the same mechanism at two levels |
| 12 | HUD structure | Three tiers, four anchors, combo dominant | Four regions: mission, combat, aircraft, navigation | **ES's four regions, v1's tiering inside them** | ES's grouping is better; v1's "diagnostic off by default" is what makes it readable |

---

## 3. Canonical product definition

### 3.1 Identity — locked

| Item | Value |
|---|---|
| Product name | **AirWay** |
| Aircraft | **A-10 Warthog** — GAU-8 30 mm cannon, Mk-82 bombs, titanium bathtub |
| Deleted strings | `JF-35`, `J-35 × F-35 RAM Faceted Hull`, `Twin Mach Nozzles`, `TimeOut: Warthog` in user-facing copy |
| Vocabulary | "sortie" (one run), "sector" (one stage), "flow" (the charge resource), "hull" (health), "salvage" (earned currency). One word per concept, no synonyms in UI |
| Manifest, package name, storage key prefixes, page title, share card | all updated in the same commit |

This is a one-hour change and it is a prerequisite for everything else: a player cannot recommend a game whose name they cannot repeat, and the hangar currently describes a different aircraft from the one on screen.

### 3.2 Session shape — the numbers everything else serves

| Measure | Target | Gate |
|---|---|---|
| Sortie length | 75–110 s | Phase 2 |
| Runs per session (median) | 3.2 | Phase 3 |
| Session length (median) | 8–12 min | Phase 3 |
| Death → first frame of next run | under 2 s | Phase 1 |
| Open → first shot (returning, warm) | under 12 s | Phase 1 |
| Open → first shot (cold, 4G) | under 25 s | Phase 1 |
| Sortie 1 completion by new players | 85% | Phase 2 |
| Day-1 return | 30% | Phase 3 |
| Day-7 return | 12% | Phase 4 |
| Mobile share of runs | 50% | Phase 3 |

### 3.3 The three loops

| Loop | Length | What the player is deciding |
|---|---|---|
| Moment-to-moment | 1–5 s | Which threat to kill, whether to fly the dangerous line |
| Sector | 60–110 s | Whether to chase the secondary objective and the skill challenge, or bank a safe completion |
| Career | 3–20 min across sessions | Which sortie to attempt next, what to spend XP on, whether to defend a league position |

ES supplies the middle loop; v1 supplies the outer one. Neither existed alone.

---

## 4. Gameplay specification

### 4.1 Session state machine — adopted from ES, with three additions

```
BOOT → LOADING → TITLE → BRIEFING → COUNTDOWN → PLAYING
                                                  ├→ PAUSED → PLAYING
                                                  ├→ SECTOR_COMPLETE → UPGRADE_SELECTION → PLAYING
                                                  ├→ MISSION_COMPLETE
                                                  └→ GAME_OVER
                        DEBRIEF ← MISSION_COMPLETE | GAME_OVER
                        DEBRIEF → TITLE | PLAYING (retry, same seed)
```

Additions to ES's version:

- **`SUBMITTING_RESULT`** and **`RESULT_PENDING`** are sub-states of `DEBRIEF`, not blockers. The debrief renders immediately from local data; the submission badge fills in when the server answers. A network delay must never hold the player on a screen.
- **`RETRY`** is a first-class transition from `DEBRIEF` directly to `COUNTDOWN`, skipping `TITLE` and `BRIEFING` entirely. This is the single most important transition in the product.
- **`RESUME_CHECKPOINT`** — quitting mid-run preserves the sector boundary; the title screen offers "continue sortie" before "new sortie".

### 4.2 Sector objectives — the structure ES introduced

Every sector has four pieces of data, and the briefing card shows all four before launch:

| Slot | Rule | Example |
|---|---|---|
| Primary objective | Mandatory. Extraction is physically closed until it is met | Destroy the command bunker |
| Secondary A | Optional, score-bearing | Destroy two armoured vehicles |
| Secondary B | Optional, score-bearing | Keep at least six friendly units alive |
| Skill challenge | Optional, star-bearing, teaches a mechanic | Reach a 10-hit combo with no friendly fire |

**Sector outcome is recorded as four booleans plus a grade**, not as a single "cleared" flag. This is what makes the star ladder in §7 a data change rather than a new system.

### 4.3 Encounter Director — adopted from ES, with a budget rule added

The director chooses and schedules encounters, reads the sector definition and current difficulty, respects active caps, schedules reinforcements, inserts breathers, and emits start/progress/complete events. It must not create meshes.

**Added rule (the one ES leaves out):** the director maintains a **threat budget** per encounter window, not just an entity count. Each enemy role costs threat points (rifleman 1, heavy 3, scout 1, flanker 2, elite 5, AA tank 6, armour hunter 5, artillery 7, flak bunker 8, command bunker 12). A sector's budget rises with the ladder position, and the director spends it — so "harder" means "more expensive composition", never "more of the same units". Without a budget, difficulty scaling always degrades into count inflation.

### 4.4 Encounter catalogue — seven patterns, adopted from ES

Infantry advance · Armour column · Flak corridor · Crossfire · Elite assault · Command encounter · Sector commander.

Each pattern is defined by composition, entry lanes, timing and the decision it forces. **Rule: no two consecutive encounters in a sortie may share a pattern**, and the last encounter of a sector must be either Command or Sector commander.

### 4.5 Weapons and the heat gauge

| Weapon | Solves | Cost | Never solves |
|---|---|---|---|
| GAU-8 cannon | Sustained damage, precision, weak points | **Heat** — 100 rounds to overheat, 1.2 s forced cooldown, cooling 12 rounds/s | Structures behind cover |
| Mk-82 bombs | Area damage, armour, structures | 3-slot rack, 3.0 s reload each | Fast-moving flankers |
| EMP (flow) | Clearing projectiles, opening a window | Flow charge to 100 | Anything that is not a projectile |
| Barrel roll | Defence with a real cost | 4.2 s cooldown | Offence |

**Heat replaces the per-round score penalty.** Both documents agreed the invisible −1-per-shot tax is bad; ES proposed ammo/heat as the resource, v1 proposed keeping a small tax. Heat is the merge: the cost becomes visible, playable, and a skill (burst discipline), and the HUD has something honest to show. **No score is charged for firing.** Instead the debrief pays an accuracy bonus: 200 points per 10% of hit rate above 25%.

### 4.6 Scoring — canonical table

| Event | Points | Multiplied by combo? |
|---|---|---|
| Enemy infantry killed | 5 | yes |
| Tank destroyed | 50 | yes |
| Bunker destroyed | 150 | yes |
| Bomb direct hit | 40 | yes |
| Enemy killed by friendly | 10 | yes |
| Graze | 15 | yes |
| Projectile cancelled | 25 | yes |
| Weak-point / precision hit | +50% of the target's base value | yes |
| Multi-target bomb (3+ in one blast) | +100 flat | yes |
| Primary objective complete | 1,000 | no |
| Secondary objective complete | 400 each | no |
| Skill challenge complete | 600 | no |
| Sector completion grade bonus | 0–800 by hull, time and objectives | no |
| Surviving friendly | 500 | no |
| Friendly fire | **−500** | **never** |
| Per second elapsed | **removed** | — |
| Per round fired | **removed** (replaced by heat) | — |

**The rule that makes the table honest:** penalties are never multiplied. A multiplier must never make a mistake cheaper.

### 4.7 Combo, flow and the two choice moments

**Combo ladder (locked):**

| Combo | Multiplier | Player-visible treatment |
|---|---|---|
| 0–9 | ×1.0 | numeral only, muted |
| 10–24 | ×1.5 | amber bar, chime rises, numeral pulses |
| 25–49 | ×2.0 | orange bar, ×2 badge, edge heat shimmer, first shield charge |
| 50–99 | ×2.5 | white-hot bar, octave-up chime, hitstop on kills |
| 100–149 | ×3.0 | locked bar, "OVERDRIVE READY", third music layer |
| 150+ | ×3.0 (cap) | numeral keeps counting for bragging rights |

- Window: 3.8 s of inactivity breaks it; 0.75 s grace tail restores it; friendly fire resets to zero instantly; **damage does not break it**.
- End-of-run combo bank: 25 points per combo step, halved if the run ends in death.
- The multiplier must be computed in the authoritative evaluator (ES's requirement), and the client shows an estimate that may never differ from the accepted score by more than rounding.

**Two choice moments, deliberately different:**

| Moment | When | Cost | What it creates |
|---|---|---|---|
| **Overdrive** | Flow reaches 100, in flight | 1.2 s slow-motion, three options: RAPID (double fire rate, half spread, 8 s), SALVO (all bombs at once, no reload, 8 s), SHIELD (flak-immune, 10 s) | Tempo decisions inside a run |
| **Upgrade draft** | End of sectors 2 and 5 only | A modal, seeded three-choice pick, once per run per slot | Build identity across a run |

Upgrade rules: no upgrade may be taken twice; every upgrade states its effect in one line before selection; the selected IDs are written to the run record for validation; run-specific only, never carried between sorties.

### 4.8 Pickups — six types, adopted from ES

Repair (hull) · Ordnance (a bomb) · Flow (charge) · Shield (temporary protection) · Overdrive (short weapon boost) · Score cache (risk for reward). A small drop budget, visually distinct, never flooding the field. **Added rule:** score caches spawn only where the threat budget is above a threshold, so the greed decision is always a dangerous one.

---

## 5. Simulation and mob processing

Adopted from ES in full, with the numeric gates this document requires.

### 5.1 Fixed-step clock

| Parameter | Value |
|---|---|
| Simulation step | 1/60 s |
| Render | browser cadence, interpolated between snapshots |
| Catch-up cap | 5 steps per frame |
| Overload policy | beyond 5 steps, discard the remainder and increment a `sim_lag` counter — the game must slow down rather than spiral |
| HUD snapshot frequency | 10–20 Hz, never per tick |
| Pause authority | the runtime, not React; tab hide and blur both route to `PAUSED` |

### 5.2 Update order — adopted verbatim from ES §7.3

Commands → director → squad intent → unit movement and firing → tanks and structures → projectiles → collisions and damage → bombs and explosions → pickups → objective evaluation → score and progression events → effects → snapshot.

### 5.3 Spatial index and collision

- 2D hash over X/Z, cell 8–12 units (a tuning value, not a constant).
- Entity IDs in cells; re-index on boundary crossing.
- Broad phase by swept bounds, then the existing narrow-phase test on candidates only.
- Explicit collision masks: player projectile, enemy projectile, friendly unit, enemy unit, armoured target, structure, pickup, terrain.
- **One** friendly-fire rule, in one place, with tests. Not repeated per projectile branch.

### 5.4 Lifecycle and caps

Every entity has five states: spawned, active, out-of-range, destroyed, recycled. Simulation range and render visibility are separate policies.

| Pool | Desktop cap | Mobile cap |
|---|---|---|
| Soldiers | 420 | 160 |
| Projectiles | 360 | 140 |
| Danmaku orbs | 320 | 120 |
| Particles | 640 | 240 |
| Pines / rocks / craters | 220 / 180 / 110 | 90 / 70 / 40 |
| Active pickups | 32 | 16 |
| Active bombs | 16 | 8 |

When a cap is hit: drop cosmetic effects first, never a gameplay event. Pruning applies identically in sortie and endless mode. Objective counters live outside the entity arrays so removing an off-screen unit cannot corrupt a result.

### 5.5 Acceptance criteria (ES's list, made numeric)

- No per-tick scan of all units for each unit: target acquisition cost must be O(candidates), verified by a counter.
- Projectile collision candidate count logged per tick; the p95 must stay under 12 candidates per projectile.
- Tick time p95 under 5 ms at the desktop cap, under 8 ms at the mobile cap, on the baseline devices in §10.
- A 20-minute endless session shows flat entity counts and flat heap growth (±5%).
- Identical seed + game version produces byte-identical encounter configuration.
- Sortie and endless both enforce caps and cleanup.

---

## 6. Interfaces

### 6.1 Navigation — ES's seven destinations, with the ladder inside Campaign

| Destination | Contains |
|---|---|
| **Home** | Primary launch, last run card, daily card, next-target strip |
| **Campaign** | The 40-sortie ladder map, star states, sortie briefing cards |
| **Hangar** | Aircraft, camera presets, cosmetics, current loadout |
| **Armory** | Weapons, heat behaviour, upgrade explanations |
| **Challenges** | Daily (shared seed), weekly constraint sortie |
| **Records** | Leaderboards (global/friends/league/daily), personal bests, medals |
| **Settings** | Audio, video, controls, accessibility, data |

**Rule:** Home has exactly one primary action — `LAUNCH` (or `FLY AGAIN` when a run exists) — reachable in one tap from anywhere. Everything else is a destination, never a toggle on the launch screen. The current briefing's five toggles and seven-row scoring table move into Hangar and Armory respectively.

### 6.2 HUD — ES's four regions, v1's tiering

| Region | Always on | Contextual | Diagnostic (off by default) |
|---|---|---|---|
| Mission (top centre) | Sector number, primary objective | Secondary objectives, boss state | — |
| Combat (top left) | Combo numeral + multiplier bar, hull, shields | Threat warnings, high-value target | — |
| Aircraft (bottom left) | Bomb pips, heat gauge, flow ring at reticle | Overdrive state | — |
| Navigation (bottom right) | Extraction direction and distance | — | Airspeed, altitude, throttle, evade % |

Rules: four anchors, never more; combo is the largest element (48 px numeral, 40 px bar) because it is now the number that means something; every value tweens over 150 ms; one callout at a time, max two on screen, 900 ms each; friendly-fire warning is a full-frame red edge pulse plus a 6 dB audio duck, 400 ms, fired when a friendly enters the line of fire — not when the shot is already away.

### 6.3 Screens

| Screen | The one job | Must not |
|---|---|---|
| Boot | Reach playable in under 1.5 s warm, with a three-beat ignition that doubles as preload | Show a bare spinner or a hangar before the first run |
| Home | One launch action plus the daily card | Require sign-in, or explain scoring |
| Ladder map | Show three star states per card and the next unlocked sortie | Hide the ace score until after the run |
| Briefing card | Four objectives, ace score, best, delta to next star | Show the full scoring table |
| Hangar | Show what was earned | Render above 30 fps, or render at all when the tab is hidden |
| HUD | Answer "what is killing me" in one glance | Exceed four anchors |
| Pause | Resume in one tap; carry the run summary | Offer more than four actions |
| Debrief | Provoke the next run in under six seconds | Show seven rows of arithmetic above the retry button |
| Leaderboard | Answer "who am I racing" | Show a raw rank of 1,204 of 15,000 |
| Settings | Change anything without leaving | Reset progress without a typed confirmation |
| Error/offline | Keep the session alive | Block launch on a health check |

**Debrief structure (locked):** hero score → one-sentence outcome naming the death cause → delta to the next star or grade with the retry button relabelled `RETRY FOR ★★★` → stars animating in 300 ms apart → collapsed details. The arithmetic, the leaderboard and the callsign editor all live behind one tap.

### 6.4 Touch controls — one thumb default, ES's requirements kept

| Gesture | Action | Rule |
|---|---|---|
| Drag anywhere | Steer, relative not absolute, 40% dead zone, thumb lift holds heading | works left- or right-handed (mirrored layout) |
| Auto-fire | On by default, visible indicator | a mobile player cannot hold a fire button and steer |
| Tap right third | Bomb | 44 px minimum, cooldown ring on the zone |
| Swipe up 60 px | Evade | the arcade instinct, not a button |
| Two-thumb mode | Optional advanced scheme with dedicated fire, bomb, EMP, evade | per ES §10.4 |

Non-negotiables from ES: pointer capture and cancellation, no browser scroll or zoom during play, configurable button size and opacity, and a control tutorial before the first mobile run. Bottom 20% of the screen is reserved for thumbs — no HUD there. Landscape locked, with a rotate overlay in portrait.

### 6.5 Accessibility

- Friend and foe distinguished by **shape** as well as colour: friendlies keep rings, enemies get triangles, everywhere including minimap dots.
- Reduce-motion and reduce-flashes are **separate** settings. Full-screen flashes capped at 3 Hz and 3 per event; the bloom pulse is removable independently.
- Text contrast 4.5:1 minimum; "large text" scales the HUD 125%.
- Full key remapping; keyboard-operable menus; visible focus states.
- Assist toggles (aim assist, extended graze window) are allowed and are **flagged as Assisted on every leaderboard row**.
- Subtitle log for all audio callouts, for players with sound off — which on mobile web is most of them.

---

## 7. Retention system

This section is the one ES does not have. It is the reason the merge is worth doing.

### 7.1 The 40-sortie ladder

4 operations × 10 sorties. Each operation is a biome variant of the existing canyon with a name; the tenth sortie of each is a named boss (a command bunker at triple hull, with phases).

| Star | Condition | Purpose |
|---|---|---|
| ★ | Complete the sortie (any grade) | Achievable by 90% of players on their first attempt at sorties 1–3 |
| ★★ | Complete with zero friendly fire and at least half your squads alive | The "play it properly" star |
| ★★★ | Hit the published ace score | The mastery star; the number is on the card before launch |

Unlock rule: the next sortie unlocks on completion with at least one star. Stars are re-earnable and cumulative. Endless unlocks after operation 1 and keeps its own distance milestones (2 km, 5 km, 10 km).

### 7.2 Daily, streak, league

| System | Specification |
|---|---|
| **Daily Sortie** | One seed shared by every player for 24 h, derived from the date. Three attempts. Board resets 00:00 IST. Shows your rank, your percentile, and the gap to first |
| **Streak** | A day counts when at least one daily attempt is completed. 7-day track: decal, XP boost, callsign badge, contrail, skin, XP boost, crate. One forgiven day per week. The streak **pauses, never resets** |
| **Weekly league** | 30-player buckets, Bronze → Diamond. Score = sum of your best five runs that week. Top 7 promote, bottom 7 demote, band shown all week. Monday reset |
| **Weekly challenge** | One constraint sortie (no bombs / double flak / no repair pickups), Wednesday |
| **Ghost pace** | The HUD shows your personal-best pace as a delta: "+1,200 ahead of your best" / "−80 behind" |

### 7.3 Progression and the fairness rule

| System | Values |
|---|---|
| XP sources | kill 1, tank 5, bunker 15, graze 3, bomb direct 8, sector cleared 20, star 50 |
| XP pools | GAU-8 · Ordnance · Airframe (three separate tracks, never one pool) |
| GAU-8 tiers | T1 tighter spread · T2 +5% fire rate · T3 rounds pierce one target |
| Ordnance tiers | T1 fourth bomb slot · T2 reload 3.0 → 2.2 s · T3 blast +20% |
| Airframe tiers | T1 evade 4.2 → 3.4 s · T2 +1 hull · T3 graze window +20% |
| **Rulesets** | **Standard** = all upgrades locked at T0, fixed loadout, identical for everyone. **Career** = upgrades active, separate boards |
| Enforcement | The ruleset is **assigned by the server at run start**, never sent by the client. Every score row displays its ruleset name |

Every leaderboard in the product — global, daily, league — is **Standard**. A power curve is the strongest retention mechanic there is and hiding it wastes it; splitting the boards costs one field and keeps both honest.

### 7.4 What is deliberately not built

Lives/energy gating, interstitial ads, purchase-only revives, streak-shaming notifications. Reasons in Appendix B. In short: without a shop they are pure friction, and with a shop they break the two-second retry that everything in §3.2 depends on.

---

## 8. Architecture

### 8.1 Module map — ES §11.2, adopted with two additions

ES's tree stands as written (`runtime/`, `simulation/`, `encounters/`, `combat/`, `objectives/`, `progression/`, `rendering/`, `input/`, `audio/`, `ui/`, `services/`). Two additions:

- **`progression/RetentionSystem`** — daily seed derivation, streak state, league membership, star records. It is server-authoritative and read-only to the simulation.
- **`runtime/RunRecorder`** — writes the compact run record (seed, version, ruleset, checkpoints, counters, upgrade IDs) that §9.4 validates. ES implies it in §12.4 but never places it in the tree.

**The test-seam rule:** the simulation must step forward with no renderer attached. This is what makes golden-run tests, bot playtests, ghost replays and replay validation possible, and it is the single highest-value structural requirement in either document.

### 8.2 Responsibility contracts — adopted from ES §11.3

Each module's "must not own" column is as important as its "owns" column and must be reviewed in every PR that touches the boundary. Three examples worth restating: `SpatialHash` must not own damage rules; `ThreeRenderer` must not own mission success; React must not mutate simulation state, only send commands.

### 8.3 Simulation data vs render objects

Plain data for every entity (ID, position, velocity, hull, faction, role, collision category, AI state, target ID, timers). The renderer maps IDs to instances. A unit leaves the simulation while its destruction effect finishes in a separate visual lifecycle. This is what makes ES's "effects must not own gameplay damage" enforceable.

### 8.4 App-level extraction

`App.tsx` currently coordinates engine lifecycle, auth, leaderboard, callsign, audio and debrief flow. Extract `GameSessionController`, `PlayerAccountService`, `LeaderboardService`, `PilotProfileService`, `ResultSubmissionService`, `AudioController`, `InputController`. The app composes services; it does not implement them.

---

## 9. Backend, trust and persistence

### 9.1 The three defects to fix first (all from ES §12.1)

1. **In-memory leaderboard and profile maps** — every deploy wipes the boards. This alone makes the product untrustworthy.
2. **UID supplied by the client** — identity is asserted, not proven.
3. **`Verified` computed from a NaN check** — a flag that means nothing, displayed as if it meant something.

### 9.2 Persistence — decided (Option B)

| Data | Owner |
|---|---|
| Identity | Firebase Auth (the one thing Firebase is clearly best at here) |
| Scores, grades, ranks | Go service + durable database. **The only writer** |
| Leaderboard reads | Go service, cached 30 s, one endpoint, one schema |
| Profile, XP, unlocks, stars, streak, league | Go service, server-side, so progress survives a device change |
| Settings, mute, control prefs | Local storage, versioned, device-local by design |
| Seeds, sector blueprints, layout hashes | Go service; client renders, never decides |
| Firestore | Not used for scores or profiles. Optional client-facing integration only |

Migration order — do not do all three at once: stop writing Firestore leaderboard rows → backfill the Go store from Firestore → delete the client-side Go fallback path.

**Why not Firestore-canonical:** the read pattern (top-N per mode, per day, per league bucket, plus percentile counts) is a relational query with an index, and Firestore charges per document read on the most-read, least-changing surface in the product. ES's own §12.6 schema is already relational in shape.

### 9.3 Trust model — ES §12.2, adopted in full

Client authenticates with Firebase → sends the ID token with every result → **Go verifies the token and derives the UID from it** → schema, run ID, version, ruleset, duration, seed, layout hash and counter plausibility are validated → score is recomputed by the canonical evaluator → one write → accepted result with a submission ID → client shows accepted / rejected / pending.

Plus: request size limits, rate limits, idempotency keys on submission, and an audit log for every rejected or suspicious run.

### 9.4 Anti-cheat — the precise guarantee

| Layer | What it proves | What it does not |
|---|---|---|
| Firebase ID token | Who is submitting | Anything about the run |
| Run token (issued at start, single-use, expiring) | The run was started by the server for this account, mode, seed and ruleset | That the play was genuine |
| Layout hash | The canyon matched the intended blueprint | That the player flew it |
| Sector checkpoints | Progress was monotonic and consistent with the plan | That the inputs were human |
| Plausibility bounds | The counters are physically possible | That they were achieved |

**Plausibility bounds (server-enforced):** elapsed ≥ sectors × minimum sector time at max speed; kills ≤ blueprint spawn count × 1.2; rounds fired ≥ kills; grazes ≤ projectile spawn bound; in-game time within 15% of wall-clock; checkpoint count equals the sector plan. Failures go to a **shadow board** and are reviewed, not silently rejected — silent rejection teaches cheaters how to tune.

Explicitly **not** in scope, per ES's restraint: server-side re-simulation of the Three.js world. Determinism serves debugging and daily challenges; it is not an anti-cheat claim.

### 9.5 API surface

Nine endpoints cover the whole product: run start, run checkpoint, run finish, daily board, league board, profile, unlocks, streak claim, rules document. All traffic goes through the app's own server routes — never browser-to-Go directly. One error envelope (code, human message, retryable flag). Schema validation on every request and response, unknown fields rejected. The rules document is generated at build time and consumed by the client, so no numeric constant is typed twice.

---

## 10. Performance and quality tiers

ES's three profiles (Performance / Balanced / High) stand. This document adds the numbers that make them testable.

| Item | Performance (mobile Low) | Balanced | High (desktop) |
|---|---|---|---|
| Frame target | 30 fps floor, 60 preferred | 60 fps | 60 fps |
| Simulation tick p95 | 8 ms | 6 ms | 5 ms |
| Entity caps | mobile column of §5.4 | 60% of desktop | desktop column |
| Post-processing | off | bloom only | bloom + optional |
| Device pixel ratio cap | 1.0 | 1.5 | 2.0 |
| Adaptive downgrade | after 2 s of missed budget, drop one tier, tell the player once | same | same |

**Baseline devices:** desktop = integrated GPU, 1080p; mobile = Snapdragon 7-series, 6 GB RAM, Chrome. Both are stated so "runs well" has a referent.

Frame-time overlay behind a debug flag; p95 frame time recorded with every run record. You cannot tune what you do not measure.

---

## 11. Telemetry and product analytics

Nineteen events, no more. Shipped in Phase 0 alongside the performance counters, because a retention curve you did not record is a retention curve you cannot tune.

| Group | Events |
|---|---|
| Session | `session_start`, `home_view`, `mode_select` |
| Run | `run_start`, `sector_clear`, `run_end` (score, grade, outcome, duration), `death` (cause, sector) |
| Skill | `first_blood`, `combo_tier_up`, `combo_break` (reason), `graze`, `overdrive_offered`, `overdrive_taken` |
| Meta | `star_earned`, `daily_played`, `streak_day`, `unlock_purchased` |
| Friction | `retry_tap` (with latency since death), `debrief_duration` |

**The funnel to watch:** open → first run started → first sector cleared → first run completed → second run started → day-2 return. Each step has a target in §3.2; the step that misses is where the next sprint goes.

`death.cause` is a **required** field, not optional. What kills people, and where, is the most valuable design signal in the game.

Privacy: no personal data in the stream, no third-party advertising pixels, one plain-language line in Settings.

---

## 12. Testing and quality gates

| Suite | Contents | Gate |
|---|---|---|
| Scoring parity | 200 synthetic runs through the client preview and the server evaluator; any divergence fails the build | Phase 1 |
| Golden runs | Five recorded runs (perfect, average, friendly-fire, death at sector 3, maximum plausible) replayed headless against expected scores | Phase 1 |
| Simulation determinism | Same seed + version → identical encounter config and layout hash, 100 iterations | Phase 2 |
| Spatial index | Broad-phase must not miss a collision the old full scan would have caught; property test over random positions | Phase 2 |
| Abuse suite | Impossible kills, negative elapsed, replayed run IDs, expired tokens, mismatched layout hash, foreign UID | Phase 2 |
| Bot playtest | Headless bot flies each sortie; reports survival time per sector; used to tune the threat budget | Phase 3 |
| Firestore rules | Emulator suite (the existing rules test is the right pattern) | Phase 2 |
| UI smoke | Launch → 10 s → die → retry, on desktop and a 360 px mobile viewport, in CI | Phase 1 |
| Accessibility | Contrast, keyboard path through every menu, flash-rate check | Phase 4 |

**TypeScript strict mode is enabled in Phase 1.** ES notes it is currently off; a game with 3,750 lines of simulation code and no strict null checks is a source of silent NaN propagation, which is precisely the class of bug that produced the `Verified` flag.

---

## 13. Roadmap — two tracks, four phases

The disagreement between the two source documents was sequencing. The resolution is to run both orders at once, with a hard rule: **each phase ships something a player can feel and something an engineer can measure.** No phase may ship only one.

### Phase 0 — Baseline, identity, telemetry (1 week)

| Track | Work |
|---|---|
| Engine (ES) | Baseline runs recorded on both devices; entity/projectile/collision/sim-time counters; reproducible seed capture; TypeScript strict on; CI smoke test |
| Product (v1) | Naming cleanup (§3.1); 19 analytics events; crash/error boundary preserving the last score |

**Exit gate:** a specific run can be replayed from its seed and its score reproduced; every counter in §5.5 reads a number; the product name is identical in manifest, page title, storage keys and UI copy.

### Phase 1 — The loop and the clock (2 weeks)

| Track | Work |
|---|---|
| Engine | Fixed-step clock with catch-up cap; centralized lifecycle and pause; consistent pruning in both modes; caps enforced; simulation data separated from render objects; `RunRecorder` |
| Product | Combo multiplier (§4.7) with the grace tail and the bank; heat gauge replacing the per-round tax; per-second penalty removed; instant retry; debrief restructured to five beats; guest play without sign-in; touch controls with auto-fire |

**Exit gate:** death → next run under 2 s; open → first shot under 12 s; the client preview and the server evaluator agree on 200 synthetic runs; a 20-minute session shows flat entity counts.

### Phase 2 — Objectives, encounters, trust (3 weeks)

| Track | Work |
|---|---|
| Engine | Spatial hash; broad/narrow collision with masks; bomb damage via spatial query; terrain work behind range checks; pools; `EncounterDirector` with the threat budget; data-driven sector definitions; deterministic seeded generation owned by the server |
| Product | Sector objectives (primary, two secondary, skill challenge); the 40-sortie ladder with three stars; Standard/Career ruleset split; run tokens and checkpoints; Firebase token verification in Go; durable store; abuse suite |

**Exit gate:** every sector has four objectives and a recorded four-boolean outcome; same seed and version reproduce the encounter plan byte-identically; a forged UID, a replayed run ID and an impossible counter set are all rejected; sortie 1 completion ≥ 85%; sortie length 75–110 s.

### Phase 3 — Retention and reach (3 weeks)

| Track | Work |
|---|---|
| Engine | Adaptive quality tiers; mobile caps live; p95 tick time within budget on the mobile baseline |
| Product | Daily sortie with a shared seed; streak track; weekly league; XP and unlock tiers; ghost pace marker; overdrive; upgrade draft; leaderboard redesign (pinned row, neighbours, percentile); settings screen |

**Exit gate:** day-1 return ≥ 25%; runs per session ≥ 3; mobile holds 30 fps or better for a full sortie on the baseline device; mobile share of runs ≥ 35%.

### Phase 4 — Depth, polish, hardening (4 weeks)

| Track | Work |
|---|---|
| Engine | Headless bot playtests; accessibility pass; audio buses and three-layer adaptive music; flash cap; effect budgets |
| Product | Weekly challenge; seasons; cosmetics and decals; replay/ghost; share card; onboarding script; the "one thing to fix" debrief tip |

**Exit gate:** day-7 return ≥ 10%; parity, golden-run, determinism and abuse suites all green; a recorded run replays headless with a matching score; accessibility checklist passed.

### Why this order works

- The Phase 1 product work (combo, retry, heat) is a week of effort and changes what players feel immediately, which buys the patience for the Phase 2 engineering that does not.
- The Phase 2 engineering work (spatial hash, director, objectives) is *also* the content engine the ladder needs — so the two tracks converge instead of competing.
- The Phase 2 trust work cannot be deferred past the first leaderboard with real players in it, which is why it sits with the objectives rather than in a later "security" phase.

---

## 14. Decisions to lock before implementation

Merged from ES §16 and v1's open questions. Each has a ruling above; the point of this table is that each must be written into the repository as a one-line decision record, with a date and an owner.

| # | Decision | Ruling | Where |
|---|---|---|---|
| 1 | Aircraft identity | A-10 Warthog, product name AirWay | §3.1 |
| 2 | Persistence authority | Go + durable DB; Firebase Auth only | §9.2 |
| 3 | Mission completion | Primary objective **and** extraction, with extraction physically closed until the objective is met | §C7, §4.2 |
| 4 | Endless failure | Aircraft destruction is the failure condition; squad survival is a score objective, not a life condition | §4.2 |
| 5 | Simulation step and overload | 1/60 s, 5-step catch-up cap, lag counter | §5.1 |
| 6 | Entity caps | Desktop and mobile columns of §5.4 | §5.4 |
| 7 | Seed ownership | Server issues at run start; daily derived from the date; layout hash validated on finish | §9.4 |
| 8 | Score authority | Go evaluator canonical; client preview tested for parity | §4.6 |
| 9 | Supported devices | Desktop integrated GPU 1080p; Snapdragon 7-series Android; mobile gameplay is a **release requirement** | §10 |
| 10 | Upgrade scope | Run-specific, two picks per sortie, never persistent; persistence only via XP tiers, and those are Career-only | §4.7, §7.3 |
| 11 | Combo break rule | Friendly fire and 3.8 s inactivity only; damage does not break | §4.7 |
| 12 | Per-shot cost | Heat gauge, no score tax; accuracy bonus at debrief | §4.5 |
| 13 | Monetisation | None in v1 — no shop, no lives, no ads | §7.4 |
| 14 | Team shape | If solo: Phases 0–1 only, then reassess. Phases 2–4 need a second pair of hands | §13 |

---

## 15. Risks

| Risk | Impact | Mitigation | Owner track |
|---|---|---|---|
| Engine refactor changes combat feel | High | Baseline runs recorded first; vertical slices; feel-check every phase | Engine |
| Spatial hash misses collisions | High | Property tests plus the retained narrow-phase test | Engine |
| Two tracks drift apart | High | Phase gates are shared: no phase closes until both tracks pass | Both |
| Retention work ships without the trust work | High | They are in the same phase (2) on purpose | Product |
| Determinism breaks across versions | Medium | Generator version stored in every run record | Engine |
| Too many enemy roles confuse players | Medium | Two or three distinct roles per category first; comprehension test in §16 | Product |
| Upgrade stacking breaks balance | Medium | Cap of two picks, no duplicates, upgrade IDs in the run record | Product |
| Touch controls obscure play | Medium | Bottom 20% reserved, configurable layout, tutorial before first mobile run | Product |
| A phase ships only one track | Medium | Written into the roadmap rule; reviewed at every gate | Both |
| Solo developer burns out on Phase 2 | Medium | Phases 0–1 deliver a shippable game; 2–4 are optional in that scenario | Both |

---

## 16. Definition of done

**Product test (from ES, kept):** after every sector the player can say what the objective was, which threat mattered most, what decision they made, and what they want to try differently.

**Retention test (added):** after a session the player can say what they are close to — the next star, the next grade, the next league band — in one sentence without opening a menu.

**Engineering test (from ES, kept):** after every new encounter or enemy type the simulation remains deterministic where intended, bounded in resource use, measurable, testable, and independent of rendering cadence.

**Trust test (added):** a forged identity, a replayed run and an impossible counter set are all rejected, and the rejection is visible in the audit log.

---

## Appendix A — Every tuning number

| Setting | Value |
|---|---|
| Combo tiers | ×1.0 / ×1.5 / ×2.0 / ×2.5 / ×3.0 at combo 0 / 10 / 25 / 50 / 100 |
| Combo decay | 3.8 s timer + 0.75 s grace tail |
| Combo bank | 25 points per step, halved on death |
| Multiplier cap | ×3.0 at combo 150 |
| Points | kill 5 · tank 50 · bunker 150 · bomb 40 · assist 10 · graze 15 · cancel 25 · weak point +50% · multi-bomb +100 |
| Objective points | primary 1,000 · secondary 400 · skill challenge 600 · sector grade 0–800 |
| Penalties | friendly fire −500, never multiplied; no time penalty; no per-round penalty |
| Accuracy bonus | 200 per 10% of hit rate above 25% |
| Heat | 100 rounds to overheat, 1.2 s forced cooldown, 12 rounds/s cooling |
| Bomb rack | 3 slots, 3.0 s reload each, 7.2 m blast (T2 → 2.2 s, T3 → +20%) |
| Evade | 4.2 s cooldown, 0.46 s roll (T1 → 3.4 s) |
| Flow | 100 to trigger; +22 bunker, +9 graze, +3 kill |
| Overdrive | 1.2 s at 30% time, 8 s effect (Shield 10 s) |
| Shield charge | 1 per combo tier reached, max 3 held |
| Sortie | 8 sectors × 64 units at 6.6 units/s |
| Sector objectives | 1 primary, 2 secondary, 1 skill challenge |
| Threat budget | rifleman 1 · heavy 3 · scout 1 · flanker 2 · elite 5 · AA tank 6 · armour hunter 5 · artillery 7 · flak bunker 8 · command bunker 12 |
| Upgrade draft | sectors 2 and 5 only, 3 choices, no duplicates |
| Ladder | 40 sorties, 4 operations of 10, boss at each tenth |
| Stars | complete / no friendly fire + 50% squads / ace score |
| Daily | 3 attempts, 24 h, 00:00 IST, date-derived seed |
| Streak | 7-day track, 1 forgiven day per week, pauses not resets |
| League | 30 players, best 5 runs, top 7 up, bottom 7 down, Monday reset |
| XP | kill 1 · tank 5 · bunker 15 · graze 3 · bomb 8 · sector 20 · star 50 |
| Rulesets | Standard (T0, all boards) · Career (upgrades, separate boards) |
| Simulation | 1/60 s step, 5-step catch-up cap, 10–20 Hz HUD snapshots |
| Spatial hash | 8–12 unit cells, swept broad phase, explicit masks |
| Caps (desktop / mobile) | soldiers 420/160 · projectiles 360/140 · danmaku 320/120 · particles 640/240 · pines 220/90 · rocks 180/70 · craters 110/40 · pickups 32/16 · bombs 16/8 |
| Performance gates | tick p95 5 ms desktop / 8 ms mobile; 60 fps target, 30 fps floor |
| Session targets | run 75–110 s · 3.2 runs/session · 8–12 min · retry < 2 s · first shot < 12 s |
| Retention targets | D1 30% · D7 12% · sortie 1 completion 85% |

---

## Appendix B — Rejected, and why

| Rejected | Source | Reason |
|---|---|---|
| Lives / energy gating | Candy Crush pattern | Pure friction without a shop; breaks the two-second retry loop everything depends on |
| Interstitial ads | Both reference games | Same reason, plus it makes a score-driven game feel cheap |
| Purchase-only revive | Both reference games | A paywall inside the most dramatic moment in the game is how reviews are lost. Earned-currency revive only, and it is not in v1 |
| Streak-shaming notifications | Both | Converts once, churns after |
| Twin-stick as the default touch scheme | ES §10.4 | Wrong model for a one-thumb audience; kept as an advanced option |
| Seven upgrade picks per run | ES §9.3 | Seven modal interruptions in eighty seconds turns a reflex game into a menu game |
| Per-second time penalty | Current build | Taxes the highest-skill action (slow precision flight) and teaches rushing |
| Per-round score tax | Current build | An invisible tax on the core verb; replaced by heat |
| Combo breaks on damage | ES §8.3 (as an option) | Compounds a loss and teaches caution over skill |
| ×2.0 multiplier ceiling | ES §8.3 (as an example) | A great run becomes indistinguishable from a good one |
| Full server-side re-simulation | Anti-cheat temptation | Months of work for a threat that tokens, checkpoints and bounds already price out |
| Two authoritative stores | Current build | Guaranteed divergence; one writer only |
| `Verified` flag from a NaN check | Current build | A flag that means nothing, displayed as if it meant something |

---

## Appendix C — Provenance

| Section | Primary source |
|---|---|
| §1 critique | this document |
| §2 conflict register | this document |
| §3 product definition | v1, with ES's identity finding |
| §4.1 session states | ES §5 |
| §4.2 sector objectives | ES §4.2, extended with the closed-extraction rule |
| §4.3–4.4 encounters | ES §6.3–6.4, plus the threat budget |
| §4.5 heat gauge | merge of ES §8.2 and v1 §A6 |
| §4.6 scoring | merge of v1 §B3 and ES §8.2 |
| §4.7 combo and choices | v1 §B3–B4, with ES's authority requirement |
| §4.8 pickups | ES §9.2 |
| §5 simulation | ES §6.5–7.3, with numeric gates added |
| §6 interfaces | ES §10 + v1 §C1–C13 |
| §7 retention | v1 §B5–B9 |
| §8 architecture | ES §11 |
| §9 backend | ES §12 + v1 §D4, persistence decided |
| §10 performance | ES §13, numbers added |
| §11 telemetry | v1 §D9 |
| §12 testing | ES §14 + v1 §D10 |
| §13 roadmap | merge of ES §15 and v1 §Part E |
| §14 decisions | ES §16 + v1 §Appendix |

**Basis:** the project digest (43 files) and the engineering specification supplied with it. Every figure attributed to "the current build" was read from those two sources. Nothing in this document has been implemented or playtested.
