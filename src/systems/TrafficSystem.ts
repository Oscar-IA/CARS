import {
  Color3,
  InstancedMesh,
  Mesh,
  MeshBuilder,
  Ray,
  Scene,
  StandardMaterial,
  Vector3,
} from '@babylonjs/core'
import { TRAFFIC_LANES, type TrafficWaypoint } from './TrafficPathData'

type TrafficUnit = {
  mesh: InstancedMesh
  routeIndex: number
  routeProgress: number
  speed: number
  cruiseSpeed: number
  hornCooldown: number
  hitCooldown: number
  pullOverFactor: number
  pullOverSide: number
  knockbackVelocity: Vector3
  sporty: boolean
}

type TrafficCallbacks = {
  onPlayerCollision: (impactForce: number, collisionNormal: Vector3) => void
  onHorn: () => void
}

type SplineRoute = Vector3[]

const TRAFFIC_COUNT = 80

export class TrafficSystem {
  private readonly cars: TrafficUnit[] = []
  private readonly callbacks: TrafficCallbacks
  private readonly routes: SplineRoute[]
  private readonly sedanTemplate: Mesh
  private readonly busTemplate: Mesh
  private activeCount = 50
  private aggression = 1
  private sportsBias = 0.2

  constructor(scene: Scene, callbacks: TrafficCallbacks) {
    this.callbacks = callbacks
    this.routes = this.buildSplineRoutes(TRAFFIC_LANES)
    this.sedanTemplate = this.createSedanTemplate(scene)
    this.busTemplate = this.createBusTemplate(scene)
    this.spawnTrafficInstances()
  }

  update(
    dt: number,
    playerPos: Vector3,
    playerVelocity: Vector3,
    playerMesh: Mesh,
    policeSirenActive: boolean,
  ): void {
    for (let idx = 0; idx < this.cars.length; idx += 1) {
      const car = this.cars[idx]
      const enabled = idx < this.activeCount
      car.mesh.setEnabled(enabled)
      if (!enabled) continue
      const route = this.routes[car.routeIndex]
      const routeLen = route.length
      if (routeLen < 2) {
        continue
      }

      const toPlayer = playerPos.subtract(car.mesh.position)
      const distance = toPlayer.length()
      const hasObstacleAhead = this.hasForwardObstacle(car, playerMesh)
      const wantsPullOver = policeSirenActive

      const targetPullOver = wantsPullOver ? 1 : 0
      car.pullOverFactor += (targetPullOver - car.pullOverFactor) * Math.min(1, dt * (1.9 + this.aggression * 0.8))

      if (hasObstacleAhead || wantsPullOver) {
        const brakePower = wantsPullOver ? 18 : 11 + this.aggression * 4
        car.speed = Math.max(wantsPullOver ? 1.2 : 4, car.speed - dt * brakePower)
        if (hasObstacleAhead && car.hornCooldown <= 0) {
          this.callbacks.onHorn()
          car.hornCooldown = 1.5 + Math.random() * 0.6
        }
      } else {
        car.speed = Math.min(car.cruiseSpeed, car.speed + dt * (4.5 + this.aggression * 2.4))
      }

      car.hornCooldown = Math.max(0, car.hornCooldown - dt)
      car.hitCooldown = Math.max(0, car.hitCooldown - dt)
      car.knockbackVelocity.scaleInPlace(1 - Math.min(0.96, dt * 3.1))

      car.routeProgress += (car.speed * dt) / 8.8
      if (car.routeProgress >= routeLen - 1) {
        car.routeProgress = 0
      }

      const i0 = Math.floor(car.routeProgress)
      const i1 = (i0 + 1) % routeLen
      const segT = car.routeProgress - i0
      const lanePos = Vector3.Lerp(route[i0], route[i1], segT)

      const laneDir = route[i1].subtract(route[i0]).normalize()
      const side = Vector3.Cross(Vector3.Up(), laneDir).normalize()
      const pullOverOffset = side.scale(car.pullOverSide * car.pullOverFactor * 2.3)
      const targetPos = lanePos.add(pullOverOffset)

      const laneMotion = targetPos.subtract(car.mesh.position).scale(Math.min(1, dt * (4.5 + this.aggression)))
      const impactMotion = car.knockbackVelocity.scale(dt)
      car.mesh.position.addInPlace(laneMotion.add(impactMotion))
      car.mesh.lookAt(car.mesh.position.add(laneDir))

      if (distance < 2.1 && car.hitCooldown <= 0) {
        const normal = toPlayer.normalize()
        const impactForce = Math.min(2.2, Math.max(0.2, playerVelocity.length() / (18 - this.aggression * 2)))
        const massRatio = 1400 / 920
        car.knockbackVelocity = normal.scale(-28 * impactForce * massRatio)
        car.speed = Math.max(0, car.speed - impactForce * 8)
        car.hitCooldown = 0.35
        this.callbacks.onPlayerCollision(impactForce, normal)
      }
    }
  }

