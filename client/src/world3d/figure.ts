// Peças do corpo dos personagens em 3D: tubos e superfícies feitos de anéis, que dobram com os ossos sem emenda. As medidas
// são em tiles, com o quadril na origem do corpo e a cabeça no centro dela. As poses e os ossos estão em person.ts.
import { BufferAttribute, BufferGeometry, Color, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import type { Appearance } from '../art/api';
import { mix } from '../art/core/color';
import type { Finish, Shade, Shape } from './shape';

type P3 = readonly [number, number, number];
/** Ossos de um ponto e quanto cada um puxa (somam 1). */
export type Skin = readonly (readonly [bone: number, weight: number])[];

/** Ordem dos ossos no esqueleto. Os de meio ângulo ficam na dobra, entre os dois que ela une: sem eles, ela afina. */
export const BONE = { body: 0, torso: 1, head: 2, arm: 3, fore: 5, leg: 7, shin: 9, shoulder: 11, elbow: 13, hip: 15, knee: 17 } as const;
export const BONES = 19;

export const HEAD = 0.175;
/** Ponta de baixo do antebraço, altura do joelho e do chão, a partir do quadril. */
const ELBOW_Y = 0.155;
const KNEE_Y = -0.39;
const GROUND = -0.8;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Valor em `x` numa tabela de pares [x, y] em ordem, com curva suave entre eles. */
function along(table: readonly (readonly [number, number])[], x: number): number {
  if (x <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    const [a, b] = [table[i - 1], table[i]];
    if (x <= b[0]) return a[1] + (b[1] - a[1]) * smooth(a[0], b[0], x);
  }
  return table[table.length - 1][1];
}

/**
 * Superfície fechada que passa por anéis com o mesmo número de pontos. As normais são macias, as pontas são tampadas e a UV
 * vai em tiles: `u` ao longo da peça, `v` em volta. `skin` diz os ossos de cada ponto. `sheet` é para pano dobrado em curva
 * (a volta vai pela face de fora e volta pela de dentro), que fecha só a espessura.
 */
export function loft(rings: readonly (readonly P3[])[], skin?: (ring: number, i: number) => Skin, sheet = false): BufferGeometry {
  const [rows, n] = [rings.length, rings[0].length];
  const body = rows * n;
  const pos = new Float32Array((body + 2) * 3);
  const uv = new Float32Array((body + 2) * 2);
  const bones = new Uint8Array((body + 2) * 4);
  const weights = new Uint8Array((body + 2) * 4);
  const hold = (v: number, from: Skin) => {
    let left = 255;
    for (let b = 0; b < from.length; b++) {
      const share = b === from.length - 1 ? left : Math.round(from[b][1] * 255);
      left -= share;
      bones[v * 4 + b] = from[b][0];
      weights[v * 4 + b] = share;
    }
  };
  // a UV anda pelo meio da peça e pela volta média (a trama não aperta onde a peça afina)
  const far = (a: P3, b: P3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const mids = rings.map((r): P3 => {
    let [x, y, z] = [0, 0, 0];
    for (const p of r) [x, y, z] = [x + p[0], y + p[1], z + p[2]];
    return [x / n, y / n, z / n];
  });
  let round = 0;
  for (const r of rings) for (let i = 0; i < n; i++) round += far(r[i], r[(i + 1) % n]) / rows;
  let run = 0;
  for (let j = 0; j < rows; j++) {
    if (j) run += Math.max(far(mids[j], mids[j - 1]), far(rings[j][0], rings[j - 1][0]));
    for (let i = 0; i < n; i++) {
      const v = j * n + i;
      pos.set(rings[j][i], v * 3);
      uv[v * 2] = run;
      uv[v * 2 + 1] = (i / n) * round;
      if (skin) hold(v, skin(j, i));
    }
    if (j && j < rows - 1) continue;
    // o meio da tampa
    const v = body + (j ? 1 : 0);
    pos.set(mids[j], v * 3);
    uv[v * 2] = run;
    if (skin) hold(v, skin(j, 0));
  }
  const count = ((rows - 1) * 2 * n + (sheet ? 2 * (n - 2) : 2 * n)) * 3;
  const index = new Uint16Array(count);
  let t = 0;
  const tri = (a: number, b: number, c: number) => {
    index[t++] = a;
    index[t++] = b;
    index[t++] = c;
  };
  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    for (let j = 0; j < body - n; j += n) {
      tri(j + i, j + next, j + n + next);
      tri(j + i, j + n + next, j + n + i);
    }
    if (sheet) continue;
    tri(body, next, i);
    tri(body + 1, body - n + i, body - n + next);
  }
  // no pano, a ponta liga a face de fora à de dentro: o leque até o meio taparia o vão da curva
  for (let i = 0; sheet && i < n / 2 - 1; i++) {
    const [far, end] = [n - 1 - i, body - n];
    tri(i + 1, i, far);
    tri(i + 1, far, far - 1);
    tri(end + i, end + i + 1, end + far);
    tri(end + i + 1, end + far - 1, end + far);
  }
  // para fora é o lado que deixa o volume positivo
  let volume = 0;
  for (let k = 0; k < count; k += 3) {
    const [a, b, c] = [index[k] * 3, index[k + 1] * 3, index[k + 2] * 3];
    volume += pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) - pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]);
  }
  if (volume < 0) for (let k = 0; k < count; k += 3) [index[k + 1], index[k + 2]] = [index[k + 2], index[k + 1]];

  const soft = new BufferGeometry();
  soft.setAttribute('position', new BufferAttribute(pos, 3));
  soft.setIndex(new BufferAttribute(index, 1));
  soft.computeVertexNormals();
  soft.setAttribute('uv', new BufferAttribute(uv, 2));
  if (skin) {
    soft.setAttribute('skinIndex', new BufferAttribute(bones, 4));
    soft.setAttribute('skinWeight', new BufferAttribute(weights, 4, true));
  }
  const g = soft.toNonIndexed();
  soft.dispose();
  // onde a volta fecha, o começo dela vale o fim
  const own = g.getAttribute('uv').array;
  for (let k = 0; k < count; k += 3) {
    let last = false;
    for (let q = 0; q < 3; q++) last ||= index[k + q] < body && index[k + q] % n === n - 1;
    if (last) for (let q = 0; q < 3; q++) if (index[k + q] < body && index[k + q] % n === 0) own[(k + q) * 2 + 1] = round;
  }
  g.userData.laid = true;
  return g;
}

/** Ponto de um tubo: o centro, a meia largura (no sentido de `side`) e a meia espessura. */
type Station = readonly [x: number, y: number, z: number, a: number, b: number];

/** Tubo de seção oval. `side` é o sentido da largura, ou, com `around`, a largura fica rente à volta desse centro. */
export function tube(path: readonly Station[], n: number, { side, around, skin }: { side?: P3; around?: P3; skin?: (ring: number) => Skin } = {}): BufferGeometry {
  const at = (i: number) => new Vector3(...(path[clamp(i, 0, path.length - 1)].slice(0, 3) as [number, number, number]));
  const rings = path.map((p, j) => {
    const t = at(j + 1).sub(at(j - 1)).normalize();
    const u = around ? t.clone().cross(at(j).sub(new Vector3(...around))) : new Vector3(...(side ?? [1, 0, 0]));
    u.addScaledVector(t, -u.dot(t)).normalize();
    const v = t.cross(u);
    return Array.from({ length: n }, (_, i): P3 => {
      const q = (i / n) * Math.PI * 2;
      const [c, s] = [Math.cos(q) * p[3], Math.sin(q) * p[4]];
      return [p[0] + u.x * c + v.x * s, p[1] + u.y * c + v.y * s, p[2] + u.z * c + v.z * s];
    });
  });
  return loft(rings, skin && ((j) => skin(j)));
}

