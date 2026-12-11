import * as THREE from './vendor/three.module.min.js';
import { v3, box, createHandState, resetHand, solveHand, moveBody, launchVelocity } from './physics.js';

const $ = id => document.getElementById(id);
const canvas = $('world');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
} catch (error) {
  $('load-error').hidden = false;
  $('error-detail').textContent = `Для игры нужен WebGL 2. Попробуй Meta Quest Browser, Edge или Chrome. ${error.message}`;
  throw error;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.xr.setFramebufferScaleFactor(1);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#a8c8a4');
scene.fog = new THREE.Fog('#a8c8a4', 22, 68);
const camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, .05, 110);
const rig = new THREE.Group();
rig.add(camera);
scene.add(rig);
const hemi = new THREE.HemisphereLight('#f5f3cb', '#365846', 2.5);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#ffe7ab', 3.2);
sun.position.set(12, 25, 8);
scene.add(sun);
const fill = new THREE.DirectionalLight('#bbdcb5', .7);
fill.position.set(-12, 7, -10);
scene.add(fill);

let seed = 23711;
function random() { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }
const materials = new Map();
function material(color, extra = {}) {
  const key = color + JSON.stringify(extra);
  if (!materials.has(key)) materials.set(key, new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: .94, ...extra }));
  return materials.get(key);
}
const geometries = {
  box: new THREE.BoxGeometry(1, 1, 1),
  sphere: new THREE.IcosahedronGeometry(1, 1),
  rock: new THREE.IcosahedronGeometry(1, 0),
  trunk: new THREE.CylinderGeometry(.72, 1, 1, 7),
  cone: new THREE.ConeGeometry(1, 1, 7),
  disc: new THREE.CylinderGeometry(1, 1, 1, 32),
};
function mesh(type, color, x, y, z, sx = 1, sy = 1, sz = 1, parent = scene, extra = {}) {
  const object = new THREE.Mesh(geometries[type], material(color, extra));
  object.position.set(x, y, z);
  object.scale.set(sx, sy, sz);
  parent.add(object);
  return object;
}
const colliders = [];
function solid(x, y, z, w, h, d, color = '#8a6844', parent = scene) {
  const object = mesh('box', color, x, y, z, w, h, d, parent);
  colliders.push(box(x, y, z, w, h, d));
  return object;
}
function label(text, { width = 768, height = 256, bg = '#183a30', fg = '#d4f57a', font = 65 } = {}) {
  const c = document.createElement('canvas'); c.width = width; c.height = height;
  const context = c.getContext('2d');
  context.fillStyle = bg; context.fillRect(0, 0, width, height);
  context.fillStyle = fg; context.textAlign = 'center'; context.textBaseline = 'middle';
  context.font = `800 ${font}px Arial`;
  const lines = text.split('\n');
  lines.forEach((line, i) => context.fillText(line, width / 2, height / 2 + (i - (lines.length - 1) / 2) * font * 1.45, width * .91));
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return { canvas: c, context, texture };
}
function sign(text, x, y, z, w = 3, h = 1, rotation = 0) {
  const texture = label(text).texture;
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide }));
  plane.position.set(x, y, z); plane.rotation.y = rotation; scene.add(plane); return plane;
}
function batchChildren(parent) {
  const groups = new Map();
  for (const child of [...parent.children]) {
    if (child.isGroup) batchChildren(child);
    if (!child.isMesh || child.isInstancedMesh || Array.isArray(child.material)) continue;
    const key = child.geometry.uuid + child.material.uuid;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(child);
  }
  for (const objects of groups.values()) {
    if (objects.length < 2) continue;
    const instances = new THREE.InstancedMesh(objects[0].geometry, objects[0].material, objects.length);
    objects.forEach((object, i) => { object.updateMatrix(); instances.setMatrixAt(i, object.matrix); parent.remove(object); });
    instances.computeBoundingSphere(); parent.add(instances);
  }
}

