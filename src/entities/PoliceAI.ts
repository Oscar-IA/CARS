import {
  Color3,
  Quaternion,
  Mesh,
  MeshBuilder,
  PointLight,
  SpotLight,
  StandardMaterial,
  Vector3,
} from '@babylonjs/core'

type PoliceTarget = {
  position: Vector3
  velocity: Vector3
  speedKmh: number
}

type PoliceState = 'FOLLOW' | 'RAM'

type PatrolUnit = {
  mesh: Mesh
  redLight: PointLight
  blueLight: PointLight
  redSpot: SpotLight
  blueSpot: SpotLight
  state: PoliceState
}

export class PoliceAI {
  private readonly units: PatrolUnit[] = []
  private active = false
  private sirenTime = 0
  private activeCount = 0

  constructor(scene: import('@babylonjs/core').Scene) {
    for (let i = 0; i < 3; i += 1) {
      const mesh = MeshBuilder.CreateBox(`policeCar_${i}`, { width: 2.1, height: 1.2, depth: 4.2 }, scene)
      mesh.setEnabled(false)
      const material = new StandardMaterial(`policeMat_${i}`, scene)
      material.diffuseColor = new Color3(0.05, 0.05, 0.08)
      material.emissiveColor = new Color3(0.06, 0.06, 0.1)
      mesh.material = material

      const redLight = new PointLight(`policeRed_${i}`, new Vector3(0.6, 1.2, 0), scene)
      redLight.diffuse = new Color3(1, 0.1, 0.2)
      redLight.parent = mesh
      redLight.intensity = 0

      const blueLight = new PointLight(`policeBlue_${i}`, new Vector3(-0.6, 1.2, 0), scene)
      blueLight.diffuse = new Color3(0.1, 0.5, 1)
      blueLight.parent = mesh
      blueLight.intensity = 0

      const redSpot = new SpotLight(
        `policeRedSpot_${i}`,
        new Vector3(0.7, 0.8, 0.9),
        new Vector3(0, -1, 0.2),
        Math.PI / 3.8,
        4,
        scene,
      )
      redSpot.diffuse = new Color3(1, 0.12, 0.22)
      redSpot.parent = mesh
      redSpot.intensity = 0

      const blueSpot = new SpotLight(
        `policeBlueSpot_${i}`,
        new Vector3(-0.7, 0.8, 0.9),
        new Vector3(0, -1, 0.2),
        Math.PI / 3.8,
        4,
        scene,
      )
      blueSpot.diffuse = new Color3(0.18, 0.5, 1)
      blueSpot.parent = mesh
      blueSpot.intensity = 0

      this.units.push({
        mesh,
        redLight,
        blueLight,
        redSpot,
        blueSpot,
        state: 'FOLLOW',
      })
    }
  }

  setActive(active: boolean, spawnNear?: Vector3, heatLevel = 0): void {
    const requestedCount = active ? Math.min(3, Math.max(1, Math.ceil(heatLevel * 0.5))) : 0
    if (active && !this.active && spawnNear) {
      this.units.forEach((unit, idx) => {
        unit.mesh.position = spawnNear.add(new Vector3((idx - 1) * 3.8, 0, -16 - idx * 6))
        unit.mesh.position.y = 0.7
        unit.mesh.rotationQuaternion = Quaternion.Identity()
      })
    }
    this.active = active
    this.activeCount = requestedCount
    this.units.forEach((unit, idx) => unit.mesh.setEnabled(active && idx < requestedCount))
    if (!active) {
      this.units.forEach((unit) => {
        unit.redLight.intensity = 0
        unit.blueLight.intensity = 0
        unit.redSpot.intensity = 0
        unit.blueSpot.intensity = 0
      })
    }
  }

  update(dt: number, targets: PoliceTarget[]): void {
    if (!this.active || this.activeCount === 0 || targets.length === 0) {
      return
    }

    this.sirenTime += dt * 11

    const sortedTargets = [...targets].sort((a, b) => b.speedKmh - a.speedKmh)
    for (let i = 0; i < this.activeCount; i += 1) {
      const unit = this.units[i]
      const target = sortedTargets[i % sortedTargets.length]
      const toTarget = target.position.subtract(unit.mesh.position)
      const distance = toTarget.length()
      unit.state = distance < 5 ? 'RAM' : 'FOLLOW'

      const phase = this.sirenTime + i * 0.6
      unit.redLight.intensity = Math.max(0, Math.sin(phase)) * 35
      unit.blueLight.intensity = Math.max(0, Math.sin(phase + Math.PI)) * 35
      unit.redSpot.intensity = unit.redLight.intensity * 1.8
      unit.blueSpot.intensity = unit.blueLight.intensity * 1.8

      const leadFactor = unit.state === 'RAM' ? 0.18 : 0.45
      const pursueSpeed = unit.state === 'RAM' ? 34 : 24
      const interceptTarget = target.position.add(target.velocity.scale(leadFactor))
      const delta = interceptTarget.subtract(unit.mesh.position)
      delta.y = 0
      if (delta.lengthSquared() > 0.0001) {
        unit.mesh.position.addInPlace(delta.normalize().scale(pursueSpeed * dt))
        unit.mesh.position.y = 0.7
        unit.mesh.lookAt(unit.mesh.position.add(delta))
      }
    }
  }

  updateWithFlank(
    dt: number,
    targets: PoliceTarget[],
    flankPoint: Vector3 | null,
    highHeat: boolean,
  ): void {
    if (!this.active || this.activeCount === 0 || targets.length === 0) return
    this.sirenTime += dt * 11
    const sortedTargets = [...targets].sort((a, b) => b.speedKmh - a.speedKmh)
    for (let i = 0; i < this.activeCount; i += 1) {
      const unit = this.units[i]
      const target = sortedTargets[i % sortedTargets.length]
      const chasePos = highHeat && i === this.activeCount - 1 && flankPoint ? flankPoint : target.position
      const toTarget = chasePos.subtract(unit.mesh.position)
      const distance = toTarget.length()
      unit.state = distance < 5 ? 'RAM' : 'FOLLOW'
      const phase = this.sirenTime + i * 0.6
      unit.redLight.intensity = Math.max(0, Math.sin(phase)) * 35
      unit.blueLight.intensity = Math.max(0, Math.sin(phase + Math.PI)) * 35
      unit.redSpot.intensity = unit.redLight.intensity * 1.8
      unit.blueSpot.intensity = unit.blueLight.intensity * 1.8
      const leadFactor = unit.state === 'RAM' ? 0.18 : 0.45
      const pursueSpeed = unit.state === 'RAM' ? 34 : 24
      const interceptTarget = chasePos.add(target.velocity.scale(leadFactor))
      const delta = interceptTarget.subtract(unit.mesh.position)
      delta.y = 0
      if (delta.lengthSquared() > 0.0001) {
        unit.mesh.position.addInPlace(delta.normalize().scale(pursueSpeed * dt))
        unit.mesh.position.y = 0.7
        unit.mesh.lookAt(unit.mesh.position.add(delta))
      }
    }
  }

  getPosition(): Vector3 {
    return this.units[0]?.mesh.position.clone() ?? Vector3.Zero()
  }

  isActive(): boolean {
    return this.active
  }

  dispose(): void {
    this.units.forEach((unit) => {
      unit.mesh.dispose()
      unit.redLight.dispose()
      unit.blueLight.dispose()
      unit.redSpot.dispose()
      unit.blueSpot.dispose()
    })
  }
}