const shaded = (g: BufferGeometry, shade: Shade): BufferGeometry => ((g.userData.shade = shade), g);
const toward = (hex: string) => {
  const to = new Color(hex);
  return (c: Color, k: number) => c.lerp(to, clamp(k));
};

// ------------------------------------------------------------------ cabeça

/** Ponto do crânio na direção (azimute a partir do rosto, ângulo a partir do topo), com folga `grow`. */
function skull(az: number, polar: number, grow = 1, f = false): P3 {
  const s = Math.sin(polar);
  const [x, y, z] = [s * Math.sin(az), Math.cos(polar), s * Math.cos(az)];
  const low = smooth(0.05, 0.98, -y);
  // o queixo afina, a nuca entra e as maçãs do rosto saem um pouco
  const wide = 0.9 * (1 - (f ? 0.29 : 0.21) * low);
  const deep = z > 0 ? 0.97 + 0.05 * smooth(0.5, 0.95, -y) : 0.98 * (1 - 0.3 * low);
  const cheek = z > 0 ? 0.035 * Math.exp(-((Math.abs(x) - 0.55) ** 2) / 0.05 - (y + 0.28) ** 2 / 0.06) : 0;
  const socket = z > 0 ? 0.045 * Math.exp(-((Math.abs(x) - 0.37) ** 2) / 0.02 - (y - 0.04) ** 2 / 0.02) : 0;
  const k = HEAD * grow;
  return [x * k * (wide + cheek), y * k * 1.09, z * k * (deep + cheek * 0.6 - socket)];
}

/** Frente do rosto em (x, y). */
function face(x: number, y: number): number {
  const v = clamp(y / (HEAD * 1.09), -0.999, 0.999);
  const low = smooth(0.05, 0.98, -v);
  const u = x / (HEAD * 0.9 * (1 - 0.25 * low));
  return Math.sqrt(Math.max(0, 1 - v * v - u * u)) * HEAD * (0.97 + 0.05 * smooth(0.5, 0.95, -v));
}

/** Casca em volta do crânio, até onde `edge` deixa em cada lado; a borda dobra para dentro e dá espessura. */
function scalp(edge: (az: number) => number, grow: (az: number, k: number) => number, n = 30, rows = 8): BufferGeometry {
  const rings: P3[][] = [];
  for (let j = 1; j <= rows; j++) {
    const k = j / rows;
    rings.push(Array.from({ length: n }, (_, i) => skull((i / n) * Math.PI * 2, edge((i / n) * Math.PI * 2) * k, grow((i / n) * Math.PI * 2, k))));
  }
  rings.push(Array.from({ length: n }, (_, i) => skull((i / n) * Math.PI * 2, edge((i / n) * Math.PI * 2) * 0.99, 0.95)));
  return loft(rings);
}

/** Linha do cabelo: ângulo a partir do topo em cada azimute (0 é a testa, pi é a nuca). */
const HAIRLINE = [[0, 0.35], [0.5, 0.36], [0.95, 0.42], [1.25, 0.55], [1.5, 0.56], [1.8, 0.5], [2.2, 0.62], [Math.PI, 0.69]] as const;
const side = (az: number) => Math.abs(Math.atan2(Math.sin(az), Math.cos(az)));
const hairline = (az: number) => along(HAIRLINE, side(az)) * Math.PI;

interface Lock {
  /** Azimute, ângulo a partir do topo e folga, no começo e no fim. */
  from: P3;
  to: P3;
  wide: number;
  thick: number;
  /** Quanto a mecha arqueia para fora no meio. */
  arch?: number;
  tip?: number;
}

/** Mecha que acompanha o crânio. */
function lock({ from, to, wide, thick, arch = 0.05, tip = 0.12 }: Lock): BufferGeometry {
  const n = 6;
  return tube(
    Array.from({ length: n }, (_, i): Station => {
      const k = i / (n - 1);
      const g = from[2] + (to[2] - from[2]) * k + Math.sin(Math.PI * k) * arch;
      const w = (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, k * 1.5 + 0.2))) * (1 - (1 - tip) * smooth(0.55, 1, k)) * smooth(-0.12, 0.25, k);
      return [...skull(from[0] + (to[0] - from[0]) * k, (from[1] + (to[1] - from[1]) * k) * Math.PI, g), wide * w, thick * w] as unknown as Station;
    }),
    6,
    { around: [0, 0, 0] },
  );
}

/** Cabelo crespo: uma bola de cachos, recolhida para dentro da cabeça onde fica o rosto. */
function curlyBall(r: number, size: number, count: number, low: number): BufferGeometry {
  const bumps = Array.from({ length: count }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / count;
    const k = Math.sqrt(1 - y * y);
    return new Vector3(Math.cos(i * 2.399963) * k, y, Math.sin(i * 2.399963) * k);
  });
  const d = new Vector3();
  const [n, rows] = [36, 20];
  return loft(
    Array.from({ length: rows }, (_, j) =>
      Array.from({ length: n }, (__, i): P3 => {
        const [az, polar] = [(i / n) * Math.PI * 2, ((j + 0.35) / (rows - 0.3)) * Math.PI];
        d.set(Math.sin(polar) * Math.sin(az), Math.cos(polar), Math.sin(polar) * Math.cos(az));
        const near = Math.max(...bumps.map((b) => b.dot(d)));
        const lump = Math.sqrt(Math.max(0, 1 - (Math.acos(Math.min(1, near)) / size) ** 2));
        // o volume cresce aos poucos a partir da linha do cabelo, no rosto e na nuca
        const end = hairline(az) + (Math.acos(low) - hairline(az)) * smooth(1.15, 1.6, side(az));
        const open = smooth(end - 0.62, end + 0.08, polar) ** 2.2;
        const g = (r * (0.88 + 0.14 * lump)) * (1 - open) + 0.8 * open;
        return [d.x * HEAD * g * 0.96, 0.012 + d.y * HEAD * g, d.z * HEAD * g - 0.012];
      }),
    ),
  );
}

