// Superfícies que ladrilham (pisos e paredes) da vista em 3D, divididas por todas as áreas: o tamanho da textura não depende
// do tamanho do prédio. Quase todas são fotos (assets.ts); os azulejos são desenhados. O tom da sala vem da cor do vértice.
import { BufferAttribute, Color, PlaneGeometry, type Texture } from 'three';
import type { FloorKind, WallStyle } from '../art/api';
import { mix } from '../art/core/color';
import { mulberry32 } from '../../../shared/hash';
import { kitOf, type Tile } from './assets';
import type { Extra } from './light';
import { relief } from './pattern';
import { paint } from './shape';

export const WALL_H = 2.7;

/** Pisos que o layout não distingue, mas o 3D sim (sala com mesa clara tem carpete; as outras, madeira; banheiro, placa fosca), e o que é só de parede. */
export type Ground = FloorKind | 'wood_dark' | 'tile_floor' | 'plaster' | 'brick';

interface Surface {
  map: Texture;
  normalMap: Texture | null;
  /** Tiles que a textura cobre. */
  span: number;
  roughness: number;
}

/** Fotos: o arquivo, os tiles que ele cobre (medida real) e a aspereza. */
const PHOTO: Partial<Record<Ground, [tile: Tile, span: number, roughness: number]>> = {
  carpet: ['carpet', 0.9, 1],
  wood: ['wood', 1.9, 0.42],
  wood_dark: ['wood_dark', 3.4, 0.4],
  concrete: ['marble', 2.4, 0.35],
  marble: ['terrazzo', 2, 0.25],
  plaster: ['plaster', 2.4, 0.9],
  brick: ['brick', 1.4, 0.92],
  grass: ['grass', 2.6, 1],
  sidewalk: ['sidewalk', 2.4, 0.95],
  street: ['street', 4, 0.95],
};

/** Azulejos: `n` por `n` placas em `span` tiles, com rejunte. */
const TILED: Partial<Record<Ground, { n: number; span: number; colors: readonly string[]; joint: string }>> = {
  tile_check: { n: 4, span: 2, colors: ['#efece5', '#9fabae'], joint: '#c9c4ba' },
  tile_floor: { n: 4, span: 2.4, colors: ['#bfc7c5', '#b7c0bf', '#c4cac7'], joint: '#8f9b9c' },
  tile_white: { n: 4, span: 1.2, colors: ['#f3f5f4', '#eceff0'], joint: '#bcc6c9' },
};

/**
 * Chão a perder de vista: a mesma foto, girada e maior, entra por cima, e manchas largas mudam o tom. Sem isso o gramado
 * visto do alto vira uma grade de quadrados iguais.
 */
const WIDE: Extra = {
  key: 'wide',
  pars: '',
  uniforms: {},
  apply: /* glsl */ `
    vec2 far = mat2(0.8, 0.6, -0.6, 0.8) * vMapUv;
    vec4 near = texture2D(map, vMapUv);
    float blend = 0.35 + 0.45 * smoothstep(0.004, 0.03, fwidth(vMapUv.x));
    diffuseColor.rgb *= mix(near.rgb, texture2D(map, far * 0.23 + 0.31).rgb, blend);
    float patches = texture2D(map, far * 0.041, 2.0).g + texture2D(map, vMapUv * 0.017, 2.0).g;
    diffuseColor.rgb *= 0.72 + 0.28 * patches / max(0.02, 2.0 * textureLod(map, vec2(0.5), 12.0).g);`,
};
export const wideOf = (kind: Ground): Extra | undefined => (kind === 'grass' ? WIDE : undefined);

const grounds = new Map<Ground, Surface>();

