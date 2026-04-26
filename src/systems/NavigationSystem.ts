import { Vector3 } from '@babylonjs/core'
import type { CityEventKind } from './CityEventManager'

type Node = {
  id: string
  pos: Vector3
  links: string[]
}

const GRID = [-56, -12, 0, 12, 56]

export class NavigationSystem {
  private readonly nodes = new Map<string, Node>()

  constructor() {
    this.buildGridGraph()
  }

  findPath(start: Vector3, goal: Vector3, eventKind: CityEventKind): Vector3[] {
    const startNode = this.findNearestNode(start)
    const goalNode = this.findNearestNode(goal)
    if (!startNode || !goalNode) return [start, goal]
    const blocked = eventKind === 'police-crackdown' ? new Set(['0,-12', '12,0', '-12,0']) : new Set<string>()
    const open = new Set<string>([startNode.id])
    const came = new Map<string, string>()
    const g = new Map<string, number>([[startNode.id, 0]])
    const f = new Map<string, number>([[startNode.id, this.h(startNode.pos, goalNode.pos)]])
    while (open.size > 0) {
      let current = [...open][0]
      for (const candidate of open) {
        if ((f.get(candidate) ?? 1e9) < (f.get(current) ?? 1e9)) current = candidate
      }
      if (current === goalNode.id) {
        const points = this.reconstruct(came, current).map((id) => this.nodes.get(id)!.pos.clone())
        return [start, ...points, goal]
      }
      open.delete(current)
      const node = this.nodes.get(current)
      if (!node) continue
      for (const nextId of node.links) {
        if (blocked.has(nextId)) continue
        const next = this.nodes.get(nextId)
        if (!next) continue
        const tentative = (g.get(current) ?? 1e9) + Vector3.Distance(node.pos, next.pos)
        if (tentative < (g.get(nextId) ?? 1e9)) {
          came.set(nextId, current)
          g.set(nextId, tentative)
          f.set(nextId, tentative + this.h(next.pos, goalNode.pos))
          open.add(nextId)
        }
      }
    }
    return [start, goal]
  }

  findFlankPoint(playerPos: Vector3, eventKind: CityEventKind): Vector3 {
    const path = this.findPath(Vector3.Zero(), playerPos, eventKind)
    return path[Math.max(1, path.length - 2)] ?? playerPos
  }

  getNodes(): Vector3[] {
    return [...this.nodes.values()].map((node) => node.pos.clone())
  }

  private buildGridGraph(): void {
    for (const x of GRID) {
      for (const z of GRID) {
        const id = `${x},${z}`
        const links: string[] = []
        for (const dx of [-1, 1]) {
          const nx = GRID[GRID.indexOf(x) + dx]
          if (nx !== undefined) links.push(`${nx},${z}`)
        }
        for (const dz of [-1, 1]) {
          const nz = GRID[GRID.indexOf(z) + dz]
          if (nz !== undefined) links.push(`${x},${nz}`)
        }
        this.nodes.set(id, { id, pos: new Vector3(x, 0, z), links })
      }
    }
  }

  private findNearestNode(pos: Vector3): Node | null {
    let best: Node | null = null
    let bestDist = Number.POSITIVE_INFINITY
    for (const node of this.nodes.values()) {
      const d = Vector3.DistanceSquared(node.pos, pos)
      if (d < bestDist) {
        bestDist = d
        best = node
      }
    }
    return best
  }

  private reconstruct(came: Map<string, string>, current: string): string[] {
    const out = [current]
    let c = current
    while (came.has(c)) {
      c = came.get(c)!
      out.unshift(c)
    }
    return out
  }

  private h(a: Vector3, b: Vector3): number {
    return Math.abs(a.x - b.x) + Math.abs(a.z - b.z)
  }
}