function hair(s: Shape, a: Appearance, hat: boolean): void {
  const c = a.hair;
  const f = a.look === 'f';
  const deep = toward(mix(c, '#140c08', 0.6));
  // a raiz e a parte de baixo das mechas pegam menos luz
  const rooted = (g: BufferGeometry, k = 0.35) => shaded(g, (p, col) => void deep(col, k * smooth(0.06, -0.12, p.y)));
  const add = (g: BufferGeometry, color = c, kind: Finish = 'hair') => s.add(rooted(g), color, kind, 0, 0, 0);
  const tone = (i: number) => mix(c, i % 2 ? '#140c08' : '#ffe9c8', i % 2 ? 0.1 : 0.05);
  const cover = (grow: number, volume = 0.02) => add(scalp(hairline, (az, k) => (hat ? 1.045 : grow) + volume * Math.sin(az * 9 + k * 5) * smooth(0.1, 0.5, k)));
  /** Mechas que caem do alto para os lados e para trás, soltas a partir da orelha. */
  const drape = (end: number, { count = 6, wide = 0.05, wave = 0, tuck = 0.02, out = 1.07 } = {}) => {
    for (const x of [-1, 1])
      for (let i = 0; i < count; i++) {
        const az = x * (1.08 + (i / (count - 1)) * (Math.PI - 1.08));
        const path: Station[] = [];
        for (const polar of hat ? [0.42, 0.5] : [0.07, 0.15, 0.24, 0.33, 0.42, 0.5]) path.push([...skull(az * (0.6 + polar * 0.8), polar * Math.PI, out + 0.04 * smooth(0, 0.4, polar) - 0.03), wide * smooth(-0.1, 0.25, polar), 0.006 + 0.015 * smooth(0.05, 0.4, polar)] as unknown as Station);
        const [px, py, pz] = path[path.length - 1];
        const steps = 5;
        for (let k = 1; k <= steps; k++) {
          const t = k / steps;
          const sway = wave * Math.sin(t * Math.PI * 2.6 + i * 1.3);
          const pull = 1 - tuck * t * 4 + sway;
          path.push([px * pull, py + (end + (i % 2) * 0.018 - py) * t, pz * pull - 0.012 * t, wide * (1 - 0.75 * smooth(0.7, 1, t)), 0.022 * (1 - 0.6 * smooth(0.7, 1, t))]);
        }
        add(tube(path, 6, { around: [0, py - 0.05, 0] }), tone(i));
      }
    // fecha o vão entre as mechas da nuca
    add(tube([[0, 0.08, -0.13, 0.12, 0.03], [0, 0, -0.135, 0.145, 0.035], [0, end * 0.55, -0.12, 0.14, 0.03], [0, end * 0.95, -0.115, 0.115, 0.02]], 10, { side: [1, 0, 0] }), tone(1));
  };
  /** Franja jogada para um lado, a partir da risca. */
  const fringe = (to: number, reach = 0.37) => {
    if (hat) return;
    for (let i = 0; i < 6; i++) {
      const k = i / 5;
      const az = to * (-0.75 + k * 1.75);
      add(lock({ from: [to * (-0.5 - k * 0.3), 0.1 + k * 0.05, 1.05], to: [az, reach + 0.015 * Math.sin(k * 7), 1.05], wide: 0.036, thick: 0.02, arch: 0.1 }), tone(i));
    }
  };
  /** Mechas curtas em volta, a partir do redemoinho. */
  const crown = (count: number, reach = 0.92) => {
    if (hat) return;
    for (let i = 0; i < count; i++) {
      const az = 0.9 + (i / (count - 1)) * (Math.PI * 2 - 1.8);
      add(lock({ from: [az - 0.5, 0.06, 1.05], to: [az, (hairline(az) / Math.PI) * reach, 1.04], wide: 0.046, thick: 0.018, arch: 0.045 }), tone(i));
    }
  };
  const tail = (path: Station[], tie: P3, turn: number) => {
    add(tube(path, 8, { side: [1, 0, 0] }));
    s.add(new TorusGeometry(0.026, 0.012, 6, 12), a.topAccent, 'fabric', ...tie, { rx: turn });
  };
  // debaixo do chapéu, os penteados altos ficam só com a casca
  if (hat && ['afro', 'curly', 'spiky', 'mohawk'].includes(a.hairStyle)) return void cover(1.05);
  switch (a.hairStyle) {
    case 'bald':
      return;
    case 'buzz':
      return void s.add(scalp(hairline, () => 1.022), mix(c, a.skin, 0.12), 'curly', 0, 0, 0);
    case 'mohawk':
      s.add(scalp(hairline, () => 1.018), mix(c, a.skin, 0.35), 'curly', 0, 0, 0);
      for (let i = 0; i < 9; i++) {
        const p = -0.95 + i * 0.36;
        const [y, z] = [Math.cos(p) * HEAD * 1.05, -Math.sin(p) * HEAD * 0.93];
        const up = 0.1 - Math.abs(i - 3) * 0.008;
        add(tube([[0, y - 0.015, z, 0.03, 0.034], [0, y + up * 0.5, z - 0.01 + (z / HEAD) * 0.03, 0.026, 0.034], [0, y + up, z - 0.035 + (z / HEAD) * 0.05, 0.004, 0.008]], 6, { side: [1, 0, 0] }), tone(i));
      }
      return;
    case 'afro':
      return void add(curlyBall(1.6, 0.34, 60, -0.72), c, 'curly');
    case 'curly':
      cover(1.05);
      return void add(curlyBall(1.34, 0.32, 70, -0.55), c, 'curly');
    case 'spiky':
      cover(1.06);
      for (let i = 0; i < 30; i++) {
        const [az, polar] = [i * 2.399963, 0.06 + 0.4 * Math.sqrt(i / 30)];
        if (polar * Math.PI > hairline(az)) continue;
        const [b, m, t] = [skull(az, polar * Math.PI, 1), skull(az, polar * Math.PI, 1.24), skull(az, polar * Math.PI, 1.46)];
        add(tube([[...b, 0.036, 0.03] as unknown as Station, [m[0], m[1] + 0.012, m[2], 0.022, 0.018], [t[0], t[1] + 0.04, t[2] + 0.012, 0.002, 0.002]], 6, { around: [0, 0, 0] }), tone(i));
      }
      return;
    case 'short':
      cover(1.06);
      crown(10);
      return fringe(f ? 1 : 0.85);
    case 'side_part':
      cover(1.05);
      crown(9);
      return fringe(-1, 0.33);
    case 'bob':
      cover(1.05);
      drape(-0.135, { tuck: 0.045, wide: 0.058, out: 1.09 });
      if (!hat) for (let i = 0; i < 7; i++) add(lock({ from: [(i - 3) * 0.2, 0.1, 1.05], to: [(i - 3) * 0.25, 0.395, 1.055], wide: 0.036, thick: 0.02, arch: 0.07, tip: 0.5 }), tone(i));
      return;
    case 'long':
      cover(1.05);
      drape(-0.31, { tuck: 0.02 });
      return fringe(-1, 0.36);
    case 'wavy':
      cover(1.05);
      drape(-0.29, { wave: 0.09, wide: 0.056, tuck: 0.012, out: 1.1 });
      return fringe(1, 0.36);
    default:
      break;
  }
  // presos: o cabelo vai todo para trás
  cover(1.065, 0.028);
  fringe(-1, 0.35);
  if (a.hairStyle === 'bun') {
    s.add(rooted(new SphereGeometry(0.078, 16, 11)), c, 'hair', 0, 0.185, -0.1);
    for (const [r, turn] of [[0.07, 0.5], [0.062, -0.5]]) s.add(new TorusGeometry(r, 0.017, 6, 18), mix(c, '#140c08', 0.18), 'hair', 0, 0.185, -0.1, { rx: 0.9, ry: turn });
    s.add(new TorusGeometry(0.05, 0.013, 6, 16), a.topAccent, 'fabric', 0, 0.137, -0.082, { rx: 1.1 });
  } else if (a.hairStyle === 'ponytail') tail([[0, 0.055, -0.17, 0.028, 0.026], [0, 0.07, -0.21, 0.032, 0.03], [0, 0.03, -0.262, 0.05, 0.042], [0, -0.07, -0.285, 0.052, 0.04], [0, -0.17, -0.27, 0.036, 0.028], [0, -0.225, -0.25, 0.006, 0.005]], [0, 0.062, -0.192], 0.35);
  else for (const x of [-1, 1]) tail([[x * 0.15, 0.04, -0.06, 0.026, 0.026], [x * 0.19, 0.045, -0.065, 0.03, 0.03], [x * 0.222, 0, -0.06, 0.04, 0.036], [x * 0.228, -0.085, -0.045, 0.038, 0.034], [x * 0.215, -0.17, -0.03, 0.006, 0.006]], [x * 0.172, 0.045, -0.063], 0);
}

function beard(s: Shape, a: Appearance): void {
  const kind = a.facialHair;
  if (kind !== 'beard' && kind !== 'goatee' && kind !== 'mustache') return;
  const c = mix(a.hair, '#140c08', 0.12);
  if (kind !== 'mustache') {
    // faixa do rosto: de costeleta a costeleta, ou só o queixo
    const reach = kind === 'beard' ? 1.5 : 0.5;
    const top = [[0, 0.655], [0.24, 0.65], [0.5, 0.6], [1, 0.56], [1.5, 0.47]] as const;
    const n = 15;
    s.add(
      loft(
        Array.from({ length: n }, (_, j) => {
          const az = -reach + (2 * reach * j) / (n - 1);
          const end = Math.sin((Math.PI * (j + 0.6)) / (n + 0.2)) ** (kind === 'beard' ? 0.4 : 0.7);
          const [from, to] = [along(top, side(az)) * Math.PI, (0.56 + (kind === 'beard' ? 0.36 : 0.34) * end) * Math.PI];
          const out = [0, 0.15, 0.4, 0.7, 1].map((k) => skull(az, from + Math.max(0.02, to - from) * k, 0.985 + 0.075 * end * Math.sin(Math.PI * clamp(k * 0.8 + 0.12)), a.look === 'f'));
          return [...out, skull(az, to, 0.93), skull(az, from, 0.93)];
        }),
      ),
      c,
      'hair',
      0,
      0,
      0,
    );
  }
  for (const x of [-1, 1]) {
    const at = (u: number, y: number, r: number): Station => [x * u, y, face(u, y) + 0.004, r, r * 0.7];
    s.add(tube([at(0.002, -0.058, 0.007), at(0.018, -0.06, 0.0095), at(0.036, -0.067, 0.007), at(0.046, -0.076, 0.002)], 6, { side: [0, 1, 0] }), c, 'hair', 0, 0, 0);
  }
}

