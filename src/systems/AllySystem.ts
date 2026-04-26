import { Color3, MeshBuilder, Scene, StandardMaterial, Vector3 } from '@babylonjs/core'
import type { PhoneSystem } from './PhoneSystem'

export type AllyZoneStatus = {
  zoneId: string
  securityLevel: number
}

type AllyUnit = {
  elite: boolean
  zoneId: string
}

type SafeZoneRef = {
  id: string
  position: Vector3
}

export class AllySystem {
  private readonly allyUnits: AllyUnit[] = []
  private countermeasureCooldown = 0
  private readonly phone: PhoneSystem
  private passiveDefenseTimer = 0
  private readonly scene: Scene
  private readonly safeZones: SafeZoneRef[]

  constructor(
    scene: Scene,
    safeZones: SafeZoneRef[],
    phone: PhoneSystem,
  ) {
    this.scene = scene
    this.phone = phone
    this.safeZones = safeZones
    safeZones.forEach((zone, idx) => {
      this.spawnAlly(zone, idx, false)
    })
  }

  update(
    dt: number,
    playerInSafeZone: boolean,
    heatLevel: number,
    playerZoneId: string | null,
    inactivitySeconds: number,
  ): { heatReduction: number; statuses: AllyZoneStatus[] } {
    this.countermeasureCooldown = Math.max(0, this.countermeasureCooldown - dt)
    const statuses = this.buildSecurityStatus()
    if (playerInSafeZone && heatLevel > 1.2 && playerZoneId && this.countermeasureCooldown <= 0) {
      const support = statuses.find((s) => s.zoneId === playerZoneId)?.securityLevel ?? 0
      if (support > 0) {
        this.countermeasureCooldown = 8
        const eliteCount = this.allyUnits.filter((a) => a.zoneId === playerZoneId && a.elite).length
        this.phone.push({
          title: 'Allies Deployed Countermeasures',
          body: 'Smoke, spikes and flash lights deployed to delay police.',
          channel: 'encrypted',
        })
        this.phone.pushBandChatMessage(
          'Jefe, la policia intento entrar por el callejon sur, pero los dispersamos con humo. Todo despejado por ahora.',
        )
        const baseReduction = 0.65 + support * 0.2 + eliteCount * 0.25
        return { heatReduction: baseReduction, statuses }
      }
    }
    if (playerInSafeZone && inactivitySeconds > 20) {
      this.passiveDefenseTimer += dt
      if (this.passiveDefenseTimer > 26) {
        this.passiveDefenseTimer = 0
        const eventText =
          Math.random() > 0.5
            ? 'Repelimos un intento de robo de banda rival.'
            : 'La policia patrullo cerca, pero no nos detecto.'
        this.phone.addMissedMessage({
          title: 'Passive Defense Log',
          body: eventText,
          channel: 'encrypted',
        })
        this.phone.pushBandChatMessage(`Chat de Banda: ${eventText}`)
      }
    } else {
      this.passiveDefenseTimer = 0
    }
    return { heatReduction: 0, statuses }
  }

  hireAlly(zoneId: string, elite: boolean): boolean {
    const zone = this.safeZones.find((z) => z.id === zoneId)
    if (!zone) return false
    this.spawnAlly(zone, this.allyUnits.length + 1, elite)
    return true
  }

  private buildSecurityStatus(): AllyZoneStatus[] {
    const byZone = new Map<string, number>()
    for (const ally of this.allyUnits) {
      byZone.set(ally.zoneId, (byZone.get(ally.zoneId) ?? 0) + 1)
    }
    return [...byZone.entries()].map(([zoneId, count]) => ({
      zoneId,
      securityLevel: Math.min(5, count),
    }))
  }

  private spawnAlly(zone: SafeZoneRef, idx: number, elite: boolean): void {
    const ally = MeshBuilder.CreateBox(`ally_guard_${idx}`, { width: 0.6, height: elite ? 1.9 : 1.7, depth: 0.5 }, this.scene)
    ally.position = zone.position.add(new Vector3(1.2 + Math.random() * 2.6, 0.85, (Math.random() - 0.5) * 3))
    const mat = new StandardMaterial(`ally_guard_mat_${idx}`, this.scene)
    mat.diffuseColor = elite ? new Color3(0.08, 0.08, 0.12) : new Color3(0.05, 0.08, 0.1)
    mat.emissiveColor = elite ? new Color3(0.35, 0.1, 0.4) : new Color3(0.15, 0.35, 0.5)
    ally.material = mat
    this.allyUnits.push({ zoneId: zone.id, elite })
  }
}
