import {
  Color3,
  Mesh,
  MeshBuilder,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core'

type PedestrianState = 'WALK' | 'FLEE' | 'RECORD' | 'RACE_CROWD'

type Pedestrian = {
  root: TransformNode
  body: Mesh
  bodyMat: StandardMaterial
  phone: Mesh
  sidewalkPath: Vector3[]
  waypointIndex: number
  walkSpeed: number
  fear: number
  curiosity: number
  state: PedestrianState
  reportCooldown: number
}

export type CrowdUpdateResult = {
  policeReports: number
  recordingPedestrians: number
}

export class CrowdAI {
  private readonly pedestrians: Pedestrian[] = []
  private readonly scene: Scene

  constructor(scene: Scene) {
    this.scene = scene
    this.spawnPedestrians()
  }

  update(
    dt: number,
    playerPos: Vector3,
    playerSpeedKmh: number,
    racingActive: boolean,
    streetCred: number,
    citizenRating: number,
  ): CrowdUpdateResult {
    const aggressiveDriving = playerSpeedKmh > 95
    let policeReports = 0
    let recordingPedestrians = 0
    for (const ped of this.pedestrians) {
      const toPlayer = playerPos.subtract(ped.root.position)
      const distance = toPlayer.length()
      const raceNearby = racingActive && distance < 30
      const dangerNearby = aggressiveDriving && distance < 22
      ped.reportCooldown = Math.max(0, ped.reportCooldown - dt)

      if (raceNearby) {
        ped.state = 'RACE_CROWD'
      } else if (dangerNearby && ped.fear > 0.58) {
        ped.state = 'FLEE'
      } else if (dangerNearby && ped.curiosity > 0.55) {
        ped.state = 'RECORD'
      } else {
        ped.state = 'WALK'
      }

      this.applyPedestrianBehavior(ped, dt, playerPos)
      if (ped.state === 'RECORD' || ped.state === 'RACE_CROWD') {
        recordingPedestrians += 1
      }

      if (
        ped.state === 'FLEE' &&
        citizenRating < 35 &&
        ped.fear > 0.6 &&
        ped.reportCooldown <= 0 &&
        Math.random() < 0.3
      ) {
        policeReports += 1
        ped.reportCooldown = 5 + Math.random() * 4
      }

      if (streetCred > 65 && (ped.state === 'RECORD' || ped.state === 'RACE_CROWD')) {
        ped.bodyMat.emissiveColor = new Color3(0.22, 0.05, 0.34)
      } else {
        ped.bodyMat.emissiveColor = new Color3(0.02, 0.02, 0.02)
      }
    }
    return { policeReports, recordingPedestrians }
  }

  dispose(): void {
    this.pedestrians.forEach((ped) => {
      ped.phone.dispose()
      ped.body.dispose()
      ped.root.dispose()
    })
  }

  private applyPedestrianBehavior(ped: Pedestrian, dt: number, playerPos: Vector3): void {
    ped.phone.isVisible = false
    if (ped.state === 'WALK') {
      const target = ped.sidewalkPath[ped.waypointIndex]
      const delta = target.subtract(ped.root.position)
      delta.y = 0
      if (delta.lengthSquared() < 0.25) {
        ped.waypointIndex = (ped.waypointIndex + 1) % ped.sidewalkPath.length
      } else {
        const dir = delta.normalize()
        ped.root.position.addInPlace(dir.scale(ped.walkSpeed * dt))
        ped.root.lookAt(ped.root.position.add(dir))
      }
      return
    }

    if (ped.state === 'FLEE') {
      const away = ped.root.position.subtract(playerPos)
      away.y = 0
      if (away.lengthSquared() > 0.001) {
        const dir = away.normalize()
        ped.root.position.addInPlace(dir.scale((ped.walkSpeed + 5) * dt))
        ped.root.lookAt(ped.root.position.add(dir))
      }
      return
    }

    if (ped.state === 'RECORD') {
      ped.phone.isVisible = true
      const toPlayer = playerPos.subtract(ped.root.position)
      toPlayer.y = 0
      if (toPlayer.lengthSquared() > 0.001) {
        const dir = toPlayer.normalize()
        ped.root.lookAt(ped.root.position.add(dir))
      }
      return
    }

    // RACE_CROWD: clamp around player and watch action.
    const ringOffset = ped.root.position.subtract(playerPos)
    ringOffset.y = 0
    const desiredRadius = 10 + ped.fear * 6
    const currentRadius = Math.max(0.001, ringOffset.length())
    const radialDir = ringOffset.scale(1 / currentRadius)
    const targetPos = playerPos.add(radialDir.scale(desiredRadius))
    const move = targetPos.subtract(ped.root.position)
    move.y = 0
    if (move.lengthSquared() > 0.001) {
      ped.root.position.addInPlace(move.scale(Math.min(1, dt * 1.9)))
    }
    const look = playerPos.subtract(ped.root.position)
    look.y = 0
    if (look.lengthSquared() > 0.001) {
      ped.root.lookAt(ped.root.position.add(look.normalize()))
    }
    if (ped.curiosity > 0.52) {
      ped.phone.isVisible = true
    }
  }

  private spawnPedestrians(): void {
    const paths = this.createSidewalkPaths()
    for (let i = 0; i < 42; i += 1) {
      const path = paths[i % paths.length]
      const start = path[i % path.length].clone()
      const root = new TransformNode(`pedRoot_${i}`, this.scene)
      root.position = start

      const body = MeshBuilder.CreateCapsule(
        `pedBody_${i}`,
        { radius: 0.28, height: 1.66, tessellation: 6 },
        this.scene,
      )
      body.parent = root
      body.position.y = 0.83
      const bodyMat = new StandardMaterial(`pedBodyMat_${i}`, this.scene)
      bodyMat.diffuseColor = new Color3(0.08 + Math.random() * 0.12, 0.08, 0.09 + Math.random() * 0.12)
      body.material = bodyMat

      const phone = MeshBuilder.CreateBox(`pedPhone_${i}`, { width: 0.08, height: 0.14, depth: 0.015 }, this.scene)
      phone.parent = root
      phone.position.set(0.17, 1.15, 0.15)
      const phoneMat = new StandardMaterial(`pedPhoneMat_${i}`, this.scene)
      phoneMat.diffuseColor = new Color3(0.08, 0.08, 0.08)
      phoneMat.emissiveColor = new Color3(0.14, 0.4, 1)
      phone.material = phoneMat
      phone.isVisible = false

      this.pedestrians.push({
        root,
        body,
        bodyMat,
        phone,
        sidewalkPath: path,
        waypointIndex: (i + 1) % path.length,
        walkSpeed: 1.1 + Math.random() * 1.1,
        fear: Math.random(),
        curiosity: Math.random(),
        state: 'WALK',
        reportCooldown: Math.random() * 3,
      })
    }
  }

  private createSidewalkPaths(): Vector3[][] {
    return [
      [new Vector3(-76, 0, -20), new Vector3(76, 0, -20), new Vector3(76, 0, -24), new Vector3(-76, 0, -24)],
      [new Vector3(-76, 0, 20), new Vector3(76, 0, 20), new Vector3(76, 0, 24), new Vector3(-76, 0, 24)],
      [new Vector3(-20, 0, -76), new Vector3(-24, 0, -76), new Vector3(-24, 0, 76), new Vector3(-20, 0, 76)],
      [new Vector3(20, 0, -76), new Vector3(24, 0, -76), new Vector3(24, 0, 76), new Vector3(20, 0, 76)],
      [new Vector3(-62, 0, -62), new Vector3(-38, 0, -62), new Vector3(-38, 0, -38), new Vector3(-62, 0, -38)],
      [new Vector3(38, 0, 38), new Vector3(62, 0, 38), new Vector3(62, 0, 62), new Vector3(38, 0, 62)],
    ]
  }
}
