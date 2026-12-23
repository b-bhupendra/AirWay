# TimeOut: Warthog
## Flight Dynamics, Physics Engine Integration, Mode-Specific Handling and Softlock Prevention

**Document type:** Engineering Design Specification  
**Status:** Proposed implementation plan based on the uploaded `digest(3).md` project snapshot and current official technical references  
**Target stack:** TypeScript, Three.js, Next.js, WebAssembly physics  
**Primary recommendation:** Rapier 3D + a dedicated aircraft flight-dynamics model  
**Alternative high-fidelity path:** JSBSim compiled to WebAssembly

---

# 1. Executive decision

The aircraft currently looks like it is flying, but much of its movement is still driven by target-position and target-velocity interpolation. The aircraft does not consistently behave like a mass moving through air under forces.

The remedy is not a visual animation pass. The game needs a real flight state, a force model, rotational dynamics, physical collision handling, and one authoritative simulation clock.

## 1.1 Recommended implementation

Build one shared flight simulation system and make the game modes configure it rather than each mode implementing a different aircraft movement model.

| System | Recommendation | Responsibility |
|---|---|---|
| Rendering | Existing Three.js renderer | Draw aircraft, terrain, camera, VFX and HUD anchors |
| Rigid-body simulation | Rapier 3D (`@dimforge/rapier3d`) | Rigid-body integration, collision detection, contacts, CCD |
| Aircraft aerodynamics | New `FlightDynamicsSystem` | Lift, drag, thrust, side force, aerodynamic moments, stall |
| Pilot controls | New `FlightControlSystem` | Convert keyboard/mouse/touch into throttle, aileron, elevator and rudder commands |
| AI controls | New `AIFlightController` | Convert waypoints and combat decisions into the same pilot-control commands |
| Simulation clock | Existing `FixedClock`, shared by all gameplay engines | Advance all physics at a fixed timestep |
| Mission/mode rules | Existing directors, refactored | Sector, objective, round, victory and defeat rules |
| Recovery/watchdog | New `StuckDetector` and `RecoverySystem` | Detect invalid movement, missing objectives, invalid collisions and stalled transitions |

**Important:** Rapier is the rigid-body and collision layer. It does not make a plane fly correctly on its own. The aircraft still needs a force and moment model. The official Three.js guide describes the physics world as a separate simulation whose transforms must be synchronized to Three.js meshes. Rapier supplies force/torque APIs and collision handling; the aircraft-specific aerodynamics remain a game responsibility.

## 1.2 What not to do

- Do not replace `p.x += ...` with `rigidBody.setTranslation(...)` every frame and call that physics.
- Do not set the aircraft's velocity directly to the movement input every tick.
- Do not keep `scrollDz` as the real source of aircraft forward motion after the flight model is introduced.
- Do not calculate altitude from a hard-coded target based only on a speed multiplier.
- Do not calculate bank only from lateral velocity and then use it as a visual rotation.
- Do not let the Three.js mesh and physics body both own the aircraft's position.
- Do not run a physics engine at arbitrary render-frame deltas.
- Do not use collision position clamping as the entire collision response.
- Do not import a generic physics engine and expect it to supply lift, drag, stall, engine spool, or coordinated turns.

---

# 2. Source-code audit: why the aircraft does not feel real

The following observations are grounded in the uploaded project snapshot. They are source-review findings, not claims that the game has been reproduced in a live playtest.

## 2.1 Main Warthog engine: `src/game/engine3d.ts`

The main `Warthog3DEngine` has an aircraft state with:

- `x`, `y`, `z`
- `vx`, `vz`
- `bankAngle`, `pitchAngle`, `aimAngle`
- `speedMultiplier`
- `throttleMode`
- health, firing timers and control mode

This is a useful starting state, but it is not a full aircraft state. It has no authoritative 3D linear velocity, no full orientation quaternion, no angular velocity vector, no angle of attack, no sideslip angle, no dynamic pressure, and no aircraft mass/inertia model.

### A. Movement is target-velocity interpolation

In `updateAircraft(dt, scrollDz)`:

- Keyboard movement derives `ix` and `iz` from input.
- It converts those inputs to `targetVx` and `targetVz`.
- Current velocities are damped toward those targets.
- Position is then directly integrated using those velocities.
- Mouse mode computes a desired velocity from the distance between the aircraft and a target point.

This creates responsive movement, but aircraft response is not derived from engine thrust, lift, drag, mass or control-surface moments. Releasing an input makes the aircraft rapidly converge toward the target velocity. The system has no real relationship between the aircraft's heading, orientation and velocity vector.

### B. Forward travel is largely a scripted world-scroll mechanism

The update loop calculates:

`scrollDz = SCROLL_SPEED_3D * speedMultiplier * feverScrollBoost * holdFactor * dt`

It then moves `cameraZ` and the plane's Z position using that scroll distance. This means forward travel is largely driven by a global scrolling mechanism, not by the aircraft accelerating through the world under engine thrust.

A follow-camera is fine. A scrolling world is also fine as a rendering technique. The problem is using that scrolling mechanism as the authoritative aircraft physics.

**Required change:** the aircraft's physical world position and velocity must determine forward progress. The camera follows the aircraft. Terrain and encounter streaming follow the aircraft's world position.

### C. Altitude is assigned as a desired animation state

The current altitude target is calculated from `speedMultiplier` and an evade animation offset, then damped toward that target.

There is no actual balance between:

- Lift generated by the wing.
- Aircraft weight and gravity.
- Airspeed.
- Angle of attack.
- Pitch attitude.
- Elevator input.
- Drag and engine thrust.

This is why the aircraft can change speed without the expected aerodynamic consequences.

**Required change:** altitude must change because the vertical component of the aircraft's velocity changes after lift, gravity and control forces are integrated.

### D. Pitch is calculated rather than dynamically produced

The pitch target is a formula based on speed multiplier and `vz`. It is not the result of elevator deflection, tail force, pitch stability and angular inertia.

**Required change:** elevator input creates a pitch moment. That moment changes angular velocity. Angular velocity changes aircraft orientation. Orientation and air-relative velocity then change lift and flight path.

### E. Bank is mostly decorative

The bank target is derived from `vx`. It does not correctly represent the relationship between aileron input, roll rate, bank angle, lift-vector tilt and turn radius.

**Required change:** roll input creates a rolling moment. The aircraft rolls over time. A banked aircraft turns because its lift vector is tilted, not because the game directly moves the aircraft sideways.

### F. Airspeed HUD is not a flight measurement

The snapshot derives airspeed from a fixed baseline multiplied by `speedMultiplier`:

`285 * speedMultiplier` (with another multiplier during the Fever state).

That is a display formula, not a measurement from aircraft velocity relative to air.

**Required change:** calculate airspeed from the magnitude of the aircraft's air-relative velocity vector. Convert that result into knots for display.

### G. Aircraft identity and VFX are inconsistent

The project metadata identifies the game as an A-10 Warthog close-air-support game. Some visual and code comments refer to a J-35/J-35-style aircraft, twin afterburner effects and supersonic embers.

That inconsistency matters because thrust response, acceleration, sound, exhaust, airspeed, manoeuvrability and weapon presentation all communicate the kind of aircraft the player is flying.

If the intended aircraft is the A-10:
- Use a twin turbofan, not a supersonic afterburner presentation.
- Make acceleration and energy retention fit a heavy, subsonic close-air-support aircraft.
- Emphasize stable low-speed control, heavy inertia, strafing runs, payload weight and sustained combat loiter.
- Do not present Fever/Overdrive as a literal afterburner. It can remain a game ability, but must be presented as a fictional temporary boost or power system.

The USAF fact sheet describes the A-10's primary role as close air support and identifies its two GE TF34-GE-100 turbofan engines. See the references section. If the intended aircraft is instead a fictional fast jet, the metadata, model, engine response and aerodynamic profile must all be changed consistently.

