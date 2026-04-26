export type ReputationProfile = {
  streetCred: number
  citizenRating: number
  completedMissionIds: string[]
}

export class ReputationManager {
  private static readonly STORAGE_KEY = 'nitroPulse.reputationProfile.v1'
  private streetCred = 0
  private citizenRating = 100
  private completedMissionIds = new Set<string>()

  constructor() {
    this.load()
  }

  addStreetCred(amount: number): void {
    this.streetCred = Math.max(0, Math.min(100, this.streetCred + amount))
    this.save()
  }

  reduceCitizenRating(amount: number): void {
    this.citizenRating = Math.max(0, this.citizenRating - amount)
    this.save()
  }

  improveCitizenRating(amount: number): void {
    this.citizenRating = Math.min(100, this.citizenRating + amount)
    this.save()
  }

  markMissionCompleted(missionId: string): void {
    this.completedMissionIds.add(missionId)
    this.save()
  }

  isMissionCompleted(missionId: string): boolean {
    return this.completedMissionIds.has(missionId)
  }

  getProfile(): ReputationProfile {
    return {
      streetCred: this.streetCred,
      citizenRating: this.citizenRating,
      completedMissionIds: [...this.completedMissionIds],
    }
  }

  canAccessCleanMissions(): boolean {
    return this.citizenRating >= 35
  }

  private save(): void {
    try {
      const payload: ReputationProfile = this.getProfile()
      localStorage.setItem(ReputationManager.STORAGE_KEY, JSON.stringify(payload))
    } catch {
      // Ignore localStorage restrictions.
    }
  }

  private load(): void {
    try {
      const raw = localStorage.getItem(ReputationManager.STORAGE_KEY)
      if (!raw) return
      const parsed = JSON.parse(raw) as Partial<ReputationProfile>
      if (typeof parsed.streetCred === 'number') {
        this.streetCred = Math.max(0, Math.min(100, parsed.streetCred))
      }
      if (typeof parsed.citizenRating === 'number') {
        this.citizenRating = Math.max(0, Math.min(100, parsed.citizenRating))
      }
      if (Array.isArray(parsed.completedMissionIds)) {
        this.completedMissionIds = new Set(parsed.completedMissionIds.filter((id): id is string => typeof id === 'string'))
      }
    } catch {
      // Ignore malformed saved profile.
    }
  }
}
