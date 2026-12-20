/**
 * Synthesised sound effects (Web Audio API, no audio files).
 *
 * The AudioContext is created lazily from a user gesture via `unlock()`,
 * which keeps browsers' autoplay policies happy. iOS Safari can suspend or
 * "interrupt" it (app switch, lock screen, calls, route changes) and does not
 * always let it resume, so the engine rebuilds the context instead.
 *
 * Two sound sets (SOUND_PRESETS below): bubble, crisp checks, pops and pitched
 * bubbles; and felt, soft tocks, a wooden knock for pieces and low mallet
 * notes that darken as they fade. Both play through a small room. Every sound
 * is a few oscillators or a burst of noise with short envelopes.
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
  | 'release'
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
/**
 * A running context whose clock hasn't moved for this long (ms) is dead: after
 * an interruption (the lock screen) iOS can bring one back "running" with its
 * clock stopped, so nothing scheduled on it ever plays. A live clock moves
 * every few milliseconds.
 */
const STALLED_CLOCK_MS = 300
/** How long a new context counts as starting up (ms); see startingUntil. */
const STARTUP_GRACE_MS = 1000
/** How many audio events the bug report keeps. */
const AUDIO_LOG_SIZE = 60
/** In a cross's check sound, the pen's landing comes this long after its stroke (s). */
const CHECK_GAP = 0.032
/** The same in a drag, where the checks follow each other quickly. */
const DRAG_CHECK_GAP = 0.02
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

/**
 * Two sound sets for the player to choose between (Settings), while one is
 * settled on:
 * - bubble: crisp and bubbly. A pen-like check for a cross, a bubble pop for
 *   lifting one, and the other sounds as pitched bubbles and dry clicks.
 * - felt: wood and felt. Soft tocks for marks, a wooden knock and mallet notes.
 * Both keep the same notes, so the board's music is the same in either.
 */
export type SoundPreset = 'bubble' | 'felt'
export const SOUND_PRESETS: readonly SoundPreset[] = ['bubble', 'felt']

