// Arquivos da vista em 3D (specs/015-3d-realista): pessoas e movimentos do Microsoft Rocketbox (MIT) e móveis e superfícies do
// Poly Haven (CC0), já reduzidos por scripts/assets3d. Tudo sai do próprio Habblaud; nada é buscado em outro servidor.
import { type AnimationClip, BufferAttribute, BufferGeometry, type Mesh, type MeshStandardMaterial, type Object3D, RepeatWrapping, SRGBColorSpace, type Texture, TextureLoader } from 'three';
import { type GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const BASE = '/assets/3d/';
/** Superfícies que ladrilham, com o relevo em `<nome>_n`. */
export const TILES = ['wood', 'wood_dark', 'brick', 'plaster', 'carpet', 'marble', 'terrazzo', 'grass', 'sidewalk', 'street'] as const;
export type Tile = (typeof TILES)[number];

export interface Kit {
  clips: Map<string, AnimationClip>;
  /** Velocidade (m/s) com que cada passo foi gravado: o pé não escorrega. */
  pace: Map<string, number>;
  props: Map<string, BufferGeometry>;
  propMaterial: MeshStandardMaterial;
  tiles: Map<Tile, { map: Texture; normalMap: Texture }>;
  /** Camadas de padrão empilhadas (pattern.ts). */
  patterns: HTMLImageElement;
  /** Folhas, ramos e flores recortados (foliage.ts). */
  foliage: Texture;
}

export interface Body {
  scene: Object3D;
  /** Quantas pessoas na tela usam este corpo. */
  users: number;
  /** Cor média da roupa de cima, em RGB de 0 a 255. */
  top: [number, number, number];
  /** Caixa da cabeça com o cabelo, em metros, com a pessoa parada. */
  skull: [number, number, number, number, number, number];
}

const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const images = new TextureLoader();
let kit: Kit | null = null;

const tile = async (name: Tile): Promise<{ map: Texture; normalMap: Texture }> => {
  const [map, normalMap] = await Promise.all([images.loadAsync(`${BASE}tiles/${name}.webp`), images.loadAsync(`${BASE}tiles/${name}_n.webp`)]);
  map.colorSpace = SRGBColorSpace;
  for (const t of [map, normalMap]) {
    t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = 8;
  }
  return { map, normalMap };
};

/** Baixa o que todo o prédio usa. Sem isto a vista em 3D não abre. */
export async function loadKit(): Promise<void> {
  if (kit) return;
  const [motion, props, tiles, patterns, foliage] = await Promise.all([gltf.loadAsync(`${BASE}motion.glb`), gltf.loadAsync(`${BASE}props.glb`), Promise.all(TILES.map(tile)), images.loadAsync(`${BASE}tiles/patterns.webp`), images.loadAsync(`${BASE}tiles/foliage.webp`)]);
  foliage.colorSpace = SRGBColorSpace;
  foliage.anisotropy = 4;
  const meshes = props.scene.children as Mesh[];
  for (const m of meshes) {
    // a compressão guarda a posição em inteiros, com a escala no nó
    m.updateMatrix();
    m.geometry = plain(m.geometry).applyMatrix4(m.matrix);
  }
  kit = {
    clips: new Map(motion.animations.map((a) => [a.name, a])),
    pace: new Map(Object.entries(motion.scene.userData as Record<string, { speed?: number }>).flatMap(([k, v]) => (v.speed ? [[k, v.speed] as const] : []))),
    props: new Map(meshes.map((m) => [m.name, m.geometry])),
    propMaterial: meshes[0].material as MeshStandardMaterial,
    tiles: new Map(TILES.map((name, i) => [name, tiles[i]])),
    patterns: patterns.image as HTMLImageElement,
    foliage,
  };
  (kit.propMaterial.map as Texture).anisotropy = 8;
}

/** Os atributos em números comuns, para juntar com as peças desenhadas em código. */
function plain(g: BufferGeometry): BufferGeometry {
  for (const [name, a] of Object.entries(g.attributes)) {
    const out = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
    g.setAttribute(name, new BufferAttribute(out, a.itemSize));
  }
  return g;
}

export function kitOf(): Kit {
  if (!kit) throw new Error('os arquivos do 3D ainda não chegaram');
  return kit;
}

/** A pessoa de perto e, depois dela, a versão leve: `levels` (shape.ts) desenha uma ou outra. */
function joined(near: BufferGeometry, far: BufferGeometry): BufferGeometry {
  const g = new BufferGeometry();
  const first = near.getAttribute('position').count;
  for (const [name, a] of Object.entries(near.attributes)) {
    const [b, size] = [far.getAttribute(name), a.itemSize];
    const out = new (name === 'skinIndex' ? Uint8Array : Float32Array)((a.count + b.count) * size);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < size; k++) out[i * size + k] = a.getComponent(i, k);
    for (let i = 0; i < b.count; i++) for (let k = 0; k < size; k++) out[(a.count + i) * size + k] = b.getComponent(i, k);
    g.setAttribute(name, new BufferAttribute(out, size));
  }
  const [x, y] = [near.index!, far.index!];
  g.setIndex([...x.array, ...Array.from(y.array, (i) => i + first)]);
  g.userData = { fine: x.count, coarse: y.count };
  near.dispose();
  far.dispose();
  return g;
}

