import * as CANNON from 'cannon-es'

export function createPhysicsWorld(): CANNON.World {
  return new CANNON.World({
    gravity: new CANNON.Vec3(0, -9.82, 0),
  })
}
