import { Mesh, Vector3 } from '@babylonjs/core'

export class TrafficActor {
  readonly mesh: Mesh
  laneIndex: number
  waypointIndex: number
  direction: Vector3
  speed: number
  travelSpeed: number
  hornCooldown: number
  hitCooldown: number
  knockbackVelocity: Vector3

  constructor(params: {
    mesh: Mesh
    laneIndex: number
    waypointIndex: number
    direction: Vector3
    speed: number
    travelSpeed: number
    hornCooldown: number
  }) {
    this.mesh = params.mesh
    this.laneIndex = params.laneIndex
    this.waypointIndex = params.waypointIndex
    this.direction = params.direction
    this.speed = params.speed
    this.travelSpeed = params.travelSpeed
    this.hornCooldown = params.hornCooldown
    this.hitCooldown = 0
    this.knockbackVelocity = Vector3.Zero()
  }
}