/** Meia esfera virada para a frente: do olho, só ela aparece. */
const dome = (r: number, seg: number) => new SphereGeometry(r, seg, Math.ceil(seg * 0.36), 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2);

/** Cabeça, com o rosto e o cabelo; `covered` quando há um chapéu por cima, que achata o cabelo. */
export function drawHead(s: Shape, a: Appearance, covered: boolean): void {
  const f = a.look === 'f';
  const { skin } = a;
  const lip = mix(skin, '#b0413e', f ? 0.55 : 0.3);
  const [blush, dim, bristle] = [toward(mix(skin, '#e0584a', 0.45)), toward(mix(skin, '#5a2a1c', 0.55)), toward(mix(skin, a.hair, 0.75))];
  const rough = a.facialHair === 'stubble';
  const [n, rows] = [28, 18];
  s.add(
    shaded(
      loft(Array.from({ length: rows }, (_, j) => Array.from({ length: n }, (__, i) => skull((i / n) * Math.PI * 2, ((j + 0.4) / (rows - 0.2)) * Math.PI, 1, f)))),
      (p, c) => {
        const front = smooth(0.02, 0.1, p.z);
        blush(c, 0.5 * front * Math.exp(-((Math.abs(p.x) - 0.092) ** 2 + (p.y + 0.048) ** 2) / 0.0011));
        dim(c, 0.3 * smooth(-0.13, -0.19, p.y) + 0.16 * front * Math.exp(-((Math.abs(p.x) - 0.062) ** 2 + (p.y - 0.03) ** 2) / 0.0012));
        if (rough) bristle(c, 0.5 * smooth(-0.035, -0.08, p.y + Math.max(0, 0.1 - Math.abs(p.x)) * 0.2) * smooth(-0.04, 0.03, p.z));
      },
    ),
    skin,
    'skin',
    0,
    0,
    0,
  );
  const bare = (g: BufferGeometry, color: string, kind: Finish = 'skin') => s.add(g, color, kind, 0, 0, 0);
  for (const x of [-1, 1]) {
    s.ball(0.036, skin, x * 0.158, -0.008, -0.01, 'skin', { sx: 0.42, sy: 1.2, sz: 0.82, ry: x * -0.3 }, 12);
    s.ball(0.021, mix(skin, '#8a4634', 0.35), x * 0.17, -0.006, 0, 'skin', { sx: 0.3, sy: 1.25, sz: 0.8, ry: x * -0.3 }, 8);
    // olho: o globo, a íris com a pupila e a pálpebra por cima
    const [ex, ey] = [x * 0.061, 0.004];
    const ez = face(0.061, ey) - 0.021;
    const turn = x * 0.22;
    s.add(dome(0.0345, 14), '#fbfaf6', 'gloss', ex, ey, ez, { sy: 1.12, sz: 0.68, ry: turn });
    const look = ez + 0.0208;
    s.add(dome(0.0215, 12), a.eyes, 'gloss', ex - x * 0.001, ey, look, { sy: 1.05, sz: 0.24, ry: turn });
    s.add(dome(0.0118, 9), '#17100d', 'gloss', ex - x * 0.001, ey, look + 0.003, { sz: 0.24, ry: turn });
    s.add(dome(0.0056, 6), '#ffffff', 'gloss', ex + 0.007, ey + 0.01, look + 0.0052, { sz: 0.4 });
    s.add(new SphereGeometry(0.0358, 14, 5, 0, Math.PI * 2, 0, Math.PI * 0.3), mix(skin, '#8a4634', 0.2), 'skin', ex, ey, ez, { sy: 1.14, sz: 0.74, ry: turn, rx: 0.12 });
    const lash = Array.from({ length: 6 }, (_, i): Station => {
      const q = -1.25 + (2.5 * i) / 5;
      const outer = q * x > 0;
      const u = Math.sin(q) * 0.0325;
      return [ex + u, ey + 0.0265 - q * q * 0.0085 + (f && outer ? Math.abs(q) * 0.005 : 0), ez + 0.0195 * Math.cos(q) ** 0.7 - u * turn * 0.8 + 0.001, (f ? 0.0036 : 0.0022) * (0.55 + 0.45 * Math.cos(q)), 0.0025];
    });
    bare(tube(lash, 5, { side: [0, 1, 0] }), '#241714', 'matte');
    const brow = (u: number, y: number, r: number): Station => [x * u, y, face(u, y) + 0.001, r, 0.005];
    bare(tube([brow(0.032, 0.061, 0.005), brow(0.05, 0.067, f ? 0.0055 : 0.008), brow(0.073, 0.067, f ? 0.0045 : 0.0068), brow(0.095, 0.057, 0.002)], 6, { side: [0, 1, 0] }), mix(a.hair, '#20140f', 0.3), 'hair');
    s.ball(0.0105, mix(skin, '#c0604a', 0.1), x * 0.0125, -0.035, face(0.012, -0.035) + 0.004, 'skin', { sy: 0.85 }, 8);
  }
  bare(
    tube([[0, 0.022, face(0, 0.022) - 0.004, 0.009, 0.007], [0, 0.002, face(0, 0) + 0.002, 0.0105, 0.01], [0, -0.022, face(0, -0.022) + 0.008, 0.0145, 0.013], [0, -0.034, face(0, -0.034) + 0.008, 0.015, 0.011], [0, -0.043, face(0, -0.043), 0.009, 0.006]], 9),
    mix(skin, '#c0604a', 0.08),
  );
  // boca: o vão entre os lábios, com os cantos para cima
  const smile = (dy: number, half: number, r: number, out: number) =>
    tube(Array.from({ length: 7 }, (_, i): Station => {
      const u = -1 + i / 3;
      const y = -0.079 + dy * (1 - u * u) + 0.009 * u * u;
      return [u * half, y, face(u * half, y) + out * (1 - u * u * 0.8), r * (1 - 0.8 * u * u), r * (1 - 0.7 * u * u)];
    }), 6, { side: [0, 1, 0] });
  bare(smile(0.0045, 0.033, f ? 0.0068 : 0.005, 0.0015), lip);
  bare(smile(-0.0075, 0.03, f ? 0.0082 : 0.0065, 0.0015), mix(lip, '#ffffff', 0.06));
  bare(smile(-0.001, 0.036, 0.0024, 0.0065), mix(lip, '#3a1412', 0.65), 'matte');
  beard(s, a);
  hair(s, a, covered);
}

// ------------------------------------------------------------------ tronco

