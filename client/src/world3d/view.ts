// Contas do protótipo 3D sem nada de desenho: enquadramento, paredes que abaixam e o lugar de cada agente na sala.
import { TILE } from '../art/api';
import type { Character } from '../world/sim/character';
import type { FurniturePlacement, SpotDef, TileRect } from '../world/layout/types';
import { furnitureCenter, SEAT_Y, YAW } from './furniture';

/** Piso da sala em tiles dela: a parede norte (linhas 0 e 1 no 2D) vira uma parede em pé na linha 2. */
export const FLOOR = { x0: 0.5, x1: 15.5, z0: 2, z1: 11 } as const;
export const WALL_H = 2.7;
/** Centro do piso: a origem da cena. */
export const CENTER = { x: (FLOOR.x0 + FLOOR.x1) / 2, z: (FLOOR.z0 + FLOOR.z1) / 2 } as const;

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
  /** Tiles da sala. */
  x: number;
  z: number;
  /** Altura do assento (0 = em pé). */
  seat: number;
  yaw: number;
}

type Placed = Pick<Character, 'x' | 'y' | 'dir' | 'seated' | 'offX' | 'offY'>;

/**
 * Onde o agente fica na sala. Sentado, vale o centro do assento: `ch.x` e `ch.y` trazem ajustes de pixel da vista
 * antiga. Em pé, vale a posição da simulação.
 */
export function standOf(ch: Placed, rect: TileRect, spot?: SpotDef, chair?: FurniturePlacement): Stand {
  const yaw = YAW[ch.dir];
  if (ch.seated && spot?.seated && chair) {
    const c = furnitureCenter(chair, rect);
    // um pouco à frente do centro, para as mãos chegarem ao teclado
    const lean = chair.kind.startsWith('office_chair') ? 0.22 : 0.04;
    return { x: c.x + Math.sin(yaw) * lean, z: c.z + Math.cos(yaw) * lean, seat: SEAT_Y[chair.kind] ?? 0.45, yaw };
  }
  return { x: (ch.x + ch.offX) / TILE - rect.x, z: (ch.y + ch.offY) / TILE - rect.y, seat: 0, yaw };
}

/** O ponto está no piso da sala (com a soleira da porta)? */
export function onFloor(x: number, z: number): boolean {
  return x > FLOOR.x0 && x < FLOOR.x1 && z > FLOOR.z0 - 0.25 && z < FLOOR.z1 + 0.25;
}
