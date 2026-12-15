# TimeOut: Warthog

## Gameplay, Mob Processing, UI/UX and Technical Architecture Design

**Document type:** Product and Engineering Design Specification\
**Status:** Proposed target architecture\
**Scope:** Existing TimeOut: Warthog project review and recommended
redesign\
**Audience:** Game developers, gameplay engineers, frontend engineers,
backend engineers, QA, and coding agents

------------------------------------------------------------------------

## 1. Executive summary

TimeOut: Warthog has a useful foundation: a Three.js-based 3D combat
experience, React interface, instanced rendering, procedural audio,
Firebase integration, and a Go backend. The most important improvement
is not simply adding more enemies, effects, or interface decoration. It
is to make the game's simulation, mission structure, progression, and
technical systems work together as a coherent product.

The recommended direction is an arcade action game with:

1.  **Readable, purposeful combat:** enemies have roles, squads, attack
    patterns, and clear telegraphs.
2.  **Objective-driven sectors:** each sector has a primary objective,
    optional objectives, and a skill challenge. Reaching the end of the
    map alone should not automatically mean the mission was completed
    successfully.
3.  **A reliable simulation:** fixed-timestep updates, bounded entity
    lifetimes, spatial queries, collision broad-phase filtering, and
    deterministic mission generation.
4.  **A replay loop:** short-term combat goals, between-sector upgrades,
    and long-term pilot progression.
5.  **A clearer interface:** a focused launch experience, grouped combat
    HUD, proper touch controls, useful pause/settings flows, and a
    debrief that explains progress.
6.  **A trustworthy backend:** authenticated score submissions, durable
    persistence, one authoritative score store, and meaningful
    validation rather than a client-controlled "verified" flag.
7.  **A modular architecture:** separate simulation, encounter
    direction, combat, progression, rendering, input, React UI, and
    backend services.

This document describes the target design and implementation
requirements. It is a source-informed architecture proposal, not a claim
that the proposed systems have already been implemented or playtested.

### 1.1 Priority order

  -----------------------------------------------------------------------
  Priority                Area                    Why it comes first
  ----------------------- ----------------------- -----------------------
  P0                      Simulation correctness  Prevents runaway work,
                          and mob-processing      inconsistent timing,
                          performance             and unreliable combat

  P0                      Mission completion and  Gives every sortie a
                          failure rules           meaningful purpose

  P0                      Score integrity and     Protects rankings and
                          backend security        player data

  P1                      Encounter director and  Makes combat varied
                          enemy-role design       without relying on raw
                                                  enemy counts

  P1                      HUD, touch controls,    Makes the game
                          pause and debrief       understandable and
                                                  playable across devices

  P1                      Session/runtime         Makes future features
                          architecture            maintainable

  P2                      Upgrade draft, pickups, Adds replayability
                          achievements and        after the core loop is
                          challenges              reliable

  P2                      Visual polish, quality  Improves presentation
                          tiers and telemetry     and supports
                                                  optimization
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 2. Product goals and design principles

### 2.1 Product goals

-   Make a sortie understandable within the first few seconds.
-   Give the player a meaningful decision or tactical objective in every
    sector.
-   Make each enemy type behave differently enough that target priority
    matters.
-   Reward skillful play without punishing experimentation so severely
    that players stop trying.
-   Make a short session satisfying while allowing longer campaign and
    endless sessions.
-   Support keyboard, mouse, touch, and varied screen sizes.
-   Keep rendering performance and simulation complexity predictable as
    entity counts rise.
-   Make scores and pilot progression persistent and resistant to
    trivial client-side manipulation.

### 2.2 Design principles

**Clarity before density.** More entities are not automatically more
fun. Every threat must be visible, distinguishable, and understandable.

**Variety before scaling.** Increase challenge by changing encounter
composition, timing, formations, and attack patterns---not only by
increasing health or counts.

**Player agency.** Offer meaningful choices through target priority,
optional objectives, upgrades, and pickup types.

**Fair failure.** Communicate incoming threats and explain why a run
ended. Do not hide unavoidable damage in visual noise.

**Bounded systems.** Every simulation collection, particle system,
projectile pool, and event queue needs a limit or cleanup policy.

**Deterministic where useful.** A run seed should reproduce sector
layouts and encounter configurations for debugging, daily challenges,
and score validation.

**Separate concerns.** The simulation decides what happened; the
renderer displays it; React presents the current game state; the backend
validates and stores results.

------------------------------------------------------------------------

## 3. Existing project assessment

The reviewed project uses Next.js 16, React 19, Three.js, React Three
Fiber/drei, Motion, Tailwind CSS 4, Firebase authentication/Firestore,
and a Go backend. The principal game files include `src/App.tsx`,
`src/game/engine3d.ts`, `src/game/types.ts`, `src/game/ranking.ts`,
`src/game/goClient.ts`, `src/game/storage.ts`, and `src/game/audio.ts`.
The interface includes briefing, tactical HUD, pause, debrief, and
leaderboard components.

### 3.1 Strengths to preserve

-   Three.js and `InstancedMesh` provide a useful foundation for
    rendering many repeated units.
-   Terrain and geometry data already use performance-conscious
    representations in places.
-   The game has a dedicated engine rather than placing all simulation
    logic inside React components.
-   The procedural Web Audio implementation is a useful basis for
    responsive action audio.
-   Firebase authentication and Firestore can support accounts and
    persistent player records.
-   The Go backend can handle server-side score evaluation, ranking
    logic, and deterministic terrain/sector data.
-   The existing debrief, briefing, leaderboard, and pilot-profile
    concepts provide a useful product structure.

### 3.2 Main architectural problems identified

1.  `Warthog3DEngine` is too broad: simulation, enemy AI, projectiles,
    collision, effects, camera, rendering, and input are tightly
    coupled.
2.  Sortie mode initializes all eight sectors at run start, increasing
    the amount of live world state and making cleanup important.
3.  Sector spawning uses `Math.random()` even though the Go backend
    already has deterministic sector-blueprint functionality.
4.  Soldier targeting uses repeated nearest-opponent scans. Tank
    targeting scans the soldier collection for nearby friendlies.
5.  Projectile collision paths repeatedly scan large entity arrays. Bomb
    explosions also inspect multiple full collections.
6.  Entity pruning is not consistently applied across modes. Sortie mode
    does not use the same pruning path, and living friendly units can
    remain retained in endless mode.
