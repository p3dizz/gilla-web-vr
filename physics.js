import { Vector3 } from './vendor/three.module.min.js';

export const v3 = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
export function box(x, y, z, w, h, d) {
  return { min: v3(x - w / 2, y - h / 2, z - d / 2), max: v3(x + w / 2, y + h / 2, z + d / 2) };
}

// Return the shortest separation vector, including the case where the centre is inside.
export function sphereContact(p, radius, b) {
  const closest = p.clone().clamp(b.min, b.max);
  const normal = p.clone().sub(closest);
  const distance = normal.length();
  if (distance >= radius) return null;
  if (distance > 1e-7) return { normal: normal.divideScalar(distance), depth: radius - distance };
  const faces = [
    [p.x - b.min.x, v3(-1, 0, 0)], [b.max.x - p.x, v3(1, 0, 0)],
    [p.y - b.min.y, v3(0, -1, 0)], [b.max.y - p.y, v3(0, 1, 0)],
    [p.z - b.min.z, v3(0, 0, -1)], [b.max.z - p.z, v3(0, 0, 1)],
  ];
  faces.sort((a, c) => a[0] - c[0]);
  return { normal: faces[0][1], depth: radius + faces[0][0] };
}

export function sweepSphere(from, to, radius, colliders) {
  const distance = from.distanceTo(to);
  const steps = Math.max(1, Math.ceil(distance / (radius * .55)));
  const step = to.clone().sub(from).divideScalar(steps);
  const position = from.clone();
  let hit = null;
  for (let i = 0; i < steps; i++) {
    position.add(step);
    for (let pass = 0; pass < 2; pass++) {
      for (const collider of colliders) {
        const contact = sphereContact(position, radius, collider);
        if (contact) {
          position.addScaledVector(contact.normal, contact.depth + .00005);
          hit = { collider, normal: contact.normal };
        }
      }
    }
  }
  return { position, hit };
}

export function createHandState() { return { anchor: null, collider: null, last: null, held: false }; }
export function resetHand(state) { Object.assign(state, createHandState()); }

// An anchored hand is fixed in world space: its tracking-space motion moves the rig.
export function solveHand(state, target, grip, colliders, radius = .105) {
  if (state.anchor) {
    const near = sphereContact(target, radius + .13, state.collider);
    const reachable = target.distanceTo(state.anchor) < 1.15;
    if (reachable && (grip || (!state.held && near))) {
      if (grip) state.held = true;
      return { correction: state.anchor.clone().sub(target), position: state.anchor.clone(), contact: true };
    }
    resetHand(state);
  }
  const from = state.last || target;
  const result = sweepSphere(from, target, radius, colliders);
  state.last = result.position.clone();
  if (result.hit) {
    state.anchor = result.position.clone();
    state.collider = result.hit.collider;
    state.held = grip;
    return { correction: result.position.clone().sub(target), position: result.position, contact: true };
  }
  return { correction: v3(), position: target.clone(), contact: false };
}

export function moveBody(position, delta, headOffset, colliders) {
  const next = position.clone();
  const steps = Math.max(1, Math.ceil(delta.length() / .1));
  const step = delta.clone().divideScalar(steps);
  const normals = [];
  for (let i = 0; i < steps; i++) {
    next.add(step);
    for (let pass = 0; pass < 2; pass++) {
      const height = Math.max(.65, headOffset.y);
      for (const y of [.22, Math.max(.25, height - .58), height]) {
        const centre = next.clone().add(v3(headOffset.x, y, headOffset.z));
        const radius = y === height ? .18 : .22;
        for (const collider of colliders) {
          const contact = sphereContact(centre, radius, collider);
          if (contact) {
            const correction = contact.normal.clone().multiplyScalar(contact.depth + .00005);
            next.add(correction);
            centre.add(correction);
            normals.push(contact.normal);
          }
        }
      }
    }
  }
  return { position: next, normals, grounded: normals.some(n => n.y > .55) };
}

export function launchVelocity(history, max = 8.5) {
  if (!history.length) return v3();
  let duration = 0;
  const velocity = v3();
  for (const item of history) { velocity.add(item.delta); duration += item.dt; }
  return velocity.divideScalar(Math.max(duration, .016)).multiplyScalar(1.12).clampLength(0, max);
}
