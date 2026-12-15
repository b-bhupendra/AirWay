/**
 * Pre-Baked Procedural Web Audio Engine with 12-Voice Polyphony Limiter
 *
 * Pre-renders velvet GAU-8 rotary pulses, D-Major pentatonic plucks (normal + Fever octave-up),
 * staggered Fuel Depot chain-pop hits, bomb whistles, mechanical weapons-jam clacks,
 * supply pickup fanfares, and debrief roll-up ticks into reusable AudioBuffers via
 * OfflineAudioContext at boot—preventing live oscillator spikes during intense combat.
 */

const MAX_POLYPHONY = 12;

interface ActiveVoice {
  source: AudioBufferSourceNode;
  priority: number;
  startedAt: number;
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbGain: GainNode | null = null;

  // Pre-baked reusable AudioBuffer banks
  private baked = new Map<string, AudioBuffer>();
  private bakingStarted = false;
  private activeVoices: ActiveVoice[] = [];

  // Ambient soothing desert-sky drone nodes (shifts up harmonically during Akatsuki Fever)
  private droneGain: GainNode | null = null;
  private droneOscs: OscillatorNode[] = [];
  private droneLfo: OscillatorNode | null = null;
  private droneActive = false;
  private feverMode = false;

  private muted = false;
  private lastSkirmishTime = 0;
  private lastRicochetTime = 0;
  private lastFriendlyFireTime = 0;
  private lastWarningTime = 0;
  private lastGrazeTime = 0;
  private lastChimeTime = 0;
  private gau8Phase = 0;

  // D-Major Pentatonic ladder across 3 octaves (always consonant, zero dissonance)
  private readonly pentatonic = [
    146.83, 164.81, 185.0, 220.0, 246.94, // D3 E3 F#3 A3 B3
    293.66, 329.63, 369.99, 440.0, 493.88, // D4 E4 F#4 A4 B4
    587.33, 659.25, 739.99, 880.0, 987.77, // D5 E5 F#5 A5 B5
  ];

  constructor(initialMuted = false) {
    this.muted = initialMuted;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(22, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(4, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.005, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.16, this.ctx.currentTime);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.5;

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.reverbNode = this.ctx.createConvolver();
      this.reverbNode.buffer = this.createReverbImpulse(this.ctx, 1.8, 2.9);
      this.reverbGain = this.ctx.createGain();
      this.reverbGain.gain.value = 0.26;
      this.reverbNode.connect(this.reverbGain);
      this.reverbGain.connect(this.compressor);

      this.bakeAllBuffers();
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.5, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  /**
   * Shifts pentatonic chimes and ambient pad shimmer up an octave during Akatsuki Fever.
   */
  public setFeverMode(active: boolean): void {
    if (this.feverMode === active) return;
    this.feverMode = active;
    if (this.ctx && this.droneActive && this.droneOscs.length >= 3) {
      const now = this.ctx.currentTime;
      const mult = active ? 2.0 : 1.0;
      const base = [73.42, 110.0, 185.0];
      this.droneOscs.forEach((osc, i) => {
        osc.frequency.setTargetAtTime(base[i] * mult, now, 0.25);
      });
    }
  }

  // =========================================================================
  // PRE-BAKING PIPELINE (OfflineAudioContext -> Reusable AudioBuffer Pool)
  // =========================================================================

  private async renderOffline(
    duration: number,
    builder: (octx: OfflineAudioContext) => void
  ): Promise<AudioBuffer | null> {
    if (typeof window === 'undefined') return null;
    const OfflineCtx =
      window.OfflineAudioContext ||
      (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
        .webkitOfflineAudioContext;
    if (!OfflineCtx || !this.ctx) return null;
    const sr = this.ctx.sampleRate || 44100;
    const length = Math.max(128, Math.ceil(sr * duration));
    const octx = new OfflineCtx(1, length, sr);
    builder(octx);
    try {
      return await octx.startRendering();
    } catch {
      return null;
    }
  }

  private fillWhiteNoise(ctx: BaseAudioContext, duration: number): AudioBuffer {
    const len = Math.max(64, Math.floor(ctx.sampleRate * duration));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private bakeAllBuffers(): void {
    if (this.bakingStarted || !this.ctx) return;
    this.bakingStarted = true;

    const bake = (key: string, dur: number, fn: (octx: OfflineAudioContext) => void) => {
      void this.renderOffline(dur, fn).then((buf) => {
        if (buf) this.baked.set(key, buf);
      });
    };

    // 1. Velvet GAU-8 rotary cannon pulses (normal + focused + twin laser)
    bake('gau8_0', 0.08, (c) => this.buildGau8Graph(c, 74, 480));
    bake('gau8_1', 0.08, (c) => this.buildGau8Graph(c, 82, 510));
    bake('gau8_focus', 0.08, (c) => this.buildGau8Graph(c, 96, 640));
    bake('twin_laser', 0.12, (c) => {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(980, 0);
      osc.frequency.exponentialRampToValueAtTime(340, 0.1);
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2200, 0);
      gain.gain.setValueAtTime(0.001, 0);
      gain.gain.linearRampToValueAtTime(0.16, 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, 0.11);
      osc.connect(lp);
      lp.connect(gain);
      gain.connect(c.destination);
      osc.start(0);
      osc.stop(0.115);
    });

    // 2. Pentatonic bell/harp plucks (10 playable steps)
    for (let i = 0; i < 10; i++) {
      const freq = this.pentatonic[Math.min(this.pentatonic.length - 1, i + 4)];
      bake(`chime_${i}`, 0.72, (c) => {
        const osc = c.createOscillator();
        const lp = c.createBiquadFilter();
        const g = c.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, 0);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.996, 0.68);
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(1450, 0);
        g.gain.setValueAtTime(0.0001, 0);
        g.gain.linearRampToValueAtTime(0.22, 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, 0.7);
        osc.connect(lp);
        lp.connect(g);
        g.connect(c.destination);
        osc.start(0);
        osc.stop(0.71);
      });
    }

    // 3. Crystalline graze spark
    bake('graze', 0.24, (c) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, 0);
      osc.frequency.exponentialRampToValueAtTime(920, 0.14);
      g.gain.setValueAtTime(0.0001, 0);
      g.gain.linearRampToValueAtTime(0.2, 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, 0.22);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(0);
      osc.stop(0.23);
    });

