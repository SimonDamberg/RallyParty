import * as THREE from 'three';

const at = new THREE.Vector3();

/**
 * Name tags that would cover each other on the screen: the one further away slides up until both can be read.
 * `first` is the car everybody is looking at: its tag stays where it is. Call it every frame, once the camera is in place.
 */
export function spreadTags(cars, camera, dt, first = null) {
  camera.updateMatrixWorld();
  const view = camera.matrixWorldInverse.elements;
  const [up, near] = [view[5], view[6]]; // (one step up in the world: so far up, and so much nearer, for the camera)
  const tags = [];
  for (const car of cars) {
    const tag = car.userData.label;
    if (!tag || !car.visible) continue;
    const { home, share } = tag.userData;
    at.copy(car.position).setY(car.position.y + home * car.scale.y).applyMatrix4(camera.matrixWorldInverse);
    const far = -at.z;
    const seen = far > 0.5;
    const size = car.scale.y / far / 2;
    // (a hair less than the whole tag: two that only touch may stay)
    tags.push({ tag, far, seen, scale: car.scale.y, y0: at.y, x: at.x / far, y: at.y / far, w: tag.scale.x * share[0] * size * 0.95, h: tag.scale.y * share[1] * size * 0.95, rank: car === first ? 0 : far });
  }
  tags.sort((a, b) => a.rank - b.rank);
  const set = [];
  const ease = 1 - Math.exp(-dt * 9);
  for (const a of tags) {
    let lift = 0;
    if (a.seen) {
      let y = a.y;
      for (let i = 0; i < set.length; i++) {
        const b = set[i];
        if (Math.abs(a.x - b.x) >= a.w + b.w || Math.abs(y - b.y) >= (a.h + b.h) * 0.999) continue;
        y = b.y + a.h + b.h;
        i = -1; // (up there it may meet the next one)
      }
      set.push({ x: a.x, y, w: a.w, h: a.h });
      const steep = up + y * near;
      if (y > a.y && steep > 0.15) lift = Math.min(4, (y * a.far - a.y0) / steep / a.scale);
    }
    const { userData } = a.tag;
    userData.lift += (lift - userData.lift) * ease;
    a.tag.position.y = userData.home + userData.lift;
  }
}
