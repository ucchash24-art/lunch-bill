// Turns the Khronos "Car Concept" sample (CC-BY 4.0) into two game-ready files:
//   public/models/hero.glb     body grouped by material, four free wheels
//   public/models/traffic.glb  one low-poly mesh, material class baked into vertex colour
// Download CarConcept.glb next to this script first (see CREDITS.md), then: npm run build:car
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, meshopt } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';

await MeshoptSimplifier.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const src = new URL('./CarConcept.glb', import.meta.url).pathname;
const out = n => new URL('../public/models/' + n, import.meta.url).pathname;

// The plate and steering emblem carry a logo the licence excludes; the rest is never seen.
const DROP = /License|Wiper|Emblem|Pedal|Floormat|HoodInterior|HoodUnder|InteriorDoor|RearHatch|Engine|InteriorSeatsFrame|InteriorSteering|InteriorMid|InteriorRearPanels|Handle/;
const cls = (node, mat) =>
  /Taillights$/.test(node) ? 'brake' : /Headlights/.test(node) ? 'head' : /Turnsignal/.test(node) ? 'signal'
  : /Paint 1/.test(mat) ? 'paint' : /Paint 2/.test(mat) ? 'trim' : /Glass/.test(mat) ? 'glass' : /Mirror|Rim2|Hardware/.test(mat) ? 'chrome'
  : /Rim1/.test(mat) ? 'rim' : mat === 'Brake' ? 'caliper' : /Disc/.test(mat) ? 'disc' : /Tire/.test(mat) ? 'tire' : /Interior 3/.test(mat) ? 'seat' : 'dark';

function collect(doc) {
  const groups = {};
  const visit = (node, wheel) => {
    const name = node.getName() || '';
    if (DROP.test(name)) return;
    const w = /^Wheel(Front|Rear)[LR]$/.test(name) ? name : wheel;
    const mesh = node.getMesh();
    if (mesh) for (const p of mesh.listPrimitives()) {
      const mat = p.getMaterial()?.getName() ?? '', c = cls(name, mat), key = (w && c !== 'caliper' ? w : 'Body') + '/' + c;
      const g = groups[key] ??= { pos: [], nor: [], idx: [] };
      const m = node.getWorldMatrix(), P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), I = p.getIndices(), base = g.pos.length / 3, v = [];
      let o = [0, 0, 0];
      if (w && c !== 'caliper') { const wn = doc.getRoot().listNodes().find(n => n.getName() === w); o = wn.getWorldTranslation(); g.origin = o; }
      for (let i = 0; i < P.getCount(); i++) {
        P.getElement(i, v); g.pos.push(m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12] - o[0], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13] - o[1], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14] - o[2]);
        N.getElement(i, v); const n = [m[0] * v[0] + m[4] * v[1] + m[8] * v[2], m[1] * v[0] + m[5] * v[1] + m[9] * v[2], m[2] * v[0] + m[6] * v[1] + m[10] * v[2]], l = Math.hypot(...n) || 1; g.nor.push(n[0] / l, n[1] / l, n[2] / l);
      }
      for (let i = 0; i < I.getCount(); i++) g.idx.push(base + I.getScalar(i));
    }
    node.listChildren().forEach(k => visit(k, w));
  };
  doc.getRoot().listScenes()[0].listChildren().forEach(n => visit(n, null));
  return groups;
}
async function build(file, ratioFor, merge) {
  const groups = collect(await io.read(src));
  const { Document } = await import('@gltf-transform/core');
  const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene();
  const CODES = { paint: 0, trim: 1, glass: 2, chrome: 3, rim: 4, caliper: 5, disc: 6, tire: 7, seat: 8, dark: 9, brake: 10, head: 11, signal: 12 };
  const nodes = {}; let total = 0;
  for (const [key, g] of Object.entries(groups)) {
    const [part, c] = key.split('/'); const keep = ratioFor(part, c); if (!keep) continue;
    const pos = new Float32Array(g.pos); let idx = new Uint32Array(g.idx);
    if (keep < 1) { // weld by position so panels simplify as surfaces
      const map = new Map(), remap = new Uint32Array(pos.length / 3); for (let i = 0; i < remap.length; i++) { const k = `${Math.round(pos[i * 3] * 2e3)},${Math.round(pos[i * 3 + 1] * 2e3)},${Math.round(pos[i * 3 + 2] * 2e3)}|${Math.round(g.nor[i * 3] * 2)},${Math.round(g.nor[i * 3 + 1] * 2)},${Math.round(g.nor[i * 3 + 2] * 2)}`; if (!map.has(k)) map.set(k, i); remap[i] = map.get(k); }
      idx = idx.map(i => remap[i]);
      const goal = Math.floor(idx.length * keep / 3) * 3;
[idx] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, new Float32Array(g.nor), 3, merge ? [0.4, 0.4, 0.4] : [0.8, 0.8, 0.8], null, goal, merge ? 0.12 : 0.004, merge ? ['Prune', 'Permissive'] : []);
    }
    const used = [...new Set(idx)], back = new Map(used.map((o, n) => [o, n])), P = [], N = [];
    for (const i of used) { const o = merge && g.origin ? g.origin : [0, 0, 0]; P.push(pos[i * 3] + o[0], pos[i * 3 + 1] + o[1], pos[i * 3 + 2] + o[2]); N.push(g.nor[i * 3], g.nor[i * 3 + 1], g.nor[i * 3 + 2]); }
    const acc = (a, t) => doc.createAccessor().setType(t).setArray(a).setBuffer(buf);
    const nk = part; let node = nodes[nk]; if (!node) { node = nodes[nk] = doc.createNode(part).setMesh(doc.createMesh(part)); if (g.origin && !merge) node.setTranslation(g.origin); scene.addChild(node); }
    node.getMesh().addPrimitive(doc.createPrimitive().setAttribute('POSITION', acc(new Float32Array(P), 'VEC3')).setAttribute('NORMAL', acc(new Float32Array(N), 'VEC3')).setIndices(acc(new Uint32Array([...idx].map(i => back.get(i))), 'SCALAR')).setMaterial(doc.createMaterial(c + ':' + CODES[c])));
    total += idx.length / 3; if (merge) console.log(key, idx.length / 3);
  }
  await doc.transform(prune({ keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(out(file), doc); console.log(file, total | 0, 'triangles');
}
await build('hero.glb', (p, c) => c === 'dark' ? 0.4 : c === 'caliper' ? 0.15 : c === 'rim' ? 0.35 : c === 'seat' ? 0.4 : 1, false);
// Traffic wheels are plain generated cylinders in the game, so only the body is exported.
await build('traffic.glb', (p, c) => p !== 'Body' ? 0 : ({ paint: 0.1, trim: 0.06, glass: 0.1, tire: 0.25, rim: 0.02, brake: 0.6, head: 0.5, dark: 0.02 })[c] ?? 0, true);