## 2.2 Canyon Strike: `src/game/canyonStrike/CanyonStrike3DEngine.ts`

Canyon Strike is a separate engine, not just another `GameMode` option inside the Warthog engine.

The project defines:
- Main `GameMode`: `sortie` and `endless`.
- A separate `canyon_strike` hangar/mode entry.
- Canyon Strike teams: `attackers` and `defenders`.
- Round phases: `BUY`, `LIVE`, `PLANTED`, `KILLCAM`, `ROUND_END`, and `MATCH_END`.

Canyon Strike pilot state has X/Y/Z position but only X/Z velocity, plus heading, bank and pitch angles. This is a constrained 2.5D movement model.

### A. Altitude is interpolated between two fixed heights

`updateControlledPilot` selects either `FLIGHT_CRUISE_ALT` or `FLIGHT_SKIM_ALT`, then interpolates Y toward that height. There is no actual climb, descent, lift, stall or vertical velocity.

### B. Heading and velocity are independent

The heading can turn toward the mouse aim point or movement vector. Velocity is separately interpolated toward input-derived target X/Z velocities.

The aircraft can therefore point one way while moving another way without the aerodynamic side-slip and turn behaviour that should connect those states.

### C. The response is still a simplified velocity controller

The code labels the movement as "2.5D Vector Momentum Physics", but its velocity is driven toward a requested velocity with a smoothing factor. This gives some inertia, but not a full force-based flight model.

### D. Bot movement uses a different but similar shortcut

`updateBotPilot` calculates a desired velocity to a waypoint, then moves its velocity toward that value. Bot heading is updated separately.

**Required change:** both human pilots and bots must use the same flight simulation. A bot should generate control inputs, not a separate movement solution.

## 2.3 Existing clock: what is already good and what is missing

The project includes `src/game/simulation/FixedClock.ts` with:
- A nominal 1/60 second step.
- An accumulator.
- A maximum substep count.
- A maximum accepted frame delta.
- A dropped-step counter.

The main Warthog engine already uses this clock. Preserve and improve this work.

Canyon Strike currently has a separate render loop that clamps frame delta and calls `director.step(rawDt, input)` directly. It does not use the shared `FixedClock` in the reviewed snapshot.

**Required change:** use one fixed-step runtime contract across Warthog and Canyon Strike. Physics, aircraft forces, collisions, projectile movement and mode timers must advance on fixed steps.

---

# 3. Diagnose the existing "stuck" behaviour

There are several different situations that look like the game is stuck. They must be diagnosed separately instead of being handled by one generic teleport or timer reset.

## 3.1 Case A — Intentional sector gate hold looks like a frozen aircraft

In the Warthog update loop:

- `gateHolding` becomes true when the aircraft reaches the sector gate before the mandatory primary objective is completed.
- `holdFactor` becomes zero while `gateHolding` is true.
- The forward scroll distance becomes zero.

That means the world stops advancing until the primary objective is resolved. This is an intentional progression gate, but it can look like a physics freeze.

### Replace it with a real holding pattern

Do not freeze aircraft physics or the game world.

1. Keep the aircraft's airspeed, velocity, angular response and flight controls active.
2. When the player reaches a sector boundary without completing the primary objective, create a **sector holding zone**.
3. Let the player continue flying in that zone.
4. Use a soft navigation boundary to prevent the player from entering the next sector.
5. Display the remaining objective and a directional marker.
6. Continue updating local enemies, weapons, projectiles, objectives and aircraft physics.
7. Allow the player to make a controlled orbit or repeated attack run.
8. Resume sector progression only when the primary objective is complete and the extraction corridor is crossed.

The mission director can prevent the next sector from loading. It must not stop the aircraft's physical simulation.

## 3.2 Case B — Required objective has no valid target

The objective code can report `primaryDone = false` when:
- A non-boss sector has no matching bunker entries.
- A boss-sector query cannot find the expected boss.
- A sector ID or spawn record does not match the objective's sector.
- A target was removed from the live entity collection before the objective record was updated.

In those cases, the gate can remain active indefinitely.

### Required objective invariant

Every mandatory objective must have a persistent objective record independent of the live entity array.

At sector start:
1. Generate the objective ID.
2. Create the objective record.
3. Create the required target entity/entities.
4. Register each target ID against that objective.
5. Verify that all required targets were created.
6. Only then mark the sector as active.

On target destruction:
1. Emit a `TargetDestroyed` event with the target ID.
2. The objective system looks up the target ID.
3. The objective system increments its progress exactly once.
4. The objective record becomes complete when its configured target count is reached.

Do not determine mandatory objective completion by repeatedly counting whichever entities currently happen to remain in an array.

### Missing-objective recovery

If an active mandatory objective has no live targets and is still incomplete:

- Emit `OBJECTIVE_INVALID_TARGET_SET`.
- Stop sector progression.
- Rebuild or restore the missing target from the deterministic sector definition.
- Place the target inside the playable combat volume and within a reachable attack corridor.
- Recreate its objective registration.
- Display a recovery callout.
- Log the sector ID, objective ID, target IDs and run seed.

Do not silently mark a missing primary objective as completed. Do not leave the player permanently blocked.

## 3.3 Case C — Canyon Strike mesa collision traps the pilot

The reviewed `resolveMesaCollision` function checks X/Z against ellipse-like mesa footprints. It only performs outward correction when the normalized distance is below one and above `1e-6`.

When a pilot is almost exactly at the centre of a mesa, `normSq` can be at or below the lower threshold. The correction is skipped. The pilot can remain inside the obstacle.

The function also:
- Clamps arena bounds without returning a contact normal.
- Processes obstacles in a single pass.
- Returns only corrected X/Z and a `hit` flag.
- Does not calculate the component of velocity directed into the obstacle.
- Does not resolve movement along a swept path.
- Does not test the obstacle's actual vertical clearance.

### Required replacement

Remove the current ellipse correction as the final pilot collision system.

For the Rapier implementation:
- Give each mesa a static collider.
- Give the pilot a simple compound or convex collider.
- Use a dynamic pilot body for force-based movement.
- Enable CCD on the aircraft body if its speed and collider size justify it.
- Use contact normals from the physics world.
- Keep collision categories explicit.
- Use simplified collision shapes, not detailed rendering meshes.

For the interim custom collision implementation before Rapier is integrated:
1. Use a swept-circle/shape test from previous position to proposed position.
2. Find the earliest contact along the path.
3. Move to the contact point plus a small skin offset.
4. Remove the velocity component directed into the obstacle.
5. Preserve tangential velocity so the aircraft slides along the surface.
6. Iterate over contacts for a maximum of four resolution passes.
7. If still embedded, move to the nearest validated free location and emit a recovery event.
8. If no free location can be found, respawn at the last safe checkpoint.

Do not just multiply both `vx` and `vz` by 0.45 after every collision. That reduces speed without identifying which direction caused the collision.

## 3.4 Case D — A physics body goes to sleep

Rapier supports sleeping for bodies that remain still. This is useful for ordinary props, but the player aircraft must not become unresponsive because a dynamic body has gone to sleep.

Requirements:
- Disable automatic sleeping on the player-controlled aircraft body.
- Wake the body when applying control force or torque.
- Wake it after any recovery or teleport.
- Do not disable sleeping globally for every physics object.
- Keep debris and inactive environmental objects eligible for sleeping.

Rapier's documentation explicitly notes that sleeping rigid bodies no longer simulate and that forces should wake a body when necessary.

## 3.5 Case E — The game is in a phase where movement is intentionally disabled

Canyon Strike has explicit non-flight phases:
- `BUY`
- `KILLCAM`
- `ROUND_END`
- `MATCH_END`

The aircraft should not move during these phases. This is not a stuck state.

Requirements:
- Show a visible phase overlay and countdown/result panel.
- Freeze the physics world or skip its fixed steps while a phase intentionally disables control.
- On transition to `LIVE`, reset input state and re-enable simulation.
- On `MATCH_END`, show a terminal match result with a return/replay path.
- Do not leave the player with a frozen screen and no visible explanation.

