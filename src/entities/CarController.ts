import {
  AbstractMesh,
  BaseTexture,
  Color3,
  Color4,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  ParticleSystem,
  PointLight,
  Quaternion,
  Scene,
  SceneLoader,
  SpotLight,
  Texture,
  TransformNode,
  UniversalCamera,
  Vector3,
} from '@babylonjs/core'
import * as CANNON from 'cannon-es'

export type CarTelemetry = {
  speedKmh: number
  nitro: number
  accelerating: boolean
  drifting: boolean
  nitroActive: boolean
  collided: boolean
  hardBraking: boolean
}

export type AvatarStyle = {
  gender: 'male' | 'female' | 'nonbinary'
  outfitColor: Color3
  helmet: 'none' | 'street' | 'fullface'
  glasses: 'none' | 'visor' | 'shades'
}

export type DamageDriveModifiers = {
  engineCoughChance?: number
  suspensionPull?: number
  gripRecoveryPenalty?: number
  maxSpeedFactor?: number
  brakeFadePenalty?: number
}

type InputState = {
  forward: boolean
  backward: boolean
  left: boolean
  right: boolean
  nitro: boolean
}

type VisualTuning = {
  scaleMultiplier: number
  offsetY: number
  offsetZ: number
  yawDeg: number
}

const DATSUN_VISUAL_TUNING: VisualTuning = {
  // Fine-alignment values for /assets/models/datsun_240k_gt.glb
  scaleMultiplier: 1,
  offsetY: -0.02,
  offsetZ: 0,
  yawDeg: 180,
}

