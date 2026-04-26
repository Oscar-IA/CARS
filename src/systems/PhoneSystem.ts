export type PhoneChannel = 'encrypted' | 'civil'
export type PhoneTab = 'missions' | 'market'

export type PhoneNotification = {
  id: string
  title: string
  body: string
  channel: PhoneChannel
}

type ProfileStats = {
  totalCreditsEarned: number
  kmDriven: number
  missionsSucceeded: number
}

type MissionHistoryItem = {
  title: string
  result: 'success' | 'fail'
  credits: number
  at: number
}

const MISSED_STORAGE_KEY = 'nitro-pulse.phone-missed.v1'
const PROFILE_STORAGE_KEY = 'nitro-pulse.phone-profile.v1'
const BAND_CHAT_STORAGE_KEY = 'nitro-pulse.phone-band-chat.v1'
const SOCIAL_FEED_STORAGE_KEY = 'nitro-pulse.phone-social-feed.v1'

export class PhoneSystem {
  private queue: PhoneNotification[] = []
  private current: PhoneNotification | null = null
  private timer = 0
  private appOpen = false
  private tab: PhoneTab = 'missions'
  private missedMessages: PhoneNotification[] = []
  private profileId = ''
  private stats: ProfileStats = {
    totalCreditsEarned: 0,
    kmDriven: 0,
    missionsSucceeded: 0,
  }
  private missionHistory: MissionHistoryItem[] = []
  private bandChat: string[] = []
  private socialFeed: string[] = []

  constructor() {
    this.missedMessages = this.loadMissedMessages()
    if (this.missedMessages.length > 0) {
      this.missedMessages.forEach((msg) => this.push({
        title: `Missed: ${msg.title}`,
        body: msg.body,
        channel: msg.channel,
      }))
      this.missedMessages = []
      this.saveMissedMessages()
    }
    this.loadProfile()
    this.bandChat = this.loadBandChat()
    this.socialFeed = this.loadSocialFeed()
  }

  push(notification: Omit<PhoneNotification, 'id'>): void {
    this.queue.push({
      ...notification,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    })
  }

  update(dt: number): void {
    if (!this.current && this.queue.length > 0) {
      this.current = this.queue.shift() ?? null
      this.timer = 5.5
      return
    }
    if (!this.current) return
    this.timer -= dt
    if (this.timer <= 0) {
      this.current = null
      this.timer = 0
    }
  }

  getCurrent(): PhoneNotification | null {
    return this.current
  }

  toggleMissionApp(): boolean {
    this.appOpen = !this.appOpen
    return this.appOpen
  }

  isMissionAppOpen(): boolean {
    return this.appOpen
  }

  getBondCentralStatus(): string {
    return 'Conectando con BOND Ecosystem...'
  }

  getProfileCard(): { id: string; stats: ProfileStats; missionHistory: MissionHistoryItem[] } {
    return { id: this.profileId, stats: { ...this.stats }, missionHistory: [...this.missionHistory] }
  }

  addDrivenDistanceKm(km: number): void {
    this.stats.kmDriven += Math.max(0, km)
    this.saveProfile()
  }

  addCreditsEarned(credits: number): void {
    this.stats.totalCreditsEarned += Math.max(0, Math.round(credits))
    this.saveProfile()
  }

  markMissionSuccess(): void {
    this.stats.missionsSucceeded += 1
    this.saveProfile()
  }

  logMissionResult(title: string, result: 'success' | 'fail', credits: number): void {
    this.missionHistory.unshift({ title, result, credits, at: Date.now() })
    this.missionHistory = this.missionHistory.slice(0, 5)
    this.saveProfile()
  }

  setTab(tab: PhoneTab): void {
    this.tab = tab
  }

  getTab(): PhoneTab {
    return this.tab
  }

  addMissedMessage(notification: Omit<PhoneNotification, 'id'>): void {
    this.missedMessages.push({
      ...notification,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    })
    this.saveMissedMessages()
  }

  pushBandChatMessage(message: string): void {
    this.bandChat.unshift(message)
    this.bandChat = this.bandChat.slice(0, 8)
    this.saveBandChat()
  }

  getBandChatMessages(): string[] {
    return [...this.bandChat]
  }

  pushSocialPost(message: string): void {
    this.socialFeed.unshift(message)
    this.socialFeed = this.socialFeed.slice(0, 8)
    this.saveSocialFeed()
  }

  getSocialFeed(): string[] {
    return [...this.socialFeed]
  }

  private loadMissedMessages(): PhoneNotification[] {
    try {
      const raw = localStorage.getItem(MISSED_STORAGE_KEY)
      if (!raw) return []
      const parsed = JSON.parse(raw) as PhoneNotification[]
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }

  private saveMissedMessages(): void {
    try {
      localStorage.setItem(MISSED_STORAGE_KEY, JSON.stringify(this.missedMessages.slice(-20)))
    } catch {
      // ignore
    }
  }

  private loadProfile(): void {
    try {
      const raw = localStorage.getItem(PROFILE_STORAGE_KEY)
      if (!raw) {
        this.profileId = `BOND-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
        this.saveProfile()
        return
      }
      const parsed = JSON.parse(raw) as { id?: string; stats?: Partial<ProfileStats> }
      this.profileId = parsed.id ?? `BOND-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
      this.stats = {
        totalCreditsEarned: parsed.stats?.totalCreditsEarned ?? 0,
        kmDriven: parsed.stats?.kmDriven ?? 0,
        missionsSucceeded: parsed.stats?.missionsSucceeded ?? 0,
      }
      this.missionHistory = Array.isArray((parsed as { missionHistory?: MissionHistoryItem[] }).missionHistory)
        ? ((parsed as { missionHistory?: MissionHistoryItem[] }).missionHistory ?? []).slice(0, 5)
        : []
    } catch {
      this.profileId = `BOND-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
      this.stats = { totalCreditsEarned: 0, kmDriven: 0, missionsSucceeded: 0 }
      this.missionHistory = []
    }
  }

  private saveProfile(): void {
    try {
      localStorage.setItem(
        PROFILE_STORAGE_KEY,
        JSON.stringify({
          id: this.profileId,
          stats: this.stats,
          missionHistory: this.missionHistory,
        }),
      )
    } catch {
      // ignore
    }
  }

  private loadBandChat(): string[] {
    try {
      const raw = localStorage.getItem(BAND_CHAT_STORAGE_KEY)
      if (!raw) return []
      const parsed = JSON.parse(raw) as string[]
      return Array.isArray(parsed) ? parsed.slice(0, 8) : []
    } catch {
      return []
    }
  }

  private saveBandChat(): void {
    try {
      localStorage.setItem(BAND_CHAT_STORAGE_KEY, JSON.stringify(this.bandChat.slice(0, 8)))
    } catch {
      // ignore
    }
  }

  private loadSocialFeed(): string[] {
    try {
      const raw = localStorage.getItem(SOCIAL_FEED_STORAGE_KEY)
      if (!raw) return []
      const parsed = JSON.parse(raw) as string[]
      return Array.isArray(parsed) ? parsed.slice(0, 8) : []
    } catch {
      return []
    }
  }

  private saveSocialFeed(): void {
    try {
      localStorage.setItem(SOCIAL_FEED_STORAGE_KEY, JSON.stringify(this.socialFeed.slice(0, 8)))
    } catch {
      // ignore
    }
  }
}
