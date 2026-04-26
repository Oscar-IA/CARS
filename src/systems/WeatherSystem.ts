import { Color3, Scene } from '@babylonjs/core'

export type WeatherPreset = 'day' | 'night' | 'rain'

export class WeatherSystem {
  private readonly scene: Scene
  private preset: WeatherPreset
  private rainIntensity = 0

  constructor(scene: Scene, initialPreset: WeatherPreset = 'night') {
    this.scene = scene
    this.preset = initialPreset
    this.applyPreset(initialPreset)
  }

  setPreset(preset: WeatherPreset): void {
    this.preset = preset
    this.applyPreset(preset)
  }

  getPreset(): WeatherPreset {
    return this.preset
  }

  getRainIntensity(): number {
    return this.rainIntensity
  }

  private applyPreset(preset: WeatherPreset): void {
    if (preset === 'day') {
      this.scene.fogDensity = 0.004
      this.scene.fogColor = new Color3(0.62, 0.74, 0.88)
      this.rainIntensity = 0
      return
    }
    if (preset === 'rain') {
      this.scene.fogDensity = 0.018
      this.scene.fogColor = new Color3(0.06, 0.08, 0.14)
      this.rainIntensity = 1
      return
    }
    this.scene.fogDensity = 0.014
    this.scene.fogColor = new Color3(0.03, 0.04, 0.09)
    this.rainIntensity = 0.35
  }
}
