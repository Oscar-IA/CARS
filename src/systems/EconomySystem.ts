const STORAGE_KEY = 'nitro-pulse.economy.v1'

type EconomyState = {
  credits: number
  quickRepairKits: number
  bribes: number
  fuelCannisters: number
}

export type MarketItem = 'quick-repair' | 'bribe' | 'armor' | 'ally-standard' | 'ally-elite' | 'fuel-cannister'

export class EconomySystem {
  private state: EconomyState

  constructor() {
    this.state = this.load()
  }

  getCredits(): number {
    return this.state.credits
  }

  getQuickRepairKits(): number {
    return this.state.quickRepairKits
  }

  getBribes(): number {
    return this.state.bribes
  }

  getFuelCannisters(): number {
    return this.state.fuelCannisters
  }

  addCredits(amount: number): void {
    this.state.credits += Math.max(0, Math.round(amount))
    this.save()
  }

  spendCredits(amount: number): boolean {
    const cost = Math.max(0, Math.round(amount))
    if (this.state.credits < cost) return false
    this.state.credits -= cost
    this.save()
    return true
  }

  buyQuickRepairKit(price: number): boolean {
    const ok = this.spendCredits(price)
    if (!ok) return false
    this.state.quickRepairKits += 1
    this.save()
    return true
  }

  useQuickRepairKit(): boolean {
    if (this.state.quickRepairKits <= 0) return false
    this.state.quickRepairKits -= 1
    this.save()
    return true
  }

  buyBribe(price: number): boolean {
    const ok = this.spendCredits(price)
    if (!ok) return false
    this.state.bribes += 1
    this.save()
    return true
  }

  useBribe(): boolean {
    if (this.state.bribes <= 0) return false
    this.state.bribes -= 1
    this.save()
    return true
  }

  buyFuelCannister(price: number): boolean {
    const ok = this.spendCredits(price)
    if (!ok) return false
    this.state.fuelCannisters += 1
    this.save()
    return true
  }

  useFuelCannister(): boolean {
    if (this.state.fuelCannisters <= 0) return false
    this.state.fuelCannisters -= 1
    this.save()
    return true
  }

  repairCost(health: number): number {
    const damage = 1 - Math.max(0, Math.min(1, health))
    return Math.max(40, Math.round(40 + damage * 360))
  }

  getDynamicPrice(
    item: MarketItem,
    heatLevel: number,
    streetCred: number,
    cityMultiplier = 1,
  ): number {
    const base =
      item === 'quick-repair'
        ? 180
        : item === 'bribe'
          ? 220
          : item === 'armor'
            ? 320
            : item === 'ally-standard'
              ? 260
              : item === 'ally-elite'
                ? 460
                : 160
    const heatInflation = 1 + Math.min(2, Math.max(0, heatLevel) * 0.4)
    const credDiscount = 1 - Math.min(0.35, Math.max(0, streetCred) / 500)
    const restrictedDiscount = item === 'ally-elite' || item === 'armor' ? credDiscount : 1 - (1 - credDiscount) * 0.6
    return Math.max(40, Math.round(base * heatInflation * restrictedDiscount * cityMultiplier))
  }

  tryConsumeBribeInHotZone(isHotZone: boolean): boolean {
    if (!this.useBribe()) return false
    if (isHotZone && Math.random() < 0.1) {
      return false
    }
    return true
  }

  private load(): EconomyState {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (!raw) {
        return {
          credits: 1250,
          quickRepairKits: 0,
          bribes: 0,
          fuelCannisters: 0,
        }
      }
      const parsed = JSON.parse(raw) as Partial<EconomyState>
      return {
        credits: typeof parsed.credits === 'number' ? Math.max(0, Math.round(parsed.credits)) : 1250,
        quickRepairKits: typeof parsed.quickRepairKits === 'number' ? Math.max(0, Math.round(parsed.quickRepairKits)) : 0,
        bribes: typeof parsed.bribes === 'number' ? Math.max(0, Math.round(parsed.bribes)) : 0,
        fuelCannisters: typeof parsed.fuelCannisters === 'number' ? Math.max(0, Math.round(parsed.fuelCannisters)) : 0,
      }
    } catch {
      return { credits: 1250, quickRepairKits: 0, bribes: 0, fuelCannisters: 0 }
    }
  }

  private save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state))
    } catch {
      // ignore persistence failures
    }
  }
}
