/**
 * Synthesised sound effects (Web Audio API, no audio files).
 *
 * The AudioContext is created lazily from a user gesture via `unlock()`,
 * which keeps browsers' autoplay policies happy. iOS Safari can suspend or
 * "interrupt" it (app switch, lock screen, calls, route changes) and does not
 * always let it resume, so the engine rebuilds the context instead. Every sound is a
 * few oscillators with short envelopes; chimes run through a soft echo bus.
 */

export type SoundName = 'cross' | 'drag' | 'erase' | 'dragErase' | 'crown' | 'miss' | 'undo' | 'hint' | 'region' | 'complete' | 'rate'

/** Minimum gap between drag ticks, so fast swipes don't turn into a buzz. */
const DRAG_TICK_MS = 55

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
const CROSS_TICK: Tick = { from: 1750, to: 1150, gain: 0.16 }
const ERASE_TICK: Tick = { from: 1150, to: 800, gain: 0.12 }

const semitones = (st: number) => 2 ** (st / 12)
const decibels = (db: number) => 10 ** (db / 20)
const spread = (range: number) => (Math.random() * 2 - 1) * range

type Wave = OscillatorType

class SoundEngine {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private echo: GainNode | null = null
  private lastDragTick = 0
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
   * Call from an activation-triggering gesture (pointerup, touchend, click,
   * keydown – not a touch pointerdown, which browsers don't count).
   *
   * A context that isn't running at that moment is replaced rather than
   * resumed: a context created inside a gesture starts running, while
   * resume() on an interrupted iOS context doesn't reliably take.
   */
  unlock() {
    if (!this.enabled) return
    if (!this.ctx) return this.build('first gesture')
    // 'interrupted' is a non-standard iOS state; treat anything but running alike.
    if (this.ctx.state !== 'running') this.build(`was ${this.ctx.state}`)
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
    this.echo = this.buildEcho(this.ctx, this.master)
    this.contextsCreated++
    this.lastRebuild = reason
    if (this.ctx.state !== 'running') void this.ctx.resume()
  }

  /** Snapshot for the dev panel. */
  debugInfo() {
    return {
      state: this.ctx?.state ?? 'none',
      contexts: this.contextsCreated,
      lastRebuild: this.lastRebuild,
    }
  }

  private buildEcho(ctx: AudioContext, out: AudioNode): GainNode {
    const input = ctx.createGain()
    input.gain.value = 0.22
    const delay = ctx.createDelay(1)
    delay.delayTime.value = 0.11
    const feedback = ctx.createGain()
    feedback.gain.value = 0.28
    const tone = ctx.createBiquadFilter()
    tone.type = 'lowpass'
    tone.frequency.value = 2600
    input.connect(delay)
    delay.connect(tone)
    tone.connect(feedback)
    feedback.connect(delay)
    tone.connect(out)
    return input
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
   * `step` raises 'crown' (a run of correct crowns) and 'rate' (crowns
   * revealed on completion) by that many pentatonic notes. For 'region' it
   * counts pentatonic notes from C6, so a run ending on step 0 resolves there.
   */
  play(name: SoundName, step = 0) {
    if (!this.enabled || !this.ctx || !this.master || this.ctx.state !== 'running') return
    const t = this.ctx.currentTime + 0.005
    switch (name) {
      case 'cross':
        this.lastTap = this.randomTick(t, CROSS_TICK)
        return
      case 'erase':
        this.lastTap = this.randomTick(t, ERASE_TICK)
        return
      case 'drag':
      case 'dragErase': {
        const now = performance.now()
        if (now - this.lastDragTick < DRAG_TICK_MS) return
        this.lastDragTick = now
        if (this.dragStyle === 'scale') {
          return name === 'drag' ? this.scaleTick(t, CROSS_TICK, 1) : this.scaleTick(t, ERASE_TICK, -1)
        }
        this.randomTick(t, name === 'drag' ? { from: 1600, to: 1100, gain: 0.09 } : { from: 1100, to: 780, gain: 0.08 })
        return
      }
      case 'crown': {
        const up = semitones(PENTATONIC_ST[Math.min(step, PENTATONIC_ST.length - 1)])
        this.bell(t, 880 * up, 0.2, 0.55)
        this.bell(t + 0.085, 1318.5 * up, 0.18, 0.75)
        return
      }
      case 'rate': {
        // C6 E6 G6 for the first, second and third crown.
        const notes = [1046.5, 1318.5, 1568]
        this.bell(t, notes[Math.min(step, notes.length - 1)], 0.17, 0.9)
        return
      }
      case 'miss':
        this.tone(t, 'triangle', 392, 247, 0.17, 0.2, 1100)
        this.tone(t + 0.02, 'sine', 196, 147, 0.1, 0.22, 700)
        return
      case 'undo':
        return this.tone(t, 'sine', 540, 300, 0.13, 0.09, 3000)
      case 'hint':
        this.bell(t, 659.3, 0.09, 0.4)
        this.bell(t + 0.07, 987.8, 0.08, 0.5)
        return
      case 'region': {
        // Pentatonic notes walking up the octaves (step -5 is C5, step 0 is C6).
        const scale = PENTATONIC_ST.length - 1
        const octave = Math.floor(step / scale)
        const st = 12 * octave + PENTATONIC_ST[step - octave * scale]
        this.bell(t, 1046.5 * semitones(st), 0.13, 0.7)
        return
      }
      case 'complete': {
        // A soft C major chord with a high C on top.
        for (const f of [523.25, 659.3, 784]) this.tone(t, 'sine', f, f, 0.07, 1.6, 4000, 0.05)
        this.bell(t + 0.02, 2093, 0.1, 1.2)
        return
      }
    }
  }

  /** Soft, tactile click: a quick pitch drop plus a breath of filtered noise. */
  private tick(t: number, from: number, to: number, gain: number) {
    this.tone(t, 'triangle', from, to, gain, 0.045, 5000)
    const ctx = this.ctx!
    const len = Math.floor(ctx.sampleRate * 0.02)
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len)
    const src = ctx.createBufferSource()
    src.buffer = buffer
    const band = ctx.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = 3200
    band.Q.value = 1.2
    const g = ctx.createGain()
    g.gain.value = gain * 0.35
    src.connect(band).connect(g).connect(this.master!)
    src.start(t)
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

  /** Bell-like note: fundamental plus a quieter, slightly detuned overtone, sent to the echo. */
  private bell(t: number, freq: number, gain: number, dur: number) {
    const ctx = this.ctx!
    const g = ctx.createGain()
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(gain, t + 0.006)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    g.connect(this.master!)
    g.connect(this.echo!)
    const partials: [number, number, Wave][] = [
      [1, 1, 'sine'],
      [2.001, 0.28, 'sine'],
      [3.01, 0.08, 'triangle'],
    ]
    for (const [ratio, level, wave] of partials) {
      const osc = ctx.createOscillator()
      osc.type = wave
      osc.frequency.value = freq * ratio
      const pg = ctx.createGain()
      pg.gain.value = level
      osc.connect(pg).connect(g)
      osc.start(t)
      osc.stop(t + dur + 0.05)
    }
  }
}

export const sound = new SoundEngine()