7.  Some tank and bunker work, such as terrain-height lookup, occurs
    before the entity is confirmed to be in an active simulation range.
8.  The update loop is tied to rendering cadence rather than a clean
    fixed simulation clock.
9.  Mission completion is substantially based on reaching the finish
    line rather than satisfying a mission objective.
10. Combo is tracked and displayed, but it does not function as a
    meaningful score multiplier.
11. The HUD hides some information at smaller breakpoints rather than
    deliberately redesigning the information hierarchy.
12. Touch input is not treated as a complete first-class control scheme.
13. Go leaderboard/profile storage uses in-memory maps and is therefore
    not durable across process restarts.
14. The Go endpoints accept user-supplied UID values without a
    demonstrated Firebase ID-token verification layer.
15. The client can fall back to its own score result if the Go score
    service is unavailable, creating inconsistent trust and persistence
    paths.
16. Frontend quality gates are limited: the reviewed package has no
    frontend test script, and TypeScript strict mode is disabled.

These findings should be rechecked against the current branch before
implementation because the codebase may have changed since the review.

------------------------------------------------------------------------

## 4. Target gameplay loop

The game should have three connected progression layers.

### 4.1 Moment-to-moment combat loop

1.  The player enters a readable combat space.
2.  The encounter introduces a recognizable threat.
3.  The player chooses a target or evasive response.
4.  Accurate attacks, efficient target selection, dodging, and objective
    progress produce rewards.
5.  A short breather or pickup gives the player a chance to recover and
    prepare for the next threat.

The player should understand what is dangerous, what is valuable, and
what action is available.

### 4.2 Sector loop

Each sector contains:

-   One mandatory primary objective.
-   Two optional secondary objectives.
-   One skill challenge or combat mastery condition.
-   An encounter sequence with a clear opening, escalation, and
    resolution.
-   A sector result that records success, optional objective completion,
    allies saved, and combat performance.

Example sector:

  -----------------------------------------------------------------------
  Element                             Example
  ----------------------------------- -----------------------------------
  Primary objective                   Destroy the command bunker

  Secondary objective A               Destroy two armoured vehicles

  Secondary objective B               Keep at least six friendly units
                                      alive

  Skill challenge                     Reach a 10-hit combo without
                                      friendly fire

  Completion                          Primary objective achieved and
                                      extraction boundary reached

  Result                              Medal, score, XP, and upgrade
                                      selection
  -----------------------------------------------------------------------

Do not require the player to eliminate every enemy. Optional objectives
should create interesting decisions rather than turn every sector into a
cleanup exercise.

### 4.3 Career loop

A sortie should contribute to persistent pilot progression:

-   Pilot XP and rank.
-   Medals and achievements.
-   Best score and best sector.
-   Accuracy, bomb efficiency, and survival records.
-   Weapon-specific records.
-   Cosmetic unlocks and aircraft presentation options.
-   Daily/weekly seeded challenges.
-   Personal-best comparisons.

Progression should reward play, not create paid power advantages or
punitive time-limited pressure.

------------------------------------------------------------------------

## 5. Mission and session state design

Replace implicit transitions spread across UI and engine code with an
explicit session state machine.

### 5.1 Recommended states

``` text
BOOT
  -> LOADING
  -> TITLE
  -> BRIEFING
  -> COUNTDOWN
  -> PLAYING
       -> PAUSED
       -> SECTOR_COMPLETE
       -> UPGRADE_SELECTION
       -> PLAYING (next sector)
       -> MISSION_COMPLETE
       -> GAME_OVER
  -> DEBRIEF
  -> TITLE
```

Additional states may include `SUBMITTING_RESULT` and
`RESULT_SUBMISSION_FAILED` so a network delay does not block the local
debrief.

### 5.2 Transition rules

-   `BOOT -> LOADING`: required assets and services begin
    initialization.
-   `LOADING -> TITLE`: the game is ready or has entered a supported
    fallback mode.
-   `BRIEFING -> COUNTDOWN`: the player explicitly launches a mode.
-   `COUNTDOWN -> PLAYING`: input is enabled and simulation time begins.
-   `PLAYING -> PAUSED`: player pauses, browser tab becomes hidden, or a
    supported interruption occurs.
-   `PLAYING -> SECTOR_COMPLETE`: the sector's primary objective and
    sector-exit conditions are met.
-   `SECTOR_COMPLETE -> UPGRADE_SELECTION`: campaign/sortie mode offers
    a run-specific upgrade.
-   `UPGRADE_SELECTION -> PLAYING`: player chooses an upgrade and the
    next encounter begins.
-   `PLAYING -> MISSION_COMPLETE`: final mission objectives are
    satisfied and extraction is reached.
-   `PLAYING -> GAME_OVER`: aircraft destruction or a mode-specific
    failure condition occurs.
-   `MISSION_COMPLETE/GAME_OVER -> DEBRIEF`: final result is assembled
    and submitted.
-   `DEBRIEF -> TITLE`: player returns to the main menu or starts a new
    run.

### 5.3 Mode-specific rules

**Sortie/campaign mode** - Use a finite sector sequence. - Define a
primary objective for every sector. - Complete the final mission
objective before declaring victory. - Offer upgrades between sectors. -
Preserve run-specific upgrades only for that run.

**Endless mode** - Aircraft destruction is the primary failure
condition. - Friendly-unit survival can remain an optional score
objective, not the only reason the mode ends. - Introduce milestone
encounters, escalating threat compositions, and periodic bosses. -
Provide a clear milestone result and personal-best comparison.

------------------------------------------------------------------------

## 6. Mob processing and encounter architecture

This is the highest-priority gameplay engineering area after mission
correctness. The objective is to replace repeated full-world scans and
identical unit behaviour with bounded, local, role-based simulation.

### 6.1 Current mob-processing bottlenecks

The current engine's soldier update builds active friendly/enemy lists
and uses nearest-opponent searches. This creates repeated work as the
number of soldiers grows.

Tank updates search the soldier collection for nearby friendly targets.
Terrain-height lookups are performed before activity/range checks in
parts of tank and bunker processing.

Projectile processing repeatedly checks entity arrays for collision
candidates. Different projectile types scan soldiers, tanks, bunkers, or
friendly units; bomb detonations also inspect multiple collections. This
can approach a cost proportional to projectiles multiplied by world
entities.

The current logic also gives many soldiers substantially similar
movement and firing behaviour. That makes the battlefield look populated
without producing enough tactical variation.

### 6.2 Target mob-system pipeline