// Original low-poly forest, with the same boxes used for rendering and collisions.
solid(0, -.5, 0, 90, 1, 90, '#6e8854');
mesh('disc', '#8e9a64', 0, .005, 0, 14.5, .025, 14.5);
mesh('disc', '#a0a270', 0, .025, 9.8, 3, .035, 3);
mesh('disc', '#284d3f', 0, .048, 9.8, 2.6, .016, 2.6);
const spawnRing = new THREE.Mesh(new THREE.RingGeometry(2.3, 2.38, 48), new THREE.MeshBasicMaterial({ color: '#d4f57a', side: THREE.DoubleSide }));
spawnRing.rotation.x = -Math.PI / 2; spawnRing.position.set(0, .064, 9.8); scene.add(spawnRing);
solid(0, 5.5, 0, 2.3, 11, 2.3, '#65543a');
for (let i = 0; i < 5; i++) {
  const angle = i * Math.PI * 2 / 5;
  mesh('rock', '#65543a', Math.cos(angle) * 1.4, .5, Math.sin(angle) * 1.4, 1.4, .65, 1.1);
}
function canopy(x, y, z, scale, color) {
  for (let i = 0; i < 4; i++) {
    mesh('rock', color, x + (random() - .5) * scale * .8, y + random() * scale * .25, z + (random() - .5) * scale * .8, scale * (.7 + random() * .3), scale * .36, scale * (.65 + random() * .3));
  }
}
canopy(0, 12, 0, 6.3, '#477c4e');
canopy(1, 13.8, -1, 4, '#70974f');
const platformData = [
  [-6, 1.2, 0, 3.8, 3.2], [-6, 2.5, -4, 3.8, 3.2], [-2, 3.6, -5, 4.2, 3],
  [3, 4.6, -4, 4, 3.5], [5, 3.2, 1, 3.5, 3.5], [1, 2.1, 4, 4, 3], [-3, 1.1, 6, 3, 2.5],
];
for (const [x, y, z, w, d] of platformData) {
  solid(x, y - .14, z, w, .28, d, '#aa8052');
  for (let k = 0; k < Math.floor(w / .4); k++) mesh('box', '#bd9463', x - w / 2 + .17 + k * .4, y + .007, z, .035, .02, d * .97);
  solid(x, (y - .28) / 2, z, .55, y - .28, .55, '#705c3d');
  mesh('box', '#d4f57a', x, y + .02, z - d / 2 + .05, w * .96, .035, .07);
}
// Low steps introduce the hand locomotion before the higher route.
for (let i = 0; i < 4; i++) solid(-3, .13 + .13 * i, 8.7 - i * .5, 2, .26 + i * .26, .52, '#9b8257');
for (const [x, z, h] of [[-9, -5, 8], [9, -6, 10], [-12, 7, 7], [12, 7, 9], [-6, -13, 11], [7, -13, 9]]) {
  solid(x, h / 2, z, 1.2, h, 1.2, '#776143'); canopy(x, h + .7, z, 3.5, '#3c7046'); canopy(x + .4, h + 2, z, 2.7, '#5c8b49');
}
// Canyon walls bound the playspace; decorative rocks sit outside the collision walls.
solid(-20, 5, 0, 2, 12, 42, '#61745d'); solid(20, 5, 0, 2, 12, 42, '#61745d');
solid(0, 5, -20, 42, 12, 2, '#61745d'); solid(0, 5, 20, 42, 12, 2, '#61745d');
for (let i = 0; i < 48; i++) {
  const angle = i / 48 * Math.PI * 2;
  const r = 25 + random() * 5;
  const x = Math.cos(angle) * r, z = Math.sin(angle) * r;
  const h = 8 + random() * 13;
  mesh('rock', ['#637e61', '#75906a', '#506f59'][i % 3], x, h * .35, z, 4 + random() * 4, h * .7, 5 + random() * 4);
  mesh('trunk', '#655c43', x, h, z, .7, h * 1.3, .7);
  mesh('cone', i % 2 ? '#416749' : '#528051', x, h * 1.7, z, 3.5, 8, 3.5);
}
for (let i = 0; i < 80; i++) {
  const x = (random() - .5) * 35, z = (random() - .5) * 35;
  if (Math.hypot(x, z - 8) < 4 || Math.hypot(x, z) < 2) continue;
  const s = .12 + random() * .5;
  mesh('rock', ['#486d45', '#8fa36b', '#9bad75'][i % 3], x, .03, z, s, s * .25, s);
}
const fernGeo = new THREE.ConeGeometry(.12, .65, 3);
const grass = new THREE.InstancedMesh(fernGeo, material('#557f45'), 240);
const transform = new THREE.Object3D();
for (let i = 0; i < 240; i++) {
  const angle = random() * Math.PI * 2, r = 11 + random() * 8;
  transform.position.set(Math.cos(angle) * r, .24, Math.sin(angle) * r);
  transform.rotation.set((random() - .5) * .4, random() * Math.PI, (random() - .5) * .4);
  transform.scale.setScalar(.6 + random()); transform.updateMatrix(); grass.setMatrixAt(i, transform.matrix);
}
scene.add(grass);
const motes = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.025, 0), new THREE.MeshBasicMaterial({ color: '#efffa9' }), 36);
const moteData = Array.from({ length: 36 }, () => v3((random() - .5) * 28, 1 + random() * 11, (random() - .5) * 28));
scene.add(motes);
sign('GILLA / CANOPY', 0, 2.4, -1.18, 2, .65, Math.PI);
sign('ТОЛКАЙСЯ РУКАМИ\nGRIP — ХВАТАЙ ОПОРУ', -4.7, 1.65, 10, 2.8, .95, .35);
sign('ВЫШЕ ВЕТОК ↗', -5.8, 3.3, -5.65, 2.1, .7);
batchChildren(scene);

