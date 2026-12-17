// Synthesised sound effects (Web Audio) in the spirit of the Spectrum original.
//
// No audio files: every cue is built from oscillators and filtered noise, so
// the bundle stays asset-free and the sounds stay tiny. The context is created
// lazily on the first user gesture (browser autoplay policy); until then all
// calls are silent no-ops. Mute is persisted in localStorage.
import type { GameEvent } from '../core/types';
import { SPELLS } from '../core/spells';

export type SfxName =
  | 'click'
  | 'error'
  | 'move'
  | 'miss'
  | 'hit'
  | 'melee'
  | 'ranged'
  | 'death'
  | 'spell'
  | 'summon'
  | 'teleport'
  | 'turn'
  | 'pickup'
  | 'item'
  | 'save'
  | 'victory';

const MUTE_KEY = 'loc.sound.muted';

interface ToneOpts {
  type?: OscillatorType;
  vol?: number;
  delay?: number;
  slideTo?: number;
  attack?: number;
}

interface NoiseOpts {
  vol?: number;
  delay?: number;
  freq?: number;
  freqTo?: number;
  q?: number;
}

function readMuted(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeMuted(muted: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    /* storage unavailable */
  }
}

/** Slow menu theme: soft minor-pentatonic arpeggio on a triangle wave. */
const AMBIENT_NOTES = [220, 261.63, 329.63, 392, 329.63, 261.63, 293.66, 261.63];
const AMBIENT_PERIOD_MS = 1100;

