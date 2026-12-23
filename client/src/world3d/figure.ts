// Tubos e superfícies feitos de anéis, sem emenda: braço de cadeira, pé de banco, gorro. As medidas são em tiles.
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';

type P3 = readonly [number, number, number];
/** Ossos de um ponto e quanto cada um puxa (somam 1). */
export type Skin = readonly (readonly [bone: number, weight: number])[];

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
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