---

# 4. Define the flight model before installing the physics package

A physics engine integrates forces and resolves collisions. It does not decide how the wing produces lift or how the rudder changes yaw.

The game needs a lightweight flight-dynamics model tailored to its aircraft and gameplay.

## 4.1 Target realism level

Use **assisted arcade flight dynamics**, not a full professional flight simulator.

The aircraft must visibly and mechanically have:
- Mass and inertia.
- Acceleration and deceleration.
- Airspeed-dependent control authority.
- Lift and drag.
- Gravity and vertical movement.
- Bank-to-turn behaviour.
- Pitch and yaw response.
- Momentum after releasing inputs.
- Airbrake response.
- Engine spool response.
- Payload-weight effects.
- Stall/low-speed consequences.
- Turbulence or gust response as an optional small effect.
- Physical collision and crash response.

It does not initially need:
- Detailed compressible transonic aerodynamics.
- A full real-world atmosphere.
- Full avionics, navigation and flight instruments.
- A certified A-10 flight model.
- Detailed landing gear simulation if the aircraft never takes off or lands.

## 4.2 Authoritative aircraft state

Create a single `AircraftPhysicsState`. It must be the sole source of truth for aircraft movement.

```text
AircraftPhysicsState
  rigidBodyHandle
  positionWorld
  orientationQuaternion
  linearVelocityWorld
  angularVelocityBody
  airRelativeVelocityBody
  airspeed
  angleOfAttack
  sideslipAngle
  dynamicPressure
  throttle
  engineSpool
  aileronCommand
  elevatorCommand
  rudderCommand
  airbrakeCommand
  flapConfiguration
  gearConfiguration
  mass
  centerOfMass
  fuelMass
  payloadMass
  stallState
  damageState
  lastSafePosition
```

Rules:
- `positionWorld` and `orientationQuaternion` are read from the physics body after the physics step.
- Do not keep a second `plane.x/y/z` position that is separately changed by game code.
- Do not use a Three.js mesh transform as the physics state.
- Do not let the camera modify the aircraft's transform.
- Visual animations must read the physics state, never write it.

## 4.3 Coordinate system

Use one coordinate convention everywhere:

- World +Y is up.
- World -Z is the initial forward direction.
- World +X is aircraft right when the aircraft is at heading zero.
- Aircraft local nose direction is documented and verified against the actual model geometry.
- Use quaternions for 3D orientation.
- Use vectors for world velocity and angular velocity.

Add unit tests for:
- Nose direction at initial spawn.
- Positive roll direction.
- Positive pitch direction.
- Positive yaw direction.
- Transforming forward/right/up vectors from local to world space.
- Mapping world velocity back into aircraft-local space.

A sign error here will make controls, camera, collision and weapon direction disagree.

## 4.4 Aerodynamic calculations

Use air-relative velocity, not world velocity alone.

`airRelativeVelocity = aircraftWorldVelocity - windVelocity`

Transform air-relative velocity into aircraft-local coordinates using the inverse aircraft orientation quaternion.

Calculate:

- `airspeed = length(airRelativeVelocity)`
- `dynamicPressure = 0.5 * airDensity * airspeed * airspeed`
- `angleOfAttack` from the forward/vertical components of local air-relative velocity
- `sideslipAngle` from the lateral component of local air-relative velocity

The flight model then calculates:

### Lift

`Lift = dynamicPressure * wingArea * CL(angleOfAttack, elevator, flapState)`

Lift must:
- Increase with airspeed.
- Increase with angle of attack in the normal operating range.
- Change with elevator input and flap configuration.
- Fall away after the stall region.
- Act approximately perpendicular to the air-relative flow in the wing lift direction.

### Drag

`Drag = dynamicPressure * wingArea * CD(angleOfAttack, airbrake, flapState, payloadState)`

Drag must:
- Increase with speed.
- Increase with high angle of attack.
- Increase when airbrakes are deployed.
- Increase when the aircraft carries a heavier external payload.
- Oppose air-relative movement.

### Side force

`SideForce = dynamicPressure * wingArea * CY(sideslipAngle, rudder)`

Side force and yaw stability should stop the plane from behaving like a frictionless point sliding sideways.

### Thrust

Thrust must:
- Depend on throttle.
- Have a spool-up/spool-down response.
- Be applied along the aircraft's local longitudinal axis.
- Be bounded by the selected aircraft profile.
- Lose performance according to the chosen altitude/airspeed profile.
- Be reduced or disabled by engine damage.

### Gravity

Gravity always acts downward in world space.

Do not create a hidden altitude target that cancels gravity every frame. If arcade altitude assistance is enabled, it should apply a bounded controller force or pitch trim, not teleport the aircraft toward a fixed Y value.

### Aerodynamic moments

Model:
- Roll moment from ailerons and roll damping.
- Pitch moment from elevator, tail stability and pitch damping.
- Yaw moment from rudder, directional stability and yaw damping.

The model can start with simplified coefficient curves. It should not start with arbitrary direct angle assignment.

## 4.5 Stall and low-speed behaviour

A believable aircraft should not preserve full control authority at every speed.

Requirements:
- At low airspeed, control-surface authority falls.
- At high angle of attack, lift stops increasing linearly.
- Beyond the configured stall region, lift reduces and drag increases.
- Add a stall warning state.
- Add buffeting or a subtle vibration cue.
- The nose should become harder to hold up as the aircraft loses energy.
- The aircraft can recover by reducing angle of attack and increasing thrust.
- Do not make the first stall unrecoverable.
- Do not instantly snap the aircraft into a spin; use a tunable arcade departure model.

Start with a smooth coefficient curve rather than a sudden boolean switch.

## 4.6 Rotation and bank-to-turn behaviour

The aircraft must not translate horizontally just because the player presses left or right.

Correct sequence:
1. Player commands aileron.
2. Aileron produces roll moment.
3. Roll angular velocity changes.
4. Aircraft quaternion rotates.
5. Lift vector tilts with the aircraft.
6. Horizontal lift produces a curved flight path.
7. Rudder/yaw stability reduces unwanted slip.
8. The aircraft continues along its new velocity vector after the control is released.

Add a modest flight-assist system to prevent disorienting over-rotation in the default arcade preset.

## 4.7 Engine spool and payload weight

The engine must not instantly jump between cruise and boost speeds.

Requirements:
- Throttle changes target engine output.
- Engine spool approaches target thrust over time.
- Airspeed changes according to net thrust and drag.
- Airbrake deployment raises drag, not just a speed multiplier.
- Carrying more bombs increases total mass and changes acceleration/turn response.
- Dropping bombs reduces mass and changes handling slightly.
- Damage can reduce available thrust or increase drag.

For the A-10 identity, do not represent a generic afterburner as the normal engine behaviour. If the game retains a fictional Fever ability, treat it as a temporary gameplay power mode, not the aircraft's real propulsion system.

---

# 5. Physics engine choice

## 5.1 Option comparison

| Option | What it provides | Fit for this project | Recommendation |
|---|---|---|---|
| Rapier 3D | 3D rigid bodies, forces, torques, colliders, contacts, CCD, queries | Strong fit for the existing TypeScript + Three.js web game | **Use this first** |
| JSBSim | Full aircraft flight-dynamics model, 6DoF, aircraft configuration, propulsion and aerodynamic systems | Best when aircraft simulation fidelity becomes the central product goal | Optional later path |
| Cannon-es | Lightweight JavaScript rigid-body physics | Possible, but less compelling than the current Rapier option for this project | Do not choose for the new foundation |
| Ammo.js/Bullet | Mature rigid-body physics port | Usable legacy option, but the current Three.js manual flags maintenance concerns for Ammo.js | Do not introduce as the first choice |
| Three.js alone | Rendering, transforms and geometry | No built-in rigid-body/aerodynamic simulation | Not sufficient |

## 5.2 Recommended library: Rapier 3D

