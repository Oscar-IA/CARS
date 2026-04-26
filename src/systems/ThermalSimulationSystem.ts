export type ThermalTelemetry = {
  engineTemp: number
  brakeTemp: number
}

type ThermalInput = {
  dt: number
  speedKmh: number
  nitroActive: boolean
  accelerating: boolean
  hardBraking: boolean
}

export class ThermalSimulationSystem {
  private engineTemp = 0.34
  private brakeTemp = 0.26

  update(input: ThermalInput): void {
    const { dt, speedKmh, nitroActive, accelerating, hardBraking } = input
    const speedNorm = Math.min(1, speedKmh / 240)

    const engineHeatGain = (accelerating ? 0.08 : 0.02) + speedNorm * 0.09 + (nitroActive ? 0.2 : 0)
    const brakeHeatGain = hardBraking ? 0.24 + speedNorm * 0.22 : speedNorm * 0.012
    const passiveCool = speedKmh < 6 ? 0.11 : 0.05 + (1 - speedNorm) * 0.07

    this.engineTemp = this.clamp01(this.engineTemp + engineHeatGain * dt - passiveCool * dt)
    this.brakeTemp = this.clamp01(this.brakeTemp + brakeHeatGain * dt - (passiveCool + 0.02) * dt)
  }

  getTelemetry(): ThermalTelemetry {
    return { engineTemp: this.engineTemp, brakeTemp: this.brakeTemp }
  }

  getPowerDamagePerSecond(): number {
    return this.engineTemp > 0.9 ? (this.engineTemp - 0.9) * 0.22 : 0
  }

  getSteeringDamagePerSecond(): number {
    return this.brakeTemp > 0.88 ? (this.brakeTemp - 0.88) * 0.2 : 0
  }

  getBrakeFadePenalty(): number {
    return this.brakeTemp > 0.72 ? (this.brakeTemp - 0.72) * 1.15 : 0
  }

  private clamp01(v: number): number {
    return Math.max(0, Math.min(1, v))
  }
}
