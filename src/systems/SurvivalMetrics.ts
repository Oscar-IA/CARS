import { MeshBuilder, Scene, StandardMaterial, Vector3 } from '@babylonjs/core'
import type { PhoneSystem } from './PhoneSystem'

export type SafeZoneTelemetry = {
  id: string
  x: number
  y: number
  isNear: boolean
  isBlocked: boolean
  securityLevel: number
}

type SafeZone = {
  id: string
  label: string
  position: Vector3
  radius: number
}

export class SurvivalMetrics {
  private fatigue = 0
  private readonly safeZones: SafeZone[]
  private readonly phone: PhoneSystem
  private restCooldown = 0
  private protectorContracts = 0
  private announcedProtectors = false
  private announcedFatigue = false
  private announcedCritical = false
  private pendingRestEventZone: string | null = null
  private fuel = 1

  constructor(scene: Scene, phone: PhoneSystem) {
    this.phone = phone
    this.safeZones = [
      { id: 'garage-13', label: 'Garage 13', position: new Vector3(30, 0.1, -40), radius: 9 },
      { id: 'dock-hideout', label: 'Dock Hideout', position: new Vector3(-48, 0.1, 18), radius: 10 },
    ]
    this.safeZones.forEach((zone, idx) => {
      const marker = MeshBuilder.CreateCylinder(`safeZoneMarker_${idx}`, { diameter: zone.radius * 1.9, height: 0.1 }, scene)
      marker.position = zone.position.clone()
      const mat = new StandardMaterial(`safeZoneMarkerMat_${idx}`, scene)
      mat.diffuseColor.set(0.06, 0.14, 0.2)
      mat.emissiveColor.set(0, 0.35, 0.5)
      mat.alpha = 0.35
      marker.material = mat
      marker.isPickable = false
    })
  }

  update(
    dt: number,
    speedKmh: number,
    racing: boolean,
    playerPos: Vector3,
    policePos: Vector3 | null,
    securityByZone: Record<string, number>,
  ): { currentZoneId: string | null; canRest: boolean } {
    const speedPressure = Math.min(1, speedKmh / 180)
    const fatigueGain = racing ? 0.012 + speedPressure * 0.04 : 0.004
    this.fatigue = Math.min(1, this.fatigue + fatigueGain * dt)
    this.restCooldown = Math.max(0, this.restCooldown - dt)

    const near = this.getNearestSafeZone(playerPos)
    const blocked = near ? this.isZoneBlocked(near, policePos) : false
    const canRest = Boolean(near && !blocked)
    if (near && !blocked && this.restCooldown <= 0 && this.fatigue > 0.3 && speedKmh < 8) {
      this.restAtSafeZone(near)
    }

    if (this.fatigue > 0.62 && !this.announcedFatigue) {
      this.announcedFatigue = true
      this.phone.push({
        title: 'Fatigue Warning',
        body: 'Your focus is dropping. Reach a safe zone to recover.',
        channel: 'civil',
      })
    }
    if (this.fatigue < 0.45) {
      this.announcedFatigue = false
    }
    if (this.fatigue > 0.82 && !this.announcedCritical) {
      this.announcedCritical = true
      this.phone.push({
        title: 'Critical Fatigue',
        body: 'Handling and stability are compromised.',
        channel: 'encrypted',
      })
    }
    if (this.fatigue < 0.75) {
      this.announcedCritical = false
    }

    if (this.fatigue > 0.35 && this.protectorContracts === 0 && !this.announcedProtectors) {
      this.announcedProtectors = true
      this.protectorContracts = 1
      this.phone.push({
        title: 'Safe Zone Protector',
        body: 'An ally squad is now guarding your safehouses while away.',
        channel: 'encrypted',
      })
    }
    if (near && blocked && this.restCooldown <= 0.2) {
      this.phone.push({
        title: 'Safe Zone Compromised',
        body: 'Police are too close. You cannot rest here yet.',
        channel: 'civil',
      })
      this.restCooldown = 3
    }

    if (near) {
      const security = securityByZone[near.id] ?? 0
      if (security > 0 && this.restCooldown <= 0.15) {
        this.phone.push({
          title: 'Safe Zone Security',
          body: `${near.label} security level ${security}/5 active.`,
          channel: 'encrypted',
        })
        this.restCooldown = 3
      }
    }
    return { currentZoneId: near?.id ?? null, canRest }
  }

  getFatigue(): number {
    return this.fatigue
  }

  getHandlingPenalty(): number {
    return this.fatigue * 0.35
  }

  getCameraJitterMultiplier(): number {
    return 1 + this.fatigue * 0.9
  }

  consumeFuel(dt: number, speedKmh: number, nitroActive: boolean, accelerating: boolean): void {
    const speedFactor = Math.min(1, speedKmh / 220)
    const burn = (0.003 + speedFactor * 0.009 + (accelerating ? 0.004 : 0) + (nitroActive ? 0.02 : 0)) * dt
    this.fuel = Math.max(0, this.fuel - burn)
  }

  getFuel(): number {
    return this.fuel
  }

  refuelLegal(): void {
    this.fuel = 1
  }

  applyFuelCannister(): void {
    this.fuel = Math.min(1, this.fuel + 0.38)
  }

  isOutOfFuel(): boolean {
    return this.fuel <= 0.001
  }

  getSafeZoneTelemetry(
    playerPos: Vector3,
    policePos: Vector3 | null,
    securityByZone: Record<string, number>,
  ): SafeZoneTelemetry[] {
    return this.safeZones.map((zone) => ({
      id: zone.id,
      x: zone.position.x,
      y: zone.position.z,
      isNear: Vector3.Distance(zone.position, playerPos) < zone.radius,
      isBlocked: this.isZoneBlocked(zone, policePos),
      securityLevel: securityByZone[zone.id] ?? 0,
    }))
  }

  getProtectorContracts(): number {
    return this.protectorContracts
  }

  getSafeZoneRefs(): { id: string; position: Vector3; radius: number }[] {
    return this.safeZones.map((zone) => ({ id: zone.id, position: zone.position.clone(), radius: zone.radius }))
  }

  private getNearestSafeZone(playerPos: Vector3): SafeZone | null {
    let best: SafeZone | null = null
    let bestDist = Number.POSITIVE_INFINITY
    for (const zone of this.safeZones) {
      const d = Vector3.Distance(playerPos, zone.position)
      if (d < zone.radius && d < bestDist) {
        best = zone
        bestDist = d
      }
    }
    return best
  }

  private restAtSafeZone(zone: SafeZone): void {
    this.fatigue = Math.max(0, this.fatigue - 0.62)
    this.restCooldown = 20
    this.phone.push({
      title: `Rested at ${zone.label}`,
      body: 'Progress synced and fatigue reduced.',
      channel: 'civil',
    })
    this.pendingRestEventZone = zone.id
  }

  private isZoneBlocked(zone: SafeZone, policePos: Vector3 | null): boolean {
    if (!policePos) return false
    return Vector3.Distance(zone.position, policePos) < zone.radius + 12
  }

  consumeRestEvent(): string | null {
    const zone = this.pendingRestEventZone
    this.pendingRestEventZone = null
    return zone
  }
}