export function groundOf(kind: Ground): Surface {
  let s = grounds.get(kind);
  if (s) return s;
  const photo = PHOTO[kind];
  if (photo) s = { ...kitOf().tiles.get(photo[0])!, span: photo[1], roughness: photo[2] };
  else {
    const { n, span, colors, joint } = TILED[kind]!;
    const PX = 512;
    const draw = (c: CanvasRenderingContext2D, height: boolean) => {
      const rnd = mulberry32(5);
      const w = PX / n;
      c.fillStyle = height ? '#000' : joint;
      c.fillRect(0, 0, PX, PX);
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          c.fillStyle = height ? '#fff' : mix(colors[(x + y) % colors.length], '#6d6a66', rnd() * 0.05);
          c.beginPath();
          c.roundRect(x * w + 1.5, y * w + 1.5, w - 3, w - 3, 3);
          c.fill();
        }
    };
    const canvas = Object.assign(document.createElement('canvas'), { width: PX, height: PX });
    // o relevo lê o desenho de volta ponto a ponto
    const c = canvas.getContext('2d', { willReadFrequently: true })!;
    draw(c, true);
    s = { map: paint(PX, PX, (k) => draw(k, false), true), normalMap: relief(c, 1.2), span, roughness: 0.18 };
  }
  grounds.set(kind, s);
  return s;
}

const colored = (g: PlaneGeometry, color: string): PlaneGeometry => {
  const rgb = new Color(color).toArray();
  g.setAttribute('color', new BufferAttribute(new Float32Array(Array.from({ length: g.getAttribute('position').count }, () => rgb).flat()), 3));
  return g;
};

/** Retângulo deitado no chão, com a textura presa às coordenadas do prédio (dois vizinhos emendam sem costura). */
export function patch(x: number, z: number, w: number, d: number, span: number, color = '#ffffff', y = 0): PlaneGeometry {
  const g = new PlaneGeometry(w, d);
  g.rotateX(-Math.PI / 2);
  g.translate(x + w / 2, y, z + d / 2);
  const p = g.getAttribute('position');
  const uv = g.getAttribute('uv');
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / span, -p.getZ(i) / span);
  return colored(g, color);
}

/** Trecho de parede de frente para +Z, de `u0` a `u1` e de `y0` a `y1`; a textura segue a altura, não o recorte. */
export function panel(u0: number, u1: number, y0: number, y1: number, kind: Ground, color: string): PlaneGeometry {
  const { span } = groundOf(kind);
  const g = new PlaneGeometry(u1 - u0, y1 - y0);
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (u0 + uv.getX(i) * (u1 - u0)) / span, (y0 + uv.getY(i) * (y1 - y0)) / span);
  return colored(g, color);
}

/** Faixa de uma parede: até que altura vai, de que é feita e de que cor. */
export interface Coat {
  to: number;
  kind: Ground;
  color: string;
  /** Peças por cima: ripas de madeira, molduras de boiserie. */
  trim?: 'slats' | 'frames';
}

/** Altura do encosto: até onde vão o lambri e a boiserie. */
const RAIL = 0.98;

/** Do rodapé ao teto, as faixas da parede de cada estilo do escritório. */
export function coats(style: WallStyle): Coat[] {
  const trim = style.trim ?? '#b99f7a';
  // tinta de parede: a cor do estilo, mais discreta
  const top = mix(style.base, trim, 0.12);
  switch (style.pattern) {
    case 'brick':
      return [{ to: WALL_H, kind: 'brick', color: '#ffffff' }];
    case 'wood_panel':
      return [{ to: RAIL, kind: 'plaster', color: '#6b5340', trim: 'slats' }, { to: WALL_H, kind: 'plaster', color: top }];
    case 'stripes':
      return [{ to: RAIL, kind: 'plaster', color: mix(trim, '#ffffff', 0.12), trim: 'frames' }, { to: WALL_H, kind: 'plaster', color: top }];
    case 'tiles':
      return [{ to: 1.6, kind: 'tile_white', color: '#ffffff' }, { to: WALL_H, kind: 'plaster', color: mix(style.base, trim, 0.3) }];
    case 'marble':
      return [{ to: WALL_H, kind: 'tile_white', color: '#ffffff' }];
    default:
      return [{ to: WALL_H, kind: 'plaster', color: mix(style.base, trim, 0.3) }];
  }
}
