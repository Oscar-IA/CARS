import {
  ArcRotateCamera,
  Color3,
  Color4,
  DynamicTexture,
  GlowLayer,
  HemisphericLight,
  Mesh,
  MeshBuilder,
  ParticleSystem,
  PBRMaterial,
  Scene,
  Vector3,
} from '@babylonjs/core'

export type EnvironmentMode = 'day' | 'night'

export class EnvironmentManager {
  private readonly scene: Scene
  private readonly camera: ArcRotateCamera
  private readonly hemiLight: HemisphericLight
  private readonly glowLayer: GlowLayer
  private readonly asphaltMaterial: PBRMaterial
  private readonly rainEmitter: Mesh
  private readonly rainParticles: ParticleSystem
  private rainEnabled = false
  private rainIntensity = 0

  constructor(params: {
    scene: Scene
    camera: ArcRotateCamera
    hemiLight: HemisphericLight
    glowLayer: GlowLayer
    asphaltMaterial: PBRMaterial
  }) {
    this.scene = params.scene
    this.camera = params.camera
    this.hemiLight = params.hemiLight
    this.glowLayer = params.glowLayer
    this.asphaltMaterial = params.asphaltMaterial

    this.rainEmitter = MeshBuilder.CreateBox('envRainEmitter', { size: 0.1 }, this.scene)
    this.rainEmitter.isVisible = false
    this.rainParticles = new ParticleSystem('envRainParticles', 4200, this.scene)
    this.rainParticles.particleTexture = this.createRainTexture()
    this.rainParticles.emitter = this.rainEmitter
    this.rainParticles.minEmitBox = new Vector3(-26, 0, -26)
    this.rainParticles.maxEmitBox = new Vector3(26, 0, 26)
    this.rainParticles.color1 = new Color4(0.7, 0.86, 1, 0.26)
    this.rainParticles.color2 = new Color4(0.55, 0.75, 1, 0.12)
    this.rainParticles.minLifeTime = 0.9
    this.rainParticles.maxLifeTime = 1.5
    this.rainParticles.minSize = 0.03
    this.rainParticles.maxSize = 0.09
    this.rainParticles.emitRate = 0
    this.rainParticles.direction1 = new Vector3(-0.3, -14, -0.2)
    this.rainParticles.direction2 = new Vector3(0.3, -16, 0.2)
    this.rainParticles.gravity = new Vector3(0, -12, 0)
    this.rainParticles.start()
    this.applyPbrFallbackIfNeeded()
  }

  setMode(mode: EnvironmentMode): void {
    if (mode === 'day') {
      this.hemiLight.intensity = 1.05
      this.scene.fogDensity = 0.004
      this.scene.fogColor = new Color3(0.63, 0.75, 0.88)
      this.glowLayer.intensity = 0.45
      return
    }
    this.hemiLight.intensity = 0.24
    this.scene.fogDensity = 0.014
    this.scene.fogColor = new Color3(0.03, 0.04, 0.09)
    this.glowLayer.intensity = 2.15
  }

  setRainEnabled(enabled: boolean): void {
    this.rainEnabled = enabled
    this.rainParticles.emitRate = enabled ? 2100 : 0
    this.rainIntensity = enabled ? 1 : 0.2
    this.asphaltMaterial.roughness = enabled ? 0.1 : 0.18
    this.asphaltMaterial.clearCoat.roughness = enabled ? 0.01 : 0.04
  }

  getRainIntensity(): number {
    return this.rainIntensity
  }

  update(): void {
    if (!this.rainEnabled) {
      return
    }
    const toTarget = this.camera.target.subtract(this.camera.position)
    const forward = toTarget.lengthSquared() > 0.0001 ? toTarget.normalize() : Vector3.Forward()
    this.rainEmitter.position = this.camera.position
      .add(forward.scale(10))
      .add(new Vector3(0, 14, 0))
  }

  dispose(): void {
    this.rainParticles.dispose()
    this.rainEmitter.dispose()
  }

  private createRainTexture(): DynamicTexture {
    const tex = new DynamicTexture('envRainTex', { width: 64, height: 64 }, this.scene, false)
    const ctx = tex.getContext()
    ctx.clearRect(0, 0, 64, 64)
    ctx.fillStyle = 'rgba(180,220,255,1)'
    ctx.fillRect(30, 8, 4, 48)
    ctx.fillStyle = 'rgba(180,220,255,0.5)'
    ctx.fillRect(31, 2, 2, 8)
    tex.update()
    return tex
  }

  private applyPbrFallbackIfNeeded(): void {
    this.scene.meshes.forEach((mesh) => {
      const name = mesh.name.toLowerCase()
      if (!name.includes('roadmesh_') && !name.includes('citybase')) {
        return
      }
      const pbr = new PBRMaterial(`fallback_${mesh.name}`, this.scene)
      pbr.albedoColor = new Color3(0.025, 0.028, 0.035)
      pbr.metallic = 0.76
      pbr.roughness = 0.08
      pbr.clearCoat.isEnabled = true
      pbr.clearCoat.intensity = 0.95
      pbr.clearCoat.roughness = 0.02
      pbr.emissiveColor = new Color3(0.01, 0.03, 0.05)
      mesh.material = pbr
    })
  }
}