class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = readMuted();
  private ambientWanted = false;
  private ambientTimer: ReturnType<typeof setInterval> | null = null;
  private ambientStep = 0;

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    writeMuted(muted);
    if (this.master && this.ctx) {
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(muted ? 0 : 0.55, t, 0.02);
    }
  }

  toggleMuted(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /** Create/resume the audio context. Call from a user-gesture handler. */
  unlock(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().then(() => this.syncAmbient());
    } else {
      this.syncAmbient();
    }
  }

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;
    const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
    const Ctor = w.AudioContext ?? w.webkitAudioContext;
    if (!Ctor) return null;
    try {
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.55;
      master.connect(ctx.destination);
      this.ctx = ctx;
      this.master = master;
      return ctx;
    } catch {
      return null;
    }
  }

  private ready(): AudioContext | null {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.muted || ctx.state !== 'running') return null;
    return ctx;
  }

  private tone(freq: number, dur: number, opts: ToneOpts = {}): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t0 = ctx.currentTime + (opts.delay ?? 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = opts.type ?? 'square';
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (opts.slideTo !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.slideTo), t0 + dur);
    }
    const vol = opts.vol ?? 0.12;
    const attack = opts.attack ?? 0.004;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(attack, dur * 0.5));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(this.master!);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  private noise(dur: number, opts: NoiseOpts = {}): void {
    const ctx = this.ready();
    if (!ctx) return;
    if (!this.noiseBuffer) {
      const len = Math.floor(ctx.sampleRate * 1.5);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;
    }
    const t0 = ctx.currentTime + (opts.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = opts.q ?? 0.8;
    filter.frequency.setValueAtTime(Math.max(40, opts.freq ?? 1200), t0);
    if (opts.freqTo !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, opts.freqTo), t0 + dur);
    }
    const gain = ctx.createGain();
    const vol = opts.vol ?? 0.12;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master!);
    src.start(t0, Math.random());
    src.stop(t0 + dur + 0.03);
  }

  /** Play a named UI/gameplay cue. */
  play(name: SfxName): void {
    if (!this.ctx) return;
    switch (name) {
      case 'click':
        this.tone(760, 0.035, { type: 'square', vol: 0.05 });
        break;
      case 'error':
        this.tone(210, 0.09, { type: 'square', vol: 0.07, slideTo: 150 });
        this.tone(150, 0.13, { type: 'square', vol: 0.07, delay: 0.08, slideTo: 110 });
        break;
      case 'move':
        this.tone(420, 0.055, { type: 'triangle', vol: 0.06, slideTo: 560 });
        break;
      case 'miss':
        this.noise(0.09, { vol: 0.07, freq: 2400, freqTo: 900 });
        break;
      case 'hit':
        this.tone(150, 0.1, { type: 'sawtooth', vol: 0.1, slideTo: 60 });
        this.noise(0.06, { vol: 0.1, freq: 520 });
        break;
      case 'melee':
        this.noise(0.12, { vol: 0.18, freq: 950, freqTo: 220 });
        this.tone(190, 0.13, { type: 'square', vol: 0.1, slideTo: 70 });
        break;
      case 'ranged':
        this.noise(0.18, { vol: 0.08, freq: 1900, freqTo: 450 });
        this.tone(860, 0.12, { type: 'sine', vol: 0.07, slideTo: 1400, delay: 0.05 });
        break;
      case 'death':
        this.tone(420, 0.38, { type: 'sawtooth', vol: 0.1, slideTo: 78 });
        this.noise(0.22, { vol: 0.07, freq: 320 });
        break;
      case 'spell':
        this.sparkle();
        break;
      case 'summon':
        this.summonCue();
        break;
      case 'teleport':
        this.tone(300, 0.32, { type: 'sine', vol: 0.09, slideTo: 1500 });
        this.tone(1500, 0.22, { type: 'sine', vol: 0.07, delay: 0.2, slideTo: 420 });
        break;
      case 'turn':
        this.tone(523.25, 0.12, { type: 'sine', vol: 0.07 });
        this.tone(659.25, 0.18, { type: 'sine', vol: 0.07, delay: 0.1 });
        break;
      case 'pickup':
        this.tone(523.25, 0.07, { type: 'triangle', vol: 0.08 });
        this.tone(659.25, 0.07, { type: 'triangle', vol: 0.08, delay: 0.06 });
        this.tone(783.99, 0.11, { type: 'triangle', vol: 0.08, delay: 0.12 });
        break;
      case 'item':
        this.tone(430, 0.07, { type: 'triangle', vol: 0.07, slideTo: 620 });
        break;
      case 'save':
        this.tone(660, 0.07, { type: 'sine', vol: 0.07 });
        this.tone(880, 0.12, { type: 'sine', vol: 0.07, delay: 0.07 });
        break;
      case 'victory':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
          this.tone(f, i === 3 ? 0.32 : 0.14, { type: 'triangle', vol: 0.09, delay: i * 0.13 }),
        );
        break;
    }
  }

  private sparkle(): void {
    [880, 1174.66, 1318.51, 1567.98].forEach((f, i) =>
      this.tone(f, 0.1, { type: 'sine', vol: 0.06, delay: i * 0.04 }),
    );
  }

  private summonCue(): void {
    [392, 523.25, 659.25, 783.99].forEach((f, i) =>
      this.tone(f, 0.12, { type: 'sine', vol: 0.07, delay: i * 0.06 }),
    );
    this.noise(0.4, { vol: 0.05, freq: 1600, freqTo: 3600, delay: 0.05 });
  }

  /** Spell-specific cue, keyed by spell id. */
  playSpell(spellId: string): void {
    if (!this.ctx) return;
    switch (spellId) {
      case 'magic_lightning':
        this.noise(0.26, { vol: 0.16, freq: 4200, freqTo: 600, q: 1.4 });
        this.tone(1300, 0.2, { type: 'square', vol: 0.08, slideTo: 90 });
        break;
      case 'magic_fire':
        this.noise(0.4, { vol: 0.14, freq: 700, freqTo: 120, q: 0.6 });
        this.tone(120, 0.32, { type: 'sawtooth', vol: 0.06, slideTo: 70 });
        break;
      case 'gooey_blob':
      case 'tangle_vine':
      case 'flood':
        this.noise(0.45, { vol: 0.09, freq: 320, freqTo: 140, q: 0.9 });
        this.tone(180, 0.35, { type: 'sine', vol: 0.07, slideTo: 110 });
        break;
      case 'teleport':
        this.play('teleport');
        break;
      case 'gold_dragon':
      case 'green_dragon':
      case 'red_dragon':
        this.summonCue();
        this.tone(98, 0.45, { type: 'sawtooth', vol: 0.07, slideTo: 130 });
        break;
      default: {
        // Summons share the rising shimmer; potions bubble; the rest get a
        // short magical sweep on top of the generic sparkle.
        const category = SPELLS[spellId]?.category;
        if (category === 'summon') {
          this.summonCue();
        } else if (spellId === 'magic_shield' || spellId === 'enchant' || spellId === 'magic_eye') {
          this.tone(660, 0.22, { type: 'sine', vol: 0.07, slideTo: 990 });
          this.sparkle();
        } else if (spellId.endsWith('_potion')) {
          this.tone(360, 0.09, { type: 'sine', vol: 0.07, slideTo: 520 });
          this.tone(420, 0.09, { type: 'sine', vol: 0.07, delay: 0.1, slideTo: 680 });
          this.tone(500, 0.12, { type: 'sine', vol: 0.07, delay: 0.2, slideTo: 820 });
        } else {
          this.tone(620, 0.18, { type: 'sine', vol: 0.07, slideTo: 1240 });
          this.sparkle();
        }
        break;
      }
    }
  }

  /** Turn a batch of core gameplay events into sound cues. */
  handleEvents(events: GameEvent[]): void {
    if (!this.ctx || events.length === 0) return;
    const hasMeleeOrRanged = events.some((e) => e.type === 'melee' || e.type === 'ranged');
    const spellIds = new Set(events.filter((e) => e.type === 'spell').map((e) => e.spellId));
    for (const ev of events) {
      switch (ev.type) {
        case 'move':
          this.play('move');
          break;
        case 'melee':
          this.play(ev.hit ? 'melee' : 'miss');
          break;
        case 'ranged':
          this.play('ranged');
          if (!ev.hit) this.play('miss');
          break;
        case 'damage':
          // Melee/ranged cues already cover the hit sound for that attack.
          if (!hasMeleeOrRanged && ev.amount > 0) this.play('hit');
          break;
        case 'death':
          this.play('death');
          break;
        case 'stun':
          this.play('hit');
          break;
        case 'spell':
          this.playSpell(ev.spellId);
          break;
        case 'summon':
          if (spellIds.size === 0) this.play('summon');
          break;
        case 'teleport':
          if (!spellIds.has('teleport')) this.play('teleport');
          break;
        case 'turn':
          this.play('turn');
          break;
      }
    }
  }

  /** Request the menu ambience; starts once the context is unlocked. */
  startAmbient(): void {
    this.ambientWanted = true;
    this.syncAmbient();
  }

  stopAmbient(): void {
    this.ambientWanted = false;
    this.syncAmbient();
  }

  private syncAmbient(): void {
    if (this.ambientWanted && this.ctx && this.ctx.state === 'running' && !this.ambientTimer) {
      this.ambientTick();
      this.ambientTimer = setInterval(() => this.ambientTick(), AMBIENT_PERIOD_MS);
    } else if ((!this.ambientWanted || !this.ctx || this.ctx.state !== 'running') && this.ambientTimer) {
      clearInterval(this.ambientTimer);
      this.ambientTimer = null;
    }
  }

  private ambientTick(): void {
    const note = AMBIENT_NOTES[this.ambientStep % AMBIENT_NOTES.length];
    this.ambientStep++;
    this.tone(note, 1.6, { type: 'triangle', vol: 0.035, attack: 0.15 });
    if (this.ambientStep % 4 === 1) this.tone(note * 1.5, 1.4, { type: 'sine', vol: 0.02, attack: 0.2 });
  }
}

export const sfx = new SoundEngine();