``` text
Sector Data
    |
    v
Encounter Director
    |
    v
Squad Spawner -----> Spawn Budget / Active Caps
    |
    v
Squad AI
    |
    +----> Unit AI / Role Behaviour
    |
    v
Simulation World
    |
    +----> Spatial Index
    |
    +----> Targeting Queries
    |
    +----> Projectile Broad Phase
    |
    +----> Collision / Damage Resolution
    |
    v
Gameplay Events
    |
    +----> Objectives
    +----> Score / Combo
    +----> Audio / VFX
    +----> HUD Snapshot
```

### 6.3 Encounter Director

Create an `EncounterDirector` responsible for choosing and scheduling
combat encounters. It should not create Three.js meshes.

Responsibilities:

-   Read sector configuration and current run difficulty.
-   Choose an encounter pattern.
-   Select enemy squad composition and spawn positions.
-   Respect active enemy, projectile, and effect budgets.
-   Schedule reinforcements and attack windows.
-   Create breathers between intense encounters.
-   Introduce elite enemies and bosses at designed milestones.
-   Emit encounter-start, objective-progress, and encounter-complete
    events.

The director should use a seeded random generator. A given mission seed
and game version should reproduce the same encounter plan.

### 6.4 Encounter catalogue

Start with a small set of distinct patterns rather than dozens of
shallow variants.

  -----------------------------------------------------------------------
  Encounter               Composition             Player decision
  ----------------------- ----------------------- -----------------------
  Infantry advance        Several infantry squads Clear a group quickly
                          advancing in lanes      or preserve ammunition

  Armour column           Tanks protected by      Prioritize
                          infantry                anti-air/armour threat
                                                  or support units

  Flak corridor           Bunkers and anti-air    Time movement and
                          units create dangerous  choose priority targets
                          lanes                   

  Crossfire               Multiple groups attack  Choose a safe route and
                          from different lateral  target order
                          positions               

  Elite assault           Fewer, tougher units    Recognize telegraphs
                          with stronger behaviour and exploit openings

  Command encounter       Protected command       Remove support or
                          bunker with supporting  attack the objective
                          units                   directly

  Sector commander/boss   Distinct attack phases  Learn and respond to a
                          and clear weak points   pattern
  -----------------------------------------------------------------------

### 6.5 Squad hierarchy

Use a three-level model:

1.  **Encounter level:** controls when and where squads enter.
2.  **Squad level:** controls formation, shared target, movement intent,
    and morale/state.
3.  **Unit level:** executes movement, firing, health, and role-specific
    behaviour.

A squad should have: - Stable squad ID. - Faction. - Role/composition. -
Leader ID. - Formation type. - Current objective or target. - Current
tactical state. - Member IDs. - Spawn seed or deterministic
configuration.

Initial squad states can be: - `ADVANCE` - `HOLD` - `ENGAGE` - `FLANK` -
`RETREAT` - `SUPPRESSED` - `DESTROYED`

Do not implement complex pathfinding for every unit in the first
iteration. Use lane/formation movement and local steering first.

### 6.6 Unit roles

**Enemy infantry** - Rifle infantry: basic ranged pressure. - Heavy
infantry: slower, higher durability, more dangerous sustained fire. -
Scout: moves quickly and attempts to reposition. - Flanker: enters from
a side lane and pressures predictable player movement. - Elite:
telegraphed special attack or defensive behaviour.

**Friendly infantry** - Formation follower: maintains a position
relative to the squad leader. - Support unit: contributes damage to a
designated target. - Rescue/escort unit: survival contributes to an
optional objective. - Squad leader: provides formation cohesion and a
clear squad state.

**Tanks** - Anti-air tank: targets the aircraft with readable attack
telegraphs. - Armour hunter: prioritizes friendly ground units. - Heavy
tank: has armour/weak-point mechanics and slower attacks. - Artillery:
attacks a marked ground zone after a warning period.

**Bunkers** - Flak bunker: anti-air area denial. - Command bunker:
primary objective or encounter coordinator. - Radar bunker: supports
enemy targeting/range. - Ammunition bunker: buffs nearby hostile
units. - Shield bunker: protects a group until its support system is
destroyed.

Start with two or three clearly different roles per category. Add more
only when they create a real gameplay decision.

### 6.7 Spatial hashing

Implement a 2D spatial hash over the ground plane (X/Z). A starting cell
size around 8--12 world units is a tuning value, not a universal
constant.

Store entity IDs in grid cells. Update an entity's cell when it crosses
a cell boundary.

Use spatial queries for: - Nearest target candidate collection. -
Soldier/tank targeting. - Projectile collision broad phase. -
Bomb/explosion radius candidate collection. - Nearby ally and support
checks.

Collision should have two stages:

1.  **Broad phase:** retrieve entities in the projectile's swept region
    or nearby cells.
2.  **Narrow phase:** run the existing precise geometry/distance test on
    those candidates.

Do not run a full scan of every entity for every projectile.

### 6.8 Projectile and collision processing

Recommended update sequence:

1.  Advance projectile position.
2.  Compute its swept segment or swept bounds for this tick.
3.  Query relevant spatial cells.
4.  Filter candidates by projectile type, faction, and collision mask.
5.  Run narrow-phase collision tests.
6.  Resolve the first valid hit or permitted multi-hit behaviour.
7.  Emit a damage/hit event.
8.  Return the projectile to its pool when expired or consumed.

Use explicit collision masks/categories, for example: -
`PLAYER_PROJECTILE` - `ENEMY_PROJECTILE` - `FRIENDLY_UNIT` -
`ENEMY_UNIT` - `ARMOURED_TARGET` - `STRUCTURE` - `PICKUP` - `TERRAIN`

Define friendly-fire rules in one place and test them. Do not duplicate
faction filtering across unrelated projectile branches.

### 6.9 Bomb and explosion processing

-   Query only spatial cells overlapping the explosion radius.
-   Use squared-distance checks to avoid unnecessary square roots.
-   Define damage falloff and target-specific modifiers.
-   Emit one explosion event with a list of resolved hits rather than
    letting the visual effect own gameplay damage.
-   Ensure one bomb cannot accidentally apply damage multiple times to
    the same entity in the same detonation.
-   Keep damage calculation independent of VFX lifetime.

### 6.10 Active range and cleanup

Every entity type needs a lifecycle policy:

-   Spawned.
-   Active.
-   Inactive/out of simulation range.
-   Destroyed.
-   Recycled or removed.