export class CarController {
  private readonly input: InputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    nitro: false,
  }

  private readonly chassisBody: CANNON.Body
  private readonly chassisMesh: import('@babylonjs/core').Mesh
  private readonly wheelMeshes: import('@babylonjs/core').Mesh[] = []
  private readonly vehicle: CANNON.RaycastVehicle
  private readonly nitroParticles: ParticleSystem
  private readonly waterSpray: ParticleSystem
  private readonly leftHeadlight: SpotLight
  private readonly rightHeadlight: SpotLight
  private readonly underglowLight: PointLight
  private readonly cockpitAnchor: TransformNode
  private readonly cockpitCamera: UniversalCamera
  private readonly interiorPilotLight: PointLight
  private readonly driverMannequinRoot: TransformNode
  private readonly driverBodyMat: PBRMaterial
  private readonly driverLeftHand: Mesh
  private readonly driverRightHand: Mesh
  private readonly driverHelmet: Mesh
  private readonly driverVisor: Mesh
  private readonly driverShades: Mesh
  private readonly onCollision?: () => void
  private readonly scene: Scene
  private visualRoot: TransformNode | null = null

  private nitro = 1
  private nitroCooldown = 0
  private collided = false

  constructor(
    scene: import('@babylonjs/core').Scene,
    world: CANNON.World,
    onCollision?: () => void,
  ) {
    this.scene = scene
    this.onCollision = onCollision
    this.chassisBody = new CANNON.Body({
      mass: 1500,
      shape: new CANNON.Box(new CANNON.Vec3(1.1, 0.5, 2)),
      position: new CANNON.Vec3(0, 1, 0),
      angularDamping: 0.45,
    })
    world.addBody(this.chassisBody)

    this.vehicle = new CANNON.RaycastVehicle({
      chassisBody: this.chassisBody,
      indexRightAxis: 0,
      indexUpAxis: 1,
      indexForwardAxis: 2,
    })

    const wheelOptions: CANNON.WheelInfoOptions = {
      radius: 0.43,
      directionLocal: new CANNON.Vec3(0, -1, 0),
      suspensionStiffness: 64,
      suspensionRestLength: 0.2,
      frictionSlip: 4.8,
      dampingRelaxation: 2.3,
      dampingCompression: 4.4,
      maxSuspensionForce: 90000,
      rollInfluence: 0.05,
      axleLocal: new CANNON.Vec3(-1, 0, 0),
      chassisConnectionPointLocal: new CANNON.Vec3(0, 0, 0),
      maxSuspensionTravel: 0.3,
      customSlidingRotationalSpeed: -30,
      useCustomSlidingRotationalSpeed: true,
    }

    const wheelPositions = [
      new CANNON.Vec3(-0.95, 0, 1.45),
      new CANNON.Vec3(0.95, 0, 1.45),
      new CANNON.Vec3(-0.95, 0, -1.45),
      new CANNON.Vec3(0.95, 0, -1.45),
    ]

    wheelPositions.forEach((position) => {
      this.vehicle.addWheel({
        ...wheelOptions,
        chassisConnectionPointLocal: position,
      })
    })
    this.vehicle.addToWorld(world)

    this.chassisMesh = MeshBuilder.CreateBox(
      'playerCar',
      { width: 2.2, height: 1.1, depth: 4.2 },
      scene,
    )
    const paint = new PBRMaterial('playerCarPaint', scene)
    paint.albedoColor.set(0.07, 0.08, 0.1)
    paint.emissiveColor.set(0.08, 0.2, 0.3)
    paint.metallic = 0.78
    paint.roughness = 0.12
    paint.clearCoat.isEnabled = true
    paint.clearCoat.intensity = 0.72
    this.chassisMesh.material = paint
    this.chassisMesh.isVisible = false

    for (let i = 0; i < this.vehicle.wheelInfos.length; i += 1) {
      const wheel = MeshBuilder.CreateCylinder(
        `wheel${i}`,
        { diameter: 0.84, height: 0.35, tessellation: 20 },
        scene,
      )
      wheel.rotation.z = Math.PI / 2
      wheel.isVisible = false
      this.wheelMeshes.push(wheel)
    }

    this.nitroParticles = new ParticleSystem('nitroExhaust', 700, scene)
    this.nitroParticles.particleTexture = this.createParticleTexture('nitroFlareTex', new Color3(0.3, 0.9, 1))
    this.nitroParticles.minLifeTime = 0.12
    this.nitroParticles.maxLifeTime = 0.2
    this.nitroParticles.minSize = 0.12
    this.nitroParticles.maxSize = 0.32
    this.nitroParticles.color1 = new Color4(0.4, 0.9, 1, 1)
    this.nitroParticles.color2 = new Color4(0, 0.7, 1, 0.7)
    this.nitroParticles.emitter = this.chassisMesh
    this.nitroParticles.emitRate = 0
    this.nitroParticles.direction1 = new Vector3(0, 0.1, -1)
    this.nitroParticles.direction2 = new Vector3(0, -0.1, -1.2)
    this.nitroParticles.start()

    this.waterSpray = new ParticleSystem('wheelSpray', 900, scene)
    this.waterSpray.particleTexture = this.createParticleTexture('waterSprayTex', new Color3(0.86, 0.92, 1))
    this.waterSpray.emitter = this.chassisMesh
    this.waterSpray.minEmitBox = new Vector3(-0.8, -0.45, -1.8)
    this.waterSpray.maxEmitBox = new Vector3(0.8, -0.45, -1.2)
    this.waterSpray.minLifeTime = 0.08
    this.waterSpray.maxLifeTime = 0.25
    this.waterSpray.minSize = 0.04
    this.waterSpray.maxSize = 0.14
    this.waterSpray.emitRate = 0
    this.waterSpray.color1 = new Color4(0.85, 0.92, 1, 0.45)
    this.waterSpray.color2 = new Color4(0.75, 0.88, 1, 0.25)
    this.waterSpray.direction1 = new Vector3(-0.1, 0.05, -0.7)
    this.waterSpray.direction2 = new Vector3(0.1, 0.12, -1)
    this.waterSpray.gravity = new Vector3(0, -0.9, 0)
    this.waterSpray.start()

    this.leftHeadlight = new SpotLight(
      'playerHeadlightLeft',
      new Vector3(-0.45, 0.2, 2),
      new Vector3(0, -0.2, 1),
      Math.PI / 4,
      3,
      scene,
    )
    this.leftHeadlight.diffuse = new Color3(0.95, 0.98, 1)
    this.leftHeadlight.intensity = 120
    this.leftHeadlight.parent = this.chassisMesh

    this.rightHeadlight = new SpotLight(
      'playerHeadlightRight',
      new Vector3(0.45, 0.2, 2),
      new Vector3(0, -0.2, 1),
      Math.PI / 4,
      3,
      scene,
    )
    this.rightHeadlight.diffuse = new Color3(0.95, 0.98, 1)
    this.rightHeadlight.intensity = 120
    this.rightHeadlight.parent = this.chassisMesh

    this.underglowLight = new PointLight(
      'playerUnderglow',
      new Vector3(0, -0.35, 0),
      scene,
    )
    this.underglowLight.diffuse = new Color3(0, 0.9, 1)
    this.underglowLight.intensity = 2.0
    this.underglowLight.parent = this.chassisMesh

    this.cockpitAnchor = new TransformNode('cockpitAnchor', this.scene)
    this.cockpitAnchor.parent = this.chassisMesh
    this.cockpitAnchor.position.set(0, 0.5, 0.42)
    this.cockpitCamera = new UniversalCamera('cockpitCamera', Vector3.Zero(), this.scene)
    this.cockpitCamera.parent = this.cockpitAnchor
    this.cockpitCamera.fov = 1.03
    this.cockpitCamera.minZ = 0.05

    this.driverMannequinRoot = new TransformNode('driverMannequinRoot', this.scene)
    this.driverMannequinRoot.parent = this.chassisMesh
    this.driverMannequinRoot.position.set(-0.22, 0.26, 0.16)
    const torso = MeshBuilder.CreateCapsule(
      'driverTorso',
      { radius: 0.16, height: 0.54, tessellation: 8 },
      this.scene,
    )
    torso.parent = this.driverMannequinRoot
    torso.rotation.z = Math.PI * 0.04
    const head = MeshBuilder.CreateSphere('driverHead', { diameter: 0.2 }, this.scene)
    head.parent = this.driverMannequinRoot
    head.position.set(0, 0.34, 0.02)
    this.driverBodyMat = new PBRMaterial('driverMannequinMat', this.scene)
    this.driverBodyMat.albedoColor = new Color3(0.16, 0.18, 0.22)
    this.driverBodyMat.emissiveColor = new Color3(0.02, 0.05, 0.08)
    this.driverBodyMat.metallic = 0.25
    this.driverBodyMat.roughness = 0.7
    torso.material = this.driverBodyMat
    head.material = this.driverBodyMat

    this.driverLeftHand = MeshBuilder.CreateSphere('driverLeftHand', { diameter: 0.1 }, this.scene)
    this.driverLeftHand.parent = this.driverMannequinRoot
    this.driverLeftHand.position.set(-0.16, 0.07, 0.38)
    this.driverLeftHand.material = this.driverBodyMat
    this.driverRightHand = MeshBuilder.CreateSphere('driverRightHand', { diameter: 0.1 }, this.scene)
    this.driverRightHand.parent = this.driverMannequinRoot
    this.driverRightHand.position.set(0.12, 0.07, 0.38)
    this.driverRightHand.material = this.driverBodyMat

    this.driverHelmet = MeshBuilder.CreateSphere('driverHelmet', { diameter: 0.26 }, this.scene)
    this.driverHelmet.parent = head
    this.driverHelmet.position.set(0, 0.02, 0)
    this.driverHelmet.material = this.driverBodyMat
    this.driverVisor = MeshBuilder.CreateBox('driverVisor', { width: 0.2, height: 0.08, depth: 0.02 }, this.scene)
    this.driverVisor.parent = head
    this.driverVisor.position.set(0, 0.03, 0.1)
    this.driverShades = MeshBuilder.CreateBox('driverShades', { width: 0.19, height: 0.045, depth: 0.02 }, this.scene)
    this.driverShades.parent = head
    this.driverShades.position.set(0, 0.01, 0.1)
    const visorMat = new PBRMaterial('driverVisorMat', this.scene)
    visorMat.albedoColor = new Color3(0.1, 0.16, 0.2)
    visorMat.alpha = 0.4
    visorMat.roughness = 0.08
    visorMat.metallic = 0
    this.driverVisor.material = visorMat
    const shadesMat = new PBRMaterial('driverShadesMat', this.scene)
    shadesMat.albedoColor = new Color3(0.04, 0.04, 0.05)
    shadesMat.roughness = 0.2
    shadesMat.metallic = 0.3
    this.driverShades.material = shadesMat
    this.applyAvatarStyle({
      gender: 'nonbinary',
      outfitColor: new Color3(0.16, 0.18, 0.22),
      helmet: 'street',
      glasses: 'visor',
    })

    this.interiorPilotLight = new PointLight(
      'interiorPilotLight',
      new Vector3(0, 0.58, 0.2),
      this.scene,
    )
    this.interiorPilotLight.parent = this.chassisMesh
    this.interiorPilotLight.diffuse = new Color3(0.12, 0.78, 1)
    this.interiorPilotLight.intensity = 0.65
    this.interiorPilotLight.range = 3.2

    void this.loadSportsCarVisual()

    this.registerInput()
    this.chassisBody.addEventListener('collide', this.handleCollision)
  }

  update(
    dt: number,
    heatLevel = 0,
    handlingPenalty = 0,
    enginePenalty = 0,
    damageMods: DamageDriveModifiers = {},
  ): CarTelemetry {
    const steeringRange = Math.max(0.2, 0.38 - handlingPenalty * 0.22)
    const steeringNoise = (Math.random() - 0.5) * handlingPenalty * 0.12
    const suspensionPull = damageMods.suspensionPull ?? 0
    const steering = (this.input.left ? steeringRange : this.input.right ? -steeringRange : 0) + steeringNoise + suspensionPull
    this.vehicle.setSteeringValue(steering, 0)
    this.vehicle.setSteeringValue(steering, 1)

    const forward = this.input.forward ? 1 : 0
    const reverse = this.input.backward ? 1 : 0
    const accelerating = forward > 0 || reverse > 0

    const nitroActive = this.input.nitro && this.nitro > 0.01 && this.nitroCooldown <= 0
    const nitroMultiplier = nitroActive ? 1.8 : 1
    const fatiguePowerPenalty = 1 - Math.min(0.3, handlingPenalty * 0.55)
    const damagePowerPenalty = 1 - Math.min(0.45, enginePenalty)
    const baseForce = 3000 * fatiguePowerPenalty * damagePowerPenalty
    let engineForce = (forward - reverse) * -baseForce * nitroMultiplier
    if (accelerating && Math.random() < (damageMods.engineCoughChance ?? 0) * dt * 40) {
      engineForce *= 0.35
    }
    const hardBraking = this.input.backward && this.chassisBody.velocity.length() * 3.6 > 12
    const brakeFadePenalty = damageMods.brakeFadePenalty ?? 0
    const brakeForceBase = hardBraking ? 220 : accelerating ? 0 : 60
    const brakeForce = brakeForceBase * Math.max(0.35, 1 - brakeFadePenalty)

    this.vehicle.applyEngineForce(engineForce, 2)
    this.vehicle.applyEngineForce(engineForce, 3)
    this.vehicle.setBrake(brakeForce, 0)
    this.vehicle.setBrake(brakeForce, 1)
    this.vehicle.setBrake(brakeForce, 2)
    this.vehicle.setBrake(brakeForce, 3)

    const speedKmh = this.chassisBody.velocity.length() * 3.6
    const drifting = Math.abs(steering) > 0.25 && speedKmh > 70
    const targetRearSlip = drifting ? 1.8 : 4.8
    const gripRecoveryPenalty = damageMods.gripRecoveryPenalty ?? 0
    const gripLerp = Math.max(1.2, 6 - gripRecoveryPenalty * 4.5)
    ;[2, 3].forEach((idx) => {
      const wheelInfo = this.vehicle.wheelInfos[idx]
      wheelInfo.frictionSlip += (targetRearSlip - wheelInfo.frictionSlip) * Math.min(1, dt * gripLerp)
    })

    const maxSpeedFactor = damageMods.maxSpeedFactor ?? 1
    const maxAllowedSpeed = 260 * maxSpeedFactor
    if (speedKmh > maxAllowedSpeed) {
      this.chassisBody.velocity.scale(0.985, this.chassisBody.velocity)
    }

    if (nitroActive) {
      this.nitro = Math.max(0, this.nitro - dt * 0.22)
      this.nitroParticles.emitRate = 500
      this.waterSpray.emitRate = speedKmh > 95 ? 420 : 180
      this.nitroCooldown = 0.2
    } else {
      this.nitro = Math.min(1, this.nitro + dt * 0.08)
      this.nitroParticles.emitRate = 0
      this.waterSpray.emitRate = speedKmh > 85 ? 250 : 0
      this.nitroCooldown = Math.max(0, this.nitroCooldown - dt)
    }

    this.syncVisuals()
    this.updateDriverAnimation(dt, steering, heatLevel)

    const collided = this.collided
    this.collided = false
    return {
      speedKmh,
      nitro: this.nitro,
      accelerating,
      drifting,
      nitroActive,
      collided,
      hardBraking,
    }
  }

  getPosition(): Vector3 {
    return this.chassisMesh.position.clone()
  }

  getDirection(): Vector3 {
    return this.chassisMesh.forward.normalize()
  }

  getVelocity(): Vector3 {
    return new Vector3(
      this.chassisBody.velocity.x,
      this.chassisBody.velocity.y,
      this.chassisBody.velocity.z,
    )
  }

  getMesh(): Mesh {
    return this.chassisMesh
  }

  getCockpitCamera(): UniversalCamera {
    return this.cockpitCamera
  }

  applyAvatarStyle(style: AvatarStyle): void {
    this.driverBodyMat.albedoColor = style.outfitColor
    this.driverHelmet.setEnabled(style.helmet !== 'none')
    this.driverVisor.setEnabled(style.glasses === 'visor')
    this.driverShades.setEnabled(style.glasses === 'shades')
    if (style.gender === 'female') {
      this.driverMannequinRoot.scaling.set(0.96, 0.94, 0.96)
    } else if (style.gender === 'male') {
      this.driverMannequinRoot.scaling.set(1.03, 1.02, 1.03)
    } else {
      this.driverMannequinRoot.scaling.set(1, 1, 1)
    }
  }

  getRearWheelPositions(): [Vector3, Vector3] {
    return [
      this.wheelMeshes[2]?.position.clone() ?? this.chassisMesh.position.clone(),
      this.wheelMeshes[3]?.position.clone() ?? this.chassisMesh.position.clone(),
    ]
  }

  applyImpact(collisionNormal: Vector3, impactForce: number): void {
    const speedLossFactor = Math.max(0.35, 1 - impactForce * 0.45)
    this.chassisBody.velocity.scale(speedLossFactor, this.chassisBody.velocity)
    const pushBack = new CANNON.Vec3(
      collisionNormal.x * -impactForce * 2.8,
      0,
      collisionNormal.z * -impactForce * 2.8,
    )
    this.chassisBody.velocity.vadd(pushBack, this.chassisBody.velocity)
  }

  setReflectionTexture(texture: BaseTexture): void {
    if (this.chassisMesh.material instanceof PBRMaterial) {
      this.chassisMesh.material.reflectionTexture = texture
    }
    this.applyCarPaintToVisual(texture)
  }

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown)
    window.removeEventListener('keyup', this.handleKeyUp)
    this.chassisBody.removeEventListener('collide', this.handleCollision)
    this.nitroParticles.dispose()
    this.waterSpray.dispose()
    this.leftHeadlight.dispose()
    this.rightHeadlight.dispose()
    this.underglowLight.dispose()
    this.interiorPilotLight.dispose()
    this.chassisMesh.dispose()
    this.cockpitCamera.dispose()
    this.cockpitAnchor.dispose()
    this.driverMannequinRoot.dispose()
    this.visualRoot?.dispose()
    this.wheelMeshes.forEach((wheel) => wheel.dispose())
  }

  private syncVisuals(): void {
    this.chassisMesh.position.set(
      this.chassisBody.position.x,
      this.chassisBody.position.y,
      this.chassisBody.position.z,
    )
    this.chassisMesh.rotationQuaternion = new Quaternion(
      this.chassisBody.quaternion.x,
      this.chassisBody.quaternion.y,
      this.chassisBody.quaternion.z,
      this.chassisBody.quaternion.w,
    )

    for (let i = 0; i < this.vehicle.wheelInfos.length; i += 1) {
      this.vehicle.updateWheelTransform(i)
      const t = this.vehicle.wheelInfos[i].worldTransform
      this.wheelMeshes[i].position.set(t.position.x, t.position.y, t.position.z)
      this.wheelMeshes[i].rotationQuaternion = new Quaternion(
        t.quaternion.x,
        t.quaternion.y,
        t.quaternion.z,
        t.quaternion.w,
      )
    }
  }

  private updateDriverAnimation(dt: number, steering: number, heatLevel: number): void {
    const handSteer = steering * 0.18
    this.driverLeftHand.position.x += ((-0.16 + handSteer) - this.driverLeftHand.position.x) * Math.min(1, dt * 8)
    this.driverRightHand.position.x += ((0.12 + handSteer) - this.driverRightHand.position.x) * Math.min(1, dt * 8)
    const lookBias = heatLevel > 3 ? 0.1 : 0
    this.driverMannequinRoot.rotation.y += (lookBias - this.driverMannequinRoot.rotation.y) * Math.min(1, dt * 3.2)
  }

  private registerInput(): void {
    window.addEventListener('keydown', this.handleKeyDown)
    window.addEventListener('keyup', this.handleKeyUp)
  }

  private handleKeyDown = (event: KeyboardEvent): void => {
    const key = event.key.toLowerCase()
    if (key === 'w' || key === 'arrowup') this.input.forward = true
    if (key === 's' || key === 'arrowdown') this.input.backward = true
    if (key === 'a' || key === 'arrowleft') this.input.left = true
    if (key === 'd' || key === 'arrowright') this.input.right = true
    if (key === 'shift') this.input.nitro = true
  }

  private handleKeyUp = (event: KeyboardEvent): void => {
    const key = event.key.toLowerCase()
    if (key === 'w' || key === 'arrowup') this.input.forward = false
    if (key === 's' || key === 'arrowdown') this.input.backward = false
    if (key === 'a' || key === 'arrowleft') this.input.left = false
    if (key === 'd' || key === 'arrowright') this.input.right = false
    if (key === 'shift') this.input.nitro = false
  }

  private handleCollision = (): void => {
    this.collided = true
    this.onCollision?.()
  }

  private async loadSportsCarVisual(): Promise<void> {
    try {
      // Place the downloaded Sketchfab model at:
      // public/assets/models/datsun_240k_gt.glb
      const result = await SceneLoader.ImportMeshAsync(
        '',
        '/assets/models/',
        'datsun_240k_gt.glb',
        this.scene,
      )
      const root = new TransformNode('playerVisualRoot', this.scene)
      result.meshes.forEach((mesh) => {
        if (mesh instanceof AbstractMesh && mesh.name !== '__root__') {
          mesh.parent = root
        }
      })
      this.autoFitVisualToChassis(root)
      root.rotation.y = (DATSUN_VISUAL_TUNING.yawDeg * Math.PI) / 180
      root.parent = this.chassisMesh
      this.visualRoot = root
      this.applyGlassToVisual()
      this.applyCarPaintToVisual()
      return
    } catch {
      // Fallback stays available while GLB is not yet present.
    }

    this.chassisMesh.isVisible = true
    const root = new TransformNode('playerVisualRoot', this.scene)
    root.parent = this.chassisMesh
    root.position.set(0, -0.15, 0)

    const hood = MeshBuilder.CreateBox('playerHood', { width: 1.8, height: 0.45, depth: 2.2 }, this.scene)
    hood.parent = root
    hood.position.set(0, 0.35, 0.7)
    const cabin = MeshBuilder.CreateBox('playerCabin', { width: 1.55, height: 0.6, depth: 1.5 }, this.scene)
    cabin.parent = root
    cabin.position.set(0, 0.65, -0.2)
    const windshield = MeshBuilder.CreatePlane(
      'playerWindshield',
      { width: 1.28, height: 0.58 },
      this.scene,
    )
    windshield.parent = root
    windshield.position.set(0, 0.58, 0.52)
    windshield.rotation.x = Math.PI * 0.19
    const glassMat = new PBRMaterial('playerWindshieldMat', this.scene)
    glassMat.albedoColor = new Color3(0.14, 0.22, 0.28)
    glassMat.alpha = 0.34
    glassMat.metallic = 0
    glassMat.roughness = 0.08
    glassMat.backFaceCulling = false
    windshield.material = glassMat
    this.visualRoot = root
    this.applyCarPaintToVisual()
  }

  private applyGlassToVisual(): void {
    if (!this.visualRoot) return
    this.visualRoot.getChildMeshes(false).forEach((mesh) => {
      const meshName = mesh.name.toLowerCase()
      if (
        meshName.includes('glass') ||
        meshName.includes('window') ||
        meshName.includes('windshield') ||
        meshName.includes('windscreen')
      ) {
        const glassMat = new PBRMaterial(`glassMat_${mesh.name}`, this.scene)
        glassMat.albedoColor = new Color3(0.13, 0.2, 0.26)
        glassMat.alpha = 0.33
        glassMat.metallic = 0
        glassMat.roughness = 0.09
        glassMat.backFaceCulling = false
        mesh.material = glassMat
      }
    })
  }

  private applyCarPaintToVisual(reflectionTexture?: BaseTexture): void {
    if (!this.visualRoot) return
    this.visualRoot.getChildMeshes(false).forEach((mesh) => {
      const paint = new PBRMaterial(`playerVisualPaint_${mesh.name}`, this.scene)
      paint.albedoColor.set(0.07, 0.08, 0.1)
      paint.emissiveColor.set(0.08, 0.18, 0.24)
      paint.metallic = 0.85
      paint.roughness = 0.1
      paint.clearCoat.isEnabled = true
      paint.clearCoat.intensity = 0.82
      paint.clearCoat.roughness = 0.03
      if (reflectionTexture) {
        paint.reflectionTexture = reflectionTexture
      }
      mesh.material = paint
    })
  }

  private autoFitVisualToChassis(root: TransformNode): void {
    const childMeshes = root.getChildMeshes(false)
    if (childMeshes.length === 0) {
      return
    }

    let minX = Number.POSITIVE_INFINITY
    let minY = Number.POSITIVE_INFINITY
    let minZ = Number.POSITIVE_INFINITY
    let maxX = Number.NEGATIVE_INFINITY
    let maxY = Number.NEGATIVE_INFINITY
    let maxZ = Number.NEGATIVE_INFINITY

    childMeshes.forEach((mesh) => {
      const info = mesh.getBoundingInfo()
      const min = info.boundingBox.minimumWorld
      const max = info.boundingBox.maximumWorld
      minX = Math.min(minX, min.x)
      minY = Math.min(minY, min.y)
      minZ = Math.min(minZ, min.z)
      maxX = Math.max(maxX, max.x)
      maxY = Math.max(maxY, max.y)
      maxZ = Math.max(maxZ, max.z)
    })

    const modelWidth = Math.max(0.001, maxX - minX)
    const modelHeight = Math.max(0.001, maxY - minY)
    const modelDepth = Math.max(0.001, maxZ - minZ)

    const targetWidth = 2.2
    const targetHeight = 1.1
    const targetDepth = 4.2
    const uniformScale =
      Math.min(targetWidth / modelWidth, targetHeight / modelHeight, targetDepth / modelDepth) *
      DATSUN_VISUAL_TUNING.scaleMultiplier

    root.scaling.set(uniformScale, uniformScale, uniformScale)

    const centerX = (minX + maxX) * 0.5
    const centerZ = (minZ + maxZ) * 0.5
    const scaledMinY = minY * uniformScale
    root.position.set(
      -centerX * uniformScale,
      -scaledMinY - targetHeight * 0.5 + DATSUN_VISUAL_TUNING.offsetY,
      -centerZ * uniformScale + DATSUN_VISUAL_TUNING.offsetZ,
    )
  }

  private createParticleTexture(name: string, tint: Color3): Texture {
    const size = 128
    const dt = new DynamicTexture(name, { width: size, height: size }, this.scene, false)
    const ctx = dt.getContext()
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2)
    gradient.addColorStop(0, `rgba(${Math.round(tint.r * 255)}, ${Math.round(tint.g * 255)}, ${Math.round(tint.b * 255)}, 1)`)
    gradient.addColorStop(0.55, `rgba(${Math.round(tint.r * 255)}, ${Math.round(tint.g * 255)}, ${Math.round(tint.b * 255)}, 0.55)`)
    gradient.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.clearRect(0, 0, size, size)
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, size, size)
    dt.update()
    return dt
  }
}
