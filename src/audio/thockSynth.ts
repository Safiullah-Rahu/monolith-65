import type { PlateOption, SwitchOption } from '../config/product';

export interface StrikeParams {
  switchSound: SwitchOption['sound'];
  plateSound: PlateOption['sound'];
  /** Key width in units: wide keys (space, shift) sound lower and longer. */
  width: number;
  /** 0–1 loudness. */
  velocity: number;
}

interface Voice {
  nodes: AudioNode[];
  sources: AudioScheduledSourceNode[];
  pending: number;
}

const MAX_VOICES = 28;

/**
 * Procedural keystroke synthesis with the Web Audio API — no sample files.
 *
 * One keystroke = a band-passed noise click (the switch), a pitched body thump
 * that falls in pitch (the plate and case), a low-passed noise "thock" layer
 * and, for brass, an inharmonic ring. Tactile switches add a pre-click bump,
 * silent switches are low-passed and quieter, wide keys get a stabiliser tick.
 * Every node is disconnected when its voice ends, so nothing accumulates.
 */
export class ThockSynth {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private noise: AudioBuffer | null = null;
  private readonly voices = new Set<Voice>();
  private enabledFlag = false;
  private readonly listeners = new Set<(enabled: boolean) => void>();

  get enabled(): boolean {
    return this.enabledFlag;
  }

  /** Voices still holding audio nodes (used by QA to confirm cleanup). */
  get activeVoices(): number {
    return this.voices.size;
  }

  get contextState(): AudioContextState | 'none' {
    return this.ctx ? this.ctx.state : 'none';
  }

  /** Audio clock in seconds, or 0 before the context exists. */
  get now(): number {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  onChange(fn: (enabled: boolean) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Must run inside a user gesture the first time (autoplay policy). */
  async enable(): Promise<boolean> {
    try {
      if (!this.ctx) this.build();
      if (this.ctx && this.ctx.state !== 'running') await this.ctx.resume();
      if (this.master && this.ctx) {
        this.master.gain.cancelScheduledValues(this.ctx.currentTime);
        this.master.gain.setTargetAtTime(0.75, this.ctx.currentTime, 0.02);
      }
      this.setEnabled(true);
      return true;
    } catch (error) {
      console.warn('[monolith] Web Audio unavailable', error);
      this.setEnabled(false);
      return false;
    }
  }

  async disable(): Promise<void> {
    this.setEnabled(false);
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(0, t, 0.03);
    const ctx = this.ctx;
    window.setTimeout(() => {
      if (!this.enabledFlag && ctx.state === 'running') void ctx.suspend();
    }, 250);
  }

  async toggle(): Promise<boolean> {
    if (this.enabledFlag) {
      await this.disable();
      return false;
    }
    return this.enable();
  }

  private setEnabled(value: boolean): void {
    if (this.enabledFlag === value) return;
    this.enabledFlag = value;
    this.listeners.forEach((fn) => fn(value));
  }

  private build(): void {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) throw new Error('AudioContext not supported');
    const ctx = new Ctor({ latencyHint: 'interactive' });
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 10;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.002;
    compressor.release.value = 0.12;
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(compressor);
    compressor.connect(ctx.destination);

    // One second of white noise shared by every voice.
    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    this.ctx = ctx;
    this.master = master;
    this.compressor = compressor;
    this.noise = noise;
  }

  /** Schedules one key press at audio time `when` (defaults to now). */
  strike(p: StrikeParams, when?: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noise || !this.enabledFlag || ctx.state !== 'running') return;
    if (this.voices.size >= MAX_VOICES) return;
    const t0 = Math.max(ctx.currentTime + 0.004, when ?? 0);
    const sw = p.switchSound;
    const plate = p.plateSound;
    const wide = p.width >= 2;
    const jitter = 1 + (Math.random() - 0.5) * 0.08;
    const level = (0.55 + p.velocity * 0.45) * (sw.damped ? 0.5 : 1) * (0.92 + Math.random() * 0.16);

    const voice: Voice = { nodes: [], sources: [], pending: 0 };
    const bus = ctx.createGain();
    bus.gain.value = level;
    voice.nodes.push(bus);
    if (sw.damped) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1700;
      lp.Q.value = 0.5;
      bus.connect(lp);
      lp.connect(this.master);
      voice.nodes.push(lp);
    } else {
      bus.connect(this.master);
    }

    // 1. Switch click: band-passed noise transient.
    this.noiseHit(voice, bus, t0, {
      type: 'bandpass',
      freq: sw.click * jitter * (wide ? 0.82 : 1),
      q: 1.3,
      gain: sw.clickGain * 0.9,
      decay: 0.022,
    });
    if (sw.bump) {
      this.noiseHit(voice, bus, t0 - 0.014, { type: 'bandpass', freq: sw.click * 1.25, q: 2, gain: 0.22, decay: 0.012 });
    }