Use a simulation activation radius and a separate render visibility
policy. A unit outside the active radius should not run expensive target
selection or terrain queries.

Important cleanup requirements: - Apply pruning consistently in sortie
and endless modes. - Do not retain every living friendly forever merely
because it is alive. - Keep a bounded count of surviving allies for
objective and score purposes. - Remove or recycle dead units after their
gameplay and visual aftermath completes. - Do not let projectiles,
particles, explosions, and temporary effects accumulate indefinitely. -
Keep objective counters separate from live entity arrays so removing an
off-screen unit does not corrupt mission results.

### 6.11 Object pooling and budgets

Pool frequently created objects: - Projectiles. - Particles. -
Explosions. - Hit markers. - Temporary decals. - Reusable event payloads
where profiling justifies it.

Set explicit caps: - Maximum active projectiles by category. - Maximum
active particles/effects. - Maximum active enemy units. - Maximum active
friendly units. - Maximum retained off-screen entities.

When a cap is reached, use a deliberate policy: reject low-priority
cosmetic effects first; never silently drop critical gameplay events.

### 6.12 Data-driven sector definitions

Sector composition should be configuration, not a set of hard-coded
spawn loops.

A sector definition should include: - `sectorId` - `seed` -
`difficulty` - `terrainProfile` - `primaryObjective` -
`secondaryObjectives` - `skillChallenge` - `encounters` -
`spawnBudget` - `activeEntityCaps` - `pickupRules` - `exitCondition` -
`rewardProfile`

Use the Go deterministic sector blueprint capability as a source of
deterministic sector configuration if it fits the final ownership model.
Avoid a network request for every simulation tick. Fetch or generate the
blueprint at mission/sector setup time, validate it, then let the local
simulation run.

### 6.13 Mob-system acceptance criteria

-   Target acquisition does not scan every unit for every unit on every
    tick.
-   Projectile collision does not scan all world entities for every
    projectile.
-   Bomb damage checks only nearby candidates.
-   Out-of-range entities do not perform expensive AI or terrain work.
-   Sortie and endless modes both enforce cleanup and active caps.
-   Identical seeds produce identical sector and encounter
    configurations for the same game version.
-   Enemy roles produce measurably different behaviour and readable
    telegraphs.
-   Performance telemetry shows entity counts and collision candidate
    counts.
-   A stress test with the maximum supported active population remains
    within the chosen frame/simulation budget on the target baseline
    device.

------------------------------------------------------------------------

## 7. Simulation clock and runtime

### 7.1 Fixed timestep

The current update cadence is influenced by rendering and callback
scheduling. Replace this with a fixed-step simulation clock.

Recommended starting point: - Simulation step: 1/60 second. - Render:
browser animation cadence. - Accumulator: stores elapsed wall-clock time
and executes zero or more fixed simulation steps. - Interpolation:
renderer blends between previous and current simulation snapshots. -
Catch-up cap: limit the number of simulation steps per render frame to
prevent a spiral of death; define a deliberate overload policy.

The simulation should not slow down merely because rendering becomes
slower. Conversely, it should not attempt unlimited catch-up after a
long browser stall.

### 7.2 Runtime responsibilities

`GameRuntime` should: - Start and stop a run. - Own the fixed clock. -
Advance simulation systems in a defined order. - Handle pause/resume and
tab visibility. - Publish immutable snapshots/events to the UI. -
Coordinate sector transitions. - Ensure a run is finalized once.

### 7.3 Suggested update order

``` text
1. Apply queued player commands
2. Update encounter director
3. Update squad intent
4. Update unit movement and firing
5. Update tanks and structures
6. Advance projectiles
7. Resolve collisions and damage
8. Update bombs and explosions
9. Update pickups
10. Evaluate objectives and mission state
11. Update score/combo/progression events
12. Update gameplay effects
13. Publish snapshot when required
```

The exact order should be documented and tested because changing it can
change gameplay outcomes.

------------------------------------------------------------------------

## 8. Score, combo and reward design

### 8.1 Problems in the current scoring model

The reviewed constants include rewards for enemy kills, tanks, bunkers,
direct bomb hits, grazes, bullet cancellation, friendly fire penalties,
bullet-fired penalties, elapsed-time penalties, and surviving
friendlies.

The current combo is tracked, but it is not applied as a meaningful
score multiplier. A combo timer and display alone do not create a
satisfying mastery system.

Per-shot penalties and continuous time penalties can make the player
feel punished for using the core weapon or exploring a combat encounter.
A large friendly-fire penalty is useful as a deterrent, but it should be
paired with clear feedback and a fair recovery path.

### 8.2 Recommended scoring categories

Keep score readable and tied to player decisions:

-   Objective completion.
-   Enemy threat eliminated.
-   Precision/weak-point hit.
-   Multi-target bombing.
-   Threat interception or bullet cancellation.
-   Graze/evasion skill.
-   Combo milestone.
-   Friendly units protected.
-   Optional objective completion.
-   Sector completion grade.

Avoid charging score for every normal cannon shot. If ammunition is
intended to be a resource, represent it as ammunition/heat/reload
gameplay rather than an invisible score tax.

### 8.3 Combo design

Recommended behaviour: - Combo increases on valid combat actions. -
Different actions can contribute, but repeated trivial actions should
not farm the same reward indefinitely. - Combo timer refreshes on
meaningful actions. - At clear thresholds, show a milestone and apply a
bounded score multiplier. - Friendly fire, taking damage, or long
inactivity can reduce/reset combo according to documented rules. - The
HUD should show the active multiplier and what action will preserve it.

Example threshold model (tune through playtesting):

  Combo   Reward
  ------- ------------------------------
  5       Small score bonus
  10      x1.25 multiplier
  20      x1.5 multiplier
  35      x2.0 multiplier
  50      Mastery medal/progress event

The multiplier must be implemented in the authoritative score
calculation, not only in the HUD.

### 8.4 Score authority

Keep one canonical scoring specification. The TypeScript client and Go
service must not drift. Either: - Generate both implementations from one
versioned score configuration; or - Make Go the canonical evaluator and
add automated parity tests for the client preview.

The client may show an estimated live score, but the submitted result
must be evaluated by the authoritative path.

------------------------------------------------------------------------

## 9. Weapons, pickups and upgrades

### 9.1 Weapon identity

The cannon, bombs, EMP, and evasive manoeuvres should each solve
different problems.

