export type CityEventKind = 'police-crackdown' | 'gang-war' | 'race-night'

export type CityEvent = {
  kind: CityEventKind
  title: string
  description: string
  heatMultiplier: number
  clandestineRewardMultiplier: number
  allyCostMultiplier: number
  damageMultiplier: number
}

const EVENTS: CityEvent[] = [
  {
    kind: 'police-crackdown',
    title: 'Operativo Policial',
    description: 'El Heat sube mas rapido, pero misiones clandestinas pagan doble.',
    heatMultiplier: 1.35,
    clandestineRewardMultiplier: 2,
    allyCostMultiplier: 1,
    damageMultiplier: 1,
  },
  {
    kind: 'gang-war',
    title: 'Guerra de Bandas',
    description: 'La ciudad esta tensa. Aliados y proteccion cuestan mas.',
    heatMultiplier: 1.1,
    clandestineRewardMultiplier: 1.1,
    allyCostMultiplier: 1.45,
    damageMultiplier: 1.1,
  },
  {
    kind: 'race-night',
    title: 'Noche de Carreras',
    description: 'StreetCred x2, pero el dano modular es mas severo.',
    heatMultiplier: 1,
    clandestineRewardMultiplier: 1.2,
    allyCostMultiplier: 1,
    damageMultiplier: 1.45,
  },
]

export class CityEventManager {
  private active: CityEvent = EVENTS[0]

  rollEvent(): CityEvent {
    this.active = EVENTS[Math.floor(Math.random() * EVENTS.length)]
    return this.active
  }

  getActiveEvent(): CityEvent {
    return this.active
  }
}
