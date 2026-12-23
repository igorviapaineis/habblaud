import './dom.mjs';
import { writeFileSync } from 'node:fs';
import * as T from 'three';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, resample } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { fbx } from './people.mjs';
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const FPS = 20, FACE = /Eye|Jaw|Tongue|Lip|Mouth|Masseter|Nose|Caninus|Cheek|Footsteps/;
/** nome no escritório: [arquivo, segundos no máximo, começo] */
const LIST = {
  m_sit: ['m_sit_table_idle_neutral_01'], f_sit: ['f_sit_table_idle_neutral_01'], m_work: ['m_work_table'], m_idle: ['m_idle_neutral_02'], f_idle: ['f_idle_neutral_02'],
  m_talk: ['m_gestic_talk_neutral_01'], m_walk: ['m_walk_neutral_01'], f_walk: ['f_walk_neutral_01'],
};
const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene('motion'), nodes = new Map(), info = {};
for (const [name, [file, max = 14, from = 0]] of Object.entries(LIST)) {
  const src = fbx(`../src/anim/${file}.fbx`), clip = src.animations[0]; src.updateMatrixWorld(true);
  let rootBone; src.traverse((o) => { if (o.name === 'Bip01') rootBone ??= o; });
  const by = new Map(clip.tracks.map((t) => [t.name, t])), walk = /walk|run/.test(file);
  const pos = by.get('Bip01.position'), end = clip.duration;
  let len = Math.min(max, end - from);
  const rots = clip.tracks.filter((t) => /^Bip01.*quaternion$/.test(t.name) && !FACE.test(t.name));
  const sample = new Map(rots.map((t) => [t, t.createInterpolant(new Float32Array(4))])), sp = pos.createInterpolant(new Float32Array(3));
  // laço: o fim mais parecido com o começo, e o que sobrar de diferença some num cruzamento
  const at = (t, time) => { const v = sample.get(t).evaluate(time); return new T.Quaternion(v[0], v[1], v[2], v[3]).normalize(); };
  if (!walk && end - from > max) { let best = 1e9; const a = rots.map((t) => at(t, from)); for (let e = from + max * 0.7; e < Math.min(end - 0.7, from + max * 1.2); e += 0.1) { let d = 0; rots.forEach((t, i) => (d += a[i].angleTo(at(t, e)))); if (d < best) { best = d; len = e - from; } } }
  const mix = walk ? 0 : 0.6, n = Math.max(2, Math.round(len * FPS)), times = new Float32Array(n + 1).map((_, i) => (i / n) * len);
  const wrap = (time) => { const back = len - time; return mix && back < mix && from + len + mix <= end + 1e-3 ? null : back < mix && mix ? (mix - back) / mix : 0; };
  const anim = doc.createAnimation(name), input = doc.createAccessor().setType('SCALAR').setArray(times).setBuffer(buf);
  const put = (bone, path, type, out) => { const b = nodes.get(bone) ?? nodes.set(bone, doc.createNode(bone)).get(bone); if (!b.__in) { scene.addChild(b); b.__in = true; } const s = doc.createAnimationSampler().setInput(input).setOutput(doc.createAccessor().setType(type).setArray(out).setBuffer(buf)); anim.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(b).setTargetPath(path).setSampler(s)); };
  for (const t of rots) {
    const out = new Float32Array((n + 1) * 4), first = at(t, from); let prev = null;
    for (let i = 0; i <= n; i++) { let q = at(t, from + times[i]); const back = len - times[i]; if (mix && back < mix) q.slerp(at(t, Math.max(0, from - back)).dot(q) < 0 ? first.clone() : first, (1 - back / mix) ** 2 * (3 - 2 * (1 - back / mix))); if (prev && prev.dot(q) < 0) q = new T.Quaternion(-q.x, -q.y, -q.z, -q.w); prev = q; q.toArray(out, i * 4); }
    put(t.name.split('.')[0], 'rotation', 'VEC4', out);
  }
  // quadril em metros; no andar, o avanço sai do clipe e vira a velocidade dele
  const P = (time) => new T.Vector3(...sp.evaluate(time)).multiplyScalar(0.01), p0 = P(from), p1 = P(from + len), travel = p1.clone().sub(p0);
  const out = new Float32Array((n + 1) * 3), hips = [];
  for (let i = 0; i <= n; i++) { const p = P(from + times[i]), back = len - times[i]; if (walk) p.addScaledVector(travel, -times[i] / len).sub(new T.Vector3(p0.x, 0, p0.z)); else { p.sub(new T.Vector3(p0.x, 0, p0.z)); if (mix && back < mix) p.lerp(new T.Vector3(0, p0.y, 0), (1 - back / mix) ** 2 * (3 - 2 * (1 - back / mix))); } p.toArray(out, i * 3); hips.push(p.y); }
  put('Bip01', 'translation', 'VEC3', out);
  let hip = rootBone.position.y * 0.01;
  info[name] = { s: +len.toFixed(2), hip: +(hips.reduce((a, b) => a + b, 0) / hips.length).toFixed(3), rest: +hip.toFixed(3), ...(walk ? { speed: +(Math.hypot(travel.x, travel.z) / len).toFixed(3) } : {}) };
}
scene.setExtras(info);
await doc.transform(resample({ tolerance: 0.0015 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
const glb = await io.writeBinary(doc); writeFileSync('../out/motion.glb', glb); console.log('KB', Math.round(glb.length / 1024), JSON.stringify(info));