-   Cannon: reliable sustained damage and precision.
-   Bomb: high-impact area damage and structure/armour counter.
-   EMP: control/disruption, opening a window against dangerous groups.
-   Barrel roll/evasion: defensive skill with a clear cooldown or
    resource cost.

Do not let one weapon become the universally correct solution for every
target.

### 9.2 Pickup types

Replace a universal pickup effect with a small set of distinct pickup
types:

  -----------------------------------------------------------------------
  Pickup                  Effect                  Decision it creates
  ----------------------- ----------------------- -----------------------
  Repair                  Restores a limited      Recover after taking
                          amount of hull          damage

  Ammunition/ordnance     Restores a bomb or      Prepare for an
                          weapon resource         armour/structure
                                                  encounter

  Flow/energy             Restores EMP or special Save or use control
                          ability charge          ability

  Shield                  Temporary damage        Cross a dangerous lane
                          protection              

  Overdrive               Short weapon/handling   Use during a high-value
                          boost                   window

  Score cache             Bonus score or combo    Take a risk for a score
                          support                 reward
  -----------------------------------------------------------------------

Use a small drop budget and clear visual distinction. Avoid flooding the
playfield with rewards.

### 9.3 Between-sector upgrade draft

At sector completion, offer three randomized but seed-determined upgrade
choices. The player selects one.

Example upgrades: - Cannon: improved damage or heat efficiency. -
Bombing system: improved targeting/CCIP or blast control. - EMP: faster
charge or larger disruption radius. - Aircraft: additional armour or
improved recovery. - Support: improved friendly squad resilience. -
Utility: pickup attraction or one additional ordnance reserve.

Rules: - Upgrades are run-specific in campaign/sortie mode. - Choices
should be mutually understandable and meaningfully different. - Avoid
stacking upgrades into an unbounded power curve. - Provide a short
description of the effect before selection. - Store the selected upgrade
IDs in the run record for result validation.

------------------------------------------------------------------------

## 10. Interface and UX redesign

### 10.1 Product identity consistency

The reviewed briefing copy refers to a `JF-35 Akatsuki` while the
project identity and gameplay describe a Warthog/A-10-style aircraft.
Choose one aircraft identity and align: - Product title. - Briefing
copy. - Hangar model. - HUD labels. - Mission narrative. - Debrief. -
Leaderboard and pilot profile.

This is a product coherence issue, not merely a text correction.

### 10.2 Main navigation

The current briefing screen contains a large amount of information in
one view: aircraft presentation, camera presets, afterburner toggle,
system inspection, game modes, launch controls, keyboard/mouse
instructions, leaderboard, and scoring information.

Reorganize it into focused destinations:

1.  **Home:** primary launch action, last run, featured challenge.
2.  **Campaign/Sortie:** mode selection, mission briefing, difficulty.
3.  **Hangar:** aircraft inspection, cosmetic presentation, camera
    controls.
4.  **Armory:** weapons and upgrade explanations.
5.  **Challenges:** daily/weekly seeded missions.
6.  **Records:** leaderboard, personal bests, medals.
7.  **Settings:** audio, graphics, controls, accessibility.

Do not force a new player to understand every system before their first
launch. Put advanced information behind clearly named destinations.

### 10.3 HUD information architecture

Group the HUD into four stable regions:

**Mission** - Sector name/number. - Primary objective. - Objective
progress. - Optional objective indicators. - Encounter/boss status.

**Combat** - Current combo and multiplier. - Threat warnings. -
Kills/target progress. - Special ability status.

**Aircraft** - Hull/health. - Bomb/ordnance count. - EMP/special
resource. - Weapon state if heat/ammo is introduced.

**Navigation** - Heading/airspeed if it affects decisions. - Extraction
direction or distance. - Pause/settings.

Rules: - Do not simply hide essential information at smaller
breakpoints. - Use compact labels, icons with accessible text, and
collapsible secondary details. - Make the primary objective visible at
all times. - Make warnings distinguishable from ordinary status. - Keep
score visible but subordinate to immediate survival and objective
information. - Use a dedicated center-screen feedback area for objective
updates and combo milestones.

### 10.4 Mobile and touch controls

Treat touch as a first-class control scheme, not a smaller version of
mouse input.

Requirements: - Dedicated virtual movement/aim area. - Separate fire
control. - Dedicated bomb and EMP controls. - Dedicated evasive
manoeuvre control. - Multitouch support for moving/aiming while firing
or activating an ability. - Pointer/touch capture and cancellation
handling. - Prevent accidental browser scrolling/zooming during gameplay
while preserving normal page interaction outside the game. - Provide
left-handed and right-handed layouts. - Support configurable button size
and opacity. - Provide a control tutorial before the first mobile run.

Do not hide an important action behind a keyboard-only binding.

### 10.5 Pause and settings

The pause screen should provide: - Resume. - Restart run with
confirmation. - Return to menu with confirmation. - Controls
reference. - Audio settings. - Graphics/performance settings. -
Accessibility options.

Pause automatically when the tab becomes hidden, but handle browser
lifecycle events carefully so the game cannot remain in an inconsistent
half-paused state.

### 10.6 Debrief and result experience

The debrief should answer four questions: 1. Did I complete the mission?
2. What did I do well? 3. What did I miss? 4. What did I unlock or
improve?

Recommended sections: - Final score and grade. - Primary objective
result. - Secondary objectives and skill challenge. - Medal awards. -
Combat breakdown. - Accuracy and ordnance efficiency. - Friendly units
protected. - Pilot XP and rank progress. - New unlocks/achievements. -
Personal-best comparison. - Leaderboard submission status. - Replay /
next mission / return to menu.

Do not make the player guess whether the score was submitted. Show
pending, submitted, or retry status.

### 10.7 Visual and accessibility standards

-   Use a consistent type scale and spacing system.
-   Ensure text contrast is readable over the 3D scene.
-   Avoid relying on colour alone to communicate faction or threat.
-   Use shape, icon, label, and animation together.
-   Keep motion feedback brief and avoid obstructing the aiming area.
-   Provide reduced-motion settings.
-   Make focus states visible for menus and dialogs.
-   Support keyboard navigation in all non-gameplay screens.
-   Ensure the HUD is legible at 360px mobile width and common desktop
    sizes.

------------------------------------------------------------------------

## 11. Target software architecture

### 11.1 Architectural boundary

The simulation must not depend on React components or Three.js objects.
The renderer must not decide gameplay outcomes. React should not own
individual enemy state. Backend services should not be called from the
per-frame simulation loop.

