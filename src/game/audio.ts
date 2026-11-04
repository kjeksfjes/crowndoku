/**
 * Synthesised sound effects (Web Audio API, no audio files).
 *
 * The AudioContext is created lazily from a user gesture via `unlock()`,
 * which keeps browsers' autoplay policies happy. iOS Safari can suspend or
 * "interrupt" it (app switch, lock screen, calls, route changes) and does not
 * always let it resume, so the engine rebuilds the context instead.
 *
 * The palette is wood and felt: soft tocks for marks, a wooden knock for
 * pieces, and low mallet notes that darken as they fade, through a small room.
 * Every sound is a few oscillators or a burst of noise with short envelopes.
 */

export type SoundName =
  | 'cross'
  | 'drag'
  | 'erase'
  | 'dragErase'
  | 'crown'
  | 'miss'
  | 'locked'
  | 'undo'
  | 'hint'
  | 'region'
  | 'resolve'
  | 'complete'
  | 'rate'
  // Controls outside the board: quieter, from the same wood and felt.
  | 'tap'
  | 'toggleOn'
  | 'toggleOff'
  | 'open'
  | 'close'
  | 'confirm'

/** How long a sound may wait for the audio to start and still play (ms): about one press. */
const WAITING_SOUND_MS = 600
/** How long a new context counts as starting up (ms); see startingUntil. */
const STARTUP_GRACE_MS = 1000
/** Drag ticks play at least this far apart (s), so each cell is heard on its own. */
const DRAG_TICK_GAP = 0.035
/** How far drag ticks may queue up behind the finger (s); past that a tick is skipped. */
const DRAG_MAX_LAG = 0.15

/**
 * How drag ticks are pitched (prototype, switchable in dev tools):
 * - random: every tick gets the same random variation as taps.
 * - scale: the tap that starts a drag is the first note; each further cell
 *   climbs a pentatonic scale from that exact pitch (erasing descends).
 *   Past the top note, ticks vary randomly around it like taps do.
 */
export type DragSoundStyle = 'random' | 'scale'

/** Random pitch spread for ticks, in semitones (1 semitone ≈ 6%). */
const PITCH_SPREAD_ST = 1
/** Consecutive ticks differ by at least this much, so no two in a row sound alike. */
const MIN_PITCH_STEP_ST = 0.35
/** Random loudness spread for ticks, in dB. */
const GAIN_SPREAD_DB = 1.5
/** Major pentatonic steps over one octave, in semitones: any run sounds consonant. */
const PENTATONIC_ST = [0, 2, 4, 7, 9, 12]
/** Scale notes after the first sit a touch below the opening tap's loudness. */
const SCALE_GAIN = 0.85

interface Tick {
  from: number
  to: number
  gain: number
}
const TICKS: Record<'cross' | 'erase' | 'drag' | 'dragErase', Tick> = {
  cross: { from: 950, to: 640, gain: 0.2 },
  erase: { from: 760, to: 520, gain: 0.16 },
  drag: { from: 900, to: 620, gain: 0.12 },
  dragErase: { from: 720, to: 500, gain: 0.1 },
}

const semitones = (st: number) => 2 ** (st / 12)
const decibels = (db: number) => 10 ** (db / 20)
const spread = (range: number) => (Math.random() * 2 - 1) * range

type Wave = OscillatorType

class SoundEngine {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private room: GainNode | null = null
  /** A second of white noise, shared by every noisy sound. */
  private noiseBuffer: AudioBuffer | null = null
  /** When the next drag tick may play (AudioContext time). */
  private nextDragAt = 0
  private lastPitchSt = 0
  private dragStep = 0
  /** The last tap tick as actually played (after variation). */
  private lastTap: Tick | null = null
  /** First note of the current drag's scale. */
  private dragRoot: Tick | null = null
  dragStyle: DragSoundStyle = 'random'
  enabled = true
  private volume = 0.7
  private contextsCreated = 0
  /**
   * Until then a context just built may still be starting (iOS takes a moment
   * after the gesture): sounds are scheduled on it and play once it runs, and
   * it isn't rebuilt for not running yet.
   */
  private startingUntil = 0
  /**
   * A sound made while there was no running context to play it: a tap sounds
   * on the press, but audio can only start on the lift. Played when the
   * context is built, if that comes soon enough to still belong to the press.
   */
  private waiting: { name: SoundName; step: number; at: number } | null = null
  /**
   * When the context was built (performance.now) and its clock then. A context
   * that is starting has a clock that stands still, so sounds made meanwhile are
   * placed by the real time since the build: they keep their spacing instead of
   * all playing at once when it starts.
   */
  private builtAt = 0
  private builtClock = 0
  private lastRebuild = ''

