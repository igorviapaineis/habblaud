// superfícies que ladrilham (cor e relevo) e as camadas de padrão que recebem a cor da peça
import { mkdirSync, existsSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import sharp from 'sharp';
const H = { headers: { 'User-Agent': 'asset-fetch/1.0' } }, OUT = '../out/tiles'; mkdirSync(OUT, { recursive: true }); mkdirSync('../src/tex', { recursive: true });
const want = ['laminate_floor_02', 'herringbone_parquet', 'red_brick', 'beige_wall_001', 'painted_plaster_wall', 'teak_veneer', 'walnut_veneer_02', 'rough_linen', 'leather_white', 'dirty_carpet', 'poly_wool_herringbone', 'marble_01', 'terrazzo_tiles', 'sparse_grass', 'wood_floor', 'concrete_pavement', 'asphalt_02', 'granite_tile'];
await Promise.all(want.map(async (k) => { const f = await (await fetch('https://api.polyhaven.com/files/' + k, H)).json(); await Promise.all([['Diffuse', 'cor'], ['nor_gl', 'nor']].map(async ([m, n]) => { const p = `../src/tex/${k}_${n}.jpg`; if (existsSync(p)) return; const key = f[m] ? m : Object.keys(f).find((x) => /diff|col/i.test(x)); const r = await fetch(f[key]['1k'].jpg.url, H); writeFileSync(p, Buffer.from(await r.arrayBuffer())); })); }));
const raw = async (k, n, px) => sharp(`../src/tex/${k}_${n}.jpg`).resize(px, px, { kernel: 'lanczos3' }).removeAlpha().raw().toBuffer();
const kb = [];
// cinza com média conhecida: a cor da sala entra por cima
const grey = async (k, px, gain) => { const a = await raw(k, 'cor', px), o = Buffer.alloc(px * px * 3); let m = 0; const l = new Float32Array(px * px); for (let i = 0; i < l.length; i++) m += l[i] = 0.2126 * a[i * 3] + 0.7152 * a[i * 3 + 1] + 0.0722 * a[i * 3 + 2]; m /= l.length; for (let i = 0; i < l.length; i++) o.fill(Math.max(0, Math.min(255, 215 * (1 + (l[i] / m - 1) * gain))), i * 3, i * 3 + 3); return sharp(o, { raw: { width: px, height: px, channels: 3 } }); };
const save = async (name, colour, k, px = 512) => { const c = await colour.webp({ quality: 80 }).toBuffer(), n = await sharp(`../src/tex/${k}_nor.jpg`).resize(px, px).webp({ quality: 84 }).toBuffer(); writeFileSync(`${OUT}/${name}.webp`, c); writeFileSync(`${OUT}/${name}_n.webp`, n); kb.push([name, Math.round(c.length / 1024), Math.round(n.length / 1024)].join(' ')); };
// leva a cor média até `hex`, guardando o claro e escuro (`gain`) e um pouco da variação de cor (`keep`)
const tone = async (k, px, hex, gain, keep) => { const a = await raw(k, 'cor', px), n = px * px, t = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), m = [0, 0, 0], o = Buffer.alloc(n * 3); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) m[c] += a[i * 3 + c] / n; const lm = 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2];
  for (let i = 0; i < n; i++) { const p = [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]], l = 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]; for (let c = 0; c < 3; c++) o[i * 3 + c] = Math.max(0, Math.min(255, t[c] * (1 + gain * (l / lm - 1)) + keep * (p[c] - l - m[c] + lm))); } return sharp(o, { raw: { width: px, height: px, channels: 3 } }); };
const photo = (k, px = 1024, f = (s) => s) => f(sharp(`../src/tex/${k}_cor.jpg`).resize(px, px));
await Promise.all([
  save('wood', photo('laminate_floor_02'), 'laminate_floor_02'), save('wood_dark', photo('herringbone_parquet'), 'herringbone_parquet'), save('brick', photo('red_brick'), 'red_brick'),
  save('plaster', await grey('beige_wall_001', 512, 1), 'beige_wall_001'), save('carpet', await grey('dirty_carpet', 512, 0.5), 'dirty_carpet'), save('rug', await grey('poly_wool_herringbone', 512, 0.6), 'poly_wool_herringbone'),
  save('marble', await tone('marble_01', 1024, '#c9c2b6', 0.9, 0.35), 'marble_01'), save('terrazzo', await tone('terrazzo_tiles', 1024, '#cfcac2', 0.7, 0.7), 'terrazzo_tiles'), save('grass', await tone('sparse_grass', 1024, '#66794b', 0.75, 0.4), 'sparse_grass'), save('sidewalk', await tone('concrete_pavement', 1024, '#b7b0a4', 0.8, 0.5), 'concrete_pavement'), save('street', await tone('asphalt_02', 1024, '#5c5e63', 0.6, 0.4), 'asphalt_02'),
]);
// camadas: inclinação em x e y (0,5 = plano) e tom com média 0,5
const PX = 512, LAYERS = [['paintwork', 'beige_wall_001'], ['grain', 'teak_veneer'], ['weave', 'rough_linen'], ['felt', 'poly_wool_herringbone'], ['leather', 'leather_white'], ['pile', 'dirty_carpet']];
const strip = Buffer.alloc(PX * PX * 3 * LAYERS.length); const std = {};
for (const [i, [name, k]] of LAYERS.entries()) {
  const [c, n] = await Promise.all([raw(k, 'cor', PX), raw(k, 'nor', PX)]); let m = 0, s = 0; const l = new Float32Array(PX * PX);
  for (let j = 0; j < l.length; j++) m += l[j] = (0.2126 * c[j * 3] + 0.7152 * c[j * 3 + 1] + 0.0722 * c[j * 3 + 2]) / 255; m /= l.length;
  for (let j = 0; j < l.length; j++) s += (l[j] / m - 1) ** 2; s = Math.sqrt(s / l.length); std[name] = +s.toFixed(3);
  for (let j = 0; j < l.length; j++) { const nx = n[j * 3] / 127.5 - 1, ny = n[j * 3 + 1] / 127.5 - 1, nz = Math.max(0.3, n[j * 3 + 2] / 127.5 - 1), o = (i * PX * PX + j) * 3; const b = (v) => Math.max(0, Math.min(255, Math.round((0.5 + v * 0.5) * 255))); strip[o] = b(-nx / nz); strip[o + 1] = b(-ny / nz); strip[o + 2] = b((l[j] / m - 1) / (s * 3)); }
}
const p = await sharp(strip, { raw: { width: PX, height: PX * LAYERS.length, channels: 3 } }).webp({ quality: 90, smartSubsample: true }).toBuffer(); writeFileSync(`${OUT}/patterns.webp`, p);
console.log(kb.join(' | '), '| padrões', Math.round(p.length / 1024), JSON.stringify(std));
