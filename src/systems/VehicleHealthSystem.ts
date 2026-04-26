import { Color4, DynamicTexture, ParticleSystem, Scene, Vector3 } from '@babylonjs/core'
import type { Mesh } from '@babylonjs/core/Meshes/mesh'
import type { PhoneSystem } from './PhoneSystem'

const STORAGE_KEY = 'nitro-pulse.vehicle-health.v1'

type PersistedHealth = {
  power: number
  steering: number
  grip: number
  armorLevel: number
}

export type VehicleDamageProfile = {
  power: number
  steering: number
  grip: number
}

export class VehicleHealthSystem {
  private health: VehicleDamageProfile = {
    power: 1,
    steering: 1,
    grip: 1,
  }
  private armorLevel = 0
  private readonly smoke: ParticleSystem
  private destroyed = false
  private destroyEventPending = false
  private readonly phone: PhoneSystem

  constructor(
    scene: Scene,
    carMesh: Mesh,
    phone: PhoneSystem,
  ) {
    this.phone = phone
    const state = this.loadHealth()
    this.health = {
      power: state.power,
      steering: state.steering,
      grip: state.grip,
    }
    this.armorLevel = state.armorLevel
    this.smoke = new ParticleSystem('vehicleDamageSmoke', 500, scene)
    this.smoke.particleTexture = this.createSmokeTexture(scene)
    this.smoke.emitter = carMesh
    this.smoke.minEmitBox = new Vector3(-0.3, 0.5, -2.1)
    this.smoke.maxEmitBox = new Vector3(0.3, 0.7, -1.8)
    this.smoke.color1 = new Color4(0.05, 0.05, 0.05, 0.9)
    this.smoke.color2 = new Color4(0.1, 0.1, 0.1, 0.55)
    this.smoke.minLifeTime = 0.25
    this.smoke.maxLifeTime = 0.9
    this.smoke.minSize = 0.1
    this.smoke.maxSize = 0.35
    this.smoke.direction1 = new Vector3(0, 0.3, -0.7)
    this.smoke.direction2 = new Vector3(0, 0.75, -1.2)
    this.smoke.gravity = new Vector3(0, 0.12, 0)
    this.smoke.emitRate = 0
    this.smoke.start()
  }

  dispose(): void {
    this.smoke.dispose()
  }

  update(dt: number, canRepair: boolean, inSafeZone: boolean): void {
    if (inSafeZone && canRepair && this.getOverallHealth() < 1) {
      this.health.power = Math.min(1, this.health.power + dt * 0.15)
      this.health.steering = Math.min(1, this.health.steering + dt * 0.13)
      this.health.grip = Math.min(1, this.health.grip + dt * 0.14)
      this.saveHealth()
    }
    const damageRatio = 1 - this.getOverallHealth()
    this.smoke.emitRate = damageRatio > 0.35 ? 140 + damageRatio * 420 : 0
  }

  applyDamage(amount: number): void {
    const armorReduction = 1 - Math.min(0.5, this.armorLevel * 0.1)
    const effectiveDamage = amount * armorReduction
    this.health.power = Math.max(0, this.health.power - effectiveDamage * (0.45 + Math.random() * 0.2))
    this.health.steering = Math.max(0, this.health.steering - effectiveDamage * (0.35 + Math.random() * 0.2))
    this.health.grip = Math.max(0, this.health.grip - effectiveDamage * (0.3 + Math.random() * 0.25))
    this.saveHealth()
    if (this.health.power < 0.35) {
      this.phone.push({
        title: 'Vehicle Critical',
        body: 'Engine misfiring. Reach a safe zone for repairs.',
        channel: 'encrypted',
      })
    }
    if (this.getOverallHealth() <= 0.01 && !this.destroyed) {
      this.destroyed = true
      this.destroyEventPending = true
      this.phone.push({
        title: 'Vehicle Destroyed',
        body: 'Mission failed. Police incident report filed.',
        channel: 'civil',
      })
    }
  }

  applyTargetedDamage(part: 'power' | 'steering' | 'grip', amount: number): void {
    const armorReduction = 1 - Math.min(0.5, this.armorLevel * 0.1)
    const effective = amount * armorReduction
    this.health[part] = Math.max(0, this.health[part] - effective)
    this.saveHealth()
  }

  consumeDestroyedEvent(): boolean {
    if (!this.destroyEventPending) return false
    this.destroyEventPending = false
    return true
  }

  getHealth(): number {
    return this.getOverallHealth()
  }

  getModularHealth(): VehicleDamageProfile {
    return { ...this.health }
  }

  getHandlingPenalty(): number {
    return (1 - this.health.steering) * 0.42
  }

  getEnginePenalty(): number {
    return (1 - this.health.power) * 0.48
  }

  getGripPenalty(): number {
    return (1 - this.health.grip) * 0.5
  }

  getSuspensionPull(): number {
    return (1 - this.health.steering) * 0.08
  }

  getEngineCoughProbability(): number {
    return Math.max(0, (1 - this.health.power) * 0.22)
  }

  getMaxSpeedFactor(): number {
    return 1 - (1 - this.health.power) * 0.35
  }

  upgradeArmor(levels: number): void {
    this.armorLevel = Math.min(5, this.armorLevel + levels)
    this.saveHealth()
  }

  getArmorLevel(): number {
    return this.armorLevel
  }

  applyQuickRepair(): void {
    this.health.power = Math.min(1, this.health.power + 0.22)
    this.health.steering = Math.min(1, this.health.steering + 0.18)
    this.health.grip = Math.min(1, this.health.grip + 0.2)
    this.saveHealth()
  }

  resetAfterDestruction(): void {
    this.destroyed = false
    this.health = {
      power: 0.46,
      steering: 0.42,
      grip: 0.44,
    }
    this.saveHealth()
  }

  private saveHealth(): void {
    try {
      const payload: PersistedHealth = {
        power: this.health.power,
        steering: this.health.steering,
        grip: this.health.grip,
        armorLevel: this.armorLevel,
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
    } catch {
      // ignore persistence errors
    }
  }

  private loadHealth(): PersistedHealth {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (!raw) {
        return { power: 1, steering: 1, grip: 1, armorLevel: 0 }
      }
      const parsed = JSON.parse(raw) as PersistedHealth
      return {
        power: typeof parsed.power === 'number' ? Math.max(0, Math.min(1, parsed.power)) : 1,
        steering: typeof parsed.steering === 'number' ? Math.max(0, Math.min(1, parsed.steering)) : 1,
        grip: typeof parsed.grip === 'number' ? Math.max(0, Math.min(1, parsed.grip)) : 1,
        armorLevel: typeof parsed.armorLevel === 'number' ? Math.max(0, Math.min(5, parsed.armorLevel)) : 0,
      }
    } catch {
      return { power: 1, steering: 1, grip: 1, armorLevel: 0 }
    }
  }

  private getOverallHealth(): number {
    return (this.health.power + this.health.steering + this.health.grip) / 3
  }

  private createSmokeTexture(scene: Scene) {
    const size = 128
    const dt = new DynamicTexture('blackSmokeTex', { width: size, height: size }, scene, false)
    const ctx = dt.getContext()
    const g = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2)
    g.addColorStop(0, 'rgba(40,40,40,1)')
    g.addColorStop(0.6, 'rgba(20,20,20,0.7)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.clearRect(0, 0, size, size)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
    dt.update()
    return dt
  }
}
