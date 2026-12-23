// móveis: um arquivo só, com todas as peças no mesmo atlas (um material para tudo)
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dequantize, meshopt, prune, simplify, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
// peça: [modelo, nós, triângulos no fim, tamanho no atlas]
const LIST = {
  armchair: ['modern_arm_chair_01', /./, 2600, 512], lounge: ['mid_century_lounge_chair', /./, 2600, 512], coffee: ['modern_coffee_table_01', /./, 1200, 512],
  lamp: ['desk_lamp_arm_01', /./, 3600, 256, 0.02], ficus: ['potted_plant_01', /stem|pot$|leaves/, 6500, 512], philodendron: ['potted_plant_02', /./, 5000, 512], aloe: ['potted_plant_04', /./, 1800, 512],
  pachira: ['pachira_aquatica_01', /_d$/, 6500, 512], calathea: ['calathea_orbifolia_01', /_a$/, 2600, 512], credenza: ['modern_wooden_cabinet', /./, 3600, 512, 0.2], cabinet: ['drawer_cabinet', /./, 3200, 512],
  books: ['book_encyclopedia_set_01', /./, 1800, 512, 1], steeldesk: ['metal_office_desk', /./, 2800, 512], pads: ['office_notepads', /./, 400, 256],
  streetlamp: ['street_lamp_01', /./, 1500, 256, 0.02], gardentable: ['outdoor_table_chair_set_01', /table$/, 1200, 256], gardenchair: ['outdoor_table_chair_set_01', /chair_01$/, 1500, 256], rock: ['rock_07', /./, 260, 256, 0.1],
};
const slots = new Map(), S = 512, COLS = 6; const parts = [];
const slotOf = (key, px) => { if (!slots.has(key)) slots.set(key, { px, key }); return slots.get(key); };
const done = {};
for (const [name, [model, nodes, tris, px, error = 0.03]] of Object.entries(LIST)) {
  const d = await io.read(`../src/ph/${model}/${model}.gltf`), r = d.getRoot();
  for (const n of r.listNodes()) if (n.getMesh() && !nodes.test(n.getName())) n.setMesh(null);
  let total = 0; const prims = []; for (const n of r.listNodes()) if (n.getMesh()) for (const p of n.getMesh().listPrimitives()) { if (/glass|bulb/.test(p.getMaterial().getName())) { p.dispose(); continue; } prims.push(p); total += p.getIndices().getCount() / 3; }
  for (const p of prims) for (const s of p.listSemantics()) if (!['POSITION', 'NORMAL', 'TEXCOORD_0'].includes(s)) p.setAttribute(s, null);
  await d.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: Math.min(1, tris / total), error, lockBorder: false }));
  const pos = [], nor = [], uv = [], idx = []; const mats = [];
  for (const n of r.listNodes()) { const mesh = n.getMesh(); if (!mesh) continue; const w = n.getWorldMatrix();
    for (const p of mesh.listPrimitives()) {
      const m = p.getMaterial(), slot = slotOf(`${model}/${m.getName()}`, px); slot.m ??= m; const base = pos.length / 3, A = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), T = p.getAttribute('TEXCOORD_0'), e = [], f = [], g = [];
      for (let i = 0; i < A.getCount(); i++) { A.getElement(i, e); N.getElement(i, f); T.getElement(i, g); for (const [v, out, k] of [[e, pos, 1], [f, nor, 0]]) out.push(w[0] * v[0] + w[4] * v[1] + w[8] * v[2] + k * w[12], w[1] * v[0] + w[5] * v[1] + w[9] * v[2] + k * w[13], w[2] * v[0] + w[6] * v[1] + w[10] * v[2] + k * w[14]); uv.push([slot, g[0], g[1]]); }
      for (const i of p.getIndices().getArray()) idx.push(base + i);
    } }
  // centro no chão
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; pos.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); });
  // planta: o centro é o do caule (a origem do modelo); móvel: o da caixa
  const plant = /plant|pachira|calathea/.test(model), c = plant ? [model.startsWith('pachira') ? 4 : model.startsWith('calathea') ? -1 : 0, Math.max(0, lo[1]), 0] : [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2];
  for (let i = 0; i < pos.length; i++) pos[i] -= c[i % 3];
  done[name] = { pos, nor, uv, idx, size: hi.map((v, i) => +(v - lo[i]).toFixed(2)) };
}
// atlas: casas de 512, com as de 256 em quartos
const list = [...slots.values()].sort((a, b) => b.px - a.px); let i = 0, q = 0; for (const s of list) { if (s.px === 512) { s.x = (i % COLS) * S; s.y = Math.floor(i / COLS) * S; i++; } else { const c = i + Math.floor(q / 4); s.x = (c % COLS) * S + (q % 2) * 256; s.y = Math.floor(c / COLS) * S + (Math.floor(q / 2) % 2) * 256; q++; } }
const cells = i + Math.ceil(q / 4), W = COLS * S, HH = Math.ceil(cells / COLS) * S, PAD = 6;
const layer = async (get, k, bg) => sharp({ create: { width: W * k, height: HH * k, channels: 3, background: bg } }).composite((await Promise.all(list.map(async (s) => { const b = await get(s.m); if (!b) return null; const pad = PAD * k; return { input: await sharp(Buffer.from(b)).removeAlpha().resize(s.px * k - pad * 2, s.px * k - pad * 2, { fit: 'fill' }).extend({ top: pad, bottom: pad, left: pad, right: pad, extendWith: 'copy' }).png().toBuffer(), left: s.x * k, top: s.y * k }; }))).filter(Boolean));
const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene('props');
const tex = async (n, s, o) => doc.createTexture(n).setMimeType('image/webp').setImage(await s.webp(o).toBuffer());
const mat = doc.createMaterial('props').setBaseColorTexture(await tex('cor', await layer((m) => m.getBaseColorTexture()?.getImage(), 1, '#888888'), { quality: 82 })).setNormalTexture(await tex('relevo', await layer((m) => m.getNormalTexture()?.getImage(), 0.5, '#8080ff'), { quality: 84 })).setMetallicRoughnessTexture(await tex('brilho', await layer((m) => m.getMetallicRoughnessTexture()?.getImage(), 0.5, '#ffb000'), { quality: 80 })).setDoubleSided(true).setMetallicFactor(1).setRoughnessFactor(1);
for (const [name, g] of Object.entries(done)) {
  const uv = new Float32Array(g.uv.length * 2); g.uv.forEach(([s, u, v], k) => { const w = s.px - PAD * 2; uv[k * 2] = (s.x + PAD + u * w) / W; uv[k * 2 + 1] = (s.y + PAD + v * w) / HH; });
  const acc = (t, a) => doc.createAccessor().setType(t).setArray(a).setBuffer(buf);
  scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(doc.createPrimitive().setMaterial(mat).setIndices(acc('SCALAR', new Uint32Array(g.idx))).setAttribute('POSITION', acc('VEC3', new Float32Array(g.pos))).setAttribute('NORMAL', acc('VEC3', new Float32Array(g.nor))).setAttribute('TEXCOORD_0', acc('VEC2', uv)))));
}
await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
const glb = await io.writeBinary(doc); writeFileSync('../out/props.glb', glb);
await (await layer((m) => m.getBaseColorTexture()?.getImage(), 0.5, '#888888')).jpeg().toFile('../out/props_atlas.jpg');
console.log('KB', Math.round(glb.length / 1024), 'atlas', W, HH, doc.getRoot().listTextures().map((t) => t.getName() + ' ' + Math.round(t.getImage().length / 1024)).join(), JSON.stringify(Object.fromEntries(Object.entries(done).map(([k, g]) => [k, [g.idx.length / 3, ...g.size]]))));
