/**
 * Synthesised sound effects (Web Audio API, no audio files).
 *
 * The AudioContext is created lazily and resumed from a user gesture via
 * `unlock()`, which keeps browsers' autoplay policies happy. Every sound is a
 * few oscillators with short envelopes; chimes run through a soft echo bus.
 */

export type SoundName = 'cross' | 'drag' | 'erase' | 'dragErase' | 'crown' | 'miss' | 'undo' | 'hint' | 'complete'

/** Minimum gap between drag ticks, so fast swipes don't turn into a buzz. */
const DRAG_TICK_MS = 55

/** ±6% pitch wobble, so repeated ticks don't sound machine-identical. */
const vary = () => 0.94 + Math.random() * 0.12

type Wave = OscillatorType

class SoundEngine {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private echo: GainNode | null = null
  private lastDragTick = 0
  enabled = true
  private volume = 0.7

  setVolume(v: number) {
    this.volume = v
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.masterLevel(), this.ctx.currentTime, 0.02)
  }

  /** Perceptual curve: the slider feels linear to the ear. */
  private masterLevel() {
    return this.volume * this.volume * 0.9
  }

  /** Call from a user gesture (pointerdown/keydown) before the first sound. */
  unlock() {
    if (!this.enabled) return
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return
      this.ctx = new Ctor()
      this.master = this.ctx.createGain()
      this.master.gain.value = this.masterLevel()
      this.master.connect(this.ctx.destination)
      this.echo = this.buildEcho(this.ctx, this.master)
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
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

  play(name: SoundName) {
    if (!this.enabled || !this.ctx || !this.master || this.ctx.state !== 'running') return
    const t = this.ctx.currentTime + 0.005
    switch (name) {
      case 'cross':
        return this.tick(t, 1750 * vary(), 1150, 0.16)
      case 'erase':
        return this.tick(t, 1150 * vary(), 800, 0.12)
      case 'drag':
      case 'dragErase': {
        const now = performance.now()
        if (now - this.lastDragTick < DRAG_TICK_MS) return
        this.lastDragTick = now
        return name === 'drag' ? this.tick(t, 1600 * vary(), 1100, 0.09) : this.tick(t, 1100 * vary(), 780, 0.08)
      }
      case 'crown':
        this.bell(t, 880, 0.2, 0.55)
        this.bell(t + 0.085, 1318.5, 0.18, 0.75)
        return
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
      case 'complete': {
        // C6 E6 G6 C7, then a soft chord underneath.
        const notes = [1046.5, 1318.5, 1568, 2093]
        notes.forEach((f, i) => this.bell(t + i * 0.095, f, 0.16, 0.9 + i * 0.15))
        const chordAt = t + notes.length * 0.095
        for (const f of [523.25, 659.3, 784]) this.tone(chordAt, 'sine', f, f, 0.06, 1.4, 4000, 0.06)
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

/** Tiny haptic taps where the Vibration API exists (not iOS Safari). */
export const hapticsSupported = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'

export function vibrate(pattern: number | number[]) {
  if (hapticsSupported) navigator.vibrate(pattern)
}