    // 2. Body thump: pitched sine falling onto the plate's resonance.
    const body = plate.body * sw.pitch * jitter * (wide ? 0.74 : 1);
    const decay = plate.decay * (wide ? 1.45 : 1);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(body * 1.75, t0);
    osc.frequency.exponentialRampToValueAtTime(body, t0 + 0.032);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, t0);
    og.gain.exponentialRampToValueAtTime(0.85, t0 + 0.003);
    og.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);
    osc.connect(og);
    og.connect(bus);
    this.track(voice, osc, t0, t0 + decay + 0.02, [og]);

    // 3. Thock layer: low-passed noise gives the rounded, woody bottom-out.
    this.noiseHit(voice, bus, t0, { type: 'lowpass', freq: 520 * jitter, q: 0.8, gain: 0.75, decay: 0.05 * (wide ? 1.3 : 1) });

    // 4. Plate ring: inharmonic partial, strongest on brass.
    if (plate.ring > 0.01) {
      const ring = ctx.createOscillator();
      ring.type = 'triangle';
      ring.frequency.setValueAtTime(body * 2.76, t0);
      const rg = ctx.createGain();
      const ringEnd = t0 + decay * 1.8;
      rg.gain.setValueAtTime(0.0001, t0);
      rg.gain.exponentialRampToValueAtTime(plate.ring * 0.22, t0 + 0.004);
      rg.gain.exponentialRampToValueAtTime(0.0001, ringEnd);
      ring.connect(rg);
      rg.connect(bus);
      this.track(voice, ring, t0, ringEnd + 0.02, [rg]);
    }

    // 5. Stabiliser tick on wide keys.
    if (wide) {
      this.noiseHit(voice, bus, t0 + 0.007, { type: 'highpass', freq: 4200, q: 0.7, gain: 0.08, decay: 0.014 });
    }

    this.voices.add(voice);
  }

  /** The softer upstroke when a key returns. */
  release(p: StrikeParams, when?: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noise || !this.enabledFlag || ctx.state !== 'running') return;
    if (this.voices.size >= MAX_VOICES) return;
    const t0 = Math.max(ctx.currentTime + 0.004, when ?? 0);
    const voice: Voice = { nodes: [], sources: [], pending: 0 };
    const bus = ctx.createGain();
    bus.gain.value = (p.switchSound.damped ? 0.12 : 0.32) * (0.6 + p.velocity * 0.4);
    bus.connect(this.master);
    voice.nodes.push(bus);
    this.noiseHit(voice, bus, t0, { type: 'bandpass', freq: p.switchSound.click * 1.4, q: 1.6, gain: 0.6, decay: 0.016 });
    this.noiseHit(voice, bus, t0, { type: 'lowpass', freq: 900, q: 0.7, gain: 0.35, decay: 0.03 });
    this.voices.add(voice);
  }

  private noiseHit(
    voice: Voice,
    bus: AudioNode,
    t0: number,
    o: { type: BiquadFilterType; freq: number; q: number; gain: number; decay: number },
  ): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    // Random start offset so repeated hits never sound identical.
    const offset = Math.random() * 0.8;
    const filter = ctx.createBiquadFilter();
    filter.type = o.type;
    filter.frequency.value = o.freq;
    filter.Q.value = o.q;
    const g = ctx.createGain();
    const end = t0 + o.decay * 4;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.gain), t0 + 0.0015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.decay * 3);
    src.connect(filter);
    filter.connect(g);
    g.connect(bus);
    this.track(voice, src, t0, end, [filter, g], offset);
  }

  private track(voice: Voice, src: AudioScheduledSourceNode, start: number, stop: number, nodes: AudioNode[], offset = 0): void {
    voice.sources.push(src);
    voice.nodes.push(src, ...nodes);
    voice.pending++;
    src.onended = () => {
      voice.pending--;
      if (voice.pending <= 0) this.cleanupVoice(voice);
    };
    if (src instanceof AudioBufferSourceNode) src.start(start, offset, stop - start);
    else src.start(start);
    src.stop(stop);
  }

  private cleanupVoice(voice: Voice): void {
    for (const node of voice.nodes) {
      try {
        node.disconnect();
      } catch {
        /* already disconnected */
      }
    }
    voice.sources.forEach((s) => (s.onended = null));
    voice.nodes.length = 0;
    voice.sources.length = 0;
    this.voices.delete(voice);
  }

  /** Stops everything and closes the context. */
  async dispose(): Promise<void> {
    for (const voice of [...this.voices]) {
      voice.sources.forEach((s) => {
        try {
          s.stop();
        } catch {
          /* not started */
        }
      });
      this.cleanupVoice(voice);
    }
    this.listeners.clear();
    this.master?.disconnect();
    this.compressor?.disconnect();
    if (this.ctx && this.ctx.state !== 'closed') await this.ctx.close();
    this.ctx = null;
    this.master = null;
    this.compressor = null;
    this.noise = null;
    this.enabledFlag = false;
  }
}

export const thockSynth = new ThockSynth();
