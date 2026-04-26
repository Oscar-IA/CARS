import { Vector3 } from '@babylonjs/core'

export function computeMenuOrbitPosition(target: Vector3, orbitTime: number): Vector3 {
  const orbitRadius = 6.6
  const orbitHeight = 1.35
  return target.add(
    new Vector3(
      Math.cos(orbitTime) * orbitRadius,
      orbitHeight + Math.sin(orbitTime * 0.65) * 0.22,
      Math.sin(orbitTime) * orbitRadius,
    ),
  )
}
