// Sombra de contato e luz das luminárias, calculadas por pixel no material de cada área (specs/013-3d-luz-e-sombra). A
// luminária não é lâmpada da biblioteca: aquela custaria em todo pixel do prédio e atravessaria as paredes.
import { Color, DataTexture, LinearFilter, type MeshStandardMaterial, RGFormat, UnsignedByteType, Vector2, Vector4 } from 'three';
import { layerOf, type Pattern, patterns } from './pattern';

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

/** Força do relevo, de 0 a 1, para todos os materiais: de longe ele nem se vê, e pesaria em todo pixel da tela. */
export const closeUp = { value: 0 };
/** Pontos da tela por tile em que o relevo começa a aparecer e em que está inteiro. */
export const reliefAt = (perTile: number): number => Math.min(1, Math.max(0, (perTile - 50) / 40));

/** Partes do padrão que valem 1 na UV das peças: ela é guardada em inteiros. */
export const UV_STEPS = 256;

/**
 * Como cada acabamento responde à luz. A posição na lista vai no quarto canal da cor do vértice: assim quase tudo divide um
 * material só. `span` são os tiles que o padrão cobre; `tone`, quanto ele mexe na cor; `depth`, a força do relevo da foto.
 */
export const FINISHES = {
  matte: { rough: 0.72, metal: 0, pattern: 'paintwork', span: 1.2, tone: 0.03, depth: 0.6 },
  gloss: { rough: 0.24, metal: 0, pattern: 'paintwork', span: 1.6, tone: 0, depth: 0 },
  metal: { rough: 0.3, metal: 0.85, pattern: 'paintwork', span: 0.8, tone: 0.03, depth: 0 },
  wood: { rough: 0.46, metal: 0, pattern: 'grain', span: 0.9, tone: 0.34, depth: 0.7 },
  fabric: { rough: 0.95, metal: 0, pattern: 'weave', span: 0.27, tone: 0.2, depth: 1.2 },
  felt: { rough: 1, metal: 0, pattern: 'felt', span: 0.27, tone: 0.4, depth: 1.2 },
  leather: { rough: 0.42, metal: 0, pattern: 'leather', span: 0.45, tone: 0.18, depth: 1.4 },
  pile: { rough: 1, metal: 0, pattern: 'pile', span: 0.5, tone: 0.4, depth: 1 },
  skin: { rough: 0.6, metal: 0, pattern: 'paintwork', span: 0.3, tone: 0.05, depth: 0.12 },
  leaf: { rough: 0.6, metal: 0, pattern: 'paintwork', span: 0.5, tone: 0.12, depth: 0.5 },
  glow: { rough: 1, metal: 0, pattern: 'paintwork', span: 1, tone: 0, depth: 0 },
} as const satisfies Record<string, { rough: number; metal: number; pattern: Pattern; span: number; tone: number; depth: number }>;
const KINDS = Object.keys(FINISHES) as (keyof typeof FINISHES)[];
export const kindOf = (f: keyof typeof FINISHES): number => KINDS.indexOf(f);

const table = (size: string, name: string, row: (f: (typeof FINISHES)[keyof typeof FINISHES]) => number[]) =>
  `const ${size} ${name}[${KINDS.length}] = ${size}[${KINDS.length}](${KINDS.map((k) => `${size}(${row(FINISHES[k]).map((v) => v.toFixed(5)).join(', ')})`).join(', ')});`;

const VERTEX = /* glsl */ `#include <project_vertex>
  vec4 placeAt = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    placeAt = instanceMatrix * placeAt;
  #endif
  vPlace = (modelMatrix * placeAt).xyz;
  #ifdef USE_COLOR_ALPHA
    vPattern = uv / ${UV_STEPS.toFixed(1)};
  #endif`;

const PARS = /* glsl */ `#include <common>
  varying vec3 vPlace;
  uniform float placeClose;
  #ifdef USE_COLOR_ALPHA
    varying vec2 vPattern;
    uniform sampler2DArray placePatterns;
    // aspereza, metal, camada e tom
    ${table('vec4', 'KIND', (f) => [f.rough, f.metal, layerOf(f.pattern), f.tone])}
    // altura do relevo por período do padrão, já na escala da textura
    ${table('float', 'DEPTH', (f) => [f.depth * f.span])}
  #endif
  uniform sampler2D placeHeights;
  uniform vec4 placeRect;
  uniform vec4 placeLamps[${LAMPS}];
  uniform vec2 placeRow;
  uniform vec3 placeGlow;`;