### 11.2 Proposed modules

``` text
src/
  app/
    App.tsx
    routes/
    state/
  game/
    runtime/
      GameRuntime.ts
      FixedClock.ts
      GameSessionController.ts
      GameStateMachine.ts
    simulation/
      SimulationWorld.ts
      EntityStore.ts
      SpatialHash.ts
      SimulationConfig.ts
      systems/
        AircraftSystem.ts
        SoldierSystem.ts
        TankSystem.ts
        StructureSystem.ts
        ProjectileSystem.ts
        CollisionSystem.ts
        ExplosionSystem.ts
        PickupSystem.ts
    encounters/
      EncounterDirector.ts
      SquadSpawner.ts
      SquadController.ts
      SectorDefinition.ts
      SeededRandom.ts
    combat/
      DamageResolver.ts
      WeaponSystem.ts
      TargetingSystem.ts
      CollisionLayers.ts
    objectives/
      ObjectiveSystem.ts
      ObjectiveDefinitions.ts
    progression/
      ScoreEvaluator.ts
      ComboSystem.ts
      UpgradeDraft.ts
      AchievementSystem.ts
      PilotProgression.ts
    rendering/
      ThreeRenderer.ts
      CameraController.ts
      InstancedUnitRenderer.ts
      ProjectileRenderer.ts
      EffectRenderer.ts
      TerrainRenderer.ts
    input/
      InputController.ts
      KeyboardMouseAdapter.ts
      TouchAdapter.ts
      InputBindings.ts
    audio/
      AudioController.ts
      SoundEvents.ts
    ui/
      snapshots/
      commands/
      components/
  services/
    auth/
      PlayerAccountService.ts
    leaderboard/
      LeaderboardService.ts
    results/
      ResultSubmissionService.ts
    profile/
      PilotProfileService.ts
```

This is a target organization, not a requirement to create every file
before the first refactor. Extract modules around stable
responsibilities and test seams.

### 11.3 Responsibility contracts

  -----------------------------------------------------------------------
  Module                  Owns                    Must not own
  ----------------------- ----------------------- -----------------------
  `GameRuntime`           Clock, lifecycle,       Three.js meshes, React
                          update order            layout

  `SimulationWorld`       Authoritative in-run    DOM, Firebase calls
                          entity data             

  `EncounterDirector`     Encounter plan and      Rendering and mesh
                          spawn schedule          creation

  `SpatialHash`           Local entity lookup     Damage rules

  `CollisionSystem`       Candidate filtering and HUD layout
                          hit resolution          

  `ObjectiveSystem`       Objective state and     Leaderboard persistence
                          completion              

  `ScoreEvaluator`        Score events and score  UI animation
                          rules                   

  `ThreeRenderer`         Scene, camera, meshes,  Mission success rules
                          effects                 

  `InputController`       Normalized player       Direct mutation of
                          commands                React UI

  React UI                Display snapshots and   Per-entity simulation
                          send commands           

  Backend services        Auth, validation,       Per-frame game updates
                          durable records         
  -----------------------------------------------------------------------

### 11.4 Simulation data vs rendering objects

Keep simulation entities as plain data: - IDs. - Position/velocity. -
Health/state. - Faction. - Role. - Collision category. - AI state. -
Target IDs. - Timers.

The renderer maps simulation IDs to render instances or visual objects.
A unit can be removed from simulation while its destruction effect
continues in a separate visual-effect lifecycle.

### 11.5 React integration

React should receive compact snapshots at a controlled frequency, for
example 10--20 updates per second for HUD state, rather than
re-rendering on every simulation tick.

The UI sends commands: - `pause` - `resume` - `fire` - `dropBomb` -
`activateEMP` - `evade` - `selectUpgrade` - `restart` - `exit`

The runtime validates whether a command is legal in the current session
state.

### 11.6 App-level service extraction

`App.tsx` currently coordinates too many concerns: engine lifecycle,
authentication, leaderboard, callsign, audio, and debrief flow.

Extract: - `GameSessionController` - `PlayerAccountService` -
`LeaderboardService` - `PilotProfileService` -
`ResultSubmissionService` - `AudioController` - `InputController`

The app should compose these services rather than contain their
implementation details.

------------------------------------------------------------------------

## 12. Backend, persistence and score integrity

### 12.1 Current backend risks

The reviewed Go `LeaderboardStore` uses in-memory maps for boards, UID
indexes, and profiles. A fresh backend process creates a new store, so
records are lost on restart.

The reviewed endpoints accept UID values from request bodies or query
parameters. The middleware shown handles secure headers, CORS, and
OPTIONS, but does not demonstrate Firebase ID-token verification.

The score evaluator receives client-provided counters. A `Verified`
value derived from checking whether an integer score is NaN does not
establish that a run is genuine.

The client can fall back to its own score when the Go service is
unavailable and still write to Firestore. This can create two competing
score records and inconsistent trust rules.

### 12.2 Recommended trust model

1.  Client authenticates with Firebase.
2.  Client sends Firebase ID token with the result request.
3.  Go backend verifies the token.
4.  Backend derives UID from the verified token; it never trusts a
    client-supplied UID as identity.
5.  Backend validates request schema, run ID, game version, mode,
    duration, seed, and event/counter plausibility.
6.  Backend evaluates score using the canonical rules.
7.  Backend writes to the one authoritative persistence store.
8.  Backend returns the accepted result and submission ID.
9.  Client displays accepted/rejected/pending status.

Protect profile and callsign endpoints with the same identity
verification. Apply request size limits, rate limits, and idempotency.

### 12.3 Persistence decision

Choose one authoritative persistence model.

**Option A --- Firestore is canonical** - Keep player profiles and
leaderboard records in Firestore. - Go verifies identity and evaluates
scores, then writes through a controlled server-side Firestore
integration. - Go may provide ranking computation/cache, but it must not
keep a competing authoritative copy.

**Option B --- Go database is canonical** - Use a durable database for
profiles, runs, and leaderboard records. - Firestore becomes optional
authentication or client-facing profile integration, not a second
independent score authority. - Define a migration and backup strategy.

Do not dual-write to two stores without a clear
transaction/outbox/replication design and reconciliation process.

### 12.4 Score validation and anti-cheat