function makeGorilla(color, name) {
  const root = new THREE.Group(); scene.add(root);
  mesh('sphere', color, 0, .72, 0, .44, .52, .3, root);
  mesh('sphere', '#d1c69b', 0, .72, .24, .28, .32, .07, root);
  mesh('sphere', color, 0, 1.25, .03, .34, .33, .3, root);
  mesh('sphere', '#d1c69b', 0, 1.21, .255, .265, .21, .1, root);
  mesh('sphere', '#c2b38c', 0, 1.11, .33, .16, .1, .07, root);
  for (const side of [-1, 1]) {
    mesh('sphere', '#172c25', side * .105, 1.28, .34, .036, .043, .022, root);
    mesh('sphere', '#f3f5d9', side * .11, 1.294, .358, .009, .012, .008, root);
    mesh('sphere', color, side * .32, 1.25, 0, .095, .12, .08, root);
  }
  const arms = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group(); arm.position.set(side * .35, .94, 0); root.add(arm);
    mesh('sphere', color, side * .13, -.25, 0, .2, .4, .2, arm);
    mesh('sphere', color, side * .18, -.57, .1, .22, .2, .25, arm);
    arms.push(arm);
    mesh('sphere', color, side * .21, .2, 0, .22, .25, .22, root);
  }
  // A small leaf crown gives the characters a distinct original silhouette.
  mesh('cone', '#d4f57a', .07, 1.62, .01, .09, .27, .05, root).rotation.z = -.5;
  const tag = label(name, { width: 256, height: 64, font: 25, bg: '#173a30' });
  const nameplate = new THREE.Sprite(new THREE.SpriteMaterial({ map: tag.texture, depthTest: true }));
  nameplate.position.y = 1.95; nameplate.scale.set(1.05, .26, 1); root.add(nameplate);
  batchChildren(root);
  return { root, arms, color, caught: false, phase: random() * 6, name };
}
const nodes = [
  v3(-8, .001, 8), v3(0, .001, 10), v3(8, .001, 8), v3(11, .001, 0),
  v3(9, .001, -9), v3(0, .001, -11), v3(-10, .001, -8), v3(-11, .001, 0),
  ...platformData.map(([x, y, z]) => v3(x, y + .002, z)),
];
const links = nodes.map(() => []);
function link(a, b) { links[a].push(b); links[b].push(a); }
for (let i = 0; i < 8; i++) link(i, (i + 1) % 8);
for (let i = 8; i < 14; i++) link(i, i + 1);
for (const [a, b] of [[7, 8], [6, 9], [5, 10], [4, 11], [3, 12], [2, 13], [1, 14], [0, 14]]) link(a, b);
const bots = [makeGorilla('#d3a13e', 'МАНГО'), makeGorilla('#638dc0', 'БЛУ'), makeGorilla('#b58bc0', 'ЛИЛА'), makeGorilla('#d56a48', 'РУДИ')];
bots.forEach((bot, i) => { bot.node = [2, 7, 10, 5][i]; bot.previous = -1; bot.root.position.copy(nodes[bot.node]); });

const handModels = [-1, 1].map(side => {
  const root = new THREE.Group(); scene.add(root);
  mesh('sphere', '#e0b15b', 0, 0, 0, .105, .065, .12, root);
  for (let f = 0; f < 4; f++) mesh('sphere', '#cda057', (f - 1.5) * .043, 0, -.1, .024, .042, .065, root);
  mesh('sphere', '#cda057', side * -.105, 0, .015, .055, .045, .038, root);
  const cuff = mesh('box', '#283e32', 0, .01, .1, .16, .09, .07, root);
  mesh('box', '#d4f57a', 0, .058, .1, .11, .008, .03, root);
  batchChildren(root);
  const arm = mesh('sphere', '#b98c45', 0, 0, 0, .07, .07, .3);
  root.visible = false; arm.visible = false;
  return { root, arm, cuff, state: createHandState(), tracking: false, input: null, grip: false, raw: v3(), quaternion: new THREE.Quaternion() };
});
const sources = [];
for (let i = 0; i < 2; i++) {
  const grip = renderer.xr.getControllerGrip(i); rig.add(grip);
  const controller = renderer.xr.getController(i); rig.add(controller);
  const trackedHand = renderer.xr.getHand(i); rig.add(trackedHand);
  sources.push({ grip, controller, trackedHand, source: null, buttons: [] });
  controller.addEventListener('connected', event => { sources[i].source = event.data; });
  controller.addEventListener('disconnected', () => { sources[i].source = null; handModels.forEach(h => { h.tracking = false; resetHand(h.state); }); });
  controller.addEventListener('selectstart', () => { if (round.ended) startRound(); });
}
const wristTexture = label('', { width: 512, height: 256 });
const wristPanel = new THREE.Mesh(new THREE.PlaneGeometry(.27, .135), new THREE.MeshBasicMaterial({ map: wristTexture.texture, side: THREE.DoubleSide }));
wristPanel.position.set(0, .13, .1); wristPanel.rotation.x = -Math.PI / 2; handModels[0].root.add(wristPanel);
const boardTexture = label('', { width: 1024, height: 512 });
const board = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 1.35), new THREE.MeshBasicMaterial({ map: boardTexture.texture, side: THREE.DoubleSide }));
board.position.set(3.5, 2, 10); board.rotation.y = -.5; scene.add(board);
const endPanelTexture = label('', { width: 1024, height: 512 });
const endPanel = new THREE.Mesh(new THREE.PlaneGeometry(1.2, .6), new THREE.MeshBasicMaterial({ map: endPanelTexture.texture, depthTest: false }));
endPanel.renderOrder = 100; endPanel.visible = false; scene.add(endPanel);