Install the official Rapier JavaScript package:

```bash
npm install @dimforge/rapier3d
```

Rapier is distributed as WebAssembly and must be initialized asynchronously. Load it only from the client-side game initialization path. Do not import or initialize the WASM module during server-side rendering.

### Initialization contract

Create one `PhysicsWorld` service:
- `initialize()` loads Rapier asynchronously.
- `createWorld()` creates the physics world with gravity.
- `createAircraftBody()` creates the aircraft dynamic body and collider.
- `createStaticTerrainCollider()` creates terrain/mesa collision shapes.
- `step(fixedDt)` advances the world exactly once per fixed simulation step.
- `dispose()` removes bodies, colliders and the world cleanly.

Do not create a new Rapier world every React render. Create one world per active engine session and destroy it when the engine is disposed.

## 5.3 Rapier integration rules

- Use dynamic rigid bodies for aircraft whose movement is force-driven.
- Set nonzero mass and inertia.
- Apply forces and torques during simulation updates.
- Use `addForce`, `addTorque`, or force-at-point operations for aircraft dynamics.
- Use fixed colliders for terrain and static obstacles.
- Use simplified box/capsule/convex shapes for aircraft and vehicles.
- Use heightfields or static terrain meshes for large ground geometry where appropriate.
- Use collision groups to prevent irrelevant collision pairs.
- Enable CCD selectively for fast-moving bodies that must not tunnel through obstacles.
- Do not enable expensive collision features on every particle or cosmetic object.
- Use scene queries/ray casts for weapons and line-of-sight checks.
- Use event queues or collision events only for pairs that need gameplay reactions.
- Disable automatic sleeping on the player aircraft.
- Keep object collision shape independent from high-detail render geometry.

Rapier's documentation explicitly supports force/torque application, CCD and heightfield colliders. It also notes that CCD is more expensive and should be reserved for bodies that need it.

## 5.4 Why not use only `@react-three/rapier`?

The main Warthog and Canyon Strike engines create their own `THREE.WebGLRenderer` and own their update loops. They are not implemented as a fully declarative React Three Fiber simulation.

Use Rapier's direct JavaScript API inside the existing engine/runtime layer. Do not move the main simulation into React components just to use a React wrapper.

The project can still use React Three Fiber and a Rapier React wrapper for a separate future component-based scene, but that is not the best integration point for the existing imperative engines.

## 5.5 JSBSim alternative

JSBSim is a flight-dynamics model, not a generic game physics engine. It is designed for nonlinear six-degree-of-freedom aircraft dynamics and supports configurable control systems, aerodynamics and propulsion.

A browser application can run a JSBSim WebAssembly build. A public browser flight-simulator project demonstrates this pattern, but that is an integration example, not proof that an accurate A-10 model is available out of the box.

Use JSBSim if:
- The project becomes a dedicated aircraft simulator.
- Flight characteristics must be substantially more detailed than an arcade FDM.
- The team is ready to maintain an aircraft configuration and WASM integration.
- The aircraft model has credible aerodynamic and propulsion data.

Do not choose JSBSim expecting a ready-made, verified A-10 model without checking the available aircraft configuration and data provenance.

**Recommended sequence:** implement the Rapier + custom arcade FDM first. Keep `FlightDynamicsSystem` behind an interface so it can later be replaced with JSBSim without rewriting the game modes or renderer.

---

# 6. Target physics architecture

## 6.1 Module structure

```text
src/game/physics/
  PhysicsRuntime.ts
  PhysicsWorld.ts
  PhysicsConfig.ts
  CollisionLayers.ts
  CollisionEvents.ts
  PhysicsDebugRenderer.ts

src/game/flight/
  AircraftPhysicsState.ts
  AircraftFlightProfile.ts
  FlightDynamicsSystem.ts
  FlightControlSystem.ts
  FlightAssistSystem.ts
  FlightEnvelope.ts
  FlightTelemetry.ts
  FlightModelAdapter.ts

src/game/input/
  PlayerFlightInput.ts
  KeyboardFlightAdapter.ts
  MouseFlightAdapter.ts
  TouchFlightAdapter.ts

src/game/ai/
  AIFlightController.ts
  NavigationWaypoints.ts
  ObstacleAvoidance.ts

src/game/recovery/
  StuckDetector.ts
  CollisionRecoverySystem.ts
  ObjectiveRecoverySystem.ts
  RecoveryEvents.ts

src/game/runtime/
  FixedClock.ts
  GameRuntime.ts
  ModeRuntime.ts
  SimulationSnapshot.ts
```

The existing `src/game/simulation/FixedClock.ts` should be promoted to a shared runtime dependency rather than duplicated.

## 6.2 Update order

Every fixed simulation step must execute this order:

```text
1. Read and normalize input
2. Resolve current mode state and legal controls
3. Convert player/bot intent into flight-control commands
4. Read air-relative velocity and aircraft state
5. Calculate aerodynamic forces and moments
6. Calculate thrust, gravity and assist forces
7. Apply forces and torques to the Rapier aircraft body
8. Step the Rapier world
9. Read aircraft body position, orientation and velocities
10. Resolve gameplay collision events and damage
11. Update weapons, projectiles and target events
12. Update objective/round state
13. Run stuck/invalid-state watchdog
14. Record flight telemetry
15. Publish a simulation snapshot when due
```

Rendering runs after simulation and reads the latest state. It must not change physics state.

## 6.3 One simulation authority

For each simulated body, pick one source of truth.

Recommended:
- Rapier owns the transform and velocity of the aircraft body.
- The flight-dynamics system applies forces and moments to that body.
- The Three.js aircraft mesh copies the body's position and orientation.
- The camera follows the body.
- Mission progression reads the body position.
- Weapons originate from the body's transform.
- HUD airspeed reads the body's air-relative velocity.

Forbidden:
- Updating `plane.z` from `scrollDz`.
- Updating a separate `plane.x` from keyboard input after Rapier steps.
- Rotating the mesh independently of the aircraft body.
- Letting camera movement alter mission/world position.

## 6.4 Fixed timestep

Use a fixed 1/60 second physics step for the initial arcade implementation.

Requirements:
- `FixedClock` is shared by the Warthog and Canyon Strike engines.
- Rapier is stepped once per fixed simulation tick.
- `FlightDynamicsSystem` receives the same `dt` as Rapier.
- Render frame rate can vary independently.
- Store previous and current simulation transforms.
- Interpolate the render mesh between simulation states.
- Pause by stopping simulation-step advancement, not by setting speed or gravity to zero.
- On tab hide, pause and clear held input.
- On tab resume, reset the wall-clock accumulator so the game does not attempt a huge catch-up.
- Record dropped/capped steps in debug telemetry.

For a render stall, do not allow unlimited catch-up. Use a maximum number of fixed substeps and emit telemetry when the cap is reached.

## 6.5 Terrain and environment colliders

The visual terrain and physics terrain must represent the same world coordinates and scale.

Use:
- Heightfield colliders for suitable continuous ground terrain.
- Static convex/box colliders for cliffs, mesa blocks and selected buildings.
- Compound colliders for large static structures when needed.
- Simplified convex colliders for dynamic objects.
- Query-only collision objects for radar or mission triggers.

Do not use high-poly decorative rock meshes as the aircraft's primary collision shape.

For the current canyon environment:
- Convert each terrain chunk into a matching collision chunk.
- Create its collider when the terrain chunk enters the active physics region.
- Remove its collider when that chunk is recycled.
- Preserve the same world transform for render geometry and collider geometry.
- Ensure neighbouring chunk colliders overlap slightly or share exact boundaries so no physical gaps appear.
- Add a debug display for collider bounds.

## 6.6 Collision layers

Define explicit collision categories:

