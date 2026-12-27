import type { HitSound } from './game'

// Short contact transients. Generated offline in memory, with no samples,
// soundtrack, microphone access or network requests.
export class ContactSound {
  private ctx?: AudioContext
  private buffers = new Map<HitSound, AudioBuffer>()
  private last = new Map<HitSound, number>()
  enabled = true
  unlock() {
    if (!this.enabled || !window.AudioContext) return
    try {
      const c = (this.ctx ??= new AudioContext())
      if (c.state === 'suspended') void c.resume().catch(() => {})
    } catch {
      this.enabled = false
    }
  }
  private buffer(c: AudioContext, kind: HitSound) {
    const cached = this.buffers.get(kind)
    if (cached) return cached
    const [length, tone, decay] = {
      click: [0.058, 2860, 0.0055],
      bank: [0.085, 284, 0.012],
      cue: [0.086, 960, 0.009],
      drop: [0.23, 146, 0.039]
    }[kind]
    const buffer = c.createBuffer(1, Math.ceil(c.sampleRate * length), c.sampleRate)
    const data = buffer.getChannelData(0)
    let noise = 0
    for (let i = 0; i < data.length; i++) {
      const t = i / c.sampleRate
      const x = 2 * Math.PI * t * tone
      noise = noise * 0.58 + Math.random() * 0.84 - 0.42
      const wood = Math.sin(x) * 0.44 + Math.sin(x * 1.71) * 0.24 + Math.sin(x * 2.59) * 0.16
      let sample = (wood * 0.67 + noise * 0.75) * Math.exp(-t / decay)
      if (kind === 'drop' && t > 0.075)
        sample += (0.24 * Math.sin(x * 0.81) + 0.47 * noise) * Math.exp(-34 * (t - 0.075))
      data[i] = sample * Math.min(1, i / 10)
    }
    this.buffers.set(kind, buffer)
    return buffer
  }
  play = (kind: HitSound, strength: number, x: number) => {
    const c = this.ctx
    if (!this.enabled || !c || c.state !== 'running' || strength < 0.014) return
    if (c.currentTime - (this.last.get(kind) ?? -1) < 0.012) return
    this.last.set(kind, c.currentTime)
    const node = c.createBufferSource()
    node.buffer = this.buffer(c, kind)
    node.playbackRate.value = 0.92 + 0.15 * strength
    const gain = c.createGain()
    gain.gain.value = 0.37 * Math.sqrt(strength)
    const pan = c.createStereoPanner()
    pan.pan.value = Math.max(-0.6, Math.min(0.6, x * 0.55))
    node.connect(gain).connect(pan).connect(c.destination)
    node.start()
  }
  dispose() {
    this.buffers.clear()
    void this.ctx?.close().catch(() => {})
  }
}
