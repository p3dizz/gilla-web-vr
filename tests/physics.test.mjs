import test from 'node:test';
import assert from 'node:assert/strict';
import { v3, box, sweepSphere, sphereContact, solveHand, createHandState, moveBody, launchVelocity } from '../physics.js';

const floor = box(0, -.5, 0, 100, 1, 100);
const wall = box(0, 2, -2, 10, 4, .2);

test('fast hands cannot tunnel through a thin wall', () => {
  const result = sweepSphere(v3(0, 1, 2), v3(0, 1, -6), .1, [wall]);
  assert.ok(result.hit);
  assert.ok(result.position.z >= -1.8001);
});
test('body lands on a platform after a large fall', () => {
  const platform = box(0, 1.9, 0, 4, .2, 4);
  const result = moveBody(v3(0, 7, 0), v3(0, -10, 0), v3(0, 1.6, 0), [floor, platform]);
  assert.ok(result.grounded);
  assert.ok(result.position.y >= 1.999 && result.position.y < 2.01);
});
test('body slides along a wall without crossing it', () => {
  const result = moveBody(v3(0, 0, 0), v3(3, 0, -6), v3(0, 1.6, 0), [floor, wall]);
  assert.ok(result.position.x > 2.9);
  assert.ok(result.position.z > -1.69);
});
test('a hand moving in air never propels the player', () => {
  const state = createHandState();
  solveHand(state, v3(0, 1, 0), true, [floor]);
  const result = solveHand(state, v3(0, 1.5, -1), true, [floor]);
  assert.equal(result.contact, false);
  assert.equal(result.correction.length(), 0);
});
test('a planted palm propels the body opposite a stroke', () => {
  const state = createHandState();
  solveHand(state, v3(0, .06, 0), false, [floor]);
  const stroke = solveHand(state, v3(0, .07, .3), false, [floor]);
  assert.ok(stroke.contact);
  assert.ok(stroke.correction.z < -.29);
  assert.ok(stroke.correction.y > 0);
});
test('grip holds a wall anchor and releasing grip detaches it', () => {
  const state = createHandState();
  solveHand(state, v3(0, 1, -1.85), true, [wall]);
  const pull = solveHand(state, v3(0, .6, -1.55), true, [wall]);
  assert.ok(pull.contact);
  assert.ok(pull.correction.y > .39);
  const release = solveHand(state, v3(0, .6, -1.3), false, [wall]);
  assert.equal(release.contact, false);
});
test('a palm lifts free from a floor without sticking to the air', () => {
  const state = createHandState();
  solveHand(state, v3(0, .06, 0), false, [floor]);
  assert.equal(solveHand(state, v3(0, .5, 0), false, [floor]).contact, false);
});
test('release carries recent momentum and clamps unsafe spikes', () => {
  const launch = launchVelocity([{ delta: v3(0, .2, -.3), dt: .05 }, { delta: v3(0, .15, -.3), dt: .05 }]);
  assert.ok(launch.y > 3 && launch.z < -6);
  assert.ok(launchVelocity([{ delta: v3(100, 100, 100), dt: .001 }]).length() <= 8.50001);
});
test('contact resolves a sphere embedded in solid geometry', () => {
  const contact = sphereContact(v3(0, -.05, 0), .1, floor);
  assert.ok(contact.normal.y > .99);
  assert.ok(contact.depth >= .149);
});
