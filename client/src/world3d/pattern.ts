// Desenho e relevo dos materiais (specs/014-3d-personagens-e-texturas): uma textura em camadas, uma por padrão, que serve a
// tudo que é opaco. Cada ponto já traz a inclinação do relevo pronta, então uma leitura por pixel dá a cor e a luz, e de
// longe o relevo some sozinho: a média das inclinações é zero.
import { CanvasTexture, DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat } from 'three';
import { mulberry32 } from '../../../shared/hash';

const SIZE = 256;

/** Altura do relevo num ponto do ladrilho; `u` e `v` vão de 0 a 1 e emendam nas bordas. */
type Height = (u: number, v: number) => number;

/** Ruído suave que ladrilha, com `nu` por `nv` células, de 0 a 1. */
function noise(nu: number, nv: number, seed: number): Height {
  const rnd = mulberry32(seed);
  const grid = Float32Array.from({ length: nu * nv }, () => rnd());
  const at = (i: number, j: number) => grid[(((j % nv) + nv) % nv) * nu + (((i % nu) + nu) % nu)];
  const ease = (t: number) => t * t * (3 - 2 * t);
  return (u, v) => {
    const [x, y] = [u * nu, v * nv];
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [a, b] = [ease(x - i), ease(y - j)];
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  };
}

const fract = (x: number) => x - Math.floor(x);

/** Pintura: quase lisa, só o bastante para o brilho não parecer plástico. */
function paintwork(): Height {
  const [a, b] = [noise(16, 16, 3), noise(64, 64, 4)];
  return (u, v) => a(u, v) * 0.6 + b(u, v) * 0.4;
}

/** Madeira: veios ao longo de `u`, com poros finos. */
function grain(): Height {
  const [bend, wide, thin, pore] = [noise(2, 5, 7), noise(3, 26, 8), noise(5, 90, 9), noise(24, 128, 10)];
  return (u, v) => {
    const ring = 0.5 + 0.5 * Math.sin(Math.PI * 2 * (v * 9 + bend(u, v) * 1.6));
    return ring * 0.34 + wide(u, v) * 0.3 + thin(u, v) * 0.26 + (pore(u, v) > 0.8 ? 0 : 0.1);
  };
}

/** Pano: um fio passa por cima do outro. */
function weave(): Height {
  const n = 32;
  const rough = noise(64, 64, 11);
  return (u, v) => {
    const [x, y] = [u * n, v * n];
    const over = (Math.floor(x) + Math.floor(y)) % 2 === 0;
    const [across, along] = over ? [fract(y), fract(x)] : [fract(x), fract(y)];
    return Math.sin(Math.PI * across) * (0.55 + 0.3 * Math.sin(Math.PI * along)) + rough(u, v) * 0.15;
  };
}

/** Malha: colunas de pontos em V. */
function knit(): Height {
  const n = 12;
  return (u, v) => {
    const x = fract(v * n);
    const side = Math.abs(x - 0.5) * 2;
    const y = fract(u * n + side * 0.55);
    return Math.sin(Math.PI * Math.min(1, side * 1.1)) * 0.65 + Math.sin(Math.PI * y) * 0.35;
  };
}

/** Cabelo: fios ao longo de `u`, juntos em mechas. */
function strands(): Height {
  const [lock, thin, sway] = [noise(2, 14, 21), noise(3, 96, 22), noise(2, 4, 23)];
  return (u, v) => {
    const w = v + (sway(u, v) - 0.5) * 0.05;
    return lock(u, w) * 0.55 + thin(u, w) * 0.45;
  };
}

/** Cabelo crespo: cachos miúdos. */
function curls(): Height {
  const n = 9;
  const rnd = mulberry32(31);
  const seeds = Array.from({ length: n * n }, () => [rnd(), rnd()]);
  return (u, v) => {
    const [x, y] = [u * n, v * n];
    let near = 9;
    for (let j = Math.floor(y) - 1; j <= Math.floor(y) + 1; j++)
      for (let i = Math.floor(x) - 1; i <= Math.floor(x) + 1; i++) {
        const [a, b] = seeds[(((j % n) + n) % n) * n + (((i % n) + n) % n)];
        near = Math.min(near, Math.hypot(i + a - x, j + b - y));
      }
    return Math.max(0, 1 - near * near);
  };
}

/** Camadas da textura, na ordem. */
const LAYERS = { paintwork, grain, weave, knit, strands, curls } satisfies Record<string, () => Height>;
export type Pattern = keyof typeof LAYERS;
const NAMES = Object.keys(LAYERS) as Pattern[];
export const layerOf = (p: Pattern): number => NAMES.indexOf(p);

/** Inclinação que satura a textura, em alturas por ponto. */
const STEEP = 0.35;
/** Converte a inclinação lida da textura (de -1 a 1) em alturas por período. */
export const PER_PERIOD = STEEP * SIZE;

/** Alturas viram inclinação em `u` e `v` (0,5 = plano) e o tom, com média 0,5. */
export function slopes(h: ArrayLike<number>, w: number, rows: number, out: Uint8Array, at = 0): void {
  let mean = 0;
  for (let i = 0; i < h.length; i++) mean += h[i] / h.length;
  const byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < w; i++) {
      const o = at + (j * w + i) * 4;
      const du = h[j * w + ((i + 1) % w)] - h[j * w + ((i + w - 1) % w)];
      const dv = h[((j + 1) % rows) * w + i] - h[((j + rows - 1) % rows) * w + i];
      out[o] = byte(0.5 + du / 4 / STEEP);
      out[o + 1] = byte(0.5 + dv / 4 / STEEP);
      out[o + 2] = byte(0.5 + (h[j * w + i] - mean) * 0.5);
      out[o + 3] = 255;
    }
}

let texture: DataArrayTexture | null = null;

export function patterns(): DataArrayTexture {
  if (texture) return texture;
  const data = new Uint8Array(SIZE * SIZE * 4 * NAMES.length);
  NAMES.forEach((name, k) => {
    const f = LAYERS[name]();
    const h = Float32Array.from({ length: SIZE * SIZE }, (_, i) => f((i % SIZE) / SIZE, Math.floor(i / SIZE) / SIZE));
    slopes(h, SIZE, SIZE, data, k * SIZE * SIZE * 4);
  });
  const t = new DataArrayTexture(data, SIZE, SIZE, NAMES.length);
  t.format = RGBAFormat;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return (texture = t);
}

/**
 * Relevo de um piso ou parede, a partir de um desenho em cinza da altura (claro é alto). Vira a textura de normais da
 * biblioteca; `depth` é a altura do branco, em pontos da textura.
 */
export function relief(height: CanvasRenderingContext2D, depth: number): CanvasTexture {
  const { width: w, height: h } = height.canvas;
  const img = height.getImageData(0, 0, w, h);
  const top = Float32Array.from({ length: w * h }, (_, i) => (img.data[i * 4] / 255) * depth);
  const at = (i: number, j: number) => top[((j + h) % h) * w + ((i + w) % w)];
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const [x, y] = [(at(i - 1, j) - at(i + 1, j)) / 2, (at(i, j + 1) - at(i, j - 1)) / 2];
      const k = 127.5 / Math.hypot(x, y, 1);
      img.data.set([127.5 + x * k, 127.5 + y * k, 127.5 + k, 255], (j * w + i) * 4);
    }
  height.putImageData(img, 0, 0);
  const t = new CanvasTexture(height.canvas);
  t.anisotropy = 4;
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}