const player = { position: v3(0, .08, 10), velocity: v3(), yaw: 0, pitch: 0, grounded: false, history: [], anchored: false };
const round = { mode: 'chase', time: 120, score: 0, started: false, ended: false, elapsed: 0 };
let selectedMode = 'chase', playing = false, xrSession = null, xrSupported = false;
let previousTime = 0, uiClock = 0, snapReady = true, toastUntil = 0, menuClock = 0, pausedForFocus = false, jumpUntil = 0;
const keys = new Set();
const descriptions = { chase: 'Ты водишь. Поймай четырёх горилл за две минуты.', escape: 'Руди охотится за тобой. Продержись две минуты.', free: 'Без таймера. Исследуй лес и тренируй перемещение руками.' };
const audio = { enabled: false, context: null };
function sound(frequency = 600, length = .12) {
  if (!audio.enabled) return;
  try {
    audio.context ||= new (window.AudioContext || window.webkitAudioContext)();
    audio.context.resume();
    const oscillator = audio.context.createOscillator(), gain = audio.context.createGain();
    oscillator.type = 'sine'; oscillator.frequency.setValueAtTime(frequency, audio.context.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(frequency * 1.4, audio.context.currentTime + length);
    gain.gain.setValueAtTime(.045, audio.context.currentTime); gain.gain.exponentialRampToValueAtTime(.001, audio.context.currentTime + length);
    oscillator.connect(gain); gain.connect(audio.context.destination); oscillator.start(); oscillator.stop(audio.context.currentTime + length);
  } catch { /* Audio is optional. */ }
}
function toast(text, duration = 2500) { $('toast').textContent = text; $('toast').classList.add('visible'); toastUntil = performance.now() + duration; }
function resetPlayer() {
  player.position.set(0, .08, 10); player.velocity.set(0, 0, 0); player.yaw = 0; player.pitch = 0; player.grounded = false;
  player.history = []; player.anchored = false;
  handModels.forEach(h => resetHand(h.state));
  rig.position.copy(player.position); rig.rotation.set(0, 0, 0);
  if (!xrSession) { camera.position.set(0, 1.62, 0); camera.rotation.set(0, 0, 0); }
  rig.updateMatrixWorld(true);
}
function startRound() {
  round.mode = selectedMode; round.time = 120; round.elapsed = 0; round.score = 0; round.started = true; round.ended = false;
  $('result').hidden = true; endPanel.visible = false; resetPlayer();
  bots.forEach((bot, i) => {
    bot.caught = false; bot.node = [2, 7, 10, 5][i]; bot.previous = -1; bot.target = null; bot.wait = .5 + i * .3;
    bot.root.position.copy(nodes[bot.node]); bot.root.scale.setScalar(1); bot.root.visible = true;
  });
  toast(round.mode === 'chase' ? 'Ты водишь! Касайся горилл рукой.' : round.mode === 'escape' ? 'Не дай Руди себя поймать!' : 'Лес твой. Начни с низких платформ.');
  updateUI(); sound(330, .2);
}
function startDesktop() {
  playing = true; pausedForFocus = false; document.body.classList.add('playing'); $('hud').hidden = false;
  startRound();
  requestLock();
}
async function requestLock() {
  if (xrSession || !playing || round.ended) return;
  try { await canvas.requestPointerLock(); } catch { $('lock-hint').hidden = false; }
}
function openMenu() {
  if (xrSession) { xrSession.end().catch(() => {}); return; }
  playing = false; round.started = false; keys.clear();
  document.exitPointerLock?.(); document.body.classList.remove('playing'); $('hud').hidden = true; $('result').hidden = true;
  handModels.forEach(h => { h.root.visible = false; h.arm.visible = false; resetHand(h.state); });
  endPanel.visible = false; rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); camera.rotation.set(0, 0, 0);
  bots.forEach(bot => { bot.root.visible = true; bot.root.scale.setScalar(1); });
}
function endRound(won) {
  if (round.ended) return;
  round.ended = true; player.velocity.set(0, 0, 0); keys.clear();
  const title = won ? (round.mode === 'escape' ? 'ТЕБЯ НЕ ДОГНАТЬ.' : 'СТАЯ ПОЙМАНА.') : (round.mode === 'escape' ? 'ПОПАЛСЯ!' : 'СТАЯ УСКОЛЬЗНУЛА.');
  const detail = round.mode === 'escape' ? `Ты продержался ${Math.floor(round.elapsed)} сек. Забирайся выше и меняй направление.` : `Поймано ${round.score} из 4. Время: ${Math.floor(round.elapsed)} сек.`;
  $('result-title').textContent = title; $('result-detail').textContent = detail;
  if (xrSession) {
    drawBoard(endPanelTexture, [title, detail, 'A ИЛИ КУРОК — ЕЩЁ РАУНД', 'X — В ГЛАВНОЕ МЕНЮ']);
    const xrCamera = renderer.xr.getCamera();
    endPanel.position.copy(xrCamera.getWorldPosition(v3())).add(v3(0, -.08, -1.55).applyQuaternion(xrCamera.getWorldQuaternion(new THREE.Quaternion())));
    endPanel.quaternion.copy(xrCamera.getWorldQuaternion(new THREE.Quaternion())); endPanel.visible = true;
  } else { document.exitPointerLock?.(); $('result').hidden = false; }
  sound(won ? 740 : 180, .4); updateUI();
}
function drawBoard(target, lines) {
  const ctx = target.context, w = target.canvas.width, h = target.canvas.height;
  ctx.fillStyle = '#15362c'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#d4f57a'; ctx.lineWidth = 5; ctx.strokeRect(14, 14, w - 28, h - 28);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  lines.forEach((text, i) => {
    ctx.fillStyle = i === 0 ? '#d4f57a' : '#e0e7ce'; ctx.font = `800 ${i === 0 ? 55 : 29}px Arial`;
    ctx.fillText(text, w / 2, h * (.23 + i * .19), w * .9);
  });
  target.texture.needsUpdate = true;
}
function updateUI() {
  const minutes = Math.floor(Math.max(0, round.time) / 60), seconds = Math.floor(Math.max(0, round.time) % 60);
  const time = round.mode === 'free' ? '∞' : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  const role = round.mode === 'chase' ? 'ТЫ ВОДИШЬ' : round.mode === 'escape' ? 'УБЕГАЙ ОТ РУДИ' : 'СВОБОДНЫЙ ЛЕС';
  $('role-label').textContent = role; $('score').textContent = round.mode === 'chase' ? `${round.score} / 4` : round.mode === 'escape' ? '↗' : '✳'; $('timer').textContent = time;
  drawBoard(wristTexture, [time, round.mode === 'chase' ? `${round.score} / 4` : 'GILLA']);
  drawBoard(boardTexture, ['GILLA / CANOPY', role, round.mode === 'chase' ? `${round.score} / 4     ${time}` : time, 'X — МЕНЮ     A — НА СТАРТ']);
}
function haptic(hand, value = .35, length = 35) {
  try { hand.input?.gamepad?.hapticActuators?.[0]?.pulse(value, length)?.catch?.(() => {}); } catch { /* Optional actuator. */ }
}
function tagBot(bot, hand) {
  bot.caught = true; round.score++; bot.wait = 0;
  toast(`${bot.name} пойман! ${round.score} / 4`); sound(480 + round.score * 90, .16);
  if (hand) haptic(hand, .7, 100);
  updateUI(); if (round.score === 4) endRound(true);
}