| Category | Collides with | Purpose |
|---|---|---|
| Player aircraft | Terrain, mesa, large structure, selected vehicles, projectiles | Aircraft contact and damage |
| Enemy aircraft | Terrain, mesa, aircraft, projectiles | Canyon Strike combat |
| Friendly aircraft | Terrain, mesa, aircraft, projectiles | Team interactions |
| Terrain | Aircraft, ground units, selected projectiles | Ground and cliff contact |
| Static structure | Aircraft, projectiles, bomb/radius queries | Building and target collision |
| Projectile | Target categories only | Weapon hit detection |
| Sensor/trigger | Aircraft or mission objects | Sector gates, site zones, proximity triggers |
| VFX | Nothing | Purely visual |

Do not create physical collision response between every infantry soldier and every particle.

---

# 7. Mode-by-mode implementation specification

The game has two primary `GameMode` values (`sortie`, `endless`) and a separate Canyon Strike engine/mode. Daily Sortie is a seeded variation of Sortie. Treat them as four operational profiles, not four unrelated aircraft implementations.

## 7.1 Standard Sortie — finite eight-sector mission

### Target experience

A heavy close-air-support aircraft performing repeated attack runs through a finite canyon campaign. The player should feel aircraft mass, speed, turn radius, altitude, braking and weapon delivery.

### Flight profile

- Use the shared A-10 arcade flight profile.
- Use the same physical aircraft model throughout every sector.
- Keep throttle and airspeed persistent across sector transitions unless a mission transition explicitly resets the aircraft.
- Keep the plane's physical world position authoritative.
- Use the camera as a follow-camera.
- Keep mission distance based on actual aircraft/world displacement.

### Sector progression

- Keep the existing eight-sector mission structure.
- Each sector has a primary target and optional objectives.
- The aircraft must reach the next sector corridor only after the primary objective is completed.
- A gate hold must become a physical holding-pattern region, not a zero-scroll freeze.
- The holding-pattern region must leave the aircraft responsive.
- If the aircraft exits the safe sector corridor, issue a clear warning and gently steer it back with a bounded assistance force; do not teleport it.

### Combat and bombing

- Bomb trajectory must start from the aircraft's actual velocity and orientation.
- Bombs inherit aircraft velocity at release.
- Bombs use gravity and drag.
- Bomb impact point prediction uses the same bomb model as the actual bomb simulation.
- The CCIP line must be computed from the current aircraft/bomb state.
- The visual reticle must not be a separate guessed trajectory.
- The cannon line must originate from the aircraft's actual orientation.
- Cannon accuracy may include dispersion, recoil and heat; it must not fake hit direction by ignoring the aircraft transform.

### Damage and recovery

- Terrain collision damages the aircraft and can cause mission failure.
- A direct high-speed mesa collision should be dangerous.
- A light glancing contact should be less severe than a head-on impact.
- The player can recover from a low-speed stall if there is enough altitude.
- When the aircraft is trapped at a sector gate, show the outstanding target and activate objective recovery if the target registration is invalid.

### Sector acceptance criteria

- Aircraft speed changes only after thrust/drag forces are applied.
- Releasing lateral input does not instantly stop aircraft motion.
- Banking creates a curved trajectory.
- Climbing consumes energy; diving can increase airspeed.
- Airbrake produces deceleration and a visible drag response.
- CCIP and real bomb impact agree within a configured tolerance.
- A missing objective cannot trap the player indefinitely.
- A sector gate never disables physical aircraft controls.

## 7.2 Endless — continuous survival and escalating encounters

### Target experience

Endless should use the exact same aircraft physics profile as Standard Sortie. The difference is encounter scheduling and mission rules, not a different movement system.

### Flight profile

- Same aircraft mass, aerodynamic coefficients, control response and propulsion.
- Same collision system.
- Same keyboard/mouse/touch controls.
- Same airspeed calculation.
- Same stall and damage behaviour.

### Endless world

- The world is streamed ahead of the aircraft's physical position.
- Sector generation is based on travelled world distance.
- The camera follows the aircraft.
- Do not increase forward scroll speed to simulate difficulty.
- Difficulty should increase through encounter composition, projectile pressure, attack timing, armour and objective complexity.
- Do not change the physics coefficients unpredictably after every milestone.

### Difficulty progression

Change:
- Enemy formation and attack timing.
- Number and role composition of ground units.
- Anti-air threat density.
- Required weapon discipline.
- Optional objectives and elite encounters.
- Environmental hazards.

Do not change:
- Mass.
- Lift coefficient.
- Drag model.
- Engine thrust curve.
- Base control response.

A run-specific upgrade may improve a defined property such as engine response or airbrake efficiency, but the change must be deterministic and clearly displayed.

### Milestones and failure

- Aircraft destruction is the primary failure condition.
- Friendly squad losses affect optional objectives and scoring, not the only loss condition.
- Milestones may restore a limited amount of hull/ordnance, but must not reset flight velocity or orientation.
- If the world-streaming system fails to provide the next sector, pause safely and show a recoverable loading/error state rather than letting the aircraft fly into an empty world.

### Endless acceptance criteria

- Long sessions do not accumulate unbounded physics bodies.
- Old sector colliders are removed when terrain is recycled.
- Aircraft speed and handling remain consistent at all difficulty levels.
- Endless distance is derived from physical world travel.
- A streaming failure cannot produce a permanent blank area or unhandled freeze.
- Collision and objective state remain valid after a sector recycle.

## 7.3 Daily Sortie — deterministic challenge

Daily Sortie is a Sortie variant, not a different aircraft mode.

### Physics requirements

- Use the exact same flight profile version as Standard Sortie for the entire daily challenge.
- Do not randomize control sensitivity or aircraft response between daily attempts.
- Record the physics profile version with the run result.
- Record the flight model version with the run result.
- Record the sector seed and challenge configuration.
- Make physics parameter changes versioned. Do not change a live daily challenge's handling after players have started it.

### Determinism requirements

- Same challenge seed.
- Same game version.
- Same physics profile version.
- Same objective definitions.
- Same enemy/sector generation.
- Same input simulation step.
- Same upgrade availability and rules.

The player's device frame rate must not change mission timers, flight handling or score outcomes.

### Daily acceptance criteria

- Daily Sortie uses the same flight mechanics as normal Sortie.
- Daily challenge seed and physics version are included in the run record.
- A physics update cannot silently alter a challenge already in progress.
- Physics changes that affect scoring require a challenge/version change.

## 7.4 Canyon Strike — team arena and round-based mode

Canyon Strike is a separate engine with a compact 240 × 240 world arena and two teams: attackers and defenders. It has BUY, LIVE, PLANTED, KILLCAM, ROUND_END and MATCH_END phases.

Do not copy the existing `updateControlledPilot` movement into the new physics architecture. It should become an input producer for the shared flight system.

### Flight profile

Use the same aircraft flight-dynamics system, but apply a Canyon Strike control-assist profile:
- Keep the arena altitude envelope constrained.
- Allow a controlled cruise/skim altitude choice.
- Keep actual airspeed, inertia, turn response and drag.
- Use a stronger stability assist than open Sortie if necessary for close-quarters play.
- Keep heading and velocity coupled through aerodynamic forces.
- Permit controlled sideslip, but make it a consequence of air-relative velocity.
- Use airbrake to change drag and turning performance, not to set the velocity directly to a fixed low number.

This keeps Canyon Strike fast and playable without making it a completely different fake flight system.

### Mesa collision

- Give each mesa a static collider.
- Include actual collider height.
- A low aircraft must collide with the mesa.
- A high aircraft may pass above it if its physical altitude clears the obstacle.
- Use shape casts/CCD to avoid passing through mesas at speed.
- Use contact normals to slide or bounce as designed.
- Never leave a pilot embedded inside a mesa.
- Add a visible collision warning and camera feedback when the pilot scrapes a mesa.

### Plant/defuse interactions

- Planting/defusing remains a gameplay action.
- A pilot must enter the configured site radius.
- A pilot must be inside the valid altitude band.
- A pilot must be below the configured interaction airspeed threshold.
- The pilot must remain in the zone for the required progress duration.
- Taking damage, leaving the zone or exceeding the speed threshold interrupts progress according to the mode rules.
- Airbrake should help the player slow down enough to make the interaction.
- Do not teleport the aircraft into the plant site when the player is close.