/** Meia largura, meia profundidade e avanço do tronco em cada altura. */
const GIRTH = {
  m: [[-0.055, 0.15, 0.108, 0], [0, 0.152, 0.108, 0], [0.1, 0.147, 0.105, 0.002], [0.2, 0.156, 0.11, 0.005], [0.3, 0.171, 0.114, 0.006], [0.37, 0.178, 0.108, 0.002], [0.425, 0.17, 0.096, -0.004], [0.462, 0.128, 0.08, -0.007], [0.488, 0.078, 0.064, -0.006], [0.505, 0.057, 0.053, -0.004]],
  f: [[-0.055, 0.154, 0.11, 0], [0, 0.15, 0.106, 0], [0.09, 0.128, 0.094, 0.003], [0.17, 0.124, 0.092, 0.005], [0.26, 0.142, 0.108, 0.011], [0.32, 0.152, 0.117, 0.013], [0.375, 0.155, 0.103, 0.004], [0.425, 0.147, 0.09, -0.004], [0.462, 0.112, 0.074, -0.007], [0.488, 0.071, 0.059, -0.006], [0.505, 0.052, 0.049, -0.004]],
} as const;
const POW = 2.5;

class Trunk {
  constructor(private readonly look: 'f' | 'm') {}
  private at(y: number, k: 1 | 2 | 3): number {
    return along(GIRTH[this.look].map((r) => [r[0], r[k]] as const), y);
  }
  ring(y: number, n: number, grow = 0, ripple = (_: number) => 0): P3[] {
    const [w, d, z] = [this.at(y, 1) + grow, this.at(y, 2) + grow, this.at(y, 3)];
    return Array.from({ length: n }, (_, i) => {
      const q = (i / n) * Math.PI * 2;
      const [c, s] = [Math.sin(q), Math.cos(q)];
      const r = 1 + ripple(q);
      return [Math.sign(c) * Math.abs(c) ** (2 / POW) * w * r, y, z + Math.sign(s) * Math.abs(s) ** (2 / POW) * d * r];
    });
  }
  /** Frente do tronco em (x, y). */
  front(x: number, y: number): number {
    return this.at(y, 3) + this.at(y, 2) * (1 - Math.min(1, Math.abs(x) / this.at(y, 1)) ** POW) ** (1 / POW);
  }
  /** Retalho sobre o peito, entre `left` e `right` em cada altura. */
  panel(y0: number, y1: number, left: (y: number) => number, right: (y: number) => number, out: number, rows = 7): BufferGeometry {
    return loft(
      Array.from({ length: rows }, (_, j) => {
        const y = y0 + ((y1 - y0) * j) / (rows - 1);
        const [a, b] = [left(y), right(y)];
        const top = [0, 0.25, 0.5, 0.75, 1].map((k): P3 => [a + (b - a) * k, y, this.front(a + (b - a) * k, y) + out]);
        return [...top, [b, y, this.front(b, y) - 0.006], [a, y, this.front(a, y) - 0.006]];
      }),
    );
  }
}

export function drawTorso(s: Shape, a: Appearance): void {
  const f = a.look === 'f';
  const t = new Trunk(a.look);
  const style = a.topStyle;
  const cloth: Finish = style === 'sweater' ? 'knit' : 'cloth';
  const dark = (k: number) => mix(a.top, '#000000', k);
  const put = (g: BufferGeometry, color: string, kind: Finish = cloth) => s.add(g, color, kind, 0, 0, 0);
  const loose = { sweater: 0.008, hoodie: 0.009, jacket: 0.007 }[style as string] ?? 0.002;
  // com saia, a blusa vai por dentro do cós
  const hem = a.bottomStyle === 'skirt' ? 0.052 : style === 'jacket' ? -0.085 : -0.05;
  const crease = toward(dark(0.45));
  const fold = (q: number) => (style === 'blouse' ? 0.012 * Math.sin(q * 10) : 0.006 * Math.sin(q * 6 + 1));
  const ribbed = style === 'sweater' || style === 'hoodie';
  const n = 26;
  put(
    shaded(
      loft([
        t.ring(hem, n, loose - 0.012),
        t.ring(hem - 0.004, n, loose + 0.001, fold),
        t.ring(hem + 0.012, n, loose + 0.003, fold),
        t.ring(hem + 0.045, n, loose + (ribbed ? 0.012 : 0.003), fold),
        ...[0.05, 0.11, 0.17, 0.23, 0.29, 0.34, 0.385, 0.425, 0.452, 0.474, 0.49, 0.502].map((y) => t.ring(y, n, y < 0.44 ? loose : loose * 0.5)),
      ]),
      // o vão debaixo do braço e a barra pegam menos luz
      (p, c) => void crease(c, 0.28 * smooth(0.11, 0.17, Math.abs(p.x)) * smooth(0.02, 0.2, p.y) * smooth(0.4, 0.32, p.y) + 0.25 * smooth(hem + 0.03, hem, p.y)),
    ),
    a.top,
  );
  if (ribbed) put(loft([t.ring(hem - 0.002, n, loose - 0.012), t.ring(hem - 0.006, n, loose + 0.004), t.ring(hem + 0.034, n, loose + 0.005), t.ring(hem + 0.038, n, loose - 0.01)]), dark(0.14), 'knit');
  put(tube([[0, 0.44, -0.006, f ? 0.043 : 0.05, f ? 0.043 : 0.05], [0, 0.5, -0.006, f ? 0.042 : 0.049, f ? 0.042 : 0.049], [0, 0.56, -0.004, f ? 0.041 : 0.048, f ? 0.041 : 0.048], [0, 0.63, 0, f ? 0.042 : 0.049, f ? 0.042 : 0.049]], 12), mix(a.skin, '#5a2a1c', 0.08), 'skin');
  const neck = f ? 0.054 : 0.06;
  const ring = (r: number, thick: number, color: string, kind: Finish = 'knit') => s.add(new TorusGeometry(r, thick, 7, 22), color, kind, 0, 0.5, -0.002, { rx: Math.PI / 2 + 0.22, sy: 0.95 });
  const button = (y: number, color: string) => s.ball(0.006, color, 0, y, t.front(0, y) + 0.005, 'gloss', { sz: 0.5 }, 7);
  /** Ponta de colarinho de cada lado. */
  const collar = (color: string, drop: number, kind: Finish = cloth) => {
    s.add(new TorusGeometry(neck + 0.002, 0.012, 6, 20), color, kind, 0, 0.51, -0.004, { rx: Math.PI / 2 + 0.2, sy: 0.95, sz: 1.6 });
    for (const x of [-1, 1]) {
      const y = 0.5 - drop;
      put(tube([[x * 0.062, 0.512, 0.008, 0.014, 0.005], [x * 0.05, 0.505, 0.044, 0.02, 0.005], [x * 0.036, 0.487, 0.066, 0.019, 0.005], [x * 0.04, y, t.front(0.04, y) + 0.006, 0.003, 0.003]], 6, { around: [0, 0.44, -0.01] }), color, kind);
    }
  };
  switch (style) {
    case 'shirt_tie':
      put(t.panel(hem + 0.01, 0.47, () => -0.014, () => 0.014, 0.003), mix(a.top, '#000000', 0.05));
      collar(mix(a.top, '#ffffff', 0.5), 0.045);
      put(t.panel(0.125, 0.45, (y) => -along([[0.125, 0.001], [0.155, 0.026], [0.44, 0.014]], y), (y) => along([[0.125, 0.001], [0.155, 0.026], [0.44, 0.014]], y), 0.011, 9), a.topAccent);
      s.ball(0.019, a.topAccent, 0, 0.462, t.front(0, 0.462) + 0.012, 'cloth', { sy: 0.95, sz: 0.65 }, 9);
      break;
    case 'hoodie': {
      // capuz caído nas costas, bolso e cordões
      put(tube([[0.05, 0.468, 0.068, 0.02, 0.014], [0.082, 0.49, 0.03, 0.032, 0.02], [0.088, 0.51, -0.03, 0.044, 0.026], [0.05, 0.51, -0.085, 0.056, 0.032], [0, 0.505, -0.102, 0.062, 0.036], [-0.05, 0.51, -0.085, 0.056, 0.032], [-0.088, 0.51, -0.03, 0.044, 0.026], [-0.082, 0.49, 0.03, 0.032, 0.02], [-0.05, 0.468, 0.068, 0.02, 0.014]], 8, { side: [0, 1, 0] }), dark(0.08));
      put(t.panel(0.025, 0.14, (y) => -along([[0.025, 0.098], [0.075, 0.096], [0.14, 0.062]], y), (y) => along([[0.025, 0.098], [0.075, 0.096], [0.14, 0.062]], y), 0.017, 6), dark(0.1));
      for (const x of [-1, 1]) {
        const cord = (y: number, u: number): Station => [x * u, y, t.front(u, y) + 0.013, 0.0045, 0.0045];
        put(tube([cord(0.45, 0.036), cord(0.4, 0.032), cord(0.32, 0.029), cord(0.285, 0.03)], 5), a.topAccent);
        s.ball(0.0075, mix(a.topAccent, '#000000', 0.2), x * 0.03, 0.28, t.front(0.03, 0.28) + 0.013, 'metal', undefined, 6);
      }
      break;
    }
    case 'jacket': {
      const open = (y: number) => along([[0.1, 0.004], [0.2, 0.026], [0.36, 0.05], [0.47, 0.054]], y);
      put(t.panel(0.1, 0.485, (y) => -open(y), open, 0.0095, 9), a.topAccent);
      for (const x of [-1, 1]) {
        const edge = (y: number) => open(y) + along([[0.1, 0.002], [0.24, 0.022], [0.38, 0.044], [0.4, 0.028], [0.48, 0.022]], y);
        const [p, q] = [(y: number) => (x < 0 ? -edge(y) : open(y) - 0.004), (y: number) => (x < 0 ? 0.004 - open(y) : edge(y))];
        put(t.panel(0.1, 0.49, p, q, 0.017, 10), mix(a.top, '#ffffff', 0.1));
        put(t.panel(0.055, 0.08, () => (x < 0 ? -0.118 : 0.058), () => (x < 0 ? -0.058 : 0.118), 0.014, 3), mix(a.top, '#ffffff', 0.07));
      }
      put(t.panel(hem + 0.005, 0.1, () => -0.0025, () => 0.0025, 0.0095, 4), dark(0.4));
      s.add(new TorusGeometry(neck + 0.008, 0.016, 6, 20), mix(a.top, '#ffffff', 0.1), 'cloth', 0, 0.502, -0.008, { rx: Math.PI / 2 + 0.3, sy: 0.95 });
      s.ball(0.009, '#2b2320', 0, 0.09, t.front(0, 0.09) + 0.012, 'gloss', { sz: 0.5 }, 8);
      break;
    }
    case 'polo':
      put(t.panel(0.34, 0.48, () => -0.017, () => 0.017, 0.005, 5), mix(a.top, a.topAccent, 0.4));
      collar(a.topAccent, 0.05, 'knit');
      for (const y of [0.37, 0.41]) button(y, '#f6f1e6');
      break;
    case 'blouse':
      collar(a.topAccent, 0.04);
      for (const y of [0.1, 0.19, 0.28, 0.37]) button(y, a.topAccent);
      break;
    case 'sweater':
      ring(neck + 0.004, 0.017, a.topAccent);
      for (const y of [0.29, 0.315]) put(loft([t.ring(y, n, loose - 0.004), t.ring(y + 0.002, n, loose + 0.003), t.ring(y + 0.012, n, loose + 0.003), t.ring(y + 0.014, n, loose - 0.004)]), mix(a.top, a.topAccent, 0.8), 'knit');
      break;
    default:
      ring(neck + 0.003, 0.0105, a.topAccent);
  }
  if (a.lanyard) {
    for (const x of [-1, 1]) {
      const strap = (y: number, u: number): Station => [x * u, y, t.front(u, y) + loose + 0.014, 0.009, 0.003];
      put(tube([[x * 0.06, 0.508, 0.012, 0.009, 0.003], strap(0.455, 0.05), strap(0.38, 0.036), strap(0.3, 0.02), strap(0.245, 0.006)], 5), a.lanyard);
    }
    const z = t.front(0, 0.19) + loose + 0.014;
    s.box(0.078, 0.1, 0.008, '#ffffff', 0, 0.135, z, 'gloss').box(0.078, 0.026, 0.01, a.lanyard, 0, 0.21, z, 'gloss').box(0.03, 0.036, 0.01, mix(a.skin, a.hair, 0.25), 0, 0.16, z, 'matte');
  }
}