    // 4. Staggered Candy-Crush Fuel Depot chain-reaction pops (6 escalating D-Major pops!)
    const popFreqs = [293.66, 329.63, 369.99, 440.0, 587.33, 739.99];
    popFreqs.forEach((f, idx) => {
      bake(`chain_pop_${idx}`, 0.45, (c) => {
        const sub = c.createOscillator();
        const sg = c.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(140 + idx * 14, 0);
        sub.frequency.exponentialRampToValueAtTime(42, 0.22);
        sg.gain.setValueAtTime(0.36, 0);
        sg.gain.exponentialRampToValueAtTime(0.0001, 0.25);
        sub.connect(sg);
        sg.connect(c.destination);
        sub.start(0);
        sub.stop(0.26);

        const bell = c.createOscillator();
        const bg = c.createGain();
        bell.type = 'triangle';
        bell.frequency.setValueAtTime(f, 0.01);
        bell.frequency.exponentialRampToValueAtTime(f * 1.03, 0.08);
        bg.gain.setValueAtTime(0.0001, 0);
        bg.gain.linearRampToValueAtTime(0.26, 0.012);
        bg.gain.exponentialRampToValueAtTime(0.0001, 0.42);
        bell.connect(bg);
        bg.connect(c.destination);
        bell.start(0);
        bell.stop(0.43);
      });
    });