function updateBots(dt, t) {
  const head = getHeadPosition();
  for (let i = 0; i < bots.length; i++) {
    const bot = bots[i];
    if (bot.caught) {
      bot.root.position.y += dt * 1.7; bot.root.rotation.y += dt * 2;
      bot.root.scale.multiplyScalar(Math.exp(-dt * 2));
      if (bot.root.scale.x < .03) bot.root.visible = false;
      continue;
    }
    if (!playing) {
      const home = nodes[bot.node]; bot.root.position.copy(home);
      if (i === 0) { bot.root.position.set(6.2, .03, 7); bot.root.rotation.y = .65; bot.root.scale.setScalar(1.65); }
      else { bot.root.scale.setScalar(1); bot.root.rotation.y = Math.sin(t * .2 + i) * .8; }
      bot.root.position.y += Math.sin(t * 1.8 + bot.phase) * .035;
    } else if (!round.ended) {
      bot.wait = Math.max(0, bot.wait - dt);
      if (bot.target == null && !bot.wait) {
        const options = links[bot.node];
        let best = options[0], bestScore = -Infinity;
        for (const next of options) {
          const distance = nodes[next].distanceTo(head);
          const chasing = round.mode === 'escape' && i === 3;
          const rating = (chasing ? -distance : round.mode === 'chase' ? Math.min(distance, 16) : 0) + random() * 3 - (next === bot.previous ? 4 : 0);
          if (rating > bestScore) { bestScore = rating; best = next; }
        }
        bot.target = best; bot.from = bot.root.position.clone(); bot.progress = 0;
        bot.duration = bot.from.distanceTo(nodes[best]) / (round.mode === 'escape' && i === 3 ? 3.3 : 2.6 + i * .12);
      }
      if (bot.target !== null && bot.target !== undefined) {
        bot.progress = Math.min(1, bot.progress + dt / Math.max(.25, bot.duration));
        const target = nodes[bot.target], p = bot.progress;
        bot.root.position.lerpVectors(bot.from, target, p);
        const airborne = Math.abs(target.y - bot.from.y) > .4;
        bot.root.position.y += Math.sin(p * Math.PI) * (airborne ? 1.05 : .12);
        const direction = target.clone().sub(bot.from);
        if (direction.lengthSq() > .01) bot.root.rotation.y = Math.atan2(direction.x, direction.z);
        if (p === 1) { bot.previous = bot.node; bot.node = bot.target; bot.target = null; bot.wait = .12 + random() * .25; }
      }
      if (round.mode === 'escape' && i === 3 && round.elapsed > 3) {
        // Off the route, the chaser closes the final distance on the current level.
        const bodyTarget = head.clone().add(v3(0, -1.15, 0));
        if (Math.abs(bodyTarget.y - bot.root.position.y) < .9 && bot.root.position.distanceTo(bodyTarget) < 4.5) {
          const delta = bodyTarget.clone().sub(bot.root.position); delta.y = 0;
          const moved = moveBody(bot.root.position, delta.clampLength(0, 3.4 * dt), v3(0, 1.3, 0), colliders);
          bot.root.position.copy(moved.position); bot.target = null; bot.wait = .1;
        }
        if (bot.root.position.clone().add(v3(0, .9, 0)).distanceTo(head.clone().add(v3(0, -.3, 0))) < .78) endRound(false);
      }
      if (round.mode === 'chase' && round.elapsed > .8) {
        const chest = bot.root.position.clone().add(v3(0, .86, 0));
        if (xrSession) {
          const hand = handModels.find(h => h.tracking && h.root.position.distanceTo(chest) < .64);
          if (hand) tagBot(bot, hand);
        } else if (keys.has('KeyE') && chest.distanceTo(head) < 1.75) tagBot(bot);
      }
    }
    bot.arms.forEach((arm, j) => { arm.rotation.x = Math.sin(t * (playing ? 10 : 2) + j * Math.PI + bot.phase) * (playing ? .65 : .14); });
  }
}