// ------------------------------------------------------------------ braços, pernas e quadril

/** Meio do braço, do pescoço ao punho, com o braço caído: x, altura, meia profundidade e meia espessura. */
const ARM: readonly (readonly [number, number, number, number])[] = [
  [0.085, 0.442, 0.044, 0.02], [0.125, 0.436, 0.05, 0.027], [0.16, 0.424, 0.053, 0.035], [0.1755, 0.413, 0.0535, 0.039], [0.187, 0.398, 0.053, 0.042], [0.194, 0.378, 0.0523, 0.0435], [0.197, 0.355, 0.051, 0.044], [0.196, 0.3, 0.047, 0.042],
  [0.194, 0.225, 0.043, 0.039], [0.192, 0.185, 0.041, 0.038], [0.192, ELBOW_Y, 0.042, 0.039], [0.192, 0.125, 0.041, 0.037], [0.192, 0.08, 0.039, 0.036], [0.192, 0, 0.032, 0.03], [0.192, -0.075, 0.026, 0.023],
];

function armSkin(y: number, x: number, i: number): Skin {
  const [arm, fore, shoulder, elbow] = [BONE.arm + i, BONE.fore + i, BONE.shoulder + i, BONE.elbow + i];
  if (y > 0.35) {
    // do pescoço ao ombro o tronco segura; dali para baixo, o braço
    const [a, b] = [smooth(0.095, 0.158, x), smooth(0.424, 0.355, y)];
    return x < 0.161 ? [[BONE.torso, 1 - a], [shoulder, a]] : [[shoulder, 1 - b], [arm, b]];
  }
  if (y > ELBOW_Y) return [[arm, smooth(ELBOW_Y, ELBOW_Y + 0.055, y)], [elbow, 1 - smooth(ELBOW_Y, ELBOW_Y + 0.055, y)]];
  return [[elbow, smooth(ELBOW_Y - 0.055, ELBOW_Y, y)], [fore, 1 - smooth(ELBOW_Y - 0.055, ELBOW_Y, y)]];
}

/** Trecho do braço entre duas alturas, com folga `grow`; a ponta de baixo dobra para dentro. */
function sleeve(x: number, i: number, to: number, grow: (y: number) => number, from = 0): BufferGeometry {
  const path = ARM.slice(from).filter((p) => p[1] > to + 0.012 || p[0] < 0.18);
  const cut = (k: 0 | 2 | 3) => along(ARM.slice(6).map((p) => [-p[1], p[k]] as const), -to);
  const g = grow(to);
  const stations: Station[] = [
    ...path.map(([px, y, a, b]): Station => [x * px, y, 0, a + grow(y), b + grow(y)]),
    [x * cut(0), to, 0, cut(2) + g, cut(3) + g],
    [x * cut(0), to - 0.004, 0, cut(2) + g - 0.004, cut(3) + g - 0.004],
    [x * cut(0), to + 0.012, 0, cut(2) - 0.004, cut(3) - 0.004],
  ];
  return tube(stations, 12, { side: [0, 0, 1], skin: (j) => armSkin(stations[j][1], Math.abs(stations[j][0]), i) });
}

