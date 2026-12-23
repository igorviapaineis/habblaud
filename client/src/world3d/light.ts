// Sombra de contato e luz das luminárias, calculadas por pixel no material de cada área (specs/013-3d-luz-e-sombra). A
// luminária não é lâmpada da biblioteca: aquela custaria em todo pixel do prédio e atravessaria as paredes.
import { Color, DataTexture, LinearFilter, type MeshStandardMaterial, RGFormat, UnsignedByteType, Vector2, Vector4 } from 'three';

/** Caixa que faz sombra em volta, vista de cima (tiles), e a altura do topo. */
export interface Block {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  top: number;
}

/** Pontos por tile do mapa de alturas: ele é desfocado, então basta pouco. */
const PX = 10;
/** Altura que satura o mapa: acima disto, o móvel já escurece o mesmo tanto. */
export const TALL = 1.5;
/** Desfoques (pontos): o contato, rente à peça, e a penumbra em volta. */
const NEAR = 1;
const WIDE = 3;

/** Média móvel nos dois eixos, duas vezes: quase uma curva de sino. Fora do mapa a altura é zero. */
function blur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  let from = src;
  for (let pass = 0; pass < 2; pass++)
    for (const [n, lines, step, jump] of [[w, h, 1, w], [h, w, w, 1]]) {
      const to = new Float32Array(from.length);
      for (let l = 0; l < lines; l++) {
        let sum = 0;
        for (let i = -r; i < n; i++) {
          if (i + r < n) sum += from[l * jump + (i + r) * step];
          if (i - r - 1 >= 0) sum -= from[l * jump + (i - r - 1) * step];
          if (i >= 0) to[l * jump + i * step] = sum / (2 * r + 1);
        }
      }
      from = to;
    }
  return from;
}

/**
 * Mapa de alturas de uma área: dois canais (contato e penumbra), de 0 a `TALL`. `edge` tiles em volta ficam zerados, para o
 * móvel não escurecer o lado de fora da parede em que encosta.
 */
export function heightMap(x: number, z: number, w: number, d: number, blocks: readonly Block[], edge = 0): { data: Uint8Array; w: number; h: number } {
  const [cols, rows] = [Math.max(1, Math.round(w * PX)), Math.max(1, Math.round(d * PX))];
  const top = new Float32Array(cols * rows);
  // uma peça fina ainda ocupa um ponto
  const span = (a: number, b: number, n: number): [number, number] => {
    const i = Math.round(a * PX);
    return [Math.max(0, i), Math.min(n, Math.max(i + 1, Math.round(b * PX)))];
  };
  for (const b of blocks) {
    const [i0, i1] = span(b.x0 - x, b.x1 - x, cols);
    const [j0, j1] = span(b.z0 - z, b.z1 - z, rows);
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) top[j * cols + i] = Math.max(top[j * cols + i], Math.min(TALL, b.top));
  }
  const data = new Uint8Array(cols * rows * 2);
  const rim = Math.round(edge * PX);
  const inside = (i: number, n: number) => i >= rim && i < n - rim;
  [NEAR, WIDE].forEach((r, k) =>
    blur(top, cols, rows, r).forEach((v, i) => {
      if (inside(i % cols, cols) && inside(Math.floor(i / cols), rows)) data[i * 2 + k] = Math.round((v / TALL) * 255);
    }),
  );
  return { data, w: cols, h: rows };
}