const FINISH = /* glsl */ `#include <metalnessmap_fragment>
  #if defined(USE_COLOR_ALPHA) && defined(OPAQUE) && !defined(READY)
    int kind = int(vColor.a * 255.0 + 0.5);
    vec4 look = KIND[kind];
    roughnessFactor = look.x;
    metalnessFactor = look.y;
    vec3 pattern = texture(placePatterns, vec3(vPattern, look.z)).rgb * 2.0 - 1.0;
    diffuseColor.rgb *= 1.0 + pattern.b * look.w;
  #endif`;

/** Inclina a normal pelo relevo: a mesma conta do `bumpMap` da biblioteca, mas com a inclinação já pronta na textura. */
const RELIEF = /* glsl */ `if (placeClose > 0.0) {
    #ifdef USE_NORMALMAP
      vec3 smoothed = normal;
      #include <normal_fragment_maps>
      normal = normalize(mix(smoothed, normal, placeClose));
    #endif
  #if defined(USE_COLOR_ALPHA) && defined(OPAQUE) && !defined(READY)
    vec2 slope = pattern.rg * vec2(1.0, -1.0) * (DEPTH[kind] * placeClose);
    vec3 px = dFdx(-vViewPosition);
    vec3 py = dFdy(-vViewPosition);
    vec3 r1 = cross(py, normal);
    vec3 r2 = cross(normal, px);
    float det = dot(px, r1) * faceDirection;
    vec3 grad = sign(det) * (dot(slope, dFdx(vPattern)) * r1 + dot(slope, dFdy(vPattern)) * r2);
    normal = normalize(abs(det) * normal - grad);
  #endif
  }`;

/**
 * Céu e preenchimento são contas de uma linha aqui, em vez de lâmpadas da biblioteca, que somariam o brilho de cada uma em
 * todo pixel. Cores já divididas por pi, como a biblioteca faz.
 */
const LIGHT = /* glsl */ `#include <aomap_fragment>
  {
    vec3 facing = inverseTransformDirection(normal, viewMatrix);
    // o céu por cima e o piso por baixo
    reflectedLight.indirectDiffuse += material.diffuseContribution * mix(vec3(0.115, 0.092, 0.072), vec3(0.262, 0.258, 0.252), facing.y * 0.5 + 0.5);
    // quanto o que está em volta passa da altura deste ponto (o gramado e a rua ficam um pouco abaixo do piso)
    vec2 rise = max(texture2D(placeHeights, (vPlace.xz - placeRect.xy) * placeRect.zw).rg * ${TALL.toFixed(1)} - max(vPlace.y, 0.0), 0.0);
    float open = 0.36 + 0.64 * exp(-dot(rise, vec2(4.0, 6.0)));
    reflectedLight.indirectDiffuse *= open;
    reflectedLight.indirectSpecular *= open;
    reflectedLight.directDiffuse *= mix(1.0, open, 0.7);
    reflectedLight.directSpecular *= open;
    // o lado que o sol não alcança: sem isto, as paredes sul e leste (erguidas quando a câmera gira) ficam cinza
    reflectedLight.directDiffuse += material.diffuseContribution * vec3(0.2, 0.18, 0.158) * saturate(dot(facing, vec3(-0.574, 0.503, -0.646)));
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

/** Mudança a mais na cor de um material (a roupa das pessoas, por exemplo), feita logo depois da textura. */
export interface Extra {
  key: string;
  pars: string;
  apply: string;
  uniforms: Record<string, { value: unknown }>;
}

/** Liga um material ao lugar dele. */
export function placeIn(m: MeshStandardMaterial, place: Place, extra?: Extra): void {
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, place, { placePatterns: { value: patterns() }, placeClose: closeUp }, extra?.uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n  varying vec3 vPlace;\n  #ifdef USE_COLOR_ALPHA\n    varying vec2 vPattern;\n  #endif').replace('#include <project_vertex>', VERTEX);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', PARS).replace('#include <metalnessmap_fragment>', FINISH).replace('#include <normal_fragment_maps>', RELIEF).replace('#include <aomap_fragment>', LIGHT);
    if (extra) shader.fragmentShader = shader.fragmentShader.replace('uniform vec3 placeGlow;', `uniform vec3 placeGlow;\n  ${extra.pars}`).replace('#include <map_fragment>', extra.apply);
  };
  // o texto do programa é o mesmo em todo lugar: um só serve a todos
  m.customProgramCacheKey = () => `place${extra?.key ?? ''}`;
}