const bodies = new Map<string, Body | 'loading' | 'failed'>();
const arrived = (name: string): Body | null => {
  const b = bodies.get(name);
  return b && typeof b === 'object' ? b : null;
};
/** Corpos cujo arquivo não veio na última tentativa, mesmo que outra já esteja em curso. */
const missing = new Set<string>();

/** A pessoa `name`, ou null enquanto o arquivo dela não chega (o primeiro pedido começa a baixar). */
export function bodyOf(name: string): Body | null {
  if (bodies.has(name)) return arrived(name);
  bodies.set(name, 'loading');
  gltf
    .loadAsync(`${BASE}people/${name}.glb`)
    .then((g: GLTF) => {
      // as medidas vêm na malha
      let extras = {} as Pick<Body, 'top' | 'skull'>;
      const part = new Map<string, Mesh>();
      g.scene.traverse((o) => {
        if (o.userData.skull) extras = o.userData as typeof extras;
        if ((o as Mesh).isMesh) part.set(((o as Mesh).material as MeshStandardMaterial).name, o as Mesh);
      });
      const [near, far] = [part.get('corpo')!, part.get('longe')!];
      near.geometry = joined(near.geometry, far.geometry);
      far.removeFromParent();
      bodies.set(name, { scene: g.scene, users: 0, top: extras.top, skull: extras.skull });
      missing.delete(name);
    })
    .catch((err) => {
      console.error('[world3d]', err);
      missing.add(name);
      bodies.set(name, 'failed');
      // tenta de novo mais tarde, sem martelar o servidor
      setTimeout(() => bodies.delete(name), 15000);
    });
  return null;
}

/** O arquivo de `name` falhou: um dos `others`, para o agente não sumir do prédio. Se nenhum chegou, pede um de cada vez. */
export function standIn(name: string, others: readonly string[]): string | undefined {
  if (!missing.has(name)) return undefined;
  const here = others.find(arrived);
  if (here || others.some((n) => bodies.get(n) === 'loading')) return here;
  const free = others.filter((n) => !bodies.has(n));
  // quem ainda não falhou primeiro: com rede lenta, recomeçar do início nunca chegaria ao fim da lista
  const next = free.find((n) => !missing.has(n)) ?? free[0];
  if (next) bodyOf(next);
  return undefined;
}

/** Alguém deixou de usar o corpo: sem ninguém, a malha e as texturas saem da placa de vídeo (e voltam sozinhas se preciso). */
export function leaveBody(b: Body): void {
  if (--b.users) return;
  b.scene.traverse((o) => {
    if (!(o as Mesh).isMesh) return;
    const { geometry, material } = o as Mesh<BufferGeometry, MeshStandardMaterial>;
    geometry.dispose();
    material.map?.dispose();
    material.normalMap?.dispose();
  });
}