  setEventProfile(eventKind: 'police-crackdown' | 'gang-war' | 'race-night'): void {
    if (eventKind === 'gang-war') {
      this.activeCount = Math.min(this.cars.length, Math.round(TRAFFIC_COUNT * 1.5))
      this.aggression = 1.35
      this.sportsBias = 0.3
      return
    }
    if (eventKind === 'race-night') {
      this.activeCount = Math.max(18, Math.round(TRAFFIC_COUNT * 0.7))
      this.aggression = 0.85
      this.sportsBias = 0.55
      return
    }
    this.activeCount = 50
    this.aggression = 1
    this.sportsBias = 0.2
  }

  getPositions(): Vector3[] {
    return this.cars.map((car) => car.mesh.position.clone())
  }

  dispose(): void {
    this.cars.forEach((car) => car.mesh.dispose())
    this.sedanTemplate.dispose()
    this.busTemplate.dispose()
  }

  private spawnTrafficInstances(): void {
    for (let i = 0; i < TRAFFIC_COUNT; i += 1) {
      const routeIndex = i % this.routes.length
      const route = this.routes[routeIndex]
      const startIndex = Math.floor((i / TRAFFIC_COUNT) * (route.length - 1))
      const routeProgress = Math.max(0, startIndex + Math.random() * 0.9)
      const isBus = i % 8 === 0
      const sporty = !isBus && Math.random() < this.sportsBias
      const template = isBus ? this.busTemplate : this.sedanTemplate
      const mesh = template.createInstance(`traffic_${i}`)
      mesh.position = route[Math.floor(routeProgress)].clone()
      mesh.rotationQuaternion = null

      this.cars.push({
        mesh,
        routeIndex,
        routeProgress,
        speed: isBus ? 6 : sporty ? 10 + Math.random() * 6 : 8 + Math.random() * 5,
        cruiseSpeed: isBus ? 8.5 : sporty ? 13 + Math.random() * 6 : 9 + Math.random() * 6,
        hornCooldown: Math.random() * 2,
        hitCooldown: 0,
        pullOverFactor: 0,
        pullOverSide: Math.random() > 0.5 ? 1 : -1,
        knockbackVelocity: Vector3.Zero(),
        sporty,
      })
    }
  }

  private createSedanTemplate(scene: Scene): Mesh {
    const body = MeshBuilder.CreateBox('trafficSedanTemplate', { width: 1.9, height: 1, depth: 3.8 }, scene)
    const mat = new StandardMaterial('trafficSedanMat', scene)
    mat.diffuseColor = new Color3(0.14, 0.15, 0.18)
    mat.specularColor = new Color3(0.06, 0.06, 0.07)
    body.material = mat
    body.isVisible = false
    return body
  }

  private createBusTemplate(scene: Scene): Mesh {
    const bus = MeshBuilder.CreateBox('trafficBusTemplate', { width: 2.25, height: 1.5, depth: 6.3 }, scene)
    const mat = new StandardMaterial('trafficBusMat', scene)
    mat.diffuseColor = new Color3(0.22, 0.24, 0.28)
    mat.specularColor = new Color3(0.07, 0.07, 0.08)
    bus.material = mat
    bus.isVisible = false
    return bus
  }

  private buildSplineRoutes(lanes: TrafficWaypoint[][]): SplineRoute[] {
    return lanes.map((lane) => {
      const points = lane.map((p) => new Vector3(p.x, p.y, p.z))
      const route: Vector3[] = []
      for (let i = 0; i < points.length - 1; i += 1) {
        const p0 = points[Math.max(0, i - 1)]
        const p1 = points[i]
        const p2 = points[i + 1]
        const p3 = points[Math.min(points.length - 1, i + 2)]
        const subdivisions = 7
        for (let s = 0; s < subdivisions; s += 1) {
          const t = s / subdivisions
          route.push(this.catmullRom(p0, p1, p2, p3, t))
        }
      }
      route.push(points[points.length - 1].clone())
      return route
    })
  }

  private catmullRom(p0: Vector3, p1: Vector3, p2: Vector3, p3: Vector3, t: number): Vector3 {
    const t2 = t * t
    const t3 = t2 * t
    const a = p1.scale(2)
    const b = p2.subtract(p0).scale(t)
    const c = p0.scale(2).subtract(p1.scale(5)).add(p2.scale(4)).subtract(p3).scale(t2)
    const d = p0.scale(-1).add(p1.scale(3)).subtract(p2.scale(3)).add(p3).scale(t3)
    return a.add(b).add(c).add(d).scale(0.5)
  }

  private hasForwardObstacle(car: TrafficUnit, playerMesh: Mesh): boolean {
    const route = this.routes[car.routeIndex]
    const i0 = Math.floor(car.routeProgress)
    const i1 = (i0 + 1) % route.length
    const forward = route[i1].subtract(route[i0]).normalize()
    const origin = car.mesh.position.add(new Vector3(0, 0.35, 0))
    const ray = new Ray(origin, forward, 8.6)
    const otherTrafficHit = this.cars.some((other) => {
      if (other.mesh === car.mesh) return false
      return ray.intersectsMesh(other.mesh).hit
    })
    if (otherTrafficHit) {
      return true
    }
    return ray.intersectsMesh(playerMesh).hit
  }
}
