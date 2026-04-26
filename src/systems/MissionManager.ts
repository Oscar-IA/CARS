import { Vector3 } from '@babylonjs/core'
import type { ReputationManager } from './ReputationManager'
import type { PhoneSystem } from './PhoneSystem'

export type MissionKind = 'clandestine' | 'legal'

export type Mission = {
  id: string
  title: string
  description: string
  kind: MissionKind
  target: Vector3
  minStreetCred: number
  rewardStreetCred: number
  rewardCitizenRating: number
  policeRisk: 1 | 2 | 3 | 4 | 5
  important?: boolean
}

export type MissionOffer = Mission & {
  offeredAt: number
}

type MissionUpdateEvent =
  | { type: 'started'; mission: Mission; cinematicText: string; cinematicSeconds: number }
  | { type: 'completed'; mission: Mission; triggerNewsFlash: boolean }
  | { type: 'failed'; mission: Mission; reason: string }

const CATALOG: Mission[] = [
  {
    id: 'cipher-drop-1',
    title: 'Cipher Drop',
    description: 'Encrypted pickup across downtown sectors.',
    kind: 'clandestine',
    target: new Vector3(52, 0.7, -14),
    minStreetCred: 0,
    rewardStreetCred: 7,
    rewardCitizenRating: 1.5,
    policeRisk: 3,
  },
  {
    id: 'night-ghost-run',
    title: 'Ghost Run',
    description: 'Unmarked sprint without triggering checkpoints.',
    kind: 'clandestine',
    target: new Vector3(-48, 0.7, 46),
    minStreetCred: 55,
    rewardStreetCred: 12,
    rewardCitizenRating: 1,
    policeRisk: 5,
    important: true,
  },
  {
    id: 'civilian-delivery',
    title: 'Civil Courier',
    description: 'Routine legal delivery through monitored routes.',
    kind: 'legal',
    target: new Vector3(18, 0.7, 58),
    minStreetCred: 0,
    rewardStreetCred: 2,
    rewardCitizenRating: 6,
    policeRisk: 1,
  },
  {
    id: 'inspection-route',
    title: 'Inspection Route',
    description: 'City compliance patrol for clean drivers.',
    kind: 'legal',
    target: new Vector3(-62, 0.7, -34),
    minStreetCred: 0,
    rewardStreetCred: 2,
    rewardCitizenRating: 5,
    policeRisk: 2,
    important: true,
  },
]

export class MissionManager {
  private readonly reputation: ReputationManager
  private readonly phone: PhoneSystem
  private offers: MissionOffer[] = []
  private activeMission: Mission | null = null
  private missionOfferCooldown = 0
  private readonly pendingEvents: MissionUpdateEvent[] = []

  constructor(reputation: ReputationManager, phone: PhoneSystem) {
    this.reputation = reputation
    this.phone = phone
  }

  update(dt: number, playerPos: Vector3): void {
    if (this.activeMission) {
      if (Vector3.Distance(this.activeMission.target, playerPos) < 8) {
        this.reputation.markMissionCompleted(this.activeMission.id)
        this.reputation.addStreetCred(this.activeMission.rewardStreetCred)
        this.reputation.improveCitizenRating(this.activeMission.rewardCitizenRating)
        this.phone.push({
          title: 'Mission Complete',
          body: `${this.activeMission.title} closed successfully.`,
          channel: this.activeMission.kind === 'clandestine' ? 'encrypted' : 'civil',
        })
        this.pendingEvents.push({
          type: 'completed',
          mission: this.activeMission,
          triggerNewsFlash: this.activeMission.kind === 'clandestine',
        })
        this.activeMission = null
        this.missionOfferCooldown = 14
      }
      return
    }

    this.missionOfferCooldown = Math.max(0, this.missionOfferCooldown - dt)
    if (this.missionOfferCooldown > 0 || this.offers.length >= 4) return

    const next = this.pickNextMission(this.offers.map((m) => m.id))
    if (!next) return
    this.offers.push({ ...next, offeredAt: Date.now() })
    this.phone.push({
      title: next.kind === 'clandestine' ? 'Signal // Contract Available' : 'Civil Contact Available',
      body: `${next.title} waiting in your phone app.`,
      channel: next.kind === 'clandestine' ? 'encrypted' : 'civil',
    })
    this.missionOfferCooldown = 18
  }

  getActiveMission(): Mission | null {
    return this.activeMission
  }

  getAvailableMissions(): MissionOffer[] {
    return [...this.offers]
  }

  acceptMission(missionId: string): Mission | null {
    if (this.activeMission) {
      return null
    }
    const idx = this.offers.findIndex((m) => m.id === missionId)
    if (idx < 0) return null
    const mission = this.offers[idx]
    this.offers.splice(idx, 1)
    this.activeMission = mission
    this.phone.push({
      title: mission.kind === 'clandestine' ? 'Encrypted Route Armed' : 'Civil Route Armed',
      body: `${mission.title} accepted. GPS is now tracking target.`,
      channel: mission.kind === 'clandestine' ? 'encrypted' : 'civil',
    })
    if (mission.important) {
      this.pendingEvents.push({
        type: 'started',
        mission,
        cinematicText:
          mission.kind === 'clandestine'
            ? 'Underground contact: No mistakes. Cameras are watching.'
            : 'Dispatcher: Keep it clean. City eyes are on you.',
        cinematicSeconds: 2.8,
      })
    }
    return mission
  }

  rejectMission(missionId: string): boolean {
    const idx = this.offers.findIndex((m) => m.id === missionId)
    if (idx < 0) return false
    const [mission] = this.offers.splice(idx, 1)
    this.phone.push({
      title: mission.kind === 'clandestine' ? 'Contract Declined' : 'Service Request Declined',
      body: `${mission.title} rejected.`,
      channel: mission.kind === 'clandestine' ? 'encrypted' : 'civil',
    })
    this.missionOfferCooldown = Math.min(this.missionOfferCooldown, 5)
    return true
  }

  consumeEvents(): MissionUpdateEvent[] {
    if (this.pendingEvents.length === 0) return []
    const events = [...this.pendingEvents]
    this.pendingEvents.length = 0
    return events
  }

  failActiveMission(reason: string): Mission | null {
    if (!this.activeMission) return null
    const failed = this.activeMission
    this.activeMission = null
    this.missionOfferCooldown = 12
    this.pendingEvents.push({ type: 'failed', mission: failed, reason })
    this.phone.push({
      title: 'Mission Failed',
      body: `${failed.title}: ${reason}`,
      channel: failed.kind === 'clandestine' ? 'encrypted' : 'civil',
    })
    return failed
  }

  private pickNextMission(excludedIds: string[]): Mission | null {
    const profile = this.reputation.getProfile()
    const blocked = new Set(excludedIds)
    const missions = CATALOG.filter((m) => {
      if (blocked.has(m.id)) return false
      if (profile.completedMissionIds.includes(m.id)) return false
      if (m.kind === 'legal' && !this.reputation.canAccessCleanMissions()) return false
      if (m.kind === 'clandestine' && profile.streetCred < m.minStreetCred) return false
      return true
    })
    if (missions.length === 0) return null
    return missions[Math.floor(Math.random() * missions.length)]
  }
}