export function heightTexture(x: number, z: number, w: number, d: number, blocks: readonly Block[], edge: number): DataTexture {
  const map = heightMap(x, z, w, d, blocks, edge);
  const t = new DataTexture(map.data, map.w, map.h, RGFormat, UnsignedByteType);
  t.magFilter = t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Abajures que uma área pode ter (os do layout são no máximo dois). */
export const LAMPS = 2;
/** Alcance de uma lâmpada (tiles). */
const REACH = 7;
const LEVEL = new DataTexture(new Uint8Array(2), 1, 1, RGFormat, UnsignedByteType);
LEVEL.needsUpdate = true;

/** O que os materiais de um lugar sabem dele. O mesmo objeto serve a todos: mudar o valor muda a luz do lugar inteiro. */
export const newPlace = () => ({
  placeHeights: { value: LEVEL },
  /** Canto (x, z) do mapa e o inverso do tamanho. */
  placeRect: { value: new Vector4(0, 0, 1, 1) },
  /** Posição da lâmpada e a força (0 = apagada). */
  placeLamps: { value: Array.from({ length: LAMPS }, () => new Vector4()) },
  /** Postes: a mesma lâmpada repetida para leste, a cada `x` tiles, mais `y` vezes. */
  placeRow: { value: new Vector2() },
  placeGlow: { value: new Color('#ffd9a3') },
});
export type Place = ReturnType<typeof newPlace>;

const VERTEX = /* glsl */ `#include <project_vertex>
  vec4 placeAt = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    placeAt = instanceMatrix * placeAt;
  #endif
  vPlace = (modelMatrix * placeAt).xyz;`;

const PARS = /* glsl */ `#include <common>
  varying vec3 vPlace;
  uniform sampler2D placeHeights;
  uniform vec4 placeRect;
  uniform vec4 placeLamps[${LAMPS}];
  uniform vec2 placeRow;
  uniform vec3 placeGlow;`;

/** O quarto canal da cor do vértice é a aspereza da peça; zero é metal (shape.ts). */
const FINISH = /* glsl */ `#include <metalnessmap_fragment>
  #if defined(USE_COLOR_ALPHA) && defined(OPAQUE)
    bool isMetal = vColor.a < 0.1;
    roughnessFactor = isMetal ? 0.32 : vColor.a;
    metalnessFactor = isMetal ? 0.45 : 0.0;
  #endif`;

/**
 * Céu e preenchimento são contas de uma linha aqui, em vez de lâmpadas da biblioteca, que somariam o brilho de cada uma em
 * todo pixel. Cores já divididas por pi, como a biblioteca faz.
 */
const LIGHT = /* glsl */ `#include <aomap_fragment>
  {
    vec3 facing = inverseTransformDirection(normal, viewMatrix);
    // o céu por cima e o piso por baixo
    reflectedLight.indirectDiffuse += material.diffuseContribution * mix(vec3(0.124, 0.065, 0.029), vec3(0.255, 0.222, 0.182), facing.y * 0.5 + 0.5);
    // quanto o que está em volta passa da altura deste ponto (o gramado e a rua ficam um pouco abaixo do piso)
    vec2 rise = max(texture2D(placeHeights, (vPlace.xz - placeRect.xy) * placeRect.zw).rg * ${TALL.toFixed(1)} - max(vPlace.y, 0.0), 0.0);
    float open = 0.36 + 0.64 * exp(-dot(rise, vec2(4.0, 6.0)));
    reflectedLight.indirectDiffuse *= open;
    reflectedLight.indirectSpecular *= open;
    reflectedLight.directDiffuse *= mix(1.0, open, 0.7);
    reflectedLight.directSpecular *= open;
    // o lado que o sol não alcança: sem isto, as paredes sul e leste (erguidas quando a câmera gira) ficam cinza
    reflectedLight.directDiffuse += material.diffuseContribution * vec3(0.223, 0.171, 0.12) * saturate(dot(facing, vec3(-0.574, 0.503, -0.646)));
    // a cor sem o tom da hora, que é a luz do ambiente e não a da lâmpada
    vec3 own = material.diffuseContribution / max(diffuse, vec3(0.04)) * mix(1.0, open, 0.6);
    for (int i = 0; i < ${LAMPS}; i++) {
      vec4 lamp = placeLamps[i];
      if (lamp.w <= 0.0) continue;
      lamp.x += placeRow.x * clamp(floor((vPlace.x - lamp.x) / max(placeRow.x, 0.001) + 0.5), 0.0, placeRow.y);
      vec3 to = lamp.xyz - vPlace;
      float d2 = dot(to, to);
      if (d2 > ${REACH * REACH}.0) continue;
      // a cúpula é grande e difusa: a luz ainda dobra um pouco a quina
      float face = saturate(dot(facing, to) * inversesqrt(d2) * 0.8 + 0.2);
      reflectedLight.directDiffuse += own * placeGlow * (lamp.w * face * pow2(1.0 - d2 / ${REACH * REACH}.0) / (0.9 + 0.45 * d2));
    }
  }`;

/** Liga um material ao lugar dele. */
export function placeIn(m: MeshStandardMaterial, place: Place): void {
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, place);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n  varying vec3 vPlace;').replace('#include <project_vertex>', VERTEX);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', PARS).replace('#include <metalnessmap_fragment>', FINISH).replace('#include <aomap_fragment>', LIGHT);
  };
  // o texto do programa é o mesmo em todo lugar: um só serve a todos
  m.customProgramCacheKey = () => 'place';
}