function getHeadPosition() { return xrSession ? renderer.xr.getCamera().getWorldPosition(v3()) : camera.getWorldPosition(v3()); }
function setRig() { rig.position.copy(player.position); rig.rotation.set(0, player.yaw, 0); rig.updateMatrixWorld(true); }
function collideMove(delta, headOffset) {
  const result = moveBody(player.position, delta, headOffset, colliders);
  player.position.copy(result.position); player.grounded = result.grounded;
  for (const normal of result.normals) {
    const into = player.velocity.dot(normal); if (into < 0) player.velocity.addScaledVector(normal, -into);
  }
  return result;
}
function desktopMovement(dt) {
  const forward = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
  const side = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  const direction = v3(side, 0, -forward).normalize().applyAxisAngle(v3(0, 1, 0), player.yaw);
  const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 6 : 3.7;
  const blend = 1 - Math.exp(-dt * (player.grounded ? 16 : 4));
  player.velocity.x = THREE.MathUtils.lerp(player.velocity.x, direction.x * speed, blend);
  player.velocity.z = THREE.MathUtils.lerp(player.velocity.z, direction.z * speed, blend);
  if ((keys.has('Space') || performance.now() < jumpUntil) && player.grounded) { player.velocity.y = 6.2; player.grounded = false; jumpUntil = 0; }
  player.velocity.y -= 15 * dt;
  collideMove(player.velocity.clone().multiplyScalar(dt), v3(0, 1.62, 0));
  setRig(); camera.position.set(0, 1.62, 0); camera.rotation.set(player.pitch, 0, 0, 'YXZ');
  const head = getHeadPosition();
  handModels.forEach((h, i) => {
    h.root.visible = true;
    const offset = v3(i ? .3 : -.3, -.39 + Math.sin(round.elapsed * 7 + i * Math.PI) * direction.length() * .03, -.43);
    h.root.position.copy(head).add(offset.applyAxisAngle(v3(0, 1, 0), player.yaw));
    h.root.rotation.set(-.15, player.yaw, 0);
    updateArm(h, head, i);
  });
}
function updateArm(h, head, index) {
  const shoulder = head.clone().add(v3(index ? .2 : -.2, -.32, .04).applyAxisAngle(v3(0, 1, 0), player.yaw));
  const hand = h.root.position;
  const length = Math.min(1.15, shoulder.distanceTo(hand));
  h.arm.visible = h.root.visible;
  h.arm.position.copy(shoulder).lerp(hand, .5); h.arm.scale.set(.065, .065, Math.max(.05, length / 2));
  h.arm.lookAt(hand);
}
function turnRig(angle) {
  const localHead = rig.worldToLocal(getHeadPosition());
  const before = localHead.clone().applyAxisAngle(v3(0, 1, 0), player.yaw);
  const after = localHead.clone().applyAxisAngle(v3(0, 1, 0), player.yaw + angle);
  player.position.add(before.sub(after)); player.yaw += angle;
  handModels.forEach(h => resetHand(h.state)); player.history = []; player.anchored = false; setRig();
}
function xrInput(frame) {
  handModels.forEach(h => { h.tracking = false; h.input = null; });
  const reference = renderer.xr.getReferenceSpace();
  for (const input of sources) {
    const source = input.source;
    if (!source) continue;
    const index = source.handedness === 'left' ? 0 : source.handedness === 'right' ? 1 : -1;
    if (index < 0) continue;
    const h = handModels[index];
    h.input = source;
    if (source.hand && frame) {
      const joint = source.hand.get('middle-finger-metacarpal') || source.hand.get('wrist');
      const pose = frame.getJointPose(joint, reference);
      if (!pose) { resetHand(h.state); continue; }
      h.raw.set(pose.transform.position.x, pose.transform.position.y, pose.transform.position.z);
      rig.localToWorld(h.raw);
      h.quaternion.set(pose.transform.orientation.x, pose.transform.orientation.y, pose.transform.orientation.z, pose.transform.orientation.w);
      h.quaternion.premultiply(rig.quaternion);
      const thumb = frame.getJointPose(source.hand.get('thumb-tip'), reference);
      const finger = frame.getJointPose(source.hand.get('index-finger-tip'), reference);
      h.grip = !!(thumb && finger && v3(thumb.transform.position.x, thumb.transform.position.y, thumb.transform.position.z).distanceTo(v3(finger.transform.position.x, finger.transform.position.y, finger.transform.position.z)) < .032);
    } else {
      if (!input.grip.visible) { resetHand(h.state); continue; }
      input.grip.getWorldPosition(h.raw); input.grip.getWorldQuaternion(h.quaternion);
      h.raw.add(v3(0, 0, -.035).applyQuaternion(h.quaternion));
      h.grip = !!source.gamepad?.buttons[1]?.pressed;
    }
    h.tracking = true;
    const pad = source.gamepad;
    if (pad) {
      const button = n => !!pad.buttons[n]?.pressed;
      if (button(4) && !input.buttons[4]) {
        if (index === 0) { openMenu(); return; }
        else if (round.ended) startRound();
        else { resetPlayer(); toast('Ты на стартовой площадке'); }
      }
      if (index === 1) {
        const x = pad.axes.length > 2 ? pad.axes[2] : pad.axes[0] || 0;
        if (Math.abs(x) < .25) snapReady = true;
        if (Math.abs(x) > .7 && snapReady) { turnRig(-Math.sign(x) * Math.PI / 6); snapReady = false; }
      }
      input.buttons = pad.buttons.map(b => b.pressed);
    }
  }
  for (const h of handModels) if (!h.tracking) resetHand(h.state);
}
function xrMovement(dt, frame) {
  setRig();
  // Three.js normally updates this during render, after game physics.
  renderer.xr.updateCamera(camera);
  xrInput(frame);
  if (!xrSession) return;
  const head = getHeadPosition();
  const headOffset = head.clone().sub(player.position);
  const old = player.position.clone();
  const solutions = handModels.map(h => h.tracking ? solveHand(h.state, h.raw, h.grip, colliders) : null);
  const contacts = solutions.filter(s => s?.contact);
  if (contacts.length) {
    const correction = v3(); contacts.forEach(s => correction.add(s.correction)); correction.divideScalar(contacts.length).clampLength(0, .4);
    collideMove(correction, headOffset); player.velocity.set(0, 0, 0);
    const movement = player.position.clone().sub(old);
    player.history.push({ delta: movement, dt });
    while (player.history.reduce((n, item) => n + item.dt, 0) > .12 && player.history.length > 1) player.history.shift();
    if (!player.anchored) handModels.forEach((h, i) => { if (solutions[i]?.contact) haptic(h); });
  } else {
    if (player.anchored) { player.velocity.copy(launchVelocity(player.history)); player.history = []; }
    player.velocity.y -= 12 * dt;
    player.velocity.x *= Math.exp(-dt * (player.grounded ? 9 : .18));
    player.velocity.z *= Math.exp(-dt * (player.grounded ? 9 : .18));
    collideMove(player.velocity.clone().multiplyScalar(dt).clampLength(0, .4), headOffset);
  }
  player.anchored = contacts.length > 0;
  const moved = player.position.clone().sub(old);
  setRig();
  handModels.forEach((h, i) => {
    h.root.visible = h.tracking;
    if (!h.tracking) { h.arm.visible = false; return; }
    h.root.position.copy(solutions[i]?.contact ? solutions[i].position : h.raw.clone().add(moved));
    h.root.quaternion.copy(h.quaternion);
    updateArm(h, getHeadPosition(), i);
  });
}