type MarkSound = 'cross' | 'erase' | 'drag' | 'dragErase'
/** Each set's marks: their pitch and loudness, and how far apart drag sounds play (s), so each cell is heard on its own. */
const MARKS: Record<SoundPreset, { ticks: Record<MarkSound, Tick>; dragGap: number }> = {
  bubble: {
    ticks: {
      cross: { from: 950, to: 640, gain: 0.2 },
      erase: { from: 760, to: 520, gain: 0.23 },
      drag: { from: 900, to: 620, gain: 0.12 },
      dragErase: { from: 720, to: 500, gain: 0.14 },
    },
    dragGap: 0.05,
  },
  felt: {
    ticks: {
      cross: { from: 800, to: 540, gain: 0.2 },
      erase: { from: 760, to: 520, gain: 0.16 },
      drag: { from: 760, to: 520, gain: 0.12 },
      dragErase: { from: 720, to: 500, gain: 0.1 },
    },
    dragGap: 0.035,
  },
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
  preset: SoundPreset = 'bubble'
  enabled = true
  private volume = 0.7
  private contextsCreated = 0
  /**
   * Until then a context just built may still be starting (iOS takes a moment
   * after the gesture), so it is resumed rather than rebuilt for not running yet.
   */
  private startingUntil = 0
  /**
   * The latest sound made while no context was running: a tap sounds on the
   * press, but audio can only start on the lift. Played once the context runs,
   * if that comes soon enough to still belong to the press. Only the latest is
   * kept, so sounds made while audio couldn't start never pile up and play at once.
   */
  private waiting: { name: SoundName; step: number; at: number } | null = null
  /** The current context has run: it was started by a gesture, so the system may let it resume without one. */
  private everRan = false
  /** The clock as last seen to move, and when (performance.now); restarted when the context or the page changes state. */
  private clockSeen = { clock: 0, at: 0 }
  private lastRebuild = ''
  /** Recent audio events for the bug report, oldest first: when (performance.now) and what. */
  private events: { at: number; text: string }[] = []

  constructor() {
    if (typeof document === 'undefined') return
    document.addEventListener('visibilitychange', () => {
      this.note(`page ${document.visibilityState}`)
      if (document.visibilityState !== 'visible') return
      this.restartClockWatch()
      this.tryResume('page shown')
    })
  }

  /** Logs an event with the context's state and clock then. */
  private note(text: string) {
    const c = this.ctx
    this.events.push({ at: performance.now(), text: c ? `${text} · #${this.contextsCreated} ${c.state} clock ${c.currentTime.toFixed(3)}` : `${text} · no context` })
    if (this.events.length > AUDIO_LOG_SIZE) this.events.shift()
  }

  setVolume(v: number) {
    this.volume = v
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.masterLevel(), this.ctx.currentTime, 0.02)
  }

  /** Perceptual curve: the slider feels linear to the ear. */
  private masterLevel() {
    return this.volume * this.volume * 0.9
  }

  /**
   * Call on every press and lift. `canStart`: the input may start audio (a
   * key, a mouse press, a touch's lift). A touch press can't, and on iOS
   * neither can the lift that ends a drag, so a drag after a reload or a
   * pause stays silent until the next tap; nothing is built for it meanwhile,
   * though a context the system paused is asked to resume, which may be
   * allowed without a gesture since it ran before.
   *
   * A context that is neither running nor just built is replaced rather than
   * resumed: a context created inside a gesture starts running, while resume()
   * on an interrupted iOS context doesn't reliably take.
   */
  unlock(canStart: boolean) {
    if (!this.enabled) return
    const stalled = this.isStalled()
    // 'interrupted' is a non-standard iOS state; treat anything but running alike.
    if (this.ctx?.state === 'running' && !stalled) return
    if (!canStart) return this.tryResume('press')
    if (!this.ctx) return this.build('first gesture')
    if (stalled) return this.build('clock stalled')
    if (this.isStarting()) {
      this.note('unlock: resume while starting')
      void this.ctx.resume().catch(() => {})
    } else this.build(`was ${this.ctx.state}`)
  }

  private build(reason: string) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return
    // Closing a context the system already tore down can reject; it is gone either way.
    this.ctx?.close().catch(() => {})
    const ctx = new Ctor()
    this.ctx = ctx
    const id = this.contextsCreated + 1
    this.everRan = ctx.state === 'running'
    ctx.addEventListener('statechange', () => {
      this.note(`#${id} now ${ctx.state}`)
      if (ctx !== this.ctx) return
      if (ctx.state === 'running') this.everRan = true
      this.restartClockWatch()
      this.playWaiting()
    })
    this.master = this.ctx.createGain()
    this.master.gain.value = this.masterLevel()
    this.master.connect(this.ctx.destination)
    this.room = this.buildRoom(this.ctx, this.master)
    this.noiseBuffer = this.buildNoise(this.ctx)
    this.contextsCreated++
    this.lastRebuild = reason
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {})
    this.startingUntil = performance.now() + STARTUP_GRACE_MS
    this.restartClockWatch()
    this.note(`build (${reason})`)
    this.playWaiting()
  }

  /** Running in name only: the clock has stood still too long. */
  private isStalled(): boolean {
    const c = this.ctx
    if (!c || c.state !== 'running') return false
    const now = performance.now()
    if (c.currentTime !== this.clockSeen.clock) {
      this.clockSeen = { clock: c.currentTime, at: now }
      return false
    }
    return now - this.clockSeen.at > STALLED_CLOCK_MS
  }

  /** The clock may rightly stand still until now (starting, paused, page hidden): watch it afresh. */
  private restartClockWatch() {
    this.clockSeen = { clock: this.ctx?.currentTime ?? 0, at: performance.now() }
  }

  /** Asks a context that ran before and was paused (not one never started) to run again. */
  private tryResume(why: string) {
    if (!this.ctx || this.ctx.state === 'running' || this.ctx.state === 'closed' || !this.everRan) return
    this.note(`resume (${why})`)
    void this.ctx.resume().catch(() => {})
  }

  /** Plays the waiting sound once the context runs, if it is recent enough. */
  private playWaiting() {
    const w = this.waiting
    if (!w || this.ctx?.state !== 'running') return
    this.waiting = null
    if (performance.now() - w.at <= WAITING_SOUND_MS) this.play(w.name, w.step)
  }

  private isStarting() {
    return performance.now() < this.startingUntil
  }

  /** The event log for the bug report, newest last, each with how long ago it was. */
  debugLog(): string[] {
    const now = performance.now()
    return this.events.map((e) => `${((now - e.at) / 1000).toFixed(2).padStart(7)} s ago  ${e.text}`)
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

  /** A tick's pitch and loudness with random variation. */
  private vary(base: Tick): Tick {
    const ratio = semitones(this.randomPitchSt())
    return { from: base.from * ratio, to: base.to * ratio, gain: base.gain * decibels(spread(GAIN_SPREAD_DB)) }
  }

  /** The next note of the drag's scale, measured from its root. */
  private scaleTick(t: number, fallback: Tick, direction: 1 | -1) {
    const root = this.dragRoot ?? fallback
    const top = PENTATONIC_ST.length - 1
    const step = this.dragStep++
    // Climb the scale; once past the top, wobble around it instead of repeating it.
    const st = step <= top ? PENTATONIC_ST[step] : PENTATONIC_ST[top] + this.randomPitchSt()
    const ratio = semitones(direction * st)
    const note = { from: root.from * ratio, to: root.to * ratio, gain: root.gain * SCALE_GAIN * decibels(spread(GAIN_SPREAD_DB)) }
    this.markVoice(direction === 1 ? 'drag' : 'dragErase', t, note)
  }

  /** A mark's sound in the current set. */
  private markVoice(name: MarkSound, t: number, k: Tick) {
    if (this.preset === 'felt') return name === 'cross' || name === 'drag' ? this.tick(t, k.from, k.to, k.gain) : this.knuckle(t, k)
    if (name === 'cross') this.check(t, k, CHECK_GAP)
    else if (name === 'drag') this.check(t, k, DRAG_CHECK_GAP)
    else this.pop(t, k)
  }

  /**
   * `step` picks the note of 'rate': one per crown revealed on completion.
   */
  play(name: SoundName, step = 0) {
    if (!this.enabled) return
    const stalled = this.isStalled()
    if (!this.ctx || !this.master || this.ctx.state !== 'running' || stalled) {
      this.waiting = { name, step, at: performance.now() }
      this.note(`${name}: waits${stalled ? ' (clock stalled)' : ''}`)
      return
    }
    this.note(name)
    const t = this.ctx.currentTime + 0.005
    const { ticks, dragGap } = MARKS[this.preset]
    // Marks: paced the same in both sets, voiced by the set.
    switch (name) {
      case 'cross':
      case 'erase': {
        this.lastTap = this.vary(ticks[name])
        this.markVoice(name, t, this.lastTap)
        // A tap can start a drag, so the drag's first sound queues after it.
        this.nextDragAt = t + (this.preset === 'bubble' && name === 'cross' ? CHECK_GAP : 0) + dragGap
        return
      }
      case 'drag':
      case 'dragErase': {
        // A fast swipe crosses cells quicker than sounds can be told apart, so
        // they queue up a short gap apart instead of piling onto each other.
        const at = Math.max(t, this.nextDragAt)
        if (at - t > DRAG_MAX_LAG) return
        this.nextDragAt = at + dragGap
        if (this.dragStyle === 'scale') return name === 'drag' ? this.scaleTick(at, ticks.cross, 1) : this.scaleTick(at, ticks.erase, -1)
        return this.markVoice(name, at, this.vary(ticks[name]))
      }
    }
    if (this.preset === 'bubble') this.playBubble(name, t, step)
    else this.playFelt(name, t, step)
  }

  /** The bubble set's sounds besides marks: pitched bubbles where felt has mallet notes, dry clicks where it has tocks. */
  private playBubble(name: SoundName, t: number, step: number) {
    switch (name) {
      case 'crown':
        // A round low bloop under a ringing bubble note.
        this.bubble(t, 220, 0.12, 0.14)
        return this.bubble(t + 0.01, 440, 0.15, 0.32, { room: true })
      case 'rate': {
        // C5 E5 G5 for the first, second and third crown, each over a low bloop.
        const notes = [523.25, 659.3, 784]
        this.bubble(t, 196, 0.08, 0.12)
        return this.bubble(t, notes[Math.min(step, notes.length - 1)], 0.14, 0.45, { room: true })
      }
      case 'miss':
        // A bubble going flat: a dull note that sinks.
        this.tone(t, 'sine', 330, 130, 0.2, 0.15, 700, 0.003)
        return this.noise(t, 0.025, 0.05, 600)
      case 'locked':
        // A dry, dull click: the cell won't change. Duller than a cross's
        // clicks, but kept above the range phone speakers drop.
        return this.noise(t, 0.03, 0.55, 900, { band: 3 })
      case 'undo':
        // A pop in reverse: a little air drawn in, then a note that drops.
        this.noise(t, 0.08, 0.05, 700, { to: 1600, attack: 0.06 })
        return this.bubble(t + 0.07, 420, 0.13, 0.06, { rise: 1 / 2.6 })
      case 'hint':
        return this.bubble(t, 659.3, 0.08, 0.35, { room: true })
      case 'region':
        return this.bubble(t, 261.6, 0.07, 0.4, { room: true })
      case 'release':
        // A press held or dragged, let go.
        return this.bubble(t, 392, 0.05, 0.35, { room: true })
      case 'complete':
        // C major rising in bubbles (C4 E4 G4 C5) over a soft low C.
        ;[261.6, 329.6, 392, 523.25].forEach((f, i) => this.bubble(t + i * 0.07, f, 0.07, 0.6, { room: true }))
        return this.pad(t, 130.8, 0.04, 1.8)
      case 'tap':
        // A small dry click for buttons, a little under a cross's.
        return this.noise(t, 0.02, 0.4, 1800, { band: 4 })
      case 'toggleOn':
        // Two small bubbles, low then high.
        this.bubble(t, 620, 0.05, 0.07)
        return this.bubble(t + 0.045, 930, 0.05, 0.07)
      case 'toggleOff':
        this.bubble(t, 930, 0.05, 0.07)
        return this.bubble(t + 0.045, 620, 0.05, 0.07)
      case 'confirm':
        // A small check with a quiet bubble note.
        this.check(t, { from: 760, to: 520, gain: 0.1 }, CHECK_GAP)
        return this.bubble(t + CHECK_GAP, 392, 0.06, 0.3, { room: true })
      default:
        // Sheets opening and closing: the same breath of air in both sets.
        return this.playFelt(name, t, step)
    }
  }

  /** The felt set's sounds besides marks. */
  private playFelt(name: SoundName, t: number, step: number) {
    switch (name) {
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
      case 'release':
        // A press held or dragged, let go: a soft note.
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

  /**
   * A pen ticking a box: a short scratch with a light click as the stroke goes
   * down, then a firmer click a major third up as it flicks to a stop. The
   * clicks are narrow bands of noise, so they knock like wood rather than
   * beep; only a brief low thump under the landing is a tone.
   */
  private check(t: number, { from, to, gain }: Tick, gap: number) {
    this.noise(t, 0.04, gain * 0.5, 2400, { to: 900, attack: 0.004 })
    this.noise(t, 0.02, gain * 1.5, from * 1.3, { band: 4 })
    const land = t + gap
    this.noise(land, 0.035, gain * 2.6, from * 1.64, { band: 5 })
    this.tone(land, 'sine', to * 0.7, to * 0.55, gain * 0.55, 0.02, 1200, 0.002)
  }

  /**
   * A cross lifted off, like a bubble popping: a sharp little burst, then a
   * hollow note whose pitch shoots up in its first few milliseconds and
   * settles there as it dies away.
   */
  private pop(t: number, { to, gain }: Tick) {
    this.bubble(t, to * 0.9 * 2.6, gain * 1.4, 0.045, { rise: 2.6, burst: 0.86 })
  }

  /**
   * A pitched bubble: a tiny burst, then a round note that shoots into `freq`
   * from `rise` times below it (above, for a rise under 1) within a few
   * milliseconds, which is what makes it pop rather than sweep, and dies away
   * by `dur`. `burst` is the burst's loudness against the note's; `room` sends
   * the note through the room like a mallet note.
   */
  private bubble(t: number, freq: number, gain: number, dur: number, { rise = 1.8, burst = 0.6, room = false } = {}) {
    const ctx = this.ctx!
    this.noise(t, 0.004, gain * burst, 5000)
    const osc = ctx.createOscillator()
    osc.frequency.setValueAtTime(freq / rise, t)
    osc.frequency.setTargetAtTime(freq, t, 0.006)
    const g = this.envelope(t, gain, 0.002, dur)
    osc.connect(g)
    g.connect(this.master!)
    if (room) g.connect(this.room!)
    osc.start(t)
    osc.stop(t + dur + 0.05)
  }

  /**
   * Felt's erase: a knuckle knocking on wood. A cross's tock is a quick
   * falling note; this is a hollow knock that holds its pitch: a dull tap on
   * the surface, then the board's low body and one higher mode ringing
   * briefly, as a plank or tabletop does.
   */
  private knuckle(t: number, { to, gain }: Tick) {
    const body = to * 0.65
    this.noise(t, 0.008, gain * 0.8, 1200, { band: 2 })
    this.tone(t, 'sine', body, body * 0.97, gain * 0.9, 0.07, 2000, 0.001)
    this.tone(t, 'sine', body * 2.7, body * 2.65, gain * 0.35, 0.03, 3000, 0.001)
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

  /**
   * Lowpassed noise; with `to`, the filter sweeps there over the sound. With
   * `band`, a band around `freq` of that sharpness (Q) instead: a woody click.
   */
  private noise(
    t: number,
    dur: number,
    gain: number,
    freq: number,
    { to, attack = 0.001, band }: { to?: number; attack?: number; band?: number } = {},
  ) {
    const ctx = this.ctx!
    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuffer
    const filter = ctx.createBiquadFilter()
    filter.type = band ? 'bandpass' : 'lowpass'
    filter.Q.value = band ?? 0.7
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
