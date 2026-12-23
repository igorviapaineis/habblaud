import './dom.mjs';
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import * as T from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
// uso: node people.mjs <pessoa> [...]. Grava <pessoa>.glb e <pessoa>.json (tom de pele, cabelo e contas) em OUT
const SRC = '../src', OUT = process.env.OUT ?? '../out';
/** Lado do atlas do corpo e da cabeça; triângulos da versão vista de longe. */
const SIZE = +(process.env.SIZE ?? 768), FAR = 2200;
mkdirSync(OUT, { recursive: true });
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
export const fbx = (p) => { const b = readFileSync(p); return new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), ''); };
/** TGA sem compressão, de baixo para cima ou de cima para baixo, em RGB(A). */
function tga(p) {
  const b = readFileSync(p), w = b.readUInt16LE(12), h = b.readUInt16LE(14), n = b[16] / 8, at = 18 + b[0], down = !!(b[17] & 32);
  if (b[2] !== 2) throw new Error(`${p}: TGA tipo ${b[2]}`);
  const o = Buffer.alloc(w * h * n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = at + ((down ? y : h - 1 - y) * w + x) * n, j = (y * w + x) * n; o[j] = b[i + 2]; o[j + 1] = b[i + 1]; o[j + 2] = b[i]; if (n === 4) o[j + 3] = b[i + 3]; }
  return sharp(o, { raw: { width: w, height: h, channels: n } });
}
/** Marca, estampa e tatuagem que não entram: cada trecho do corpo (x0, y0, x1, y1) é coberto pelo que está a (dx, dy). */
const COVER = {
  Male_Adult_17: [[0.515, 0.49, 0.57, 0.52, -0.1, 0]],
  Male_Adult_09: [[0.435, 0.525, 0.595, 0.685, 0, -0.41], [0.53, 0.775, 0.6, 0.84, -0.15, 0], [0.08, 0.73, 0.135, 0.835, 0.075, 0]],
  Female_Adult_08: [[0.42, 0.465, 0.59, 0.635, 0, -0.36]],
  Pilot_Female_02: [[0.29, 0.69, 0.385, 0.83, 0.1, -0.2], [0.605, 0.69, 0.715, 0.83, -0.1, -0.2]],
};
const cover = (name, px, n) => {
  const from = Buffer.from(px);
  for (const [x0, y0, x1, y1, dx, dy] of COVER[name] ?? []) for (let y = Math.round(y0 * n); y < y1 * n; y++) for (let x = Math.round(x0 * n); x < x1 * n; x++) {
    const edge = Math.min(x / n - x0, x1 - x / n, y / n - y0, y1 - y / n) * n, k = Math.min(1, Math.max(0, edge / (n * 0.018))), o = (y * n + x) * 3, s = ((y + Math.round(dy * n)) * n + x + Math.round(dx * n)) * 3;
    for (let c = 0; c < 3; c++) px[o + c] = from[o + c] * (1 - k) + from[s + c] * k;
  }
};
const R = new T.Matrix4();
/** Versão de longe: os mesmos vértices, com menos triângulos, numa peça à parte (o navegador junta as duas). */
const far = () => (doc) => {
  for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
    if (prim.getMaterial().getName() !== 'corpo') continue;
    const at = prim.getAttribute('POSITION').getArray(), index = new Uint32Array(prim.getIndices().getArray());
    const [few] = MeshoptSimplifier.simplify(index, Float32Array.from(at), 3, FAR * 3, 0.05, ['Prune']);
    const twin = doc.createPrimitive().setMaterial(doc.createMaterial('longe'));
    for (const k of prim.listSemantics()) twin.setAttribute(k, prim.getAttribute(k));
    mesh.addPrimitive(twin.setIndices(doc.createAccessor().setType('SCALAR').setArray(few).setBuffer(doc.getRoot().listBuffers()[0])));
  }
};
export async function person(name) {
  const dir = `${SRC}/av/${name}`, files = readdirSync(dir), tex = (k) => files.find((f) => new RegExp(`^[fm]\\d+_${k}\\.tga$`).test(f));
  const root = fbx(`${dir}/${name}.fbx`); root.updateMatrixWorld(true);
  let mesh; root.traverse((o) => o.isSkinnedMesh && (mesh ??= o));
  const g = mesh.geometry, bones = mesh.skeleton.bones, mats = [].concat(mesh.material).map((m) => m.name.replace(/^.*_/, ''));
  // giro da raiz (Z para cima vira Y para cima) sem a escala: os ossos passam a metros
  let base = bones[0]; while (base.isBone) base = base.parent;
  R.extractRotation(base.matrixWorld);
  const inv = new T.Matrix4().copy(mesh.matrixWorld);
  const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene(name);
  const arm = doc.createNode('rig'), q = new T.Quaternion().setFromRotationMatrix(R); scene.addChild(arm);
  const all = []; base.traverse((o) => o.isBone && all.push(o));
  const node = new Map(), named = new Map(all.map((b) => [b.name, b]));
  for (const b of all) { const first = !b.parent?.isBone, bp = b.position.clone().multiplyScalar(0.01), bq = b.quaternion.clone(); if (first) { bp.applyQuaternion(q); bq.premultiply(q); } const n = doc.createNode(b.name).setTranslation(bp.toArray()).setRotation(bq.toArray()); node.set(b, n); (node.get(b.parent) ?? arm).addChild(n); }
  const world = (b) => { const m = new T.Matrix4().compose(b.position.clone().multiplyScalar(0.01), b.quaternion, new T.Vector3(1, 1, 1)); let p = b.parent; while (p?.isBone) { m.premultiply(new T.Matrix4().compose(p.position.clone().multiplyScalar(0.01), p.quaternion, new T.Vector3(1, 1, 1))); p = p.parent; } return m.premultiply(R); };
  const skin = doc.createSkin('skin').setSkeleton(node.get(all[0])), ibm = new Float32Array(bones.length * 16);
  bones.forEach((b, i) => { const own = named.get(b.name); if (!own) throw new Error('osso sem par: ' + b.name); skin.addJoint(node.get(own)); world(own).invert().toArray(ibm, i * 16); });
  skin.setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(ibm).setBuffer(buf));
  // região de cada triângulo pelo osso que mais pesa: a cor da roupa só entra na parte de cima
  const A = g.attributes, count = A.position.count, bone = new Array(count);
  for (let i = 0; i < count; i++) { let k = 0; for (let j = 1; j < 4; j++) if (A.skinWeight.getComponent(i, j) > A.skinWeight.getComponent(i, k)) k = j; bone[i] = bones[A.skinIndex.getComponent(i, k)].name; }
  const lists = { body: [], hair: [] }, part = new Uint8Array(count);
  for (const { start, count: n, materialIndex } of g.groups) for (let i = start; i < start + n; i++) { part[i] = ['body', 'head', 'opacity'].indexOf(mats[materialIndex]); if (part[i] === 255) continue; lists[part[i] === 2 ? 'hair' : 'body'].push(i); }
  const p = new T.Vector3(), nm = new T.Matrix3().getNormalMatrix(inv);
  const uvOut = [1e9, -1e9];
  const build = (list) => {
    const pos = new Float32Array(list.length * 3), nor = new Float32Array(list.length * 3), uv = new Float32Array(list.length * 2), ji = new Uint8Array(list.length * 4), jw = new Uint8Array(list.length * 4);
    list.forEach((i, o) => {
      p.fromBufferAttribute(A.position, i).applyMatrix4(inv).multiplyScalar(0.01).toArray(pos, o * 3);
      p.fromBufferAttribute(A.normal, i).applyMatrix3(nm).normalize().toArray(nor, o * 3);
      let u = A.uv.getX(i), v = 1 - A.uv.getY(i); uvOut[0] = Math.min(uvOut[0], u, v); uvOut[1] = Math.max(uvOut[1], u, v);
      if (part[i] !== 2) u = (u + part[i]) / 2; uv[o * 2] = u; uv[o * 2 + 1] = v;
      const w = [0, 1, 2, 3].map((j) => A.skinWeight.getComponent(i, j)), s = w.reduce((a, b) => a + b, 0) || 1, r = w.map((x) => Math.round((x / s) * 255)); r[0] += 255 - r.reduce((a, b) => a + b, 0);
      for (let j = 0; j < 4; j++) { ji[o * 4 + j] = r[j] ? A.skinIndex.getComponent(i, j) : 0; jw[o * 4 + j] = r[j]; }
    });
    const acc = (type, a, norm = false) => doc.createAccessor().setType(type).setArray(a).setNormalized(norm).setBuffer(buf);
    return doc.createPrimitive().setAttribute('POSITION', acc('VEC3', pos)).setAttribute('NORMAL', acc('VEC3', nor)).setAttribute('TEXCOORD_0', acc('VEC2', uv)).setAttribute('JOINTS_0', acc('VEC4', ji)).setAttribute('WEIGHTS_0', acc('VEC4', jw, true));
  };
  // atlas: corpo à esquerda, cabeça à direita; o alfa diz onde a roupa de cima pode ser tingida
  const N = SIZE, raw = async (k, n = N) => tga(`${dir}/${tex(k)}`).resize(n, n, { kernel: 'lanczos3' }).removeAlpha().raw().toBuffer();
  const [body, head, bn, hn] = await Promise.all([raw('body_color'), raw('head_color'), raw('body_normal', N / 2), raw('head_normal', N / 2)]);
  cover(name, body, N);
  const mask = new Uint8Array(N * N), hand = [];
  const TOP = /Spine|Clavicle|UpperArm|Forearm|Neck/, HAND = /Hand|Finger/;
  const fill = (i, value) => {
    const P = [0, 1, 2].map((j) => [A.uv.getX(i + j) * N, (1 - A.uv.getY(i + j)) * N]), [a, b, c] = P, d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    if (!d) return;
    const X = P.map((q) => q[0]), Y = P.map((q) => q[1]);
    for (let y = Math.max(0, Math.floor(Math.min(...Y)) - 1); y <= Math.min(N - 1, Math.max(...Y) + 1); y++) for (let x = Math.max(0, Math.floor(Math.min(...X)) - 1); x <= Math.min(N - 1, Math.max(...X) + 1); x++) {
      const s = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d, t = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d, e = 0.03;
      if (s >= -e && t >= -e && s + t <= 1 + e) { mask[y * N + x] = value; }
    }
  };
  const key = (i) => `${A.uv.getX(i).toFixed(4)},${A.uv.getY(i).toFixed(4)}`, up = new Map(), find = (k) => { let r = k; while (up.get(r) !== r) r = up.get(r); up.set(k, r); return r; };
  const tris = []; for (let i = 0; i < count; i += 3) if (part[i] === 0) tris.push(i);
  for (const i of tris) { const k = [0, 1, 2].map((j) => key(i + j)); for (const x of k) if (!up.has(x)) up.set(x, x); up.set(find(k[1]), find(k[0])); up.set(find(k[2]), find(k[0])); }
  const votes = new Map(); for (const i of tris) { const r = find(key(i)), v = votes.get(r) ?? votes.set(r, [0, 0, 0, 0]).get(r), P = [0, 1, 2].map((j) => [A.uv.getX(i + j), A.uv.getY(i + j)]); v[HAND.test(bone[i]) ? 1 : TOP.test(bone[i]) ? 2 : 3] += Math.abs((P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[2][0] - P[0][0]) * (P[1][1] - P[0][1])); }
  for (const i of tris) { const v = votes.get(find(key(i))); fill(i, v.indexOf(Math.max(...v))); if (HAND.test(bone[i])) for (let j = 0; j < 3; j++) hand.push(Math.min(N - 1, Math.floor((1 - A.uv.getY(i + j)) * N)) * N + Math.min(N - 1, Math.floor(A.uv.getX(i + j) * N))); }
  // unha não é pano, mesmo quando a mão divide o pedaço com a manga
  for (const i of tris) if ([0, 1, 2].every((j) => /Finger/.test(bone[i + j]))) fill(i, 1);
  // a marca passa um pouco da borda de cada pedaço: na costura, o filtro da textura não traz o que está ao lado
  for (let k = 0; k < Math.round(N / 170); k++) { const old = mask.slice(); for (let o = N; o < mask.length - N; o++) if (!old[o]) mask[o] = old[o - 1] || old[o + 1] || old[o - N] || old[o + N]; }
  // pele: metade do alfa; pano que recebe a cor do agente: alfa cheio
  const lab = (o, from = body) => { const [r, gg, b] = [from[o], from[o + 1], from[o + 2]].map((x) => (x / 255) ** 2.2); const X = 0.4124 * r + 0.3576 * gg + 0.1805 * b, Y = 0.2126 * r + 0.7152 * gg + 0.0722 * b, Z = 0.0193 * r + 0.1192 * gg + 0.9505 * b, f = (t) => Math.cbrt(t + 1e-4); return [116 * f(Y) - 16, 500 * (f(X / 0.9505) - f(Y)), 200 * (f(Y) - f(Z / 1.089))]; };
  const med = (l) => l.sort((x, y) => x - y)[l.length >> 1], hs = hand.map((o) => lab(o * 3)), ref = [0, 1, 2].map((k) => med(hs.map((h) => h[k])));
  // o rosto tem tom próprio: a mediana do que olha para a frente, abaixo da testa
  const face = [], hb0 = world(all.find((b) => b.name === 'Bip01_Head')).elements;
  for (let i = 0; i < count; i++) if (part[i] === 1 && bone[i] === 'Bip01_Head') { p.fromBufferAttribute(A.normal, i).applyMatrix3(nm).normalize(); if (p.z < 0.45) continue; p.fromBufferAttribute(A.position, i).applyMatrix4(inv).multiplyScalar(0.01); if (p.y > hb0[13] + 0.1 || p.y < hb0[13] - 0.03) continue; const x = Math.min(N - 1, Math.floor(A.uv.getX(i) * N)), y = Math.min(N - 1, Math.floor((1 - A.uv.getY(i)) * N)); face.push(lab((y * N + x) * 3, head)); }
  const fref = [0, 1, 2].map((k) => med(face.map((h) => h[k])));
  const soft = (v, a, b) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return 1 - t * t * (3 - 2 * t); };
  const skinOf = (l, r) => soft(Math.hypot(l[1] - r[1], l[2] - r[2]), 9, 17) * soft(Math.abs(l[0] - r[0]), 18, 38);
  // no rosto, a boca, o corado e o brilho também são pele: só o que é mais escuro ou sem cor (olho, sobrancelha) fica de fora
  const faceOf = ([L, A, B]) => skinOf([L > fref[0] ? fref[0] + (L - fref[0]) * 0.45 : L, A > fref[1] ? fref[1] + (A - fref[1]) * 0.35 : A, B], fref);
  const atlas = Buffer.alloc(N * 2 * N * 4), top = [0, 0, 0, 0];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const o = y * N + x, l = lab(o * 3), skinny = Math.hypot(l[1] - ref[1], l[2] - ref[2]) < 9 && Math.abs(l[0] - ref[0]) < 32;
    let a = o * 3, d = (y * N * 2 + x) * 4; const cloth = mask[o] === 2 && !skinny;
    atlas.set([body[a], body[a + 1], body[a + 2], cloth ? 255 : 1 + Math.round((mask[o] === 1 || mask[o] === 2 || skinny ? skinOf(l, ref) : 0) * 127)], d); if (cloth) { top[0] += body[a]; top[1] += body[a + 1]; top[2] += body[a + 2]; top[3]++; }
    d += N * 4; atlas.set([head[a], head[a + 1], head[a + 2], 1 + Math.round(faceOf(lab(a, head)) * 127)], d);
  }
  const H = N / 2, nrm = Buffer.alloc(H * 2 * H * 3);
  for (let y = 0; y < H; y++) { bn.copy(nrm, y * H * 6, y * H * 3, (y + 1) * H * 3); hn.copy(nrm, y * H * 6 + H * 3, y * H * 3, (y + 1) * H * 3); }
  const webp = async (n, s, o) => doc.createTexture(n).setMimeType('image/webp').setImage(await s.webp(o).toBuffer());
  const colour = await webp('cor', sharp(atlas, { raw: { width: N * 2, height: N, channels: 4 } }), { quality: 84, alphaQuality: 70, exact: true });
  const relief = await webp('relevo', sharp(nrm, { raw: { width: H * 2, height: H, channels: 3 } }), { quality: 82 });
  const hair = lists.hair.length ? await webp('fios', tga(`${dir}/${tex('opacity_color')}`).resize(N / 2, N / 2), { quality: 82, alphaQuality: 90, exact: true }) : null;
  const mb = doc.createMaterial('corpo').setBaseColorTexture(colour).setNormalTexture(relief).setRoughnessFactor(0.8).setMetallicFactor(0);
  const m = doc.createMesh(name).addPrimitive(build(lists.body).setMaterial(mb));
  if (hair) m.addPrimitive(build(lists.hair).setMaterial(doc.createMaterial('fios').setBaseColorTexture(hair).setAlphaMode('MASK').setDoubleSided(true).setRoughnessFactor(0.6).setMetallicFactor(0)));
  const hip = world(all.find((b) => b.name === 'Bip01')).elements[13], hd = world(all.find((b) => b.name === 'Bip01_Head')).elements[13];
  const hb = world(all.find((b) => b.name === 'Bip01_Head')).elements, lo = [9, 9, 9], hi = [-9, -9, -9];
  for (let i = 0; i < count; i++) if (part[i] && bone[i] === 'Bip01_Head') { p.fromBufferAttribute(A.position, i).applyMatrix4(inv).multiplyScalar(0.01).toArray().forEach((v, k) => { if (p.y > hb[13] + 0.05) { lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); } }); }
  // cor do cabelo: o alto da cabeça
  const crown = [];
  for (let i = 0; i < count; i++) if (part[i] === 1 && bone[i] === 'Bip01_Head') { p.fromBufferAttribute(A.position, i).applyMatrix4(inv).multiplyScalar(0.01); if (p.y < hi[1] - 0.05) continue; const x = Math.min(N - 1, Math.floor(A.uv.getX(i) * N)), y = Math.min(N - 1, Math.floor((1 - A.uv.getY(i)) * N)); crown.push([0, 1, 2].map((k) => head[(y * N + x) * 3 + k])); }
  const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const mean = (l) => [0, 1, 2].map((k) => med(l.map((c) => c[k])));
  // a pele em RGB: a mediana do que ficou marcado no rosto
  const flesh = []; for (let o = 0; o < N * N; o += 7) if (atlas[(Math.floor(o / N) * N * 2 + N + (o % N)) * 4 + 3] > 120) flesh.push([head[o * 3], head[o * 3 + 1], head[o * 3 + 2]]);
  const facts = { skin: hex(mean(flesh)), hair: hex(mean(crown)) };
  m.setExtras({ skin: mean(flesh), skull: [...lo, ...hi].map((v) => +v.toFixed(3)), hip: +hip.toFixed(4), head: +hd.toFixed(4), top: top.slice(0, 3).map((v) => Math.round(v / (top[3] || 1))) });
  arm.addChild(doc.createNode('pessoa').setMesh(m).setSkin(skin));
  await doc.transform(weld(), dedup(), prune({ keepLeaves: true }), far(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const glb = await io.writeBinary(doc); writeFileSync(`${OUT}/${name}.glb`, glb);
  await sharp(atlas, { raw: { width: N * 2, height: N, channels: 4 } }).removeAlpha().jpeg({ quality: 80 }).toFile(`${OUT}/${name}_atlas.jpg`);
  await sharp(atlas, { raw: { width: N * 2, height: N, channels: 4 } }).extractChannel(3).extract({ left: 0, top: 0, width: N, height: N }).jpeg().toFile(`${OUT}/${name}_mask.jpg`);
  writeFileSync(`${OUT}/${name}.json`, JSON.stringify(facts));
  console.log(name, JSON.stringify(facts), 'KB', Math.round(glb.length / 1024), 'cor', Math.round(colour.getImage().length / 1024), 'relevo', Math.round(relief.getImage().length / 1024), 'fios', Math.round((hair?.getImage().length ?? 0) / 1024), 'uv', uvOut.map((v) => v.toFixed(2)).join(), JSON.stringify(m.getExtras()), 'tri', count / 3);
}
if (process.argv[1].endsWith('people.mjs')) for (const n of process.argv.slice(2)) await person(n);