async function checkXR() {
  if (!window.isSecureContext) {
    $('vr-label').textContent = 'ДЛЯ VR НУЖЕН HTTPS';
    $('vr-status').textContent = 'Открой опубликованный HTTPS-сайт в браузере шлема. На ПК используй localhost.'; return;
  }
  try { xrSupported = !!navigator.xr && await navigator.xr.isSessionSupported('immersive-vr'); } catch { xrSupported = false; }
  $('enter-vr').disabled = !xrSupported;
  $('vr-label').textContent = xrSupported ? 'ВОЙТИ В VR' : 'ОТКРОЙ В VR-ШЛЕМЕ';
  $('vr-status').textContent = xrSupported ? 'VR готов · Контроллеры или отслеживание рук' : 'Meta Quest Browser → этот сайт → «Войти в VR». На ПК доступен режим на экране.';
}
async function enterVR() {
  if (!xrSupported || xrSession) return;
  $('enter-vr').disabled = true;
  try {
    const session = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'], optionalFeatures: ['bounded-floor', 'hand-tracking'] });
    xrSession = session;
    session.addEventListener('end', () => {
      xrSession = null; document.body.classList.remove('xr');
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75)); renderer.setSize(innerWidth, innerHeight);
      openMenu(); checkXR();
    });
    session.addEventListener('visibilitychange', () => {
      pausedForFocus = session.visibilityState !== 'visible'; keys.clear(); player.velocity.set(0, 0, 0);
      handModels.forEach(h => resetHand(h.state)); player.history = []; player.anchored = false;
    });
    await renderer.xr.setSession(session);
    playing = true; pausedForFocus = false; document.body.classList.add('playing', 'xr'); $('hud').hidden = false;
    camera.position.set(0, 0, 0); camera.rotation.set(0, 0, 0); startRound();
  } catch (error) {
    if (xrSession) { try { await xrSession.end(); } catch {} xrSession = null; }
    $('vr-status').textContent = error.name === 'NotAllowedError' ? 'Вход отменён. Нажми ещё раз и разреши VR в браузере.' : `Не удалось войти в VR: ${error.message}`;
    $('enter-vr').disabled = !xrSupported;
  }
}

