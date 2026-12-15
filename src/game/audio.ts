/**
 * Soothing, Hypnotic, Non-Fatiguing Procedural Web Audio Engine
 * Built on D-Major Pentatonic harmonic spacing, soft low-pass filtered waveforms,
 * algorithmic stereo reverb, dynamics compression, and a gentle breathing ambient drone
 * so players can stay immersed in scroll-hell flow for long sessions without ear fatigue.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Ambient soothing desert-sky drone nodes
  private droneGain: GainNode | null = null;
  private droneOscs: OscillatorNode[] = [];
  private droneLfo: OscillatorNode | null = null;
  private droneActive = false;

  private muted = false;
  private lastSkirmishTime = 0;
  private lastRicochetTime = 0;
  private lastFriendlyFireTime = 0;
  private lastGrazeTime = 0;
  private lastChimeTime = 0;
  private gau8Phase = 0;

  // D-Major / B-Minor Pentatonic ladder across 3 octaves (always consonant, zero dissonance)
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

      // Master dynamics compressor prevents harsh clipping during dense combo chimes
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(22, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(4, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.006, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.18, this.ctx.currentTime);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.48;

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      // Procedural lush ambient reverb impulse (soft airy desert-sky tail)
      this.reverbNode = this.ctx.createConvolver();
      this.reverbNode.buffer = this.createReverbImpulse(this.ctx, 1.9, 2.8);
      this.reverbGain = this.ctx.createGain();
      this.reverbGain.gain.value = 0.28;
      this.reverbNode.connect(this.reverbGain);
      this.reverbGain.connect(this.compressor);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.48, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  /**
   * Starts a whisper-soft, warm, slowly breathing D-pentatonic ambient pad underneath gameplay.
   */
  public startAmbience(): void {
    this.unlock();
    if (!this.ctx || !this.compressor || this.droneActive) return;

    const now = this.ctx.currentTime;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(260, now);
    filter.Q.setValueAtTime(0.8, now);

    // Gentle LFO breathing on the warm pad filter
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
    droneGain.gain.linearRampToValueAtTime(0.075, now + 2.2);

    filter.connect(droneGain);
    droneGain.connect(this.compressor);

    // Warm open fifth chord: D2 (73.42Hz), A2 (110Hz), F#3 (185Hz)
    const freqs = [73.42, 110.0, 185.0];
    const oscs: OscillatorNode[] = [];
    freqs.forEach((f, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      osc.type = idx === 2 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, now);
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
      this.droneGain.gain.setTargetAtTime(0.0001, now, 0.18);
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
    }, 650);

    this.droneOscs = [];
    this.droneLfo = null;
    this.droneGain = null;
    this.droneActive = false;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 1.5;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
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

  private connectWithPan(node: AudioNode, pan = 0, sendReverb = false): void {
    if (!this.ctx || !this.compressor) return;
    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-0.65, Math.min(0.65, pan)), this.ctx.currentTime);
      node.connect(panner);
      panner.connect(this.compressor);
      if (sendReverb && this.reverbNode) {
        panner.connect(this.reverbNode);
      }
    } else {
      node.connect(this.compressor);
      if (sendReverb && this.reverbNode) {
        node.connect(this.reverbNode);
      }
    }
  }

  /**
   * Warm, velvet-filtered GAU-8 rotary cannon pulse ("plush BRRRT")
   * Rolls off harsh upper frequencies so rapid firing stays soothing and tactile over long runs.
   */
  public playGau8Pulse(focused = false): void {
    if (this.muted || !this.ctx || !this.compressor || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    this.gau8Phase = (this.gau8Phase + 1) % 4;

    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    const baseFreq = (focused ? 92 : 74) + (this.gau8Phase % 2) * 8;
    osc.frequency.setValueAtTime(baseFreq * 1.25, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.72, now + 0.05);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(focused ? 620 : 480, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.056);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.compressor);
    osc.start(now);
    osc.stop(now + 0.062);

    // Soft filtered puff instead of harsh static click
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'bandpass';
    lp.frequency.setValueAtTime(980 + Math.random() * 240, now);
    lp.Q.setValueAtTime(1.4, now);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.075, now);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);

    noise.connect(lp);
    lp.connect(nGain);
    nGain.connect(this.compressor);
    noise.start(now, Math.random() * 0.8, 0.04);
  }

  /**
   * Hypnotic ascending D-Major pentatonic harp/bell kill chime!
   * Climbs gently up the scale as the player chains kills, washed in ambient reverb.
   */
  public playKillChime(comboStep: number, pan = 0): void {
    if (this.muted || !this.ctx || !this.compressor) return;
    const now = this.ctx.currentTime;
    if (now - this.lastChimeTime < 0.045) return;
    this.lastChimeTime = now;

    const idx = Math.min(
      this.pentatonic.length - 1,
      Math.max(4, (comboStep % 10) + 4)
    );
    const freq = this.pentatonic[idx];

    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.997, now + 0.75);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1350, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.78);

    osc.connect(filter);
    filter.connect(gain);
    this.connectWithPan(gain, pan, true);
    osc.start(now);
    osc.stop(now + 0.82);
  }

  /**
   * Shimmering crystalline pluck when grazing close to an incoming bullet-hell orb
   */
  public playGraze(grazeChain: number, pan = 0): void {
    if (this.muted || !this.ctx || !this.compressor) return;
    const now = this.ctx.currentTime;
    if (now - this.lastGrazeTime < 0.05) return;
    this.lastGrazeTime = now;

    const idx = Math.min(this.pentatonic.length - 1, 7 + (grazeChain % 8));
    const freq = this.pentatonic[idx] * 1.5;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.04, now + 0.14);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.095, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    osc.connect(gain);
    this.connectWithPan(gain, pan, true);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  /**
   * Cathartic screen-clearing Flow EMP Pulse harmonic bloom
   */
  public playFlowPulse(): void {
    if (this.muted || !this.ctx || !this.compressor) return;
    const now = this.ctx.currentTime;
    const chord = [146.83, 220.0, 293.66, 369.99, 587.33];

    chord.forEach((freq, i) => {
      if (!this.ctx) return;
      const start = now + i * 0.045;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1100, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.35);

      osc.connect(filter);
      filter.connect(gain);
      this.connectWithPan(gain, (i - 2) * 0.22, true);
      osc.start(start);
      osc.stop(start + 1.45);
    });
  }

  /**
   * Warm harmonic chime on picking up a Hull Repair / Flow Orb
   */
  public playPickup(): void {
    if (this.muted || !this.ctx || !this.compressor) return;
    const now = this.ctx.currentTime;
    [587.33, 739.99, 880.0].forEach((freq, idx) => {
      if (!this.ctx) return;
      const start = now + idx * 0.055;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.12, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
      osc.connect(gain);
      this.connectWithPan(gain, 0, true);
      osc.start(start);
      osc.stop(start + 0.45);
    });
  }

  /**
   * Soft rounded metallic tap on tank armor hit
   */
  public playArmorHit(): void {
    if (this.muted || !this.ctx || !this.compressor) return;
    const now = this.ctx.currentTime;
    if (now - this.lastRicochetTime < 0.06) return;
    this.lastRicochetTime = now;

    const osc = this.ctx.createOscillator();
    const lp = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(660 + Math.random() * 180, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.08);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1100, now);

    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(this.compressor);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  /**
   * Warm deep sub-boom on tank detonation + resonant low fifth bloom
   */
  public playExplosion(intensity: 'tank' | 'shell' = 'tank'): void {
    if (this.muted || !this.ctx || !this.compressor || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const dur = intensity === 'tank' ? 0.72 : 0.25;
    const vol = intensity === 'tank' ? 0.42 : 0.14;

    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(intensity === 'tank' ? 98 : 82, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + dur * 0.85);
    subGain.gain.setValueAtTime(vol, now);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + dur * 0.9);
    sub.connect(subGain);
    subGain.connect(this.compressor);
    sub.start(now);
    sub.stop(now + dur);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(intensity === 'tank' ? 540 : 420, now);
    lp.frequency.exponentialRampToValueAtTime(95, now + dur);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(vol * 0.65, now);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    noise.connect(lp);
    lp.connect(nGain);
    nGain.connect(this.compressor);
    noise.start(now, Math.random() * 0.4, dur + 0.05);

    if (intensity === 'tank') {
      // Warm celebratory harmonic bloom on tank kill
      this.playKillChime(6, 0);
      this.playKillChime(9, 0.2);
    }
  }

  public playSkirmishShot(): void {
    if (this.muted || !this.ctx || !this.compressor || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    if (now - this.lastSkirmishTime < 0.14) return;
    this.lastSkirmishTime = now;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1400 + Math.random() * 350, now);
    bp.Q.setValueAtTime(2.0, now);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.032, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);

    noise.connect(bp);
    bp.connect(gain);
    gain.connect(this.compressor);
    noise.start(now, Math.random() * 0.9, 0.035);
  }

  /**
   * Soft warm descending tone on Friendly Fire (clear warning without shrill square-wave fatigue)
   */
  public playFriendlyFireAlert(): void {
    if (this.muted || !this.ctx || !this.compressor) return;
    const now = this.ctx.currentTime;
    if (now - this.lastFriendlyFireTime < 0.24) return;
    this.lastFriendlyFireTime = now;

    [349.23, 277.18].forEach((freq, idx) => {
      if (!this.ctx) return;
      const start = now + idx * 0.11;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.18, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
      osc.connect(gain);
      this.connectWithPan(gain, 0, true);
      osc.start(start);
      osc.stop(start + 0.18);
    });
  }

  public playTankAntiAirShot(): void {
    if (this.muted || !this.ctx || !this.compressor) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const lp = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(72, now + 0.15);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(480, now);

    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);
    osc.connect(lp);
    lp.connect(gain);
    gain.connect(this.compressor);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playPlayerHit(): void {
    if (this.muted || !this.ctx || !this.compressor || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const sub = this.ctx.createOscillator();
    const sGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(140, now);
    sub.frequency.exponentialRampToValueAtTime(38, now + 0.24);
    sGain.gain.setValueAtTime(0.36, now);
    sGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    sub.connect(sGain);
    sGain.connect(this.compressor);
    sub.start(now);
    sub.stop(now + 0.28);

    const osc = this.ctx.createOscillator();
    const oGain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(392, now);
    osc.frequency.exponentialRampToValueAtTime(246.94, now + 0.22);
    oGain.gain.setValueAtTime(0.16, now);
    oGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    osc.connect(oGain);
    this.connectWithPan(oGain, 0, true);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  /**
   * Tactile mechanical bomb shackle release + soft descending aerodynamic whistle
   */
  public playBombDrop(): void {
    if (this.muted || !this.ctx || !this.compressor) return;
    const now = this.ctx.currentTime;

    // 1. Crisp low-mid pylon release thump
    const clunk = this.ctx.createOscillator();
    const cGain = this.ctx.createGain();
    clunk.type = 'triangle';
    clunk.frequency.setValueAtTime(195, now);
    clunk.frequency.exponentialRampToValueAtTime(68, now + 0.08);
    cGain.gain.setValueAtTime(0.24, now);
    cGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    clunk.connect(cGain);
    cGain.connect(this.compressor);
    clunk.start(now);
    clunk.stop(now + 0.1);

    // 2. Smooth filtered falling whistle (soft sine glide, zero shrillness)
    const whistle = this.ctx.createOscillator();
    const lp = this.ctx.createBiquadFilter();
    const wGain = this.ctx.createGain();
    whistle.type = 'sine';
    whistle.frequency.setValueAtTime(660, now + 0.04);
    whistle.frequency.exponentialRampToValueAtTime(220, now + 0.72);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(920, now + 0.04);

    wGain.gain.setValueAtTime(0.0001, now + 0.04);
    wGain.gain.linearRampToValueAtTime(0.085, now + 0.14);
    wGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.74);

    whistle.connect(lp);
    lp.connect(wGain);
    this.connectWithPan(wGain, 0, true);
    whistle.start(now + 0.04);
    whistle.stop(now + 0.76);
  }

  /**
   * Deep seismic Mk-82 ground detonation + celebratory pentatonic resonance on bunker/direct strike
   */
  public playBombDetonation(bunkerKill = false): void {
    if (this.muted || !this.ctx || !this.compressor || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const dur = bunkerKill ? 1.15 : 0.85;

    // Seismic sub-bass punch
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(bunkerKill ? 112 : 96, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + dur * 0.9);
    subGain.gain.setValueAtTime(bunkerKill ? 0.52 : 0.44, now);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    sub.connect(subGain);
    subGain.connect(this.compressor);
    sub.start(now);
    sub.stop(now + dur + 0.04);

    // Warm desert rumble tail
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(bunkerKill ? 680 : 520, now);
    lp.frequency.exponentialRampToValueAtTime(75, now + dur);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.32, now);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    noise.connect(lp);
    lp.connect(nGain);
    this.connectWithPan(nGain, 0, true);
    noise.start(now, Math.random() * 0.3, dur + 0.05);

    if (bunkerKill) {
      // Rich D-Major harmonic victory triad bloom
      const chord = [293.66, 369.99, 440.0, 587.33];
      chord.forEach((freq, idx) => {
        if (!this.ctx) return;
        const t0 = now + 0.06 + idx * 0.045;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(0.13, t0 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.95);
        osc.connect(gain);
        this.connectWithPan(gain, (idx - 1.5) * 0.25, true);
        osc.start(t0);
        osc.stop(t0 + 1.0);
      });
    }
  }

  /**
   * Aerodynamic silky air-rush whoosh on barrel roll evade maneuver
   */
  public playBarrelRoll(): void {
    if (this.muted || !this.ctx || !this.compressor || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(280, now);
    bp.frequency.exponentialRampToValueAtTime(980, now + 0.16);
    bp.frequency.exponentialRampToValueAtTime(240, now + 0.38);
    bp.Q.setValueAtTime(1.8, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.09);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);

    noise.connect(bp);
    bp.connect(gain);
    this.connectWithPan(gain, 0, true);
    noise.start(now, Math.random() * 0.4, 0.44);
  }

  public playMissionComplete(): void {
    if (this.muted || !this.ctx || !this.compressor) return;
    const now = this.ctx.currentTime;
    const chord = [293.66, 369.99, 440.0, 587.33, 739.99];
    chord.forEach((freq, idx) => {
      if (!this.ctx) return;
      const start = now + idx * 0.085;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.16, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.85);
      osc.connect(gain);
      this.connectWithPan(gain, (idx - 2) * 0.2, true);
      osc.start(start);
      osc.stop(start + 0.9);
    });
  }
}