A client-submitted summary is not proof by itself. Start with practical
validation: - Verified user identity. - Unique run ID and idempotent
submission. - Valid game version and mode. - Valid mission seed. -
Plausible run duration. - Counter bounds and impossible-combination
checks. - Score recomputation from validated events/counters. - Rate
limits and duplicate detection. - Audit log for rejected or suspicious
results.

For stronger validation, record a compact event stream or periodic state
checkpoints and validate it server-side. Do not attempt to move the
entire Three.js simulation to Go as the first anti-cheat measure.

Remove or rename any `Verified` flag that does not represent a real
validation process.

### 12.5 Firestore access rules and leaderboard queries

-   Public leaderboard queries should explicitly filter to public
    entries.
-   Rules should enforce authentication/visibility and bounded query
    sizes.
-   Player profiles should be owner-readable/writable according to the
    chosen data model.
-   Do not assume Firestore rules protect Go endpoints.
-   Test security rules with Firebase Emulator Suite.
-   Ensure leaderboard query indexes match actual filters and sort
    order.

### 12.6 Suggested data model

``` text
players/{uid}
  callsign
  rank
  totalXp
  createdAt
  updatedAt
  settings

players/{uid}/runs/{runId}
  mode
  gameVersion
  seed
  startedAt
  completedAt
  durationMs
  finalScore
  grade
  objectives
  combatStats
  upgrades
  validationStatus

leaderboards/{seasonId}/entries/{entryId}
  uid
  callsignSnapshot
  score
  mode
  gameVersion
  runId
  createdAt
  isPublic
  validationStatus

challenges/{challengeId}
  seed
  mode
  rulesVersion
  startAt
  endAt
```

The final schema should be adapted to Firestore query constraints or the
selected SQL database. Avoid storing unbounded event arrays in one
document.

------------------------------------------------------------------------

## 13. Rendering and performance strategy

### 13.1 Preserve existing strengths

Keep: - `InstancedMesh` for repeated geometry. - Shared geometry and
materials. - Reusable terrain buffers. - Cached terrain/look-ahead
calculations where correct. - Separate rendering and simulation
responsibilities.

### 13.2 Quality tiers

Provide three initial quality profiles:

  Setting               Performance                Balanced          High
  --------------------- -------------------------- ----------------- ----------------
  Device pixel ratio    Conservative cap           Moderate cap      Higher cap
  Shadows               Off or minimal             Selected lights   Higher quality
  Particles             Low cap                    Medium cap        Higher cap
  Post-processing       Off                        Limited           Optional
  Terrain detail        Reduced                    Standard          High
  Enemy visual detail   Simplified distant units   Standard          Full
  Effects               Essential only             Standard          Full

Do not allow visual quality settings to change gameplay outcomes or
simulation speed.

### 13.3 Instrumentation

Measure: - Render frame time. - Simulation step time. - Average and peak
active enemies. - Active friendly units. - Active projectiles by
category. - Collision candidates per tick. - Narrow-phase collision
checks. - Particle/effect count. - Spatial-hash query count. - Sector
load/generation time. - Memory growth over long sessions. -
Dropped/capped simulation steps.

Add a developer-only overlay or structured telemetry export. Use
measurements to decide whether to optimize; do not assume a visual
system is the bottleneck without profiling.

### 13.4 Performance acceptance criteria

Set target hardware and budgets before tuning. At minimum: - Stable
gameplay on the agreed baseline desktop. - A documented minimum
mobile/tablet profile if mobile is supported. - No unbounded
entity/effect growth during long endless sessions. - No repeated
full-world projectile collision scans. - No significant simulation
slowdown caused solely by render frame-rate reduction. - Graceful
handling of WebGL context loss and asset-loading failure.

------------------------------------------------------------------------

## 14. Testing and quality gates

### 14.1 Tooling

The reviewed project has a TypeScript no-emit lint/check script but no
visible frontend test script, and `strict` is disabled in the TypeScript
configuration.

Recommended: - Vitest for unit tests. - React Testing Library for UI
state and accessibility behaviour. - Playwright for end-to-end menus,
input, responsive layout, and run lifecycle. - Firebase Emulator Suite
for Firestore rules and integration tests. - Go's standard `testing`
package for backend unit/integration tests. - A deterministic simulation
test harness using fixed seeds and fixed timesteps.

Enable TypeScript strictness incrementally rather than combining a large
architecture rewrite with a huge one-shot strict-mode migration.

### 14.2 Required test suites

**Simulation** - Fixed timestep produces repeatable results. -
Pause/resume does not advance simulation while paused. - Entity cleanup
works in sortie and endless modes. - Active caps are enforced. - Same
seed and version produce the same encounter configuration.

**Mob AI** - Each role selects valid targets. - Squad state transitions
are valid. - Units do not target destroyed or inactive entities. -
Friendly and enemy targeting rules are consistent. - Flanking and
artillery telegraphs are readable and deterministic.

**Combat** - Projectile collision checks correct collision categories. -
Friendly fire follows the documented rule. - Bomb damage applies once
per target per detonation. - Explosion falloff behaves as configured. -
EMP affects only intended target classes. - Object pools recycle
correctly.

**Objectives and scoring** - Primary and optional objective state is
correct. - Sector exit cannot bypass mandatory objectives. - Combo
thresholds and resets are correct. - Client preview and authoritative
score evaluator match. - Duplicate run submission is idempotent.

**Backend** - Invalid/expired Firebase token is rejected. - UID in
request body cannot impersonate another user. - Profile and callsign
endpoints require verified identity. - Records survive backend
restart. - Public leaderboard cannot expose private entries. - Rate
limits and payload limits work.

**UI and input** - Keyboard and mouse controls work. - Touch multitouch
works. - Pointer cancellation releases held actions. - Pause/resume
works after tab visibility changes. - Essential HUD information remains
accessible at mobile widths. - Dialogs are keyboard accessible.

**Device/layout matrix** - 1920×1080 desktop. - 1366×768 laptop. - 768px
tablet. - 360px mobile. - 30/60/120Hz display behaviour where
available. - WebGL context loss/recovery. - Slow asset loading and
backend unavailability.

### 14.3 Definition of done

A feature is not complete merely because it renders. It must have: - A
clear owner/module. - Defined state transitions. - Input and failure
handling. - Tests for important rules. - Performance impact measured
where relevant. - Accessible UI states if user-facing. -
Telemetry/logging for operational failures. - Updated documentation.

------------------------------------------------------------------------

## 15. Implementation roadmap

Do not rewrite the whole game in one pass. Refactor in vertical slices
so each stage leaves the game runnable.

