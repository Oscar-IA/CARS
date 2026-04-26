import {
  Color3,
  Mesh,
  MeshBuilder,
  Ray,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core'
import { TRAFFIC_LANES } from './TrafficPathData'

type TrafficCar = {
  mesh: Mesh
  visualRoot: TransformNode | null
  laneIndex: number
  waypointIndex: number
  direction: Vector3
  speed: number
  travelSpeed: number
  hornCooldown: number
  hitCooldown: number
  knockbackVelocity: Vector3
}

type TrafficCallbacks = {
  onPlayerCollision: (impactForce: number, collisionNormal: Vector3) => void
  onHorn: () => void
}

export class TrafficManager {
  private readonly cars: TrafficCar[] = []
  private readonly callbacks: TrafficCallbacks

  constructor(scene: Scene, callbacks: TrafficCallbacks) {
    this.callbacks = callbacks
    this.spawnTrafficFromPaths(scene)
  }

  update(dt: number, playerPos: Vector3, playerVelocity: Vector3, playerMesh: Mesh): void {
    for (const car of this.cars) {
      const toPlayer = playerPos.subtract(car.mesh.position)
      const distance = toPlayer.length()
      const blockingDetected = this.hasForwardObstacle(car, playerMesh)

      if (blockingDetected) {
        car.speed = Math.max(4, car.speed - dt * 12)
        if (car.hornCooldown <= 0) {
          this.callbacks.onHorn()
          car.hornCooldown = 1.8
        }
      } else {
        car.speed = Math.min(car.travelSpeed, car.speed + dt * 5)
      }

      car.hornCooldown = Math.max(0, car.hornCooldown - dt)
      car.hitCooldown = Math.max(0, car.hitCooldown - dt)
      car.knockbackVelocity.scaleInPlace(1 - Math.min(0.96, dt * 3.2))

      const lane = TRAFFIC_LANES[car.laneIndex]
      const targetWaypoint = lane[car.waypointIndex]
      const target = new Vector3(targetWaypoint.x, targetWaypoint.y, targetWaypoint.z)
      const toTarget = target.subtract(car.mesh.position)
      if (toTarget.lengthSquared() > 0.0001) {
        car.direction = toTarget.normalize()
      }

      const laneMotion = car.direction.scale(car.speed * dt)
      const impactMotion = car.knockbackVelocity.scale(dt)
      car.mesh.position.addInPlace(laneMotion.add(impactMotion))
      car.mesh.lookAt(car.mesh.position.add(car.direction))
      if (car.visualRoot) {
        car.visualRoot.rotationQuaternion = car.mesh.rotationQuaternion
      }

      if (Vector3.Distance(car.mesh.position, target) < 3.2) {
        car.waypointIndex += 1
        if (car.waypointIndex >= lane.length) {
          const nextLane = Math.floor(Math.random() * TRAFFIC_LANES.length)
          car.laneIndex = nextLane
          car.waypointIndex = 1
          const spawn = TRAFFIC_LANES[nextLane][0]
          const next = TRAFFIC_LANES[nextLane][1] ?? spawn
          car.mesh.position.set(spawn.x, spawn.y, spawn.z)
          car.direction = new Vector3(next.x - spawn.x, 0, next.z - spawn.z).normalize()
        }
      }

      if (distance < 2.2 && car.hitCooldown <= 0) {
        const normal = toPlayer.normalize()
        const impactForce = Math.min(1.8, Math.max(0.2, playerVelocity.length() / 18))
        const massRatio = 1400 / 920
        const knockback = normal.scale(-28 * impactForce * massRatio)
        car.knockbackVelocity = knockback
        car.speed = Math.max(0, car.speed - impactForce * 8)
        car.hitCooldown = 0.35
        this.callbacks.onPlayerCollision(impactForce, normal)
      }
    }
  }

  getPositions(): Vector3[] {
    return this.cars.map((car) => car.mesh.position.clone())
  }

  dispose(): void {
    this.cars.forEach((car) => {
      car.mesh.dispose()
      car.visualRoot?.dispose()
    })
  }

  private spawnTrafficFromPaths(scene: Scene): void {
    TRAFFIC_LANES.forEach((lane, laneIndex) => {
      const carsPerLane = laneIndex < 2 ? 3 : 2
      for (let i = 0; i < carsPerLane; i += 1) {
        const waypointIndex = Math.min(lane.length - 1, 1 + i)
        const spawn = lane[Math.min(lane.length - 1, i)]
        const next = lane[waypointIndex]
        const mesh = MeshBuilder.CreateBox(
          `trafficCar_lane${laneIndex}_${i}`,
          { width: 1.9, height: 1, depth: 3.8 },
          scene,
        )
        mesh.position.set(spawn.x, spawn.y, spawn.z)

        const bodyMat = new StandardMaterial(`trafficBody_${laneIndex}_${i}`, scene)
        bodyMat.diffuseColor = new Color3(0.08 + Math.random() * 0.15, 0.08, 0.1 + Math.random() * 0.2)
        mesh.material = bodyMat

        const rearLight = MeshBuilder.CreateBox(
          `trafficRear_lane${laneIndex}_${i}`,
          { width: 1.1, height: 0.2, depth: 0.1 },
          scene,
        )
        rearLight.parent = mesh
        rearLight.position = new Vector3(0, 0.2, -1.95)
        const rearMat = new StandardMaterial(`trafficRearMat_${laneIndex}_${i}`, scene)
        rearMat.emissiveColor = new Color3(1, 0.08, 0.15)
        rearLight.material = rearMat

        this.cars.push({
          mesh,
          visualRoot: null,
          laneIndex,
          waypointIndex,
          direction: new Vector3(next.x - spawn.x, 0, next.z - spawn.z).normalize(),
          speed: 8 + Math.random() * 5,
          travelSpeed: 9 + Math.random() * 6,
          hornCooldown: Math.random() * 1.5,
          hitCooldown: 0,
          knockbackVelocity: Vector3.Zero(),
        })
      }
    })
  }

  private hasForwardObstacle(car: TrafficCar, playerMesh: Mesh): boolean {
    const origin = car.mesh.position.add(new Vector3(0, 0.3, 0))
    const ray = new Ray(origin, car.direction.normalize(), 9)
    const hit = this.cars.some((other) => {
      if (other.mesh === car.mesh) return false
      return ray.intersectsMesh(other.mesh).hit
    })
    if (hit) {
      return true
    }
    return ray.intersectsMesh(playerMesh).hit
  }

}
