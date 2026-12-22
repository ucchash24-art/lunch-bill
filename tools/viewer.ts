/** Dev-only contact sheet: /viewer.html?m=kairo,nyx&pose=idle&yaw=0.5 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadModel, sculptMaterial, type Palette } from '../src/engine/model';
import { RunnerRig, type AnimIn } from '../src/characters/animator';
import { FIGHTER } from '../src/characters/roster';
import { palette } from '../src/characters/skins';
const q = new URLSearchParams(location.search), ms = (q.get('m') ?? 'kairo').split(','), W = innerWidth, H = innerHeight;
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(W, H); r.toneMapping = THREE.ACESFilmicToneMapping; document.body.append(r.domElement);
const sc = new THREE.Scene(); sc.background = new THREE.Color(0x7fa4cf); sc.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture; sc.environmentIntensity = 0.55;
const sun = new THREE.DirectionalLight(0xfff0dd, 2.6); sun.position.set(-3, 5, -6); sc.add(sun);
const cam = new THREE.PerspectiveCamera(28, W / H, 0.1, 400), z = Number(q.get('z') ?? 1), gap = Number(q.get('gap') ?? 2.6);
cam.position.set(0, 0.2, -(ms.length * gap * 1.02) / (cam.aspect * 0.5) / z); cam.lookAt(0, Number(q.get('ly') ?? 0.1), 0);
await Promise.all(ms.map(async (m, i) => {
  const l = await loadModel(m), x = -(i - (ms.length - 1) / 2) * gap, f = FIGHTER[m];
  if (f) { const rig = new RunnerRig(m, l, sculptMaterial(palette(m, 'default'))); rig.root.position.x = x; sc.add(rig.root); const p = (q.get('pose') ?? 'idle') as AnimIn['preview']; const a: AnimIn = { st: q.get('st') ?? 'fly', stT: Number(q.get('t') ?? 0), stD: 1, step: Number(q.get('step') ?? 0), wind: 0.2, act: 0.1, speed: Number(q.get('sp') ?? 0), cruise: 25, boosting: false, guard: q.has('guard'), evading: false, evX: 1, yaw: Number(q.get('yaw') ?? 0.4), pitch: 0, slip: 0, cast: 'q', rushing: false, near: false, preview: q.has('st') || q.has('sp') || q.has('guard') ? undefined : p }; for (let k = 0; k < 90; k++) rig.update(a, 0.016); }
  else { const me = new THREE.Mesh(l[0]!.geo, sculptMaterial([0x888888, 0x222222, 0x5a6b7d, 0x2a2f3a, 0x9aa4b0, 0xff7a2a, 0x15181f, 0xe8b04a] as Palette)); const b = l[0]!.geo.boundingSphere!; me.scale.setScalar(1.6 / b.radius); me.position.x = x; me.rotation.y = Number(q.get('yaw') ?? 0.4); sc.add(me); }
}));
r.render(sc, cam); document.title = 'ready';