export function drawArm(s: Shape, a: Appearance, i: number): void {
  const x = i ? -1 : 1;
  const put = (g: BufferGeometry, color: string, kind: Finish) => s.add(g, color, kind, 0, 0, 0);
  const cloth: Finish = a.topStyle === 'sweater' ? 'knit' : 'cloth';
  const short = a.topStyle === 'tshirt' || a.topStyle === 'polo' || a.topStyle === 'blouse';
  const wide = { sweater: 0.007, hoodie: 0.008, jacket: 0.006 }[a.topStyle as string] ?? 0.003;
  if (short) {
    const puff = a.topStyle === 'blouse' ? 0.012 : 0.004;
    put(sleeve(x, i, 0.265, (y) => 0.002 + puff * smooth(0.4, 0.3, y)), a.top, cloth);
    if (a.topStyle !== 'tshirt') put(sleeve(x, i, 0.258, () => 0.007, 7), a.topAccent, 'knit');
    put(sleeve(x, i, -0.074, () => 0, 6), a.skin, 'skin');
  } else {
    put(sleeve(x, i, -0.058, (y) => wide + 0.004 * smooth(0.02, -0.03, y)), a.top, cloth);
    if (a.topStyle === 'sweater' || a.topStyle === 'hoodie') put(cuff(x, i, -0.03, -0.068, 0.007), mix(a.top, '#000000', 0.14), 'knit');
    else put(cuff(x, i, -0.05, -0.07, 0.005), a.topStyle === 'jacket' ? a.topAccent : mix(a.top, '#ffffff', 0.4), 'cloth');
    put(sleeve(x, i, -0.078, () => -0.002, 13), a.skin, 'skin');
  }
  hand(s, a, x, i);
}

function cuff(x: number, i: number, y0: number, y1: number, grow: number): BufferGeometry {
  const r = (y: number) => along(ARM.slice(12).map((p) => [-p[1], p[2]] as const), -y);
  const stations = ([[y0, -0.004], [y0 - 0.002, grow], [y1, grow], [y1 - 0.003, grow - 0.004], [y1 + 0.006, -0.004]] as const).map(([y, g]): Station => [x * 0.192, y, 0, r(y) + g, r(y) - 0.002 + g]);
  return tube(stations, 12, { side: [0, 0, 1], skin: () => [[BONE.fore + i, 1]] });
}

function hand(s: Shape, a: Appearance, x: number, i: number): void {
  const skin = (): Skin => [[BONE.fore + i, 1]];
  const c = mix(a.skin, '#c0604a', 0.06);
  const at = (inward: number, y: number, z: number, wide: number, thick: number): Station => [x * (0.192 - inward), y, z, wide, thick];
  s.add(tube([at(0, -0.066, 0, 0.022, 0.018), at(0, -0.09, 0.003, 0.03, 0.018), at(0.002, -0.115, 0.005, 0.0365, 0.0165), at(0.005, -0.138, 0.004, 0.034, 0.012), at(0.006, -0.146, 0.004, 0.026, 0.006)], 9, { side: [0, 0, 1], skin }), c, 'skin', 0, 0, 0);
  // dedos meio fechados, com o polegar para a frente
  [[-0.024, 0.036], [-0.007, 0.044], [0.01, 0.042], [0.027, 0.034]].forEach(([z, long]) => {
    s.add(tube([at(0.004, -0.132, z, 0.0092, 0.0095), at(0.006, -0.138 - long * 0.45, z, 0.0092, 0.0095), at(0.014, -0.138 - long * 0.85, z, 0.0085, 0.0088), at(0.022, -0.138 - long, z, 0.004, 0.0045)], 6, { side: [0, 0, 1], skin }), c, 'skin', 0, 0, 0);
  });
  s.add(tube([at(0.002, -0.088, 0.024, 0.011, 0.012), at(0.008, -0.108, 0.042, 0.011, 0.0115), at(0.014, -0.132, 0.05, 0.0098, 0.0102), at(0.018, -0.146, 0.05, 0.004, 0.004)], 7, { side: [0, 0, 1], skin }), c, 'skin', 0, 0, 0);
}

/** Meio da perna, do quadril ao tornozelo: x, altura, meia largura e meia profundidade. */
const LEG: readonly (readonly [number, number, number, number])[] = [
  [0.066, 0.035, 0.066, 0.084], [0.074, -0.02, 0.0755, 0.094], [0.078, -0.07, 0.0765, 0.09], [0.079, -0.13, 0.073, 0.082], [0.079, -0.21, 0.067, 0.074], [0.079, -0.29, 0.06, 0.067], [0.078, -0.35, 0.056, 0.062],
  [0.078, KNEE_Y, 0.056, 0.062], [0.078, -0.43, 0.053, 0.057], [0.078, -0.5, 0.051, 0.056], [0.078, -0.58, 0.046, 0.051], [0.078, -0.68, 0.036, 0.04], [0.078, -0.745, 0.034, 0.038],
];

function legSkin(y: number, i: number): Skin {
  const [leg, shin, hip, knee] = [BONE.leg + i, BONE.shin + i, BONE.hip + i, BONE.knee + i];
  if (y > -0.02) return [[BONE.body, smooth(-0.02, 0.03, y)], [hip, 1 - smooth(-0.02, 0.03, y)]];
  if (y > -0.2) return [[hip, smooth(-0.11, -0.03, y)], [leg, 1 - smooth(-0.11, -0.03, y)]];
  if (y > KNEE_Y) return [[leg, smooth(KNEE_Y, KNEE_Y + 0.065, y)], [knee, 1 - smooth(KNEE_Y, KNEE_Y + 0.065, y)]];
  return [[knee, smooth(KNEE_Y - 0.065, KNEE_Y, y)], [shin, 1 - smooth(KNEE_Y - 0.065, KNEE_Y, y)]];
}

function trouser(x: number, i: number, to: number, grow: (y: number) => number, from = 0): BufferGeometry {
  const cut = (k: 0 | 2 | 3) => along(LEG.map((p) => [-p[1], p[k]] as const), -to);
  const g = grow(to);
  const stations: Station[] = [
    ...LEG.slice(from).filter((p) => p[1] > to + 0.012).map(([px, y, a, b]): Station => [x * px, y, 0, a + Math.min(grow(y), y > -0.3 ? 0.004 + Math.max(0, px + a - 0.14) : 1), b + grow(y)]),
    [x * cut(0), to, 0, cut(2) + g, cut(3) + g],
    [x * cut(0), to - 0.004, 0, cut(2) + g - 0.004, cut(3) + g - 0.004],
    [x * cut(0), to + 0.015, 0, cut(2) - 0.003, cut(3) - 0.003],
  ];
  return tube(stations, 13, { skin: (j) => legSkin(stations[j][1], i) });
}

export function drawLeg(s: Shape, a: Appearance, i: number): void {
  const x = i ? -1 : 1;
  const put = (g: BufferGeometry, color: string, kind: Finish) => s.add(g, color, kind, 0, 0, 0);
  const kind = a.bottomStyle ?? 'pants';
  const formal = a.topStyle === 'shirt_tie' || a.topStyle === 'jacket';
  if (kind === 'pants') put(trouser(x, i, GROUND + 0.062, (y) => 0.001 + 0.013 * smooth(-0.45, -0.7, y)), a.bottom, 'cloth');
  else {
    if (kind === 'shorts') put(trouser(x, i, -0.33, (y) => 0.002 + 0.011 * smooth(-0.1, -0.3, y)), a.bottom, 'cloth');
    put(trouser(x, i, GROUND + 0.05, () => 0, 2), a.skin, 'skin');
    if (kind === 'shorts') put(trouser(x, i, GROUND + 0.045, () => 0.004, 11), '#f2efe8', 'knit');
  }
  // sapato: o cabedal sobre a sola, com o bico arredondado
  const skin = (): Skin => [[BONE.shin + i, 1]];
  const foot = (rows: readonly (readonly [z: number, y: number, w: number, h: number])[]) => tube(rows.map(([z, y, w, h]): Station => [x * 0.08, GROUND + y, z, w, h]), 12, { skin });
  put(foot([[-0.072, 0.036, 0.02, 0.018], [-0.064, 0.044, 0.037, 0.034], [-0.03, 0.053, 0.044, 0.045], [0.012, 0.051, 0.0455, 0.043], [0.055, 0.039, 0.048, 0.031], [0.1, 0.031, 0.05, 0.024], [0.135, 0.028, 0.041, 0.019], [0.153, 0.025, 0.02, 0.011]]), a.shoes, formal ? 'gloss' : 'matte');
  put(foot([[-0.08, 0.011, 0.018, 0.009], [-0.07, 0.011, 0.04, 0.0115], [-0.02, 0.011, 0.048, 0.0115], [0.06, 0.011, 0.053, 0.0115], [0.11, 0.011, 0.053, 0.0115], [0.146, 0.012, 0.042, 0.011], [0.164, 0.013, 0.018, 0.008]]), formal ? mix(a.shoes, '#000000', 0.4) : mix(a.shoes, '#f4efe4', 0.85), 'matte');
  if (!formal) for (const z of [0.045, 0.066]) s.add(tube([[x * 0.08 - 0.024, GROUND + 0.078 - z * 0.35, z, 0.004, 0.004], [x * 0.08, GROUND + 0.086 - z * 0.35, z + 0.003, 0.004, 0.004], [x * 0.08 + 0.024, GROUND + 0.078 - z * 0.35, z, 0.004, 0.004]], 5, { side: [0, 0, 1], skin }), mix(a.shoes, '#ffffff', 0.7), 'matte', 0, 0, 0);
}

