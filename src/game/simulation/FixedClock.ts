/**
 * Fixed-Timestep Simulation Clock (1/60s)
 * Decouples simulation physics and combat rules from display refresh rate and render stalls.
 */
export class FixedClock {
  public readonly stepSeconds: number;
  public readonly maxSubSteps: number;
  public readonly maxFrameDelta: number;

  private accumulator = 0;
  private lastStepMs = 0;
  private droppedSteps = 0;

  constructor(stepSeconds = 1 / 60, maxSubSteps = 4, maxFrameDelta = 0.1) {
    this.stepSeconds = stepSeconds;
    this.maxSubSteps = maxSubSteps;
    this.maxFrameDelta = maxFrameDelta;
  }

  public reset(): void {
    this.accumulator = 0;
    this.lastStepMs = 0;
    this.droppedSteps = 0;
  }

  /**
   * Advances simulation by zero or more fixed steps and returns interpolation alpha [0..1].
   */
  public advance(rawDeltaSeconds: number, stepFn: (dt: number) => void): {
    stepsExecuted: number;
    alpha: number;
    stepMs: number;
    droppedSteps: number;
  } {
    const clampedDt = Math.max(0, Math.min(this.maxFrameDelta, rawDeltaSeconds));
    this.accumulator += clampedDt;

    let stepsExecuted = 0;
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;

    while (this.accumulator >= this.stepSeconds && stepsExecuted < this.maxSubSteps) {
      stepFn(this.stepSeconds);
      this.accumulator -= this.stepSeconds;
      stepsExecuted++;
    }

    // Deliberate overload cap: discard excess backlog rather than spiraling after a long stall
    if (this.accumulator >= this.stepSeconds) {
      const skipped = Math.floor(this.accumulator / this.stepSeconds);
      this.droppedSteps += skipped;
      this.accumulator %= this.stepSeconds;
    }

    const t1 = typeof performance !== 'undefined' ? performance.now() : 0;
    if (stepsExecuted > 0) {
      this.lastStepMs = t1 - t0;
    }

    return {
      stepsExecuted,
      alpha: this.accumulator / this.stepSeconds,
      stepMs: this.lastStepMs,
      droppedSteps: this.droppedSteps,
    };
  }
}