### Phase 0 --- Baseline and observability

Deliverables: - Record current behaviour and baseline performance. - Add
developer counters for entities, projectiles, collision checks, effects,
and simulation time. - Add reproducible run seed capture. - Add smoke
tests for build and current run lifecycle. - Confirm current score and
persistence behaviour.

Exit criteria: - The team can reproduce a run and measure the current
bottlenecks.

### Phase 1 --- Simulation stability

Deliverables: - Introduce fixed-step simulation clock. - Centralize
lifecycle and pause/resume. - Add consistent entity activation,
deactivation, and cleanup. - Add active entity/projectile/effect caps. -
Separate simulation data from render objects where needed.

Exit criteria: - Long sessions do not cause unbounded entity growth. -
Rendering slowdown does not silently change simulation rules.

### Phase 2 --- Mob processing performance

Deliverables: - Implement spatial hash. - Route target acquisition
through local queries. - Route projectile and explosion broad phase
through spatial queries. - Move expensive terrain work behind
active-range checks. - Add object pools for high-frequency
effects/projectiles. - Add stress tests.

Exit criteria: - Full-world scans are removed from hot
collision/targeting paths. - Candidate counts and tick time remain
within budget.

### Phase 3 --- Mission structure and encounter director

Deliverables: - Add data-driven sector definitions. - Add deterministic
seeded encounter generation. - Add primary/secondary objectives and
skill challenge. - Add encounter director and initial encounter
catalogue. - Correct sortie and endless completion/failure conditions.

Exit criteria: - Every sector has a clear objective and outcome. - Same
seed/version reproduces encounter configuration.

### Phase 4 --- Combat depth and replay loop

Deliverables: - Add squad-level behaviour and a small set of enemy
roles. - Add differentiated tank/bunker roles. - Add pickup types. - Add
three-choice between-sector upgrade draft. - Implement meaningful combo
thresholds and score multipliers.

Exit criteria: - Target priority and upgrade selection create different
viable play styles. - Score rules are covered by tests.

### Phase 5 --- UX and controls

Deliverables: - Reorganize main navigation. - Simplify first-launch
briefing. - Redesign HUD into mission/combat/aircraft/navigation
groups. - Add touch controls and multitouch. - Improve
pause/settings/debrief. - Align aircraft identity and product copy.

Exit criteria: - A new player can launch and understand the objective
without reading a dense instruction wall. - Essential actions and HUD
information work on supported screen sizes.

### Phase 6 --- Backend trust and persistence

Deliverables: - Choose canonical persistence store. - Verify Firebase ID
tokens in Go. - Derive UID from verified identity. - Add idempotent
result submission. - Validate score submissions. - Enforce Firestore
visibility rules and test with emulator. - Add durable storage and
backups if Go is canonical.

Exit criteria: - User identity cannot be selected by request-body UID. -
Results survive service restarts. - Client fallback cannot silently
create a second authoritative score.

### Phase 7 --- Polish and live operations

Deliverables: - Quality tiers and accessibility options. - Daily/weekly
seeded challenges. - Achievements, medals, and career progression. -
Performance telemetry dashboard/export. - Audio mix and VFX polish. -
Release checklist and regression suite.

Exit criteria: - The game can be tuned from measurable
player/performance data without destabilizing core simulation.

------------------------------------------------------------------------

## 16. Decisions to lock before implementation

These decisions should be explicitly documented in the repository:

1.  **Aircraft identity:** choose the intended aircraft/fictional
    identity and use it consistently.
2.  **Persistence authority:** Firestore or a durable Go database; not
    two competing sources of truth.
3.  **Mission completion:** define exact primary objective and
    extraction conditions per sector.
4.  **Endless failure:** confirm aircraft destruction as the principal
    failure condition.
5.  **Simulation step:** adopt a fixed simulation rate and overload
    policy.
6.  **Entity caps:** set initial active caps based on profiling.
7.  **Seed ownership:** define how mission seeds are created, stored,
    and validated.
8.  **Score authority:** define canonical scoring rules and versioning.
9.  **Supported devices:** define baseline desktop and whether mobile
    gameplay is a release requirement.
10. **Upgrade scope:** define which upgrades are run-specific and which
    unlocks persist.

------------------------------------------------------------------------

## 17. Risks and mitigations

  -----------------------------------------------------------------------
  Risk                    Impact                  Mitigation
  ----------------------- ----------------------- -----------------------
  Large refactor changes  High                    Capture baseline runs;
  combat feel                                     refactor in small
                                                  vertical slices

  Spatial hash bugs miss  High                    Broad-phase tests plus
  collisions                                      existing narrow-phase
                                                  tests

  Deterministic seed      Medium                  Store generator/game
  changes across versions                         version with every run

  Too many enemy roles    Medium                  Start with a small role
  increase complexity                             set and validate player
                                                  comprehension

  Upgrade stacking breaks Medium                  Cap stacks, version
  balance                                         upgrade definitions,
                                                  tune from telemetry

  Backend dual-write      High                    One canonical store and
  divergence                                      explicit replication if
                                                  required

  Client score            High                    Token verification,
  manipulation                                    server evaluation, run
                                                  validation

  Touch controls obscure  Medium                  Device testing,
  the game                                        configurable layouts,
                                                  control tutorial

  Visual effects harm     Medium                  Effect budgets, quality
  performance                                     tiers, profiling

  UI rewrite delays core  Medium                  Prioritize simulation,
  gameplay fixes                                  mission correctness,
                                                  and security first
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 18. Final engineering direction

The most valuable first release of this redesign is not a large content
expansion. It is a stable core:

1.  Fixed-timestep simulation.
2.  Consistent entity lifecycle and cleanup.
3.  Spatially indexed target and collision queries.
4.  Data-driven sectors with deterministic seeds.
5.  Objective-based mission completion.
6.  A small but distinct set of enemy and squad behaviours.
7.  A score/combo system that rewards skill rather than taxing ordinary
    play.
8.  One secure, durable result-submission path.

Once these foundations are in place, upgrades, challenges, expanded
enemy rosters, richer visuals, and long-term progression can be added
without multiplying existing technical debt.

**Product test:** after every sector, the player should be able to say
what the objective was, which threat mattered most, what decision they
made, and what they want to try differently on the next run.

**Engineering test:** after every new encounter or enemy type, the
simulation should remain deterministic where intended, bounded in
resource use, measurable, testable, and independent of rendering
cadence.
