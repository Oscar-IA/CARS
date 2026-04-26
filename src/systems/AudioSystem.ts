export class AudioSystem {
  private readonly context: AudioContext
  private readonly masterGain: GainNode
  private readonly engineOsc: OscillatorNode
  private readonly engineGain: GainNode
  private wasAccelerating = false
  private skidPlaying = false
  private readonly menuMusicOsc: OscillatorNode
  private readonly menuSubOsc: OscillatorNode
  private readonly menuBeatOsc: OscillatorNode
  private readonly menuMusicGain: GainNode
  private readonly menuSubGain: GainNode
  private readonly menuBeatGain: GainNode
  private readonly menuLowPass: BiquadFilterNode
  private readonly menuBassShelf: BiquadFilterNode
  private readonly crowdBandPass: BiquadFilterNode
  private readonly crowdNoise: AudioBufferSourceNode
  private readonly crowdGain: GainNode
  private readonly burnoutNoise: AudioBufferSourceNode
  private readonly burnoutGain: GainNode
  private readonly introHeliOsc: OscillatorNode
  private readonly introHeliNoise: AudioBufferSourceNode
  private readonly introHeliGain: GainNode
  private readonly introHeliFilter: BiquadFilterNode
  private readonly introHeliPan: StereoPannerNode
  private disposed = false

  constructor() {
    this.context = new AudioContext()
    this.masterGain = this.context.createGain()
    this.masterGain.gain.value = 0.25
    this.masterGain.connect(this.context.destination)

    this.engineOsc = this.context.createOscillator()
    this.engineOsc.type = 'sawtooth'
    this.engineGain = this.context.createGain()
    this.engineGain.gain.value = 0.06
    this.engineOsc.connect(this.engineGain)
    this.engineGain.connect(this.masterGain)
    this.engineOsc.start()

    this.menuLowPass = this.context.createBiquadFilter()
    this.menuLowPass.type = 'lowpass'
    this.menuLowPass.frequency.value = 380
    this.menuBassShelf = this.context.createBiquadFilter()
    this.menuBassShelf.type = 'lowshelf'
    this.menuBassShelf.frequency.value = 120
    this.menuBassShelf.gain.value = 8

    this.menuMusicOsc = this.context.createOscillator()
    this.menuMusicOsc.type = 'square'
    this.menuMusicOsc.frequency.value = 64
    this.menuSubOsc = this.context.createOscillator()
    this.menuSubOsc.type = 'sine'
    this.menuSubOsc.frequency.value = 43
    this.menuBeatOsc = this.context.createOscillator()
    this.menuBeatOsc.type = 'triangle'
    this.menuBeatOsc.frequency.value = 88
    this.menuMusicGain = this.context.createGain()
    this.menuSubGain = this.context.createGain()
    this.menuBeatGain = this.context.createGain()
    this.menuMusicGain.gain.value = 0.001
    this.menuSubGain.gain.value = 0.001
    this.menuBeatGain.gain.value = 0.001
    this.menuMusicOsc.connect(this.menuLowPass)
    this.menuSubOsc.connect(this.menuLowPass)
    this.menuBeatOsc.connect(this.menuLowPass)
    this.menuLowPass.connect(this.menuBassShelf)
    this.menuBassShelf.connect(this.menuMusicGain)
    this.menuBassShelf.connect(this.menuSubGain)
    this.menuBassShelf.connect(this.menuBeatGain)
    this.menuMusicGain.connect(this.masterGain)
    this.menuSubGain.connect(this.masterGain)
    this.menuBeatGain.connect(this.masterGain)
    this.menuMusicOsc.start()
    this.menuSubOsc.start()
    this.menuBeatOsc.start()

    this.crowdNoise = this.context.createBufferSource()
    this.crowdNoise.buffer = this.createNoiseBuffer(2.5, 0.35)
    this.crowdNoise.loop = true
    this.crowdGain = this.context.createGain()
    this.crowdGain.gain.value = 0.001
    this.crowdBandPass = this.context.createBiquadFilter()
    this.crowdBandPass.type = 'bandpass'
    this.crowdBandPass.frequency.value = 1200
    this.crowdBandPass.Q.value = 0.7
    this.crowdNoise.connect(this.crowdBandPass)
    this.crowdBandPass.connect(this.crowdGain)
    this.crowdGain.connect(this.masterGain)
    this.crowdNoise.start()

    this.burnoutNoise = this.context.createBufferSource()
    this.burnoutNoise.buffer = this.createNoiseBuffer(1.8, 0.75)
    this.burnoutNoise.loop = true
    this.burnoutGain = this.context.createGain()
    this.burnoutGain.gain.value = 0.001
    this.burnoutNoise.connect(this.burnoutGain)
    this.burnoutGain.connect(this.masterGain)
    this.burnoutNoise.start()

    this.introHeliOsc = this.context.createOscillator()
    this.introHeliOsc.type = 'sawtooth'
    this.introHeliOsc.frequency.value = 38
    this.introHeliNoise = this.context.createBufferSource()
    this.introHeliNoise.buffer = this.createNoiseBuffer(2.2, 0.5)
    this.introHeliNoise.loop = true
    this.introHeliFilter = this.context.createBiquadFilter()
    this.introHeliFilter.type = 'bandpass'
    this.introHeliFilter.frequency.value = 460
    this.introHeliGain = this.context.createGain()
    this.introHeliGain.gain.value = 0.001
    this.introHeliPan = this.context.createStereoPanner()
    this.introHeliPan.pan.value = 0
    this.introHeliOsc.connect(this.introHeliFilter)
    this.introHeliNoise.connect(this.introHeliFilter)
    this.introHeliFilter.connect(this.introHeliPan)
    this.introHeliPan.connect(this.introHeliGain)
    this.introHeliGain.connect(this.masterGain)
    this.introHeliOsc.start()
    this.introHeliNoise.start()

    window.addEventListener('pointerdown', this.handleFirstPointerDown, { once: true })
  }

  updatePitch(speedKmh: number, accelerating: boolean): void {
    const clamped = Math.min(280, Math.max(0, speedKmh))
    const normalized = clamped / 280
    const targetHz = 90 + normalized * 210
    const now = this.context.currentTime
    this.engineOsc.frequency.linearRampToValueAtTime(targetHz, now + 0.06)
    this.engineGain.gain.linearRampToValueAtTime(0.05 + normalized * 0.1, now + 0.06)

    if (this.wasAccelerating && !accelerating && speedKmh > 90) {
      this.playBlowOff()
    }
    this.wasAccelerating = accelerating
  }

  triggerNitroWhoosh(): void {
    const osc = this.context.createOscillator()
    const gain = this.context.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(900, this.context.currentTime)
    osc.frequency.exponentialRampToValueAtTime(240, this.context.currentTime + 0.25)
    gain.gain.setValueAtTime(0.001, this.context.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.16, this.context.currentTime + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.001, this.context.currentTime + 0.3)
    osc.connect(gain)
    gain.connect(this.masterGain)
    osc.start()
    osc.stop(this.context.currentTime + 0.32)
  }

  setSkid(active: boolean): void {
    if (active === this.skidPlaying) {
      return
    }
    this.skidPlaying = active
    this.engineGain.gain.linearRampToValueAtTime(
      active ? 0.12 : 0.08,
      this.context.currentTime + 0.05,
    )
  }

  playHorn(): void {
    const osc = this.context.createOscillator()
    const gain = this.context.createGain()
    osc.type = 'square'
    osc.frequency.setValueAtTime(420, this.context.currentTime)
    osc.frequency.linearRampToValueAtTime(500, this.context.currentTime + 0.1)
    gain.gain.setValueAtTime(0.001, this.context.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.08, this.context.currentTime + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.001, this.context.currentTime + 0.22)
    osc.connect(gain)
    gain.connect(this.masterGain)
    osc.start()
    osc.stop(this.context.currentTime + 0.24)
  }

  playCrashMetal(): void {
    const osc = this.context.createOscillator()
    const gain = this.context.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(180, this.context.currentTime)
    osc.frequency.exponentialRampToValueAtTime(70, this.context.currentTime + 0.2)
    gain.gain.setValueAtTime(0.001, this.context.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.17, this.context.currentTime + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.001, this.context.currentTime + 0.24)
    osc.connect(gain)
    gain.connect(this.masterGain)
    osc.start()
    osc.stop(this.context.currentTime + 0.25)
  }

  playCrashCrunch(impactForce: number): void {
    const force = Math.min(1.8, Math.max(0.2, impactForce))
    const now = this.context.currentTime

    const osc = this.context.createOscillator()
    const gain = this.context.createGain()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(220 + force * 120, now)
    osc.frequency.exponentialRampToValueAtTime(60, now + 0.32)
    gain.gain.setValueAtTime(0.001, now)
    gain.gain.exponentialRampToValueAtTime(0.08 + force * 0.15, now + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34)
    osc.connect(gain)
    gain.connect(this.masterGain)
    osc.start()
    osc.stop(now + 0.36)

    const noiseBuffer = this.context.createBuffer(1, this.context.sampleRate * 0.14, this.context.sampleRate)
    const noiseData = noiseBuffer.getChannelData(0)
    for (let i = 0; i < noiseData.length; i += 1) {
      noiseData[i] = (Math.random() * 2 - 1) * (1 - i / noiseData.length)
    }
    const noise = this.context.createBufferSource()
    const noiseGain = this.context.createGain()
    noise.buffer = noiseBuffer
    noiseGain.gain.setValueAtTime(0.001, now)
    noiseGain.gain.exponentialRampToValueAtTime(0.09 + force * 0.12, now + 0.02)
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14)
    noise.connect(noiseGain)
    noiseGain.connect(this.masterGain)
    noise.start(now)
    noise.stop(now + 0.16)
  }

  playPowerOn(): void {
    const now = this.context.currentTime
    const osc = this.context.createOscillator()
    const gain = this.context.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(220, now)
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.22)
    gain.gain.setValueAtTime(0.001, now)
    gain.gain.exponentialRampToValueAtTime(0.14, now + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26)
    osc.connect(gain)
    gain.connect(this.masterGain)
    osc.start()
    osc.stop(now + 0.28)
  }

  playUiHover(): void {
    const now = this.context.currentTime
    const osc = this.context.createOscillator()
    const gain = this.context.createGain()
    osc.type = 'square'
    osc.frequency.setValueAtTime(720, now)
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.04)
    gain.gain.setValueAtTime(0.001, now)
    gain.gain.exponentialRampToValueAtTime(0.055, now + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08)
    osc.connect(gain)
    gain.connect(this.masterGain)
    osc.start()
    osc.stop(now + 0.1)
  }

  playEngineRevStart(): void {
    const now = this.context.currentTime
    const osc = this.context.createOscillator()
    const gain = this.context.createGain()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(160, now)
    osc.frequency.exponentialRampToValueAtTime(560, now + 0.36)
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.58)
    gain.gain.setValueAtTime(0.001, now)
    gain.gain.exponentialRampToValueAtTime(0.16, now + 0.03)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.62)
    osc.connect(gain)
    gain.connect(this.masterGain)
    osc.start()
    osc.stop(now + 0.64)
  }

  setMenuAmbience(active: boolean): void {
    const now = this.context.currentTime
    this.menuMusicGain.gain.linearRampToValueAtTime(active ? 0.055 : 0.001, now + 0.22)
    this.menuSubGain.gain.linearRampToValueAtTime(active ? 0.1 : 0.001, now + 0.24)
    this.menuBeatGain.gain.linearRampToValueAtTime(active ? 0.042 : 0.001, now + 0.2)
    this.crowdGain.gain.linearRampToValueAtTime(active ? 0.075 : 0.001, now + 0.3)
    this.burnoutGain.gain.linearRampToValueAtTime(active ? 0.085 : 0.001, now + 0.2)
  }

  setRaceMusicOpenFilter(open: boolean): void {
    const now = this.context.currentTime
    this.menuLowPass.frequency.linearRampToValueAtTime(
      open ? 4200 : 360,
      now + 0.2,
    )
    this.menuBassShelf.gain.linearRampToValueAtTime(
      open ? 2 : 10,
      now + 0.22,
    )
    this.crowdBandPass.frequency.linearRampToValueAtTime(
      open ? 1800 : 1100,
      now + 0.22,
    )
  }

  updateIntroHelicopterAmbience(active: boolean, intensity: number, pan: number): void {
    const now = this.context.currentTime
    const amount = Math.max(0, Math.min(1, intensity))
    const stereo = Math.max(-1, Math.min(1, pan))
    this.introHeliGain.gain.linearRampToValueAtTime(active ? 0.02 + amount * 0.11 : 0.001, now + 0.08)
    this.introHeliPan.pan.linearRampToValueAtTime(stereo, now + 0.08)
    this.introHeliFilter.frequency.linearRampToValueAtTime(380 + amount * 440, now + 0.08)
    this.introHeliOsc.frequency.linearRampToValueAtTime(34 + amount * 18, now + 0.08)
  }

  playTrailerImpact(intensity: number): void {
    const now = this.context.currentTime
    const amount = Math.max(0.2, Math.min(1.5, intensity))

    const sub = this.context.createOscillator()
    const subGain = this.context.createGain()
    sub.type = 'sine'
    sub.frequency.setValueAtTime(72 + amount * 24, now)
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.32)
    subGain.gain.setValueAtTime(0.001, now)
    subGain.gain.exponentialRampToValueAtTime(0.13 * amount, now + 0.02)
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34)
    sub.connect(subGain)
    subGain.connect(this.masterGain)
    sub.start(now)
    sub.stop(now + 0.36)

    const noise = this.context.createBufferSource()
    const noiseFilter = this.context.createBiquadFilter()
    const noiseGain = this.context.createGain()
    noise.buffer = this.createNoiseBuffer(0.18, 1)
    noiseFilter.type = 'highpass'
    noiseFilter.frequency.setValueAtTime(900, now)
    noiseGain.gain.setValueAtTime(0.001, now)
    noiseGain.gain.exponentialRampToValueAtTime(0.06 * amount, now + 0.01)
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14)
    noise.connect(noiseFilter)
    noiseFilter.connect(noiseGain)
    noiseGain.connect(this.masterGain)
    noise.start(now)
    noise.stop(now + 0.16)
  }

  playTrailerVoiceLine(lineIndex: number): void {
    const now = this.context.currentTime
    const pitchBase = 180 + (lineIndex % 4) * 30
    const syllables = 5 + (lineIndex % 3)
    for (let i = 0; i < syllables; i += 1) {
      const t = now + i * 0.085
      const osc = this.context.createOscillator()
      const gain = this.context.createGain()
      const filter = this.context.createBiquadFilter()
      osc.type = i % 2 === 0 ? 'triangle' : 'sawtooth'
      osc.frequency.setValueAtTime(pitchBase + Math.sin(i * 1.8) * 36, t)
      osc.frequency.exponentialRampToValueAtTime(Math.max(120, pitchBase * 0.72), t + 0.06)
      filter.type = 'bandpass'
      filter.frequency.setValueAtTime(1050 + i * 120, t)
      gain.gain.setValueAtTime(0.001, t)
      gain.gain.exponentialRampToValueAtTime(0.028, t + 0.01)
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.075)
      osc.connect(filter)
      filter.connect(gain)
      gain.connect(this.masterGain)
      osc.start(t)
      osc.stop(t + 0.085)
    }
  }

  playTireScreech(): void {
    const now = this.context.currentTime
    const noise = this.context.createBufferSource()
    const filter = this.context.createBiquadFilter()
    const gain = this.context.createGain()
    noise.buffer = this.createNoiseBuffer(0.35, 1)
    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(2100, now)
    filter.frequency.exponentialRampToValueAtTime(900, now + 0.3)
    gain.gain.setValueAtTime(0.001, now)
    gain.gain.exponentialRampToValueAtTime(0.14, now + 0.03)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32)
    noise.connect(filter)
    filter.connect(gain)
    gain.connect(this.masterGain)
    noise.start(now)
    noise.stop(now + 0.35)
  }

  private playBlowOff(): void {
    const osc = this.context.createOscillator()
    const gain = this.context.createGain()
    osc.type = 'square'
    osc.frequency.setValueAtTime(650, this.context.currentTime)
    osc.frequency.exponentialRampToValueAtTime(180, this.context.currentTime + 0.12)
    gain.gain.setValueAtTime(0.001, this.context.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.12, this.context.currentTime + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.001, this.context.currentTime + 0.14)
    osc.connect(gain)
    gain.connect(this.masterGain)
    osc.start()
    osc.stop(this.context.currentTime + 0.16)
  }

  dispose(): void {
    this.disposed = true
    window.removeEventListener('pointerdown', this.handleFirstPointerDown)
    this.engineOsc.stop()
    this.menuMusicOsc.stop()
    this.menuSubOsc.stop()
    this.menuBeatOsc.stop()
    this.crowdNoise.stop()
    this.burnoutNoise.stop()
    this.introHeliOsc.stop()
    this.introHeliNoise.stop()
    void this.context.close()
  }

  private createNoiseBuffer(durationSec: number, intensity: number): AudioBuffer {
    const buffer = this.context.createBuffer(
      1,
      Math.floor(this.context.sampleRate * durationSec),
      this.context.sampleRate,
    )
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i += 1) {
      data[i] = (Math.random() * 2 - 1) * intensity
    }
    return buffer
  }

  private handleFirstPointerDown = (): void => {
    if (this.disposed || this.context.state === 'closed') {
      return
    }
    void this.context.resume().catch(() => {
      // Ignore resume attempts after close or transient browser restrictions.
    })
  }
}