  setVolume(v: number) {
    this.volume = v
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.masterLevel(), this.ctx.currentTime, 0.02)
  }

  /** Perceptual curve: the slider feels linear to the ear. */
  private masterLevel() {
    return this.volume * this.volume * 0.9
  }

  /**
   * Call on every press and lift. Only some gestures may start audio (a key, a
   * mouse press, a touch's lift; a touch press only on some iOS versions), so a
   * context built on a touch press may wait for the lift, which resumes it.
   *
   * A context that is neither running nor just built is replaced rather than
   * resumed: a context created inside a gesture starts running, while resume()
   * on an interrupted iOS context doesn't reliably take.
   */
  unlock() {
    if (!this.enabled) return
    if (!this.ctx) return this.build('first gesture')
    // 'interrupted' is a non-standard iOS state; treat anything but running alike.
    if (this.ctx.state === 'running') return
    if (this.isStarting()) void this.ctx.resume().catch(() => {})
    else this.build(`was ${this.ctx.state}`)
  }

  private build(reason: string) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return
    // Closing a context the system already tore down can reject; it is gone either way.
    this.ctx?.close().catch(() => {})
    this.ctx = new Ctor()
    this.master = this.ctx.createGain()
    this.master.gain.value = this.masterLevel()
    this.master.connect(this.ctx.destination)
    this.room = this.buildRoom(this.ctx, this.master)
    this.noiseBuffer = this.buildNoise(this.ctx)
    this.contextsCreated++
    this.lastRebuild = reason
    this.builtAt = performance.now()
    this.builtClock = this.ctx.currentTime
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {})
    this.startingUntil = performance.now() + STARTUP_GRACE_MS
    const w = this.waiting
    this.waiting = null
    if (w && performance.now() - w.at <= WAITING_SOUND_MS) this.play(w.name, w.step)
  }

  private isStarting() {
    return performance.now() < this.startingUntil
  }

  /** Snapshot for the dev panel. */
  debugInfo() {
    return {
      state: this.ctx?.state ?? 'none',
      contexts: this.contextsCreated,
      lastRebuild: this.lastRebuild,
    }
  }

  /** A small, soft room: a short burst of smoothed, decaying noise as the impulse. */
  private buildRoom(ctx: AudioContext, out: AudioNode): GainNode {
    const input = ctx.createGain()
    input.gain.value = 0.14
    const len = Math.floor(ctx.sampleRate * 0.4)
    const ir = ctx.createBuffer(2, len, ctx.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch)
      let smooth = 0
      for (let i = 0; i < len; i++) {
        // One-pole lowpass, so the room sounds soft rather than hissy.
        smooth += 0.25 * (Math.random() * 2 - 1 - smooth)
        data[i] = smooth * (1 - i / len) ** 3
      }
    }
    const reverb = ctx.createConvolver()
    reverb.buffer = ir
    input.connect(reverb).connect(out)
    return input
  }

  private buildNoise(ctx: AudioContext): AudioBuffer {
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    return buffer
  }

  /**
   * Call when a drag begins. `fromTap`: the press that started it already
   * played a tap tick, which then counts as the scale's first note.
   */
  startDrag(fromTap: boolean) {
    this.dragRoot = fromTap ? this.lastTap : null
    this.dragStep = this.dragRoot ? 1 : 0
  }

  /** Random pitch offset that never lands right next to the previous one. */
  private randomPitchSt(): number {
    let st = spread(PITCH_SPREAD_ST)
    // Two retries at most; the rare near-repeat after that is harmless.
    for (let i = 0; i < 2 && Math.abs(st - this.lastPitchSt) < MIN_PITCH_STEP_ST; i++) st = spread(PITCH_SPREAD_ST)
    this.lastPitchSt = st
    return st
  }

  /** A tick with random pitch and loudness. Returns what was played. */
  private randomTick(t: number, base: Tick): Tick {
    const ratio = semitones(this.randomPitchSt())
    const played = { from: base.from * ratio, to: base.to * ratio, gain: base.gain * decibels(spread(GAIN_SPREAD_DB)) }
    this.tick(t, played.from, played.to, played.gain)
    return played
  }

  /** The next note of the drag's scale, measured from its root. */
  private scaleTick(t: number, fallback: Tick, direction: 1 | -1) {
    const root = this.dragRoot ?? fallback
    const top = PENTATONIC_ST.length - 1
    const step = this.dragStep++
    // Climb the scale; once past the top, wobble around it instead of repeating it.
    const st = step <= top ? PENTATONIC_ST[step] : PENTATONIC_ST[top] + this.randomPitchSt()
    const ratio = semitones(direction * st)
    this.tick(t, root.from * ratio, root.to * ratio, root.gain * SCALE_GAIN * decibels(spread(GAIN_SPREAD_DB)))
  }

  /**
   * `step` picks the note of 'rate': one per crown revealed on completion.
   */
  play(name: SoundName, step = 0) {
    if (!this.enabled) return
    if (!this.ctx || !this.master || (this.ctx.state !== 'running' && !this.isStarting())) {
      this.waiting = { name, step, at: performance.now() }
      return
    }
    const clock = this.ctx.state === 'running' ? this.ctx.currentTime : this.builtClock + (performance.now() - this.builtAt) / 1000
    const t = clock + 0.005
    switch (name) {
      case 'cross':
      case 'erase':
        // A tap can start a drag, so the drag's first tick queues after it.
        this.lastTap = this.randomTick(t, TICKS[name])
        this.nextDragAt = t + DRAG_TICK_GAP
        return
      case 'drag':
      case 'dragErase': {
        // A fast swipe crosses cells quicker than ticks can be told apart, so
        // ticks queue up a short gap apart instead of piling onto each other.
        const at = Math.max(t, this.nextDragAt)
        if (at - t > DRAG_MAX_LAG) return
        this.nextDragAt = at + DRAG_TICK_GAP
        if (this.dragStyle === 'scale') {
          return name === 'drag' ? this.scaleTick(at, TICKS.cross, 1) : this.scaleTick(at, TICKS.erase, -1)
        }
        this.randomTick(at, TICKS[name])
        return
      }
      case 'crown':
        // A piece set down on the board, with one warm note.
        this.thock(t, 240, 0.14)
        return this.mallet(t + 0.008, 440, 0.15, 0.5)
      case 'rate': {
        // C5 E5 G5 for the first, second and third crown, each landing with a soft thump.
        const notes = [523.25, 659.3, 784]
        this.thock(t, 170, 0.1)
        return this.mallet(t, notes[Math.min(step, notes.length - 1)], 0.14, 0.7)
      }
      case 'miss':
        // A muted thud: low, dull and short.
        this.tone(t, 'sine', 150, 120, 0.22, 0.16, 500, 0.003)
        this.tone(t, 'triangle', 225, 190, 0.05, 0.1, 450, 0.003)
        return this.noise(t, 0.03, 0.05, 500)
      case 'locked':
        // A dull knock: the cell won't change.
        return this.thock(t, 130, 0.08)
      case 'undo':
        // A soft reversed whoosh: muffled noise swelling in, then cut.
        return this.noise(t, 0.12, 0.06, 700, { to: 1800, attack: 0.09 })
      case 'hint':
        return this.mallet(t, 659.3, 0.08, 0.6, 0.02)
      case 'region':
        // A quiet low note under the region's sheen.
        return this.mallet(t, 261.6, 0.06, 0.6, 0.015)
      case 'resolve':
        // A row, column or region finished: a soft note, quieter than a crown's.
        return this.mallet(t, 392, 0.045, 0.5, 0.015)
      case 'complete':
        // A warm C major chord (C3 C4 E4 G4) that fades in and darkens.
        for (const f of [130.8, 261.6, 329.6, 392]) this.pad(t, f, f < 200 ? 0.05 : 0.06, 1.8)
        return
      case 'tap':
        // A barely-there tock for buttons.
        return this.tick(t, 520, 400, 0.07)
      case 'toggleOn':
        // Two soft tocks, low then high: something clicking into place.
        this.tick(t, 420, 340, 0.06)
        return this.tick(t + 0.045, 620, 500, 0.06)
      case 'toggleOff':
        this.tick(t, 620, 500, 0.06)
        return this.tick(t + 0.045, 420, 340, 0.06)
      case 'open':
        // A soft breath in, like a sheet sliding up. Pitched above the range
        // phone speakers drop, and kept under the undo whoosh.
        return this.noise(t, 0.22, 0.055, 450, { to: 1400, attack: 0.08 })
      case 'close':
        return this.noise(t, 0.16, 0.045, 1400, { to: 450, attack: 0.01 })
      case 'confirm':
        // A tock with a quiet mallet note under it.
        this.tick(t, 520, 400, 0.06)
        return this.mallet(t, 392, 0.06, 0.45)
    }
  }

  /** Gain that fades in over `attack` and dies away by `dur`. */
  private envelope(t: number, gain: number, attack: number, dur: number): GainNode {
    const g = this.ctx!.createGain()
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(gain, t + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    return g
  }

  /** A soft tock: a short sine knock and a muffled breath, nothing bright. */
  private tick(t: number, from: number, to: number, gain: number) {
    this.tone(t, 'sine', from, to, gain, 0.03, 2400, 0.002)
    this.noise(t, 0.016, gain * 0.25, 1600)
  }

  /** Felt mallet on a wooden bar: a round note with a brief woody knock, darkening as it fades. */
  private mallet(t: number, freq: number, gain: number, dur: number, attack = 0.01) {
    const ctx = this.ctx!
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.Q.value = 0.5
    filter.frequency.setValueAtTime(Math.min(freq * 6, 5000), t)
    filter.frequency.exponentialRampToValueAtTime(freq * 1.5, t + dur * 0.7)
    const g = this.envelope(t, gain, attack, dur)
    filter.connect(g)
    g.connect(this.master!)
    g.connect(this.room!)
    const body = ctx.createOscillator()
    body.frequency.value = freq
    body.connect(filter)
    // A marimba bar's first overtone sits near 4× the note; here it is only the strike.
    const knock = ctx.createOscillator()
    knock.frequency.value = freq * 3.98
    const knockGain = this.envelope(t, 0.25, 0.002, 0.06)
    knock.connect(knockGain).connect(filter)
    for (const osc of [body, knock]) {
      osc.start(t)
      osc.stop(t + dur + 0.05)
    }
  }

  /** A wooden knock: a short sine that drops in pitch, with a muffled click. */
  private thock(t: number, freq: number, gain: number) {
    this.tone(t, 'sine', freq * 1.7, freq, gain, 0.08, 1400, 0.002)
    this.noise(t, 0.012, gain * 0.3, 1200)
  }

  /** A soft held note: a triangle that fades in and closes down as it fades out. */
  private pad(t: number, freq: number, gain: number, dur: number) {
    const ctx = this.ctx!
    const osc = ctx.createOscillator()
    osc.type = 'triangle'
    osc.frequency.value = freq
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(1600, t)
    filter.frequency.exponentialRampToValueAtTime(350, t + dur)
    const g = this.envelope(t, gain, 0.08, dur)
    osc.connect(filter).connect(g)
    g.connect(this.master!)
    g.connect(this.room!)
    osc.start(t)
    osc.stop(t + dur + 0.05)
  }

  /** Lowpassed noise; with `to`, the filter sweeps there over the sound. */
  private noise(t: number, dur: number, gain: number, freq: number, { to, attack = 0.001 }: { to?: number; attack?: number } = {}) {
    const ctx = this.ctx!
    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuffer
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.Q.value = 0.7
    filter.frequency.setValueAtTime(freq, t)
    if (to) filter.frequency.exponentialRampToValueAtTime(to, t + dur)
    src.connect(filter).connect(this.envelope(t, gain, attack, dur)).connect(this.master!)
    // A random start in the buffer, so overlapping noises don't line up.
    src.start(t, Math.random() * 0.3)
    src.stop(t + dur + 0.02)
  }

  private tone(t: number, wave: Wave, from: number, to: number, gain: number, dur: number, lowpass: number, attack = 0.004) {
    const ctx = this.ctx!
    const osc = ctx.createOscillator()
    osc.type = wave
    osc.frequency.setValueAtTime(from, t)
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, t + dur)
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = lowpass
    const g = ctx.createGain()
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(gain, t + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(filter).connect(g).connect(this.master!)
    osc.start(t)
    osc.stop(t + dur + 0.05)
  }
}

export const sound = new SoundEngine()
