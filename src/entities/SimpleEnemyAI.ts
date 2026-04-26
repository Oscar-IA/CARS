import { Color3, Mesh, MeshBuilder, StandardMaterial, Vector3 } from '@babylonjs/core'

export class SimpleEnemyAI {
  private readonly mesh: Mesh
  private readonly waypoints: Vector3[]
  private waypointIndex = 0

  constructor(
    scene: import('@babylonjs/core').Scene,
    waypoints: Vector3[],
    spawnPoint?: Vector3,
  ) {
    this.waypoints = waypoints
    this.mesh = MeshBuilder.CreateBox('enemyCar', { width: 2, height: 1, depth: 4 }, scene)
    const material = new StandardMaterial('enemyCarMat', scene)
    material.diffuseColor = new Color3(0.02, 0.16, 0.24)
    material.emissiveColor = new Color3(0.03, 0.5, 0.62)
    this.mesh.material = material
    this.mesh.position = (spawnPoint ?? waypoints[0]).clone()
  }

  update(dt: number, playerPos: Vector3): void {
    const toPlayer = playerPos.subtract(this.mesh.position)
    const distance = toPlayer.length()
    let target = this.waypoints[this.waypointIndex]

    if (distance < 20) {
      // Side-impact behavior when close to player.
      const lateral = Vector3.Cross(toPlayer.normalize(), Vector3.Up()).scale(5)
      target = playerPos.add(lateral)
    } else if (Vector3.Distance(this.mesh.position, target) < 2) {
      this.waypointIndex = (this.waypointIndex + 1) % this.waypoints.length
      target = this.waypoints[this.waypointIndex]
    }

    const step = target.subtract(this.mesh.position)
    if (step.lengthSquared() > 0.0001) {
      const velocity = step.normalize().scale(dt * 18)
      this.mesh.position.addInPlace(velocity)
      this.mesh.lookAt(this.mesh.position.add(step))
    }
  }

  getPosition(): Vector3 {
    return this.mesh.position.clone()
  }

  dispose(): void {
    this.mesh.dispose()
  }
}