    // 5. Armor hit & Skirmish crack
    bake('armor_hit', 0.1, (c) => {
      const osc = c.createOscillator();
      const lp = c.createBiquadFilter();
      const g = c.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(720, 0);
      osc.frequency.exponentialRampToValueAtTime(240, 0.08);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1100, 0);
      g.gain.setValueAtTime(0.24, 0);
      g.gain.exponentialRampToValueAtTime(0.0001, 0.09);
      osc.connect(lp);
      lp.connect(g);
      g.connect(c.destination);
      osc.start(0);
      osc.stop(0.095);
    });

    bake('skirmish', 0.05, (c) => {
      const n = c.createBufferSource();
      n.buffer = this.fillWhiteNoise(c, 0.05);
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1550, 0);
      bp.Q.setValueAtTime(2.0, 0);
      const g = c.createGain();
      g.gain.setValueAtTime(0.09, 0);
      g.gain.exponentialRampToValueAtTime(0.0001, 0.036);
      n.connect(bp);
      bp.connect(g);
      g.connect(c.destination);
      n.start(0);
    });

    // 6. Bomb shackle release + soft falling whistle
    bake('bomb_drop', 0.75, (c) => {
      const clunk = c.createOscillator();
      const cg = c.createGain();
      clunk.type = 'triangle';
      clunk.frequency.setValueAtTime(195, 0);
      clunk.frequency.exponentialRampToValueAtTime(68, 0.08);
      cg.gain.setValueAtTime(0.32, 0);
      cg.gain.exponentialRampToValueAtTime(0.0001, 0.095);
      clunk.connect(cg);
      cg.connect(c.destination);
      clunk.start(0);
      clunk.stop(0.1);

      const wh = c.createOscillator();
      const wg = c.createGain();
      wh.type = 'sine';
      wh.frequency.setValueAtTime(640, 0.04);
      wh.frequency.exponentialRampToValueAtTime(215, 0.7);
      wg.gain.setValueAtTime(0.0001, 0.04);
      wg.gain.linearRampToValueAtTime(0.14, 0.14);
      wg.gain.exponentialRampToValueAtTime(0.0001, 0.72);
      wh.connect(wg);
      wg.connect(c.destination);
      wh.start(0.04);
      wh.stop(0.73);
    });

    // 7. Explosions (shell, tank, bunker)
    bake('exp_shell', 0.28, (c) => this.buildExplosionGraph(c, 0.26, 84, 0.22));
    bake('exp_tank', 0.75, (c) => this.buildExplosionGraph(c, 0.72, 102, 0.55));
    bake('exp_bunker', 1.15, (c) => {
      this.buildExplosionGraph(c, 1.08, 114, 0.65);
      [293.66, 369.99, 440.0, 587.33].forEach((freq, idx) => {
        const t0 = 0.06 + idx * 0.045;
        const osc = c.createOscillator();
        const g = c.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t0);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.16, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.9);
        osc.connect(g);
        g.connect(c.destination);
        osc.start(t0);
        osc.stop(t0 + 0.94);
      });
    });

    // 8. Weapons Jam / Lockout mechanical clack + descending warning (Friendly Fire rework!)
    bake('weapons_jam', 0.38, (c) => {
      // Metallic mechanical bolt jam clack
      const n = c.createBufferSource();
      n.buffer = this.fillWhiteNoise(c, 0.08);
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1150, 0);
      bp.Q.setValueAtTime(3.2, 0);
      const ng = c.createGain();
      ng.gain.setValueAtTime(0.35, 0);
      ng.gain.exponentialRampToValueAtTime(0.0001, 0.065);
      n.connect(bp);
      bp.connect(ng);
      ng.connect(c.destination);
      n.start(0);

      // Soft descending two-note caution
      [349.23, 261.63].forEach((freq, idx) => {
        const t0 = 0.04 + idx * 0.11;
        const osc = c.createOscillator();
        const g = c.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t0);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.24, t0 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
        osc.connect(g);
        g.connect(c.destination);
        osc.start(t0);
        osc.stop(t0 + 0.18);
      });
    });

    // 9. Pre-shot Friendly Fire caution ping
    bake('friendly_warn', 0.14, (c) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, 0);
      osc.frequency.setValueAtTime(440.0, 0.06);
      g.gain.setValueAtTime(0.0001, 0);
      g.gain.linearRampToValueAtTime(0.14, 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, 0.13);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(0);
      osc.stop(0.135);
    });

    // 10. Tank Anti-Air shot, Player Hit, Barrel Roll, Pickup, Fever Ignite, Flow Pulse, Medal, Debrief Tick, Grade Slam
    bake('tank_aa', 0.18, (c) => {
      const osc = c.createOscillator();
      const lp = c.createBiquadFilter();
      const g = c.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(215, 0);
      osc.frequency.exponentialRampToValueAtTime(72, 0.15);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(480, 0);
      g.gain.setValueAtTime(0.24, 0);
      g.gain.exponentialRampToValueAtTime(0.0001, 0.17);
      osc.connect(lp);
      lp.connect(g);
      g.connect(c.destination);
      osc.start(0);
      osc.stop(0.175);
    });

    bake('player_hit', 0.3, (c) => {
      const sub = c.createOscillator();
      const sg = c.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(140, 0);
      sub.frequency.exponentialRampToValueAtTime(38, 0.24);
      sg.gain.setValueAtTime(0.45, 0);
      sg.gain.exponentialRampToValueAtTime(0.0001, 0.27);
      sub.connect(sg);
      sg.connect(c.destination);
      sub.start(0);
      sub.stop(0.28);
    });

    bake('barrel_roll', 0.44, (c) => {
      const n = c.createBufferSource();
      n.buffer = this.fillWhiteNoise(c, 0.44);
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(280, 0);
      bp.frequency.exponentialRampToValueAtTime(980, 0.16);
      bp.frequency.exponentialRampToValueAtTime(240, 0.38);
      bp.Q.setValueAtTime(1.8, 0);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, 0);
      g.gain.linearRampToValueAtTime(0.32, 0.09);
      g.gain.exponentialRampToValueAtTime(0.0001, 0.41);
      n.connect(bp);
      bp.connect(g);
      g.connect(c.destination);
      n.start(0);
    });

    bake('pickup', 0.55, (c) => {
      [587.33, 739.99, 880.0].forEach((freq, idx) => {
        const t0 = idx * 0.055;
        const osc = c.createOscillator();
        const g = c.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t0);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.18, t0 + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.38);
        osc.connect(g);
        g.connect(c.destination);
        osc.start(t0);
        osc.stop(t0 + 0.4);
      });
    });

    bake('fever_ignite', 1.1, (c) => {
      [293.66, 369.99, 440.0, 587.33, 739.99, 1174.66].forEach((freq, idx) => {
        const t0 = idx * 0.045;
        const osc = c.createOscillator();
        const g = c.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t0);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.16, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.72);
        osc.connect(g);
        g.connect(c.destination);
        osc.start(t0);
        osc.stop(t0 + 0.75);
      });
    });

    bake('flow_pulse', 1.35, (c) => {
      [146.83, 220.0, 293.66, 369.99, 587.33].forEach((freq, idx) => {
        const t0 = idx * 0.042;
        const osc = c.createOscillator();
        const lp = c.createBiquadFilter();
        const g = c.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t0);
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(1150, t0);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.18, t0 + 0.035);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.15);
        osc.connect(lp);
        lp.connect(g);
        g.connect(c.destination);
        osc.start(t0);
        osc.stop(t0 + 1.2);
      });
    });

    bake('mission_complete', 1.2, (c) => {
      [293.66, 369.99, 440.0, 587.33, 739.99].forEach((freq, idx) => {
        const t0 = idx * 0.075;
        const osc = c.createOscillator();
        const g = c.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t0);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.2, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.8);
        osc.connect(g);
        g.connect(c.destination);
        osc.start(t0);
        osc.stop(t0 + 0.85);
      });
    });

    bake('debrief_tick', 0.07, (c) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, 0);
      g.gain.setValueAtTime(0.0001, 0);
      g.gain.linearRampToValueAtTime(0.16, 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, 0.065);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(0);
      osc.stop(0.068);
    });

    bake('grade_slam', 0.55, (c) => {
      this.buildExplosionGraph(c, 0.45, 95, 0.42);
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(587.33, 0.02);
      g.gain.setValueAtTime(0.22, 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, 0.5);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(0.02);
      osc.stop(0.52);
    });
  }

  private buildGau8Graph(c: OfflineAudioContext, baseFreq: number, lpFreq: number): void {
    const osc = c.createOscillator();
    const filter = c.createBiquadFilter();
    const gain = c.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq * 1.25, 0);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.72, 0.05);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(lpFreq, 0);
    gain.gain.setValueAtTime(0.0001, 0);
    gain.gain.linearRampToValueAtTime(0.28, 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, 0.058);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    osc.start(0);
    osc.stop(0.064);

    const n = c.createBufferSource();
    n.buffer = this.fillWhiteNoise(c, 0.05);
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1020, 0);
    bp.Q.setValueAtTime(1.4, 0);
    const ng = c.createGain();
    ng.gain.setValueAtTime(0.11, 0);
    ng.gain.exponentialRampToValueAtTime(0.0001, 0.032);
    n.connect(bp);
    bp.connect(ng);
    ng.connect(c.destination);
    n.start(0);
  }

  private buildExplosionGraph(
    c: OfflineAudioContext,
    dur: number,
    startHz: number,
    vol: number
  ): void {
    const sub = c.createOscillator();
    const sg = c.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(startHz, 0);
    sub.frequency.exponentialRampToValueAtTime(26, dur * 0.88);
    sg.gain.setValueAtTime(vol, 0);
    sg.gain.exponentialRampToValueAtTime(0.0001, dur);
    sub.connect(sg);
    sg.connect(c.destination);
    sub.start(0);
    sub.stop(dur + 0.02);

    const n = c.createBufferSource();
    n.buffer = this.fillWhiteNoise(c, dur + 0.02);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(580, 0);
    lp.frequency.exponentialRampToValueAtTime(80, dur);
    const ng = c.createGain();
    ng.gain.setValueAtTime(vol * 0.62, 0);
    ng.gain.exponentialRampToValueAtTime(0.0001, dur);
    n.connect(lp);
    lp.connect(ng);
    ng.connect(c.destination);
    n.start(0);
  }

  // =========================================================================
  // 12-VOICE POLYPHONY LIMITED PLAYBACK
  // =========================================================================

  private playBaked(
    key: string,
    opts: { gain?: number; rate?: number; pan?: number; reverb?: boolean; priority?: number } = {}
  ): void {
    if (this.muted || !this.ctx || !this.compressor) return;
    const buf = this.baked.get(key);
    if (!buf) return;

    const priority = opts.priority ?? 1;
    // Enforce strict 12-voice polyphony cap: evict lowest-priority oldest voice
    if (this.activeVoices.length >= MAX_POLYPHONY) {
      let evictIdx = -1;
      for (let i = 0; i < this.activeVoices.length; i++) {
        if (
          evictIdx === -1 ||
          this.activeVoices[i].priority < this.activeVoices[evictIdx].priority ||
          (this.activeVoices[i].priority === this.activeVoices[evictIdx].priority &&
            this.activeVoices[i].startedAt < this.activeVoices[evictIdx].startedAt)
        ) {
          evictIdx = i;
        }
      }
      if (evictIdx >= 0 && this.activeVoices[evictIdx].priority <= priority) {
        const victim = this.activeVoices.splice(evictIdx, 1)[0];
        try {
          victim.source.stop();
          victim.source.disconnect();
        } catch {}
      } else {
        return;
      }
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    if (opts.rate && opts.rate !== 1) {
      src.playbackRate.setValueAtTime(opts.rate, this.ctx.currentTime);
    }

    const gainNode = this.ctx.createGain();
    gainNode.gain.setValueAtTime(opts.gain ?? 0.65, this.ctx.currentTime);
    src.connect(gainNode);

    const pan = opts.pan ?? 0;
    if (typeof this.ctx.createStereoPanner === 'function' && Math.abs(pan) > 0.02) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-0.65, Math.min(0.65, pan)), this.ctx.currentTime);
      gainNode.connect(panner);
      panner.connect(this.compressor);
      if (opts.reverb && this.reverbNode) panner.connect(this.reverbNode);
    } else {
      gainNode.connect(this.compressor);
      if (opts.reverb && this.reverbNode) gainNode.connect(this.reverbNode);
    }

    const voice: ActiveVoice = { source: src, priority, startedAt: this.ctx.currentTime };
    this.activeVoices.push(voice);
    src.onended = () => {
      const idx = this.activeVoices.indexOf(voice);
      if (idx >= 0) this.activeVoices.splice(idx, 1);
      try {
        src.disconnect();
        gainNode.disconnect();
      } catch {}
    };
    src.start(this.ctx.currentTime);
  }

  // =========================================================================
  // AMBIENT PAD & PUBLIC GAMEPLAY TRIGGERS
  // =========================================================================

  public startAmbience(): void {
    this.unlock();
    if (!this.ctx || !this.compressor || this.droneActive) return;

    const now = this.ctx.currentTime;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(260, now);
    filter.Q.setValueAtTime(0.8, now);

    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(0.14, now);
    lfoGain.gain.setValueAtTime(95, now);
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start(now);

    const droneGain = this.ctx.createGain();
    droneGain.gain.setValueAtTime(0.0001, now);
    droneGain.gain.linearRampToValueAtTime(0.072, now + 2.0);
    filter.connect(droneGain);
    droneGain.connect(this.compressor);

    const freqs = [73.42, 110.0, 185.0];
    const oscs: OscillatorNode[] = [];
    const mult = this.feverMode ? 2.0 : 1.0;
    freqs.forEach((f, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      osc.type = idx === 2 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f * mult, now);
      osc.detune.setValueAtTime((idx - 1) * 4, now);
      osc.connect(filter);
      osc.start(now);
      oscs.push(osc);
    });

    this.droneGain = droneGain;
    this.droneOscs = oscs;
    this.droneLfo = lfo;
    this.droneActive = true;
  }

  public stopAmbience(): void {
    if (!this.droneActive || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.droneGain) {
      this.droneGain.gain.cancelScheduledValues(now);
      this.droneGain.gain.setTargetAtTime(0.0001, now, 0.16);
    }
    const oscsToStop = this.droneOscs;
    const lfoToStop = this.droneLfo;
    window.setTimeout(() => {
      oscsToStop.forEach((o) => {
        try {
          o.stop();
          o.disconnect();
        } catch {}
      });
      try {
        lfoToStop?.stop();
        lfoToStop?.disconnect();
      } catch {}
    }, 600);

    this.droneOscs = [];
    this.droneLfo = null;
    this.droneGain = null;
    this.droneActive = false;
  }

  private createReverbImpulse(ctx: AudioContext, duration: number, decay: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * duration);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, decay);
        data[i] = (Math.random() * 2 - 1) * env;
      }
    }
    return impulse;
  }

  public playGau8Pulse(focused = false, twinLaser = false): void {
    if (twinLaser) {
      this.playBaked('twin_laser', { gain: 0.45, rate: 0.96 + Math.random() * 0.08, priority: 1 });
      return;
    }
    this.gau8Phase = (this.gau8Phase + 1) % 2;
    const key = focused ? 'gau8_focus' : `gau8_${this.gau8Phase}`;
    this.playBaked(key, { gain: 0.56, rate: 0.98 + Math.random() * 0.04, priority: 1 });
  }

  public playTwinLaser(): void {
    this.playGau8Pulse(false, true);
  }

  public playKillChime(comboStep: number, pan = 0): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastChimeTime < 0.042) return;
    this.lastChimeTime = now;

    const idx = Math.max(0, comboStep % 10);
    const rate = this.feverMode ? 2.0 : 1.0;
    this.playBaked(`chime_${idx}`, { gain: 0.48, rate, pan, reverb: true, priority: 2 });
  }

  public playGraze(grazeChain: number, pan = 0): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastGrazeTime < 0.048) return;
    this.lastGrazeTime = now;

    const stepRate = 0.82 + (grazeChain % 8) * 0.09;
    const rate = stepRate * (this.feverMode ? 1.5 : 1.0);
    this.playBaked('graze', { gain: 0.48, rate, pan, reverb: true, priority: 2 });
  }

  public playChainPop(step: number, pan = 0): void {
    const idx = Math.min(5, Math.max(0, step));
    const rate = this.feverMode ? 1.25 : 1.0;
    this.playBaked(`chain_pop_${idx}`, { gain: 0.72, rate, pan, reverb: true, priority: 4 });
  }

  public playFeverIgnite(): void {
    this.playBaked('fever_ignite', { gain: 0.78, reverb: true, priority: 5 });
  }

  public playFlowPulse(): void {
    this.playBaked('flow_pulse', { gain: 0.8, reverb: true, priority: 5 });
  }

  public playPickup(): void {
    this.playBaked('pickup', {
      gain: 0.64,
      rate: this.feverMode ? 1.25 : 1.0,
      reverb: true,
      priority: 3,
    });
  }

  public playArmorHit(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastRicochetTime < 0.055) return;
    this.lastRicochetTime = now;
    this.playBaked('armor_hit', { gain: 0.46, rate: 0.92 + Math.random() * 0.18, priority: 1 });
  }

  public playExplosion(intensity: 'tank' | 'shell' = 'tank'): void {
    if (intensity === 'tank') {
      this.playBaked('exp_tank', { gain: 0.74, reverb: true, priority: 4 });
      this.playKillChime(6, 0);
    } else {
      this.playBaked('exp_shell', { gain: 0.44, priority: 1 });
    }
  }

  public playSkirmishShot(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastSkirmishTime < 0.14) return;
    this.lastSkirmishTime = now;
    this.playBaked('skirmish', { gain: 0.34, rate: 0.88 + Math.random() * 0.24, priority: 0 });
  }

  public playFriendlyFireAlert(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastFriendlyFireTime < 0.24) return;
    this.lastFriendlyFireTime = now;
    this.playBaked('weapons_jam', { gain: 0.76, reverb: true, priority: 5 });
  }

  public playWeaponsJam(): void {
    this.playFriendlyFireAlert();
  }

  public playFriendlyWarning(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastWarningTime < 0.65) return;
    this.lastWarningTime = now;
    this.playBaked('friendly_warn', { gain: 0.38, priority: 2 });
  }

  public playTankAntiAirShot(): void {
    this.playBaked('tank_aa', { gain: 0.52, rate: 0.94 + Math.random() * 0.12, priority: 2 });
  }

  public playPlayerHit(): void {
    this.playBaked('player_hit', { gain: 0.82, reverb: true, priority: 5 });
  }

  public playBombDrop(): void {
    this.playBaked('bomb_drop', { gain: 0.65, reverb: true, priority: 3 });
  }

  public playBombDetonation(bunkerKill = false): void {
    this.playBaked(bunkerKill ? 'exp_bunker' : 'exp_tank', {
      gain: bunkerKill ? 0.86 : 0.76,
      reverb: true,
      priority: 5,
    });
  }

  public playBarrelRoll(): void {
    this.playBaked('barrel_roll', { gain: 0.62, reverb: true, priority: 3 });
  }

  public playMissionComplete(): void {
    this.playBaked('mission_complete', { gain: 0.78, reverb: true, priority: 5 });
  }

  public playDebriefTick(step: number): void {
    const rate = 0.75 + Math.min(1.0, step * 0.08);
    this.playBaked('debrief_tick', { gain: 0.36, rate, priority: 2 });
  }

  public playGradeSlam(): void {
    this.playBaked('grade_slam', { gain: 0.78, reverb: true, priority: 5 });
  }

  /** Sharp harmonic crack for 2.2x Deflection / Rear-Nozzle Critical Hits */
  public playCritCrack(pan = 0): void {
    if (!this.ctx || this.muted) return;
    this.playBaked('chime_5', { gain: 0.56, rate: 1.48, pan, priority: 4 });
    this.playBaked('armor_hit', { gain: 0.62, rate: 1.35, pan, priority: 4 });
  }

  /** Tense B-Minor pentatonic countdown tick during 35s post-plant timer */
  public playPlantTick(urgency: number): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    // B-Minor root/fifth pulse shifting up an octave in final 8 seconds
    const freq = urgency > 0.78 ? 987.77 : urgency > 0.45 ? 739.99 : 493.88;
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.16 + urgency * 0.14, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.09);
    osc.connect(g);
    g.connect(this.masterGain ?? this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  /** Hyper-velocity Twin Rail-Cannon sniper discharge */
  public playRailCannon(pan = 0): void {
    if (!this.ctx || this.muted) return;
    this.playBaked('twin_laser', { gain: 0.76, rate: 0.72, pan, reverb: true, priority: 5 });
    this.playBaked('armor_hit', { gain: 0.58, rate: 1.6, pan, priority: 4 });
  }

  /** Solar EMP flashbang burst */
  public playSolarEmp(): void {
    if (!this.ctx || this.muted) return;
    this.playBaked('flow_pulse', { gain: 0.72, rate: 1.35, reverb: true, priority: 4 });
  }

  /** Chaff / IR flare smoke cloud pop */
  public playChaffPop(pan = 0): void {
    if (!this.ctx || this.muted) return;
    this.playBaked('barrel_roll', { gain: 0.48, rate: 1.4, pan, priority: 3 });
  }

  /** 1vX Clutch victory fanfare */
  public playClutchFanfare(): void {
    if (!this.ctx || this.muted) return;
    this.playBaked('mission_complete', { gain: 0.85, rate: 1.08, reverb: true, priority: 5 });
  }
}