### Attackers and defenders

Both teams use identical aircraft physics.

Differences are limited to:
- Mission role.
- Spawn location and initial heading.
- Payload assignment.
- Equipment, utilities and loadout.
- AI tactical objective.
- Buy-phase purchases.

Do not give attackers a different acceleration curve or defenders a different turn rate as a hidden balance mechanic.

### Bot pilots

The bots must use the same flight simulation as the local human pilot.

The AI should output:
- Desired heading.
- Throttle command.
- Aileron command.
- Elevator command.
- Rudder command.
- Airbrake/skim request.
- Utility/fire decisions.

It must not output:
- Direct position.
- Direct target velocity.
- A new X/Z coordinate that bypasses physics.

Use a navigation planner to generate waypoints around mesas. The bot flight controller then tries to fly the aircraft toward those waypoints.

### Round-phase physics rules

| Phase | Physics behaviour | Input behaviour |
|---|---|---|
| BUY | Freeze all aircraft bodies at safe spawn points | Shop/menu only |
| LIVE | Full fixed-step flight and collision simulation | Full flight/combat controls |
| PLANTED | Full fixed-step simulation; bomb timer continues | Full flight/combat controls |
| KILLCAM | Freeze live match simulation; advance replay separately | Killcam controls only |
| ROUND_END | Freeze combat bodies and show result | Continue/menu controls only |
| MATCH_END | Stop simulation and show final match result | Replay/return controls only |

### Canyon Strike acceptance criteria

- Local and bot pilots use the same aircraft force model.
- Heading and velocity cannot drift arbitrarily apart.
- Mesa collisions do not trap the pilot.
- Plant and defuse work only inside the defined physical interaction envelope.
- Buy, killcam and result phases are visibly distinct from a gameplay freeze.
- The physics clock advances only in phases that require simulation.
- A round reset places every pilot at a validated spawn point with velocity, angular velocity and control inputs reset.

---

# 8. Flight controls and player experience

A physical flight model can still feel bad if controls are unclear. Make the control scheme intentionally assisted and consistent.

## 8.1 Default Arcade Assist

Use this as the default for Sortie, Endless, Daily Sortie and Canyon Strike.

- Mouse horizontal movement controls bank/roll command, not aircraft X position.
- Mouse vertical movement controls pitch command, not aircraft Y position.
- Keyboard A/D controls roll when keyboard mode is selected.
- Keyboard W/S controls pitch when keyboard mode is selected.
- Q/E controls rudder/yaw trim.
- A dedicated throttle input or slider controls engine throttle.
- Shift controls airbrake.
- Fire/bomb/EMP keys remain independent of flight control.
- Touch uses a virtual stick, throttle control and separate weapon buttons.

The aircraft should have a mild auto-level and altitude-hold assist when the player releases input. This is a force/torque controller with bounded output, not a position teleport.

## 8.2 Advanced control preset

Add this only after the default model is stable.

- Reduce auto-level assistance.
- Reduce automatic altitude trim.
- Preserve true bank and pitch momentum.
- Require more deliberate rudder use.
- Make stall recovery more dependent on pilot control.
- Display angle of attack, sideslip and vertical speed in an optional advanced HUD.

Do not make this the only control scheme.

## 8.3 Control smoothing

- Apply input filtering before converting to control-surface commands.
- Cap control-surface deflection.
- Use separate control authority for low and high airspeed.
- Do not clamp position to simulate movement limits.
- Keep mouse aim separate from aircraft steering when the player selects a dedicated aiming mode.
- Ensure pointer loss, pointer cancellation and tab blur release held weapon/control actions.

## 8.4 Camera feedback

The camera must communicate motion, not create it.

- Follow behind the aircraft with a damped chase camera.
- Lead the camera slightly into the turn.
- Show bank angle through horizon/canyon perspective.
- Show pitch changes with a modest camera offset.
- Add speed-dependent camera FOV change with a strict cap.
- Add subtle shake for gun recoil, flak and impact.
- Do not let camera shake alter aircraft physics.
- Avoid excessive camera roll that obscures orientation.
- Provide a reduced-motion option.

---

# 9. Bombs, bullets and payload physics

## 9.1 Bomb release

When the player releases a bomb:
- Read aircraft world position.
- Read aircraft world orientation.
- Read aircraft world velocity.
- Compute bomb release velocity from aircraft velocity plus the bomb's release impulse.
- Apply gravity.
- Apply a simplified drag term.
- Advance bomb motion at the fixed timestep.
- Use the same bomb state for the CCIP prediction.

A bomb dropped during a dive must travel differently from a bomb dropped in level flight. A bomb dropped during a turn must inherit the aircraft's lateral velocity.

## 9.2 CCIP prediction

Do not maintain an unrelated hand-authored parabolic preview.

Use the same bomb integration function for:
- Actual bomb simulation.
- Predicted impact trajectory.
- HUD CCIP reticle.

The prediction can run forward in a lightweight local simulation until terrain contact. The actual bomb uses the fixed-step simulation.

## 9.3 Cannon and rockets

- Cannon projectiles originate from the aircraft's world-space muzzle transform.
- Projectile direction derives from aircraft orientation, with a defined weapon dispersion cone.
- Recoil may apply a small aircraft/weapon impulse if desired.
- Rocket velocity inherits aircraft velocity plus launch speed.
- Projectiles use ray casts or swept collision for fast movement.
- Do not update only the projectile's final position and test a point against a target.

## 9.4 Payload mass

- Calculate aircraft mass from base airframe mass + fuel mass + loaded ordnance.
- Update mass after bomb release.
- Keep centre-of-mass changes modest but real.
- Payload changes should influence acceleration and turn response.
- The effect must be visible and measurable, not a random debuff.

---

# 10. Fix the world coordinate and scrolling architecture

This is a critical architectural migration.

## 10.1 Current design

The Warthog engine advances the camera/world with `scrollDz` and also changes the aircraft's Z position. This is convenient for an arcade scrolling game, but it prevents a clean physical interpretation of aircraft forward speed.

## 10.2 Target design

- The aircraft has a world position.
- The terrain has a world position.
- Static world objects have world positions.
- The camera follows the aircraft.
- Mission distance is derived from aircraft displacement.
- Sector generation is based on aircraft world progress.
- The renderer can still recycle chunks behind the aircraft.

## 10.3 Endless world rebasing

For an endless world, keep coordinates numerically stable.

When the aircraft exceeds a documented world-distance threshold:
1. Pause at the next fixed simulation boundary.
2. Choose an origin shift that preserves all relative positions.
3. Apply the same shift to aircraft, active entities, terrain colliders, projectiles and mission markers.
4. Update the world-origin offset.
5. Preserve total travelled distance in a separate monotonic mission-distance value.
6. Resume simulation.
7. Record a rebase telemetry event.

Never shift only the camera or only the visible meshes while leaving physics bodies in a different coordinate frame.

---

# 11. Stuck detection, watchdog and recovery specification

Add a developer-visible diagnostic system. The game must be able to explain why it is not moving.

## 11.1 Stuck detector inputs

Track for the controlled aircraft:
- Position delta over time.
- Linear speed.
- Angular speed.
- Current control input magnitude.
- Current collision contacts.
- Current mode and phase.
- Pause state.
- Gate/holding-pattern state.
- Objective status.
- Physics-body sleeping state.
- Last fixed simulation step.
- Last valid input timestamp.
- Last safe position.
- Last terrain chunk and sector ID.

## 11.2 Stuck classification

Use distinct reasons:

| Code | Meaning |
|---|---|
| `INTENTIONAL_PAUSE` | Simulation paused by player or phase |
| `PHASE_LOCK` | BUY/KILLCAM/ROUND_END/MATCH_END |
| `SECTOR_HOLD` | Player is in a valid sector holding area |
| `OBJECTIVE_MISSING` | Required objective target registration is invalid |
| `COLLISION_EMBEDDED` | Body is inside a collider or has unresolved penetration |
| `COLLISION_PINNED` | Body has contact but cannot move despite valid input |
| `BODY_SLEEPING` | Player body unexpectedly entered sleeping state |
| `WORLD_STREAM_MISSING` | Aircraft is approaching an area without collision/render chunks |
| `SIMULATION_NOT_TICKING` | Fixed-clock step has not executed while game should be active |
| `INVALID_STATE` | NaN/Infinity or out-of-bounds state detected |

## 11.3 Detection thresholds

Use initial engineering thresholds, then tune from telemetry:

- Active control input magnitude above `0.35`.
- Aircraft ground-relative speed below `0.5` game-units/second.
- Displacement below `0.25` game units over `1.0` second.
- No valid intentional hold, pause or round phase.
- At least one of those conditions persists continuously.

This is a stuck candidate, not an automatic teleport. Require a second classification pass to identify collision, sleep, missing world data or objective lock.

## 11.4 Recovery ladder

Apply recovery in this order:

1. **Wake body:** if sleeping, wake it and reapply the current flight controls.
2. **Resolve contact:** use contact normals or shape casts to remove penetration.
3. **Remove inward velocity:** remove only the velocity component directed into the blocking surface; preserve tangential movement.
4. **Replan:** if an AI is stuck, create a new waypoint route around the obstacle.
5. **Restore target:** if an objective is missing, re-register or regenerate the mandatory target.
6. **Safe respawn:** if the aircraft remains embedded, move it to the last validated safe location.
7. Reset linear and angular velocity only when the body is respawned.
8. Grant a short collision-recovery invulnerability window to prevent immediate repeated damage.
9. Show a concise recovery message.
10. Record reason, body ID, collider ID, position, velocity and mode.

Never silently teleport the player in normal combat.

## 11.5 Debug overlay

Add a developer-only physics panel with:
- `physicsReady`
- `physicsStepCount`
- `physicsStepMs`
- `droppedSteps`
- `mode`
- `phase`
- `position`
- `linearVelocity`
- `airspeed`
- `angularVelocity`
- `angleOfAttack`
- `sideslip`
- `throttle`
- `engineSpool`
- `bank`
- `pitch`
- `activeContacts`
- `lastCollision`
- `stuckReason`
- `currentObjectiveId`
- `currentSector`
- `lastSafePosition`

Provide a toggle in developer settings. Do not expose it in ordinary gameplay by default.

---

# 12. How to integrate physics without breaking the current game

Do not replace the entire engine in one pass.

## Phase 0 — Capture baseline

- Create a reproducible Sortie seed.
- Create a reproducible Endless seed.
- Create a reproducible Canyon Strike match setup.
- Capture current control feel and baseline screenshots/video.
- Record FPS, simulation time, frame time, entity counts and known stuck conditions.
- Add a basic movement telemetry recorder.

Exit condition: every test scenario can be replayed from a known setup.

## Phase 1 — Create the physics shell

- Add `@dimforge/rapier3d`.
- Create client-only asynchronous initialization.
- Create `PhysicsWorld`.
- Create one test dynamic body and one static floor.
- Add a debug view that draws physics colliders.
- Step at 1/60 second.
- Synchronize a Three.js test mesh from a Rapier body.
- Verify disposal and reinitialization.

Do not migrate gameplay yet.

Exit condition: a test rigid body falls, collides, wakes, moves under forces and can be destroyed without leaking resources.

## Phase 2 — Build the aircraft flight model in isolation

Create a small flight-test scene:
- Flat ground.
- No enemies.
- No scoring.
- One aircraft.
- One runway/altitude reference.
- A simple chase camera.
- A telemetry overlay.

Implement:
- Throttle and engine spool.
- Lift and drag.
- Gravity.
- Pitch and roll moments.
- Rudder and sideslip.
- Airbrake drag.
- Stall and recovery.
- Payload mass.

Exit condition: the aircraft can accelerate, coast, climb, dive, bank into a turn and recover from a stall without mission logic.

## Phase 3 — Migrate Sortie

- Replace the old plane position/velocity owner with the physics body.
- Remove direct `plane.x/z` integration.
- Remove scroll-driven aircraft forward displacement.
- Make the camera follow the aircraft.
- Rebase/stream terrain from world position.
- Convert aircraft weapons to use body transform and velocity.
- Convert bomb release to inherit aircraft velocity.
- Add physical terrain collision.
- Add the holding-pattern gate.
- Add objective invariants and recovery.

Exit condition: all eight sectors are playable with the new aircraft model, and no primary objective can trap the player.

## Phase 4 — Migrate Endless

- Reuse the same aircraft profile and physics world.
- Add continuous world streaming.
- Add bounded terrain-collider lifecycle.
- Add world-origin rebasing.
- Validate long-run entity/collider cleanup.
- Keep difficulty in the Encounter Director, not the flight model.

Exit condition: a long Endless session does not leak bodies, freeze on a sector boundary or change aircraft handling with difficulty.

## Phase 5 — Migrate Daily Sortie

- Reuse Sortie physics profile.
- Lock physics version with the daily challenge configuration.
- Record seed and profile version in the run result.
- Verify same-seed reproducibility.

Exit condition: same daily seed and physics version produce identical mission configuration and stable physics outcomes.

## Phase 6 — Migrate Canyon Strike

- Replace direct X/Z pilot movement with shared flight controls.
- Use the same aircraft profile with a constrained Canyon Strike assist profile.
- Replace `resolveMesaCollision` with Rapier colliders.
- Use identical flight model for human and AI pilots.
- Move AI to waypoint + control command generation.
- Use fixed clock for all active round phases.
- Freeze simulation in intentional non-flight phases.

Exit condition: no pilot can become embedded in a mesa; AI and human pilots share consistent movement.

## Phase 7 — Polish and balance

- Tune flight response on desktop and touch.
- Add optional advanced controls.
- Tune collision severity.
- Tune camera motion and sound feedback.
- Add performance quality tiers.
- Validate the aircraft identity and VFX against the selected airframe.

Exit condition: the aircraft feels heavy and responsive without becoming difficult to control for ordinary arcade players.

---

# 13. Required tests and acceptance criteria

## 13.1 Flight physics tests

| Test | Required result |
|---|---|
| Throttle increase | Acceleration builds over time; no instantaneous speed jump |
| Throttle release | Aircraft coasts and gradually loses speed to drag |
| Airbrake | Drag increases and speed reduces |
| Pitch-up input | Pitch rate changes, angle of attack rises, climb follows from lift |
| Pitch-down input | Aircraft descends and can gain speed |
| Aileron input | Aircraft rolls over time |
| Banked flight | Aircraft follows a curved path due to tilted lift |
| Rudder input | Yaw/sideslip changes without teleporting sideways |
| Low-speed condition | Control authority and lift reduce |
| Stall recovery | Aircraft can recover when sufficient altitude and power remain |
| Payload release | Aircraft mass changes and handling responds |
| Airspeed HUD | Matches air-relative velocity, not a hard-coded multiplier |

## 13.2 Collision tests

- Hit a mesa centre exactly.
- Hit the edge of a mesa.
- Hit two overlapping collider regions.
- Slide along a mesa face.
- Hit an arena boundary at high speed.
- Pass above a mesa if altitude clearance allows.
- Fly through a narrow gap.
- Fire a fast projectile through thin geometry.
- Drop a bomb near a collider.
- Destroy/recycle a terrain chunk while no body is touching it.
- Verify no body remains embedded after collision resolution.

## 13.3 Mode tests

**Sortie**
- Reach a sector gate with primary target alive.
- Destroy the target and leave the holding area.
- Remove a required target before objective completion and verify recovery.
- Complete all eight sectors.
- Restart after aircraft destruction.

