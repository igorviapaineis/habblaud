// Contas da vista em 3D sem nada de desenho: enquadramento, paredes que abaixam e o lugar de cada agente no prédio.
import { FURNITURE, TILE } from '../art/api';
import type { Character } from '../world/sim/character';
import type { FurniturePlacement, SpotDef } from '../world/layout/types';
import { furnitureCenter, SEAT_Y, YAW, TUCK } from './furniture';

export interface Vec {
  x: number;
  y: number;
  z: number;
}

const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec, b: Vec): Vec => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const unit = (a: Vec): Vec => {
  const l = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};

/** Direção do alvo para a câmera: azimute 0 = câmera ao sul, positivo para leste; elevação a partir do chão. */
export function direction(azimuth: number, elevation: number): Vec {
  return { x: Math.sin(azimuth) * Math.cos(elevation), y: Math.sin(elevation), z: Math.cos(azimuth) * Math.cos(elevation) };
}

/**
 * Menor distância em que a caixa (tamanho `size`, centrada no alvo) cabe na área livre, vista da direção `dir`.
 * `tanY` = tangente de metade do campo de visão vertical da área livre; `margin` = folga (1 = encosta na borda).
 */
export function fitDistance(size: Vec, dir: Vec, tanY: number, aspect: number, margin = 1.06): number {
  const right = unit(cross({ x: 0, y: 1, z: 0 }, dir));
  const up = cross(dir, right);
  let d = 0;
  for (const sx of [-0.5, 0.5])
    for (const sy of [-0.5, 0.5])
      for (const sz of [-0.5, 0.5]) {
        const c = { x: size.x * sx, y: size.y * sy, z: size.z * sz };
        const near = dot(c, dir);
        d = Math.max(d, near + (Math.abs(dot(c, right)) * margin) / (tanY * aspect), near + (Math.abs(dot(c, up)) * margin) / tanY);
      }
  return d;
}

/** A parede (normal para fora) fica entre a câmera e a sala? `was` dá uma folga, para não piscar no limite. */
export function wallCut(normal: { x: number; z: number }, camera: { x: number; z: number }, was: boolean): boolean {
  const l = Math.hypot(camera.x, camera.z) || 1;
  return (normal.x * camera.x + normal.z * camera.z) / l > (was ? 0.04 : 0.12);
}

export interface Stand {
  /** Tiles do prédio. */
  x: number;
  z: number;
  /** Altura do assento (0 = em pé). */
  seat: number;
  yaw: number;
}

type Placed = Pick<Character, 'x' | 'y' | 'dir' | 'seated' | 'offX' | 'offY'>;

/**
 * Onde o agente fica no prédio. Sentado, vale o centro do assento: `ch.x` e `ch.y` trazem ajustes de pixel da vista
 * antiga. Em pé, vale a posição da simulação.
 */
export function standOf(ch: Placed, spot?: SpotDef, chair?: FurniturePlacement): Stand {
  const yaw = YAW[ch.dir];
  if (ch.seated && spot?.seated && chair) {
    const c = furnitureCenter(chair);
    // um pouco à frente do centro: na mesa, para as mãos chegarem ao teclado; no pufe, para as pernas saírem dele
    const lean = chair.kind.startsWith('office_chair') ? TUCK + 0.22 : chair.kind === 'beanbag' ? 0.2 : 0.04;
    // banco e sofá têm vários lugares no mesmo móvel: cada um fica no seu
    const x = FURNITURE[chair.kind].footprint.w > 1 ? spot.x / TILE : c.x;
    return { x: x + Math.sin(yaw) * lean, z: c.z + Math.cos(yaw) * lean, seat: SEAT_Y[chair.kind] ?? 0.45, yaw };
  }
  return { x: (ch.x + ch.offX) / TILE, z: (ch.y + ch.offY) / TILE, seat: 0, yaw };
}