document.querySelectorAll('.mode').forEach(button => button.addEventListener('click', () => {
  selectedMode = button.dataset.mode;
  document.querySelectorAll('.mode').forEach(b => { b.classList.toggle('active', b === button); b.setAttribute('aria-pressed', String(b === button)); });
  $('mode-description').textContent = descriptions[selectedMode]; sound(350, .05);
}));
$('desktop').addEventListener('click', startDesktop);
$('enter-vr').addEventListener('click', enterVR);
$('pause').addEventListener('click', openMenu);
$('again').addEventListener('click', () => { startRound(); requestLock(); });
$('back-menu').addEventListener('click', openMenu);
$('help-button').addEventListener('click', () => { $('help').hidden = false; $('close-help').focus(); });
$('close-help').addEventListener('click', () => { $('help').hidden = true; $('help-button').focus(); });
$('help').addEventListener('click', event => { if (event.target === $('help')) $('close-help').click(); });
$('sound').addEventListener('click', () => {
  audio.enabled = !audio.enabled; $('sound-state').textContent = audio.enabled ? 'ВКЛ' : 'ВЫКЛ';
  $('sound').setAttribute('aria-label', audio.enabled ? 'Выключить звук' : 'Включить звук'); sound();
});
canvas.addEventListener('click', requestLock);
document.addEventListener('pointerlockchange', () => {
  $('lock-hint').hidden = document.pointerLockElement === canvas || !playing || round.ended;
  if (document.pointerLockElement !== canvas) keys.clear();
});
document.addEventListener('mousemove', event => {
  if (!playing || xrSession || round.ended) return;
  if (document.pointerLockElement === canvas || event.buttons === 1) {
    player.yaw -= event.movementX * .0022; player.pitch = THREE.MathUtils.clamp(player.pitch - event.movementY * .0022, -1.4, 1.4);
  }
});
document.addEventListener('keydown', event => {
  if (event.code === 'Escape') {
    if (!$('help').hidden) { $('close-help').click(); return; }
    if (playing) openMenu(); return;
  }
  if (!playing || xrSession || round.ended) return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
  keys.add(event.code);
  if (event.code === 'Space' && !event.repeat) jumpUntil = performance.now() + 180;
  if (event.code === 'KeyR' && !event.repeat) { resetPlayer(); toast('Снова на старте'); }
});
document.addEventListener('keyup', event => keys.delete(event.code));
window.addEventListener('blur', () => { keys.clear(); if (!xrSession) pausedForFocus = true; });
window.addEventListener('focus', () => { if (!xrSession) pausedForFocus = false; });
window.addEventListener('resize', () => {
  if (renderer.xr.isPresenting) return;
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight);
});
canvas.addEventListener('webglcontextlost', event => {
  event.preventDefault(); $('load-error').hidden = false; $('error-detail').textContent = 'Браузер остановил графику. Обнови страницу, чтобы вернуться в лес.';
});

function animate(time, frame) {
  const dt = Math.min(.033, Math.max(.001, (time - (previousTime || time - 16)) / 1000)); previousTime = time;
  const t = time / 1000;
  if (toastUntil && time > toastUntil) { $('toast').classList.remove('visible'); toastUntil = 0; }
  if (!playing) {
    menuClock += dt;
    rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0);
    camera.position.set(15.5 + Math.sin(menuClock * .09) * .6, 7.8, 17 + Math.cos(menuClock * .09) * .4);
    camera.lookAt(-3, 3.3, 3);
    updateBots(dt, t);
  } else if (!pausedForFocus) {
    if (!round.ended) {
      if (xrSession) xrMovement(dt, frame); else desktopMovement(dt);
      if (player.position.y < -15 || player.position.length() > 85) resetPlayer();
      round.elapsed += dt;
      if (round.mode !== 'free') { round.time = Math.max(0, 120 - round.elapsed); if (round.time === 0) endRound(round.mode === 'escape'); }
      updateBots(dt, t);
    } else if (xrSession) {
      setRig(); xrInput(frame);
    }
    uiClock += dt; if (uiClock > .25) { updateUI(); uiClock = 0; }
  }
  for (let i = 0; i < moteData.length; i++) {
    const p = moteData[i]; transform.position.set(p.x + Math.sin(t * .15 + i) * .6, p.y + Math.sin(t * .4 + i * 2) * .3, p.z + Math.cos(t * .12 + i) * .6);
    transform.rotation.set(0, t * .2, 0); transform.scale.setScalar(1); transform.updateMatrix(); motes.setMatrixAt(i, transform.matrix);
  }
  motes.instanceMatrix.needsUpdate = true;
  renderer.render(scene, camera);
}
updateUI(); checkXR();
renderer.setAnimationLoop(animate);

// Read-only diagnostics for smoke checks and bug reports; no network or analytics.
window.gilla = {
  get state() { return { playing, xr: !!xrSession, mode: round.mode, score: round.score, time: round.time, elapsed: round.elapsed, ended: round.ended, position: player.position.toArray(), head: getHeadPosition().toArray(), hands: handModels.map(h => ({ tracked: h.tracking, raw: h.raw.toArray(), position: h.root.position.toArray(), anchored: !!h.state.anchor })), grounded: player.grounded, drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles, trackedHands: handModels.filter(h => h.tracking).length, anchoredHands: handModels.filter(h => h.state.anchor).length }; },
};
