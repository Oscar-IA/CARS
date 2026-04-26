import { Color3 } from '@babylonjs/core'
import type { PlayerActor } from '../actors/PlayerActor'
import type { AvatarStyle } from '../entities/CarController'

export class AvatarCustomizer {
  private readonly player: PlayerActor
  private style: AvatarStyle

  constructor(player: PlayerActor) {
    this.player = player
    this.style = {
      gender: 'nonbinary',
      outfitColor: new Color3(0.16, 0.18, 0.22),
      helmet: 'street',
      glasses: 'visor',
    }
    this.player.applyAvatarStyle(this.style)
  }

  setStyle(next: Partial<AvatarStyle>): void {
    this.style = { ...this.style, ...next }
    this.player.applyAvatarStyle(this.style)
  }

  getStyle(): AvatarStyle {
    return this.style
  }
}
