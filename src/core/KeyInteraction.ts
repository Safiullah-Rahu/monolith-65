import { thockSynth, type StrikeParams } from '../audio/thockSynth';
import { getPlate, getSwitch } from '../config/product';
import { buildStore } from '../store/buildStore';
import type { KeyboardModel } from '../webgl/KeyboardModel';
import type { ScrollChoreographer } from '../webgl/ScrollChoreographer';
import { CODE_TO_KEY, KEYS, keyForChar } from '../webgl/keyLayout';

const SOUND_TEST_PHRASE = 'precision machined acutely tuned';
/** Interactive UI under the pointer blocks hover-pressing the board behind it. */
const UI_SELECTOR = 'a, button, input, label, select, textarea, summary, .glass, .nav, .rail, [data-interactive]';

interface CascadeEvent {
  at: number;
  key: number;
  duration: number;
}

interface AudioEvent {
  /** Audio-clock time of the event. */
  when: number;
  kind: 'strike' | 'release';
  params: StrikeParams;
}

/** How far ahead of the audio clock cascade sounds are handed to the synth. */
const AUDIO_LOOKAHEAD = 0.18;

/**
 * Bridges input to the 3D keys and the synth: physical key presses, pointer
 * hover-presses (chapters 1 and 3), touch taps, and the "Play Sound Test"
 * typing cascade, where audio and key travel share one start time.
 */