**Endless**
- Continue through repeated terrain streaming.
- Keep the aircraft away from a sector boundary while new sectors load.
- Run for a long duration and verify bounded collider/body counts.
- Rebase world coordinates and verify relative positions remain unchanged.

**Daily Sortie**
- Run the same seed twice with the same physics version.
- Compare mission configuration and scoring.
- Verify physics version is stored with the run result.

**Canyon Strike**
- Spawn both teams.
- Enter a mesa at the centre.
- Scrape along mesa edges.
- Attempt plant/defuse at excessive speed.
- Enter the plant zone at the valid speed/altitude.
- Test BUY → LIVE.
- Test LIVE → PLANTED.
- Test KILLCAM → ROUND_END.
- Test ROUND_END → next BUY.
- Test MATCH_END.

## 13.4 Performance tests

Test:
- Desktop 60 FPS.
- Desktop 120 FPS.
- Mid-range laptop.
- Browser throttled to 30 FPS.
- Browser tab hidden and restored.
- Low graphics mode.
- WebGL context loss.
- Long Endless session.

The simulation must not depend on render FPS. The physics step count, dropped steps and body count must be visible in telemetry.

---

# 14. Final non-negotiable implementation checklist

Use this as the coding-agent execution checklist.

## Aircraft simulation
- [ ] One authoritative aircraft physics state.
- [ ] Rapier 3D world initialized asynchronously on the client.
- [ ] Player aircraft is a dynamic rigid body.
- [ ] Nonzero aircraft mass and inertia.
- [ ] Lift force implemented.
- [ ] Drag force implemented.
- [ ] Gravity applied.
- [ ] Engine thrust with spool response.
- [ ] Angle of attack calculated.
- [ ] Sideslip calculated.
- [ ] Pitch moment implemented.
- [ ] Roll moment implemented.
- [ ] Yaw moment implemented.
- [ ] Stall envelope implemented.
- [ ] Airbrake changes drag.
- [ ] Aircraft payload changes mass.
- [ ] Airspeed HUD uses actual air-relative velocity.
- [ ] Aircraft mesh reads physics transform only.

## World simulation
- [ ] Camera follows aircraft; it does not move the aircraft.
- [ ] Terrain colliders match visual terrain.
- [ ] Static obstacles use simplified colliders.
- [ ] Fast projectiles use ray/swept/CCD collision.
- [ ] Collision groups defined.
- [ ] Player aircraft cannot sleep.
- [ ] Terrain chunk colliders are created and removed with streamed chunks.
- [ ] Endless mode has safe world-origin rebasing.

## All modes
- [ ] Sortie uses shared aircraft physics and a physical holding pattern.
- [ ] Endless uses the same aircraft physics and changes encounter difficulty only.
- [ ] Daily Sortie locks physics version and seed.
- [ ] Canyon Strike human pilots use shared flight dynamics.
- [ ] Canyon Strike bot pilots use the same flight dynamics.
- [ ] Canyon Strike mesa collisions use physical colliders.
- [ ] Canyon Strike non-flight phases are clearly visible and intentionally frozen.
- [ ] All engines use the shared fixed-step clock.

## Recovery and quality
- [ ] Stuck detector implemented.
- [ ] Objective target-set invariant implemented.
- [ ] Missing objective recovery implemented.
- [ ] Collision recovery preserves tangential velocity.
- [ ] Safe respawn exists for irrecoverable penetration.
- [ ] Recovery events logged.
- [ ] Physics debug overlay available.
- [ ] Physics tests cover centre-of-obstacle and high-speed collision cases.
- [ ] Same seed/profile version produces repeatable mission setup.

---

# 15. Final recommendation

Do not start by rewriting every enemy or by making the jet model more detailed. Start with a single aircraft in an empty physics test scene.

The correct order is:

1. Make the aircraft accelerate under thrust.
2. Make it retain momentum after releasing controls.
3. Make it turn by banking and redirecting lift.
4. Make it climb and dive through forces rather than altitude interpolation.
5. Make airbrake and payload mass affect performance.
6. Add reliable physical terrain collisions and a recovery system.
7. Move Sortie to the new model.
8. Reuse that model in Endless and Daily Sortie.
9. Reuse the same model in Canyon Strike with a constrained arcade-assist profile.
10. Only then tune the camera, VFX, sound and UI to communicate the aircraft's physical behaviour.

**The target feeling:** the player should feel that they are commanding a heavy aircraft with momentum and energy, not moving a model around a screen.

**The target engineering rule:** the physics body determines where the aircraft is, how fast it moves and how it is oriented. The renderer, camera, HUD, weapons and mission system consume that state. None of them invents another aircraft position.

---

# 16. Research references

The recommendations above were checked against the following technical references on **15 December 2026**.

## Three.js and physics integration

1. [Three.js Manual — Physics](https://threejs.org/manual/pages/physics.html)  
   Explains that Three.js rendering and a physics world are separate systems, that transforms must be synchronized, and that fixed-step simulation is generally used.

## Rapier 3D

2. [Rapier JavaScript — Getting Started](https://rapier.rs/docs/user_guides/javascript/getting_started_js/)  
   Official installation path for `@dimforge/rapier3d`; documents asynchronous WebAssembly initialization.

3. [Rapier JavaScript — Rigid-body forces and impulses](https://rapier.rs/docs/user_guides/javascript/rigid_body_forces_and_impulses/)  
   Documents force, torque, impulse and force-at-point operations and the need for nonzero mass/inertia.

4. [Rapier JavaScript — Continuous Collision Detection](https://rapier.rs/docs/user_guides/javascript/rigid_body_ccd/)  
   Explains swept collision/motion clamping and selective CCD use for fast-moving bodies.

5. [Rapier JavaScript — Colliders](https://rapier.rs/docs/user_guides/javascript/colliders/)  
   Documents collider shapes, collision groups, triangle meshes and heightfields. Also warns against using non-convex triangle meshes on dynamic bodies.

6. [Rapier JavaScript — Rigid bodies](https://rapier.rs/docs/user_guides/javascript/rigid_bodies/)  
   Documents dynamic, fixed and kinematic rigid bodies, velocity and transform behaviour.

7. [Rapier JavaScript — Sleeping rigid bodies](https://rapier.rs/docs/user_guides/javascript/rigid_body_sleeping/)  
   Explains why sleeping bodies no longer respond to the simulation until woken.

## Aircraft flight dynamics

8. [JSBSim Reference Manual — Preface](https://jsbsim-team.github.io/jsbsim-reference-manual/preface/)  
   Describes JSBSim as a nonlinear six-degree-of-freedom flight-dynamics application and its use in larger simulator architectures.

9. [JSBSim Reference Manual — Forces and moments](https://jsbsim-team.github.io/jsbsim-reference-manual/user/concepts/forces-and-moments/)  
   Explains aerodynamic force and moment modelling through aerodynamic coefficients and contributions such as wing, elevator and flaps.

10. [JSBSim Reference Manual — Flight control and systems modelling](https://jsbsim-team.github.io/jsbsim-reference-manual/user/concepts/flight-control-and-systems-modeling/)  
    Documents throttle, aileron, elevator and rudder control inputs.

11. [JSBSim GitHub repository](https://github.com/JSBSim-Team/jsbsim)  
    Describes the C++ flight-dynamics model, six-degree-of-freedom behaviour and configurable aircraft systems.

12. [Browser Flight Simulator using JSBSim WebAssembly](https://github.com/vinny-palumbo/FlightSim)  
    A public implementation example showing a browser flight simulator using a JSBSim WebAssembly build. It demonstrates feasibility of this integration route, not a drop-in A-10 configuration.

## Aircraft identity reference

13. [USAF — A-10 Thunderbolt II fact sheet](https://www.holloman.af.mil/About/Fact-Sheets/Display/Article/164232/a-10-thunderbolt-ii/)  
    Provides A-10 mission, powerplant and aircraft characteristics. Use it to keep the intended aircraft identity and its propulsion presentation coherent.
