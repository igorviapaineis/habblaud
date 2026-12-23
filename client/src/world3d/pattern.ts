// Desenho e relevo dos materiais (specs/015-3d-realista): uma textura em camadas, uma por padrão, que serve a tudo que é
// opaco. As camadas saem de fotos (scripts/assets3d). Cada ponto já traz a inclinação do relevo pronta, então uma leitura por
// pixel dá a cor e a luz, e de longe o relevo some sozinho: a média das inclinações é zero.
import { CanvasTexture, DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat } from 'three';
import { kitOf } from './assets';

/** Camadas da textura, na ordem do arquivo. */
const NAMES = ['paintwork', 'grain', 'weave', 'felt', 'leather', 'pile'] as const;
export type Pattern = (typeof NAMES)[number];
export const layerOf = (p: Pattern): number => NAMES.indexOf(p);

let texture: DataArrayTexture | null = null;

export function patterns(): DataArrayTexture {
  if (texture) return texture;
  const img = kitOf().patterns;
  const size = img.naturalWidth;
  const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size * NAMES.length });
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  c.drawImage(img, 0, 0);
  const t = new DataArrayTexture(new Uint8Array(c.getImageData(0, 0, size, canvas.height).data.buffer), size, size, NAMES.length);
  t.format = RGBAFormat;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return (texture = t);
}

/**
 * Relevo de um piso, a partir de um desenho em cinza da altura (claro é alto). Vira a textura de normais da biblioteca;
 * `depth` é a altura do branco, em pontos da textura.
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