export class KeyInteraction {
  private hoverEnabled = false;
  private overUi = false;
  private pointerInside = false;
  private lastHoverSound = 0;
  private cascade: CascadeEvent[] = [];
  private cascadeStart = 0;
  private cascadeResolve: (() => void) | null = null;
  private audioQueue: AudioEvent[] = [];
  private audioPump = 0;
  private readonly cleanups: (() => void)[] = [];
  private readonly finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  constructor(
    private readonly model: KeyboardModel,
    private readonly choreo: ScrollChoreographer,
  ) {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.code === 'AudioVolumeUp') this.model.nudgeEncoder(1);
      if (e.code === 'AudioVolumeDown') this.model.nudgeEncoder(-1);
      const index = CODE_TO_KEY.get(e.code);
      if (index === undefined || e.repeat) return;
      if (this.model.pressKey(index, 1)) thockSynth.strike(this.params(index, 0.9));
    };
    const onKeyUp = (e: KeyboardEvent): void => {
      const index = CODE_TO_KEY.get(e.code);
      if (index === undefined) return;
      this.model.releaseKey(index);
      thockSynth.release(this.params(index, 0.8));
    };
    const onBlur = (): void => this.model.releaseAll();
    const onPointerMove = (e: PointerEvent): void => {
      if (e.pointerType !== 'mouse') return;
      this.pointerInside = true;
      this.overUi = !!(e.target as Element | null)?.closest?.(UI_SELECTOR);
    };
    const onPointerLeave = (): void => {
      this.pointerInside = false;
    };
    const onPointerDown = (e: PointerEvent): void => {
      // Touch / pen: a tap on the board presses the key under it.
      if (e.pointerType === 'mouse' || !this.hoverEnabled) return;
      if ((e.target as Element | null)?.closest?.(UI_SELECTOR)) return;
      const x = (e.clientX / window.innerWidth) * 2 - 1;
      const y = -(e.clientY / window.innerHeight) * 2 + 1;
      this.choreo.setPointer(x, y, performance.now() / 1000);
      const index = this.model.pickKey(this.choreo.pointerRay());
      if (index >= 0) {
        this.model.tapKey(index, 0.14, 1);
        thockSynth.strike(this.params(index, 0.85));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    this.cleanups.push(
      () => window.removeEventListener('keydown', onKeyDown),
      () => window.removeEventListener('keyup', onKeyUp),
      () => window.removeEventListener('blur', onBlur),
      () => window.removeEventListener('pointermove', onPointerMove),
      () => document.documentElement.removeEventListener('pointerleave', onPointerLeave),
      () => window.removeEventListener('pointerdown', onPointerDown),
    );
  }

  /** Hover-pressing is only active while the assembled board is the subject (chapters 1 and 3). */
  setHoverEnabled(enabled: boolean): void {
    this.hoverEnabled = enabled;
    if (!enabled) this.model.setHover(-1);
  }

  get playing(): boolean {
    return this.cascadeResolve !== null;
  }

  private params(index: number, velocity: number): StrikeParams {
    const build = buildStore.get();
    return {
      switchSound: getSwitch(build.switch).sound,
      plateSound: getPlate(build.plate).sound,
      width: KEYS[index]?.width ?? 1,
      velocity,
    };
  }

  /**
   * Types a phrase across the board. Audio is scheduled on the audio clock and
   * key travel on the frame clock, both from the same start instant.
   */
  async playSoundTest(): Promise<void> {
    if (this.cascadeResolve) return;
    await thockSynth.enable();
    const lead = 0.09;
    const events: CascadeEvent[] = [];
    let t = 0;
    let seed = 7;
    const rand = (): number => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (const ch of SOUND_TEST_PHRASE) {
      const key = keyForChar(ch);
      if (key < 0) continue;
      events.push({ at: t, key, duration: ch === ' ' ? 0.15 : 0.1 });
      t += (ch === ' ' ? 0.16 : 0.085) + rand() * 0.05;
    }
    const enter = KEYS.findIndex((k) => k.codes.includes('Enter'));
    events.push({ at: t + 0.12, key: enter, duration: 0.16 });

    // Sounds go to the synth a short lookahead before they play (not all at
    // once), so the voice cap never silences the end of the phrase, while
    // each one is still placed sample-accurately on the audio clock.
    const audioStart = thockSynth.now + lead;
    const queue: AudioEvent[] = [];
    for (const ev of events) {
      const params = this.params(ev.key, 0.8 + rand() * 0.2);
      queue.push({ when: audioStart + ev.at, kind: 'strike', params });
      queue.push({ when: audioStart + ev.at + ev.duration, kind: 'release', params });
    }
    this.audioQueue = queue.sort((a, b) => a.when - b.when);
    this.pumpAudio();
    // A timer as well as the frame loop, so a dropped frame cannot starve it.
    this.audioPump = window.setInterval(() => this.pumpAudio(), 40);
    this.cascade = events;
    this.cascadeStart = performance.now() / 1000 + lead;
    await new Promise<void>((resolve) => {
      this.cascadeResolve = resolve;
    });
  }

  /** Hands queued cascade sounds that fall inside the lookahead window to the synth. */
  private pumpAudio(): void {
    const horizon = thockSynth.now + AUDIO_LOOKAHEAD;
    while (this.audioQueue.length > 0 && this.audioQueue[0].when <= horizon) {
      const ev = this.audioQueue.shift()!;
      if (ev.kind === 'strike') thockSynth.strike(ev.params, ev.when);
      else thockSynth.release(ev.params, ev.when);
    }
    if (this.audioQueue.length === 0) this.stopAudioPump();
  }

  private stopAudioPump(): void {
    if (this.audioPump) window.clearInterval(this.audioPump);
    this.audioPump = 0;
  }

  /** Per frame: hover picking and the cascade's visual presses. */
  update(): void {
    if (this.audioQueue.length > 0) this.pumpAudio();

    if (this.hoverEnabled && this.finePointer && this.pointerInside && !this.overUi && !this.playing) {
      const index = this.model.pickKey(this.choreo.pointerRay());
      if (this.model.setHover(index)) {
        const now = performance.now();
        if (now - this.lastHoverSound > 45) {
          this.lastHoverSound = now;
          thockSynth.strike(this.params(index, 0.45));
        }
      }
    } else {
      this.model.setHover(-1);
    }

    if (this.cascade.length > 0) {
      const elapsed = performance.now() / 1000 - this.cascadeStart;
      while (this.cascade.length > 0 && this.cascade[0].at <= elapsed) {
        const ev = this.cascade.shift()!;
        this.model.tapKey(ev.key, ev.duration, 0.9);
      }
      if (this.cascade.length === 0) {
        window.setTimeout(() => {
          this.cascadeResolve?.();
          this.cascadeResolve = null;
        }, 260);
      }
    }
  }

  dispose(): void {
    this.cleanups.splice(0).forEach((fn) => fn());
    this.audioQueue = [];
    this.stopAudioPump();
    this.cascade = [];
    this.cascadeResolve?.();
    this.cascadeResolve = null;
  }
}