/** Quadril e, quando há, a saia: ela segue as duas coxas e cobre o colo de quem senta. */
export function drawHips(s: Shape, a: Appearance): void {
  const oval = (y: number, w: number, d: number, n = 20, ripple = 0): P3[] =>
    Array.from({ length: n }, (_, i) => {
      const q = (i / n) * Math.PI * 2;
      const r = 1 + ripple * Math.sin(q * 11);
      return [Math.sin(q) * w * r, y, Math.cos(q) * d * r];
    });
  const still = (): Skin => [[BONE.body, 1]];
  s.add(loft([oval(0.035, 0.105, 0.075), oval(0.03, 0.122, 0.085), oval(0, 0.139, 0.097), oval(-0.045, 0.138, 0.1), oval(-0.075, 0.1, 0.082), oval(-0.095, 0.045, 0.045)], still), a.bottom, 'cloth', 0, 0, 0);
  if (a.bottomStyle !== 'skirt') return;
  const waist = a.topStyle === 'hoodie' || a.topStyle === 'sweater' ? 0.012 : 0;
  const rows = [[0.065, 0.135 + waist, 0.1 + waist, 0], [0.07, 0.15 + waist, 0.112 + waist, 0], [0.045, 0.153 + waist, 0.115 + waist, 0], [0, 0.166, 0.124, 0.2], [-0.06, 0.18, 0.136, 0.5], [-0.12, 0.192, 0.148, 0.85], [-0.19, 0.203, 0.16, 1], [-0.262, 0.215, 0.17, 1], [-0.267, 0.211, 0.166, 1], [-0.24, 0.194, 0.15, 1]] as const;
  const n = 33;
  s.add(
    loft(rows.map(([y, w, d], j) => oval(y, w, d, n, 0.02 * smooth(2, 6, j))), (j, i) => {
      const down = rows[j][3];
      const left = smooth(-0.5, 0.5, Math.sin((i / n) * Math.PI * 2));
      // do cós à barra: corpo, meio ângulo, coxa
      const [body, half, leg] = down < 0.5 ? [1 - down * 2, down * 2, 0] : [0, 2 - down * 2, down * 2 - 1];
      const all: [number, number][] = [[BONE.body, body], [BONE.hip, half * left], [BONE.hip + 1, half * (1 - left)], [BONE.leg, leg * left], [BONE.leg + 1, leg * (1 - left)]];
      // corpo e coxa nunca puxam juntos: sobram no máximo quatro
      return all.filter(([, w]) => w > 0);
    }),
    a.bottom,
    'cloth',
    0,
    0,
    0,
  );
}

/** Acessórios da cabeça. */
export function drawAccessory(s: Shape, a: Appearance): void {
  const k = a.accessoryColor;
  switch (a.accessory) {
    case 'glasses':
    case 'sunglasses':
      for (const x of [-1, 1]) {
        s.add(new TorusGeometry(0.041, 0.005, 6, 22), k, 'gloss', x * 0.061, 0.003, 0.176, { ry: x * 0.16 });
        if (a.accessory === 'sunglasses') s.cyl(0.04, 0.04, 0.005, '#20242c', x * 0.061, 0.0005, 0.175, 'gloss', { rx: Math.PI / 2, rz: x * -0.16 }, 20);
        s.box(0.006, 0.008, 0.17, k, x * 0.133, 0.002, 0.09, 'gloss', { ry: x * -0.38 });
      }
      s.box(0.026, 0.007, 0.007, k, 0, 0.004, 0.183, 'gloss');
      break;
    case 'headphones':
      s.add(new TorusGeometry(0.212, 0.013, 8, 30, Math.PI), k, 'gloss', 0, 0.01, -0.01).add(new TorusGeometry(0.204, 0.013, 6, 20, Math.PI * 0.5), mix(k, '#000000', 0.3), 'fabric', 0, 0.01, -0.01, { rz: Math.PI * 0.25 });
      for (const x of [-1, 1]) s.cyl(0.052, 0.052, 0.028, k, x * 0.205, -0.024, -0.008, 'gloss', { rz: Math.PI / 2 }, 20).add(new TorusGeometry(0.04, 0.018, 8, 18), mix(k, '#000000', 0.35), 'fabric', x * 0.185, -0.01, -0.008, { ry: Math.PI / 2 });
      break;
    case 'cap':
      s.add(new SphereGeometry(HEAD * 1.16, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), k, 'fabric', 0, 0.04, -0.01, { sy: 0.92, sx: 0.96 });
      s.add(new TorusGeometry(HEAD * 1.13, 0.009, 6, 26), mix(k, '#000000', 0.18), 'fabric', 0, 0.044, -0.01, { rx: Math.PI / 2, sx: 0.96 });
      s.add(tube([[0, 0.05, 0.13, 0.13, 0.006], [0, 0.052, 0.18, 0.125, 0.007], [0, 0.047, 0.225, 0.108, 0.007], [0, 0.038, 0.262, 0.075, 0.006], [0, 0.032, 0.275, 0.03, 0.003]], 12), mix(k, '#000000', 0.12), 'fabric', 0, 0, 0);
      s.ball(0.013, mix(k, '#000000', 0.18), 0, 0.226, -0.01, 'fabric', { sy: 0.6 }, 8);
      break;
    case 'beanie':
      s.add(new SphereGeometry(HEAD * 1.17, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), k, 'knit', 0, 0.035, -0.012, { sy: 1.1, sx: 0.97 });
      s.add(new TorusGeometry(HEAD * 1.13, 0.024, 8, 26), mix(k, '#ffffff', 0.18), 'knit', 0, 0.05, -0.01, { rx: Math.PI / 2 + 0.06, sx: 0.97, sz: 1.5 });
      s.ball(0.034, mix(k, '#ffffff', 0.3), 0, 0.262, -0.012, 'curly', undefined, 12);
      break;
    case 'earrings':
      for (const x of [-1, 1]) s.ball(0.013, k, x * 0.166, -0.058, -0.004, 'metal', undefined, 9);
      break;
    case 'bow':
      for (const x of [-1, 1]) s.add(tube([[0.06, 0.205, 0.05, 0.008, 0.01], [0.06 + x * 0.03, 0.215, 0.05, 0.022, 0.012], [0.06 + x * 0.062, 0.208, 0.05, 0.03, 0.01], [0.06 + x * 0.068, 0.206, 0.05, 0.02, 0.004]], 8, { side: [0, 1, 0] }), k, 'fabric', 0, 0, 0);
      s.ball(0.014, mix(k, '#000000', 0.15), 0.06, 0.206, 0.054, 'fabric', undefined, 8);
      break;
  }
}
