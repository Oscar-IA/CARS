import {
  ArcRotateCamera,
  Color3,
  RenderTargetTexture,
  Scene,
  StandardMaterial,
  Vector3,
} from '@babylonjs/core'

type CctvNode = {
  camera: ArcRotateCamera
  focus: Vector3
}

export class CinematicMediaManager {
  private readonly scene: Scene
  private readonly captureTexture: RenderTargetTexture
  private readonly cctvNodes: CctvNode[]
  private readonly billboardMats: StandardMaterial[] = []
  private interferenceTime = 0
  private forcedFlashTimer = 0

  constructor(scene: Scene) {
    this.scene = scene
    this.cctvNodes = this.createCctvNodes()
    this.captureTexture = this.createCaptureTexture()
    this.attachBillboards()
  }

  update(dt: number, playerPos: Vector3, playerSpeedKmh: number): void {
    this.interferenceTime += dt
    this.forcedFlashTimer = Math.max(0, this.forcedFlashTimer - dt)
    if (playerSpeedKmh > 90) {
      const node = this.pickClosestNode(playerPos)
      this.captureTexture.activeCamera = node.camera
      node.camera.setTarget(Vector3.Lerp(node.focus, playerPos, 0.75))
    }

    this.billboardMats.forEach((mat, idx) => {
      const n = Math.sin(this.interferenceTime * 18 + idx * 1.7)
      const forcedPulse = this.forcedFlashTimer > 0 ? 1 + Math.sin(this.interferenceTime * 35) * 0.4 : 0
      const scan = 1.15 + Math.max(0, n) * 0.5 + forcedPulse
      mat.emissiveColor = new Color3(scan, scan * 0.98, scan * 1.05)
      if (mat.diffuseTexture && 'vOffset' in mat.diffuseTexture) {
        ;(mat.diffuseTexture as { vOffset: number }).vOffset = (this.interferenceTime * 0.04) % 1
      }
    })
  }

  dispose(): void {
    this.captureTexture.dispose()
    this.cctvNodes.forEach((n) => n.camera.dispose())
  }

  triggerNewsFlash(headline: string): void {
    this.forcedFlashTimer = 3.5
    void headline
  }

  private createCaptureTexture(): RenderTargetTexture {
    const rt = new RenderTargetTexture('cityNewsRT', 1024, this.scene, true)
    rt.renderList = this.scene.meshes.filter((m) => !m.name.startsWith('adBoard_'))
    rt.activeCamera = this.cctvNodes[0].camera
    rt.refreshRate = 2
    return rt
  }

  private createCctvNodes(): CctvNode[] {
    const points = [
      { pos: new Vector3(0, 18, -14), focus: new Vector3(0, 0, -12) },
      { pos: new Vector3(42, 17, 0), focus: new Vector3(40, 0, 0) },
      { pos: new Vector3(-40, 16, 24), focus: new Vector3(-24, 0, 20) },
      { pos: new Vector3(0, 22, 56), focus: new Vector3(0, 0, 42) },
    ]
    return points.map((p, idx) => {
      const cam = new ArcRotateCamera(`cctvCam_${idx}`, -Math.PI / 2, 1.2, 24, p.focus, this.scene)
      cam.setPosition(p.pos)
      return { camera: cam, focus: p.focus }
    })
  }

  private attachBillboards(): void {
    const boards = this.scene.meshes.filter((m) => m.name.startsWith('adBoard_'))
    boards.forEach((board, idx) => {
      const mat = new StandardMaterial(`cityNewsMat_${idx}`, this.scene)
      mat.diffuseTexture = this.captureTexture
      mat.emissiveTexture = this.captureTexture
      mat.emissiveColor = new Color3(1.1, 1.1, 1.18)
      board.material = mat
      this.billboardMats.push(mat)
    })
  }

  private pickClosestNode(playerPos: Vector3): CctvNode {
    let best = this.cctvNodes[0]
    let bestDist = Number.POSITIVE_INFINITY
    for (const node of this.cctvNodes) {
      const d = Vector3.DistanceSquared(node.camera.position, playerPos)
      if (d < bestDist) {
        bestDist = d
        best = node
      }
    }
    return best
  }
}
