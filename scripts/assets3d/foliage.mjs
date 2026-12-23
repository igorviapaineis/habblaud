// folhagem: uma textura com quatro casas (copa, arbusto, ramo de pinheiro e flores), montada com folhas recortadas das fotos
import sharp from 'sharp';
const C = 1024, OUT = process.env.OUT ?? '../out';
let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const PH = '../src/ph', FO = '../src/folha';
/** Recorte de um trecho (frações) sobre fundo preto. `up`: graus para a ponta da folha ficar para cima. */
async function cut(file, x0, y0, x1, y1, up = 0, round = false) {
  const { width: w, height: h } = await sharp(file).metadata();
  const { data, info } = await sharp(file).extract({ left: Math.round(x0 * w), top: Math.round(y0 * h), width: Math.round((x1 - x0) * w), height: Math.round((y1 - y0) * h) }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const o = Buffer.alloc(info.width * info.height * 4);
  for (let i = 0; i < info.width * info.height; i++) { const m = Math.max(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]); o.set([data[i * 3], data[i * 3 + 1], data[i * 3 + 2], Math.max(0, Math.min(255, (m - 22) * 8))], i * 4); }
  // flor: só o que cabe no círculo, sem pedaço do vizinho
  if (round) for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) if (Math.hypot(x / info.width - 0.5, y / info.height - 0.5) > 0.5) o[(y * info.width + x) * 4 + 3] = 0;
  const s = sharp(o, { raw: { width: info.width, height: info.height, channels: 4 } }).rotate(up, { background: '#0000' });
  const r = await sharp(await s.png().toBuffer()).trim({ background: '#0000', threshold: 8 }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { d: r.data, w: r.info.width, h: r.info.height };
}
/** Carimba `s` com `size` pontos de altura; o pé fica em (x, y) e a ponta vai para `a` (0 = para cima). `root`: onde fica o pé (1 = embaixo). */
function stamp(px, s, x, y, a, size, light, root = 1, tint = [1, 1, 1]) {
  const k = s.h / size, [c, n] = [Math.cos(a), Math.sin(a)], R = Math.ceil(size * 1.3 + (s.w / k)), step = Math.max(1, Math.floor(k / 2));
  for (let j = Math.max(0, Math.floor(y - R)); j < Math.min(C, y + R); j++) for (let i = Math.max(0, Math.floor(x - R)); i < Math.min(C, x + R); i++) {
    const [dx, dy] = [i - x, j - y], u = (dx * c + dy * n) * k + s.w / 2, v = (-dx * n + dy * c) * k + s.h * root;
    if (u < 0 || v < 0 || u >= s.w - step || v >= s.h - step) continue;
    let r = 0, g = 0, b = 0, al = 0, m = 0;
    for (let q = 0; q <= step; q += step) for (let p = 0; p <= step; p += step) { const o = ((Math.floor(v) + q) * s.w + Math.floor(u) + p) * 4, w = s.d[o + 3]; r += s.d[o] * w; g += s.d[o + 1] * w; b += s.d[o + 2] * w; al += w; m++; }
    if (!al) continue;
    const t = al / m / 255, o = (j * C + i) * 4, back = px[o + 3] / 255, out = t + back * (1 - t);
    [r, g, b].forEach((q, z) => { px[o + z] = Math.min(255, ((q / al) * light * tint[z] * t + px[o + z] * back * (1 - t)) / out); });
    px[o + 3] = out * 255;
  }
}
const cell = () => Buffer.alloc(C * C * 4);
/** Tufo de folhas visto de frente: as de trás escuras, as da frente claras. */
function tuft(leaves, n, size, spread, tint) {
  const px = cell();
  for (let i = 0; i < n; i++) {
    const t = i / n, r = Math.sqrt(rnd()) * (1 - t * 0.35) * C * spread, a = rnd() * Math.PI * 2;
    stamp(px, leaves[Math.floor(rnd() * leaves.length)], C / 2 + Math.sin(a) * r * 0.86, C / 2 - Math.cos(a) * r * 0.86, a + (rnd() - 0.5) * 1.5, C * size * (0.75 + rnd() * 0.5), (0.42 + t * 0.75) * (0.88 + rnd() * 0.24), 0.6, tint);
  }
  return px;
}
const T = `${FO}/island_tree_02/island_tree_02_leaves_diff_1k.jpg`, V = `${PH}/periwinkle_plant/textures/periwinkle_plant_diff_1k.jpg`, P = `${FO}/pine_tree_01/pine_tree_01_twig_diff_1k.jpg`;
const tree = await Promise.all([[0.155, 0.02, 0.345, 0.4], [0.505, 0.02, 0.66, 0.38], [0.01, 0.63, 0.19, 0.99], [0.205, 0.57, 0.38, 0.99], [0.41, 0.6, 0.58, 0.99]].map((r) => cut(T, ...r)));
const bush = await Promise.all([[0.315, 0.79, 0.615, 0.975, -62], [0.625, 0.79, 0.885, 0.975, -62], [0.14, 0.215, 0.27, 0.425, 0], [0.56, 0.26, 0.755, 0.365, -80], [0.55, 0.65, 0.75, 0.765, -80]].map((r) => cut(V, ...r)));
const [sprig] = await Promise.all([cut(P, 0.06, 0.03, 0.195, 0.415)]);
const bough = cell();
for (let i = 0; i < 12; i++) stamp(bough, sprig, C / 2 + (rnd() - 0.5) * C * 0.06, C * (1 - i * 0.062), (rnd() - 0.5) * 0.5, C * 0.24, 0.5 + i * 0.03, 0.97, [0.8, 1.08, 0.95]);
for (let i = 0; i < 18; i++) { const t = i / 18, side = i % 2 ? 1 : -1, y = C * (0.98 - t * 0.78); for (const k of [0, 1]) stamp(bough, sprig, C / 2 + side * k * C * 0.12 * (1 - t), y - k * C * 0.05, side * (0.95 - t * 0.35 - k * 0.15) + (rnd() - 0.5) * 0.2, C * (0.36 - t * 0.17) * (0.9 + rnd() * 0.2), 0.62 + t * 0.5 + rnd() * 0.12, 0.97, [0.8, 1.08, 0.95]); }
stamp(bough, sprig, C / 2, C * 0.24, 0, C * 0.23, 1.15, 0.97, [0.8, 1.08, 0.95]);
const G = `${PH}/flower_gazania/textures/flower_gazania_diff_1k.jpg`, E = `${PH}/flower_empodium/textures/flower_empodium_diff_1k.jpg`, D = `${PH}/dandelion_01/textures/dandelion_01_diff_1k.jpg`;
const blooms = await Promise.all([cut(G, 0.01, 0.65, 0.35, 0.985, 0, true), cut(V, 0.285, 0.24, 0.535, 0.49, 0, true), cut(E, 0.575, 0.5, 0.765, 0.705, 0, true), cut(D, 0.58, 0.01, 0.785, 0.25, 0, true)]);
const flowers = cell(); blooms.forEach((b, i) => stamp(flowers, b, C * (0.25 + (i % 2) * 0.5), C * (0.25 + Math.floor(i / 2) * 0.5), 0, C * 0.44, i === 2 ? 1.15 : 1, 0.5));
const cells = [tuft(tree, 420, 0.135, 0.47, [0.94, 1, 1.3]), tuft(bush, 480, 0.11, 0.48, [0.92, 1, 1.35]), bough, flowers];
// a cor passa da borda do recorte: o filtro da textura não traz preto
const done = await Promise.all(cells.map(async (px, i) => {
  const small = await sharp(px, { raw: { width: C, height: C, channels: 4 } }).resize(512, 512, { kernel: 'lanczos3' }).raw().toBuffer(), n = 512;
  for (let k = 0; k < 24; k++) { const old = Buffer.from(small); for (let o = 0; o < n * n; o++) if (old[o * 4 + 3] === 0 && !old[o * 4 + 1]) { let s = [0, 0, 0], m = 0; for (const q of [o - 1, o + 1, o - n, o + n]) if (q >= 0 && q < n * n && old[q * 4 + 1]) { for (let z = 0; z < 3; z++) s[z] += old[q * 4 + z]; m++; } if (m) for (let z = 0; z < 3; z++) small[o * 4 + z] = s[z] / m; } }
  return { input: small, raw: { width: n, height: n, channels: 4 }, left: (i % 2) * n, top: Math.floor(i / 2) * n, blend: 'over' };
}));
const all = Buffer.alloc(1024 * 1024 * 4); done.forEach(({ input, left, top }) => { for (let y = 0; y < 512; y++) input.copy(all, ((top + y) * 1024 + left) * 4, y * 512 * 4, (y + 1) * 512 * 4); });
await sharp(all, { raw: { width: 1024, height: 1024, channels: 4 } }).webp({ quality: 84, alphaQuality: 80, exact: true }).toFile(`${OUT}/foliage.webp`);
await sharp(`${OUT}/foliage.webp`).flatten({ background: '#9fc4e0' }).jpeg({ quality: 85 }).toFile('../shots/foliage.jpg');
