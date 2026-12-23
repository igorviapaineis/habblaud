// Uma área do prédio em 3D (sala, recepção, banheiros, copa, lounge ou corredor), montada do mesmo AreaLayout da vista em
// pixel art e nas mesmas coordenadas: 1 unidade = 1 tile do prédio, x para leste e z para o sul. Não decide nada: só desenha.
import { type BufferGeometry, CanvasTexture, Group, type Material, Mesh, MeshBasicMaterial, MeshStandardMaterial, NearestFilter, PlaneGeometry, SRGBColorSpace, type Texture } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { type drawBoard, drawScreen, furnitureSprites } from '../art';
import { FURNITURE, TILE, type RoomTheme, type ScreenMode, type WallStyle } from '../art/api';
import { mix } from '../art/core/color';
import { hash32, mulberry32 } from '../../../shared/hash';
import type { SeasonalTheme } from '../world/api';
import { ENTRANCE_ROW } from '../world/layout/corridor';
import type { AreaLayout, FloorPatch, TileRect, WallItemPlacement } from '../world/layout/types';
import { seasonalRugColor, seasonalWallStyle } from '../world/render/seasonal';
import { ARCADE_SCREEN, drawFurniture, furnitureCenter, furnitureYaw, SCREEN, STALL_HINGE, stallDoor, stallLight } from './furniture';
import { Foliage, leafy } from './foliage';
import { drawGarland, drawOverDoor, drawSeasonProp, seasonProp } from './season';
import { type Block, heightTexture } from './light';
import { BOARD_PX, DESK_PX, drawDesktop, drawKanban } from './screens';
import { paint, Palette, release, Shape } from './shape';
import { type Coat, coats, type Ground, groundOf, panel, patch, WALL_H } from './surface';
import { wallCut } from './view';

/** Altura do que sobra da parede abaixada. */
const STUB = 0.34;
/** Meia parede: a outra metade é da área vizinha. */
const THICK = 0.09;
const DOOR_H = 2.12;
const STALL_OPEN = 1.25;
const ELEVATOR = { half: 0.78, h: 2.06 } as const;

type Side = 'north' | 'south' | 'west' | 'east';
const NORMAL = { north: { x: 0, z: -1 }, south: { x: 0, z: 1 }, west: { x: -1, z: 0 }, east: { x: 1, z: 0 } } as const;

interface Wall {
  side: Side;
  upper: Group;
  /** Nada atrás dela que valha ver: pode ficar em pé quando não está na frente da sala. */
  open: boolean;
  cut: boolean;
  /** 1 = inteira, 0 = abaixada. */
  k: number;
}

/** Um desenho que muda com o tempo (monitor, TV, quadro, relógio), num canto do canvas da área. */
interface Live {
  kind: 'desk' | 'tv' | 'arcade' | 'board' | 'clock';
  id: string;
  seat?: string;
  seed: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** O que a área precisa saber do escritório a cada atualização das telas. */
export interface LiveState {
  screen(seat: string | undefined): ScreenMode;
  tv: { mode: ScreenMode; seed: number };
  arcade: { mode: ScreenMode; seed: number };
  board: Parameters<typeof drawBoard>[2];
}

export interface AreaInfo {
  name: string;
  theme?: RoomTheme;
  layout: AreaLayout;
  season: SeasonalTheme;
  /** Pisos a mais (px): a soleira e o recuo diante das portas, que no 2D são a parede desenhada deitada. */
  extra?: FloorPatch[];
}

const ATLAS = 512;

function drawDial(c: CanvasRenderingContext2D, x: number, y: number, r: number, date: Date): void {
  c.fillStyle = '#fffaf0';
  c.fillRect(x, y, r * 2, r * 2);
  c.strokeStyle = '#4a3527';
  c.lineCap = 'round';
  const hand = (turn: number, from: number, to: number, width: number) => {
    const a = turn * Math.PI * 2;
    c.lineWidth = width * r;
    c.beginPath();
    c.moveTo(x + r + Math.sin(a) * from * r, y + r - Math.cos(a) * from * r);
    c.lineTo(x + r + Math.sin(a) * to * r, y + r - Math.cos(a) * to * r);
    c.stroke();
  };
  for (let i = 0; i < 12; i++) hand(i / 12, 0.84, 0.94, i % 3 ? 0.05 : 0.11);
  hand((date.getHours() + date.getMinutes() / 60) / 12, -0.08, 0.48, 0.14);
  hand(date.getMinutes() / 60, -0.1, 0.74, 0.1);
}

let sky: CanvasTexture | null = null;
/** O que se vê pela janela, fora de foco como numa foto tirada de dentro: céu claro, copas de árvore e um pouco de sol. */
const landscape = (): CanvasTexture =>
  (sky ??= paint(320, 256, (c) => {
    // desenhado pequeno e ampliado: é o que desfoca
    const small = Object.assign(document.createElement('canvas'), { width: 40, height: 32 });
    const k = small.getContext('2d')!;
    const g = k.createLinearGradient(0, 0, 0, 32);
    g.addColorStop(0, '#a9d0ee');
    g.addColorStop(0.55, '#eef6fa');
    g.addColorStop(1, '#dfe9d8');
    k.fillStyle = g;
    k.fillRect(0, 0, 40, 32);
    const rnd = mulberry32(12);
    for (let i = 0; i < 170; i++) {
      const y = 15 + rnd() * 17;
      k.fillStyle = `${pickOf(rnd, ['#7da06a', '#5d8450', '#93b27a', '#4d7247', '#b4cc92'])}b0`;
      k.beginPath();
      k.arc(rnd() * 40, y, 1 + rnd() * 2.6, 0, 7);
      k.fill();
    }
    c.imageSmoothingQuality = 'high';
    c.drawImage(small, 0, 0, c.canvas.width, c.canvas.height);
  }));
const pickOf = <T,>(rnd: () => number, list: readonly T[]): T => list[Math.floor(rnd() * list.length)];

/** Cortina: um pano em pregas, mais abertas embaixo. */
function drape(w: number, h: number, folds: number): PlaneGeometry {
  const g = new PlaneGeometry(w, h, folds * 8, 4);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const low = 0.5 - p.getY(i) / h;
    p.setX(i, p.getX(i) * (0.94 + low * 0.1));
    p.setZ(i, Math.sin((p.getX(i) / w) * folds * Math.PI * 2) * (0.02 + low * 0.016));
  }
  g.computeVertexNormals();
  return g;
}

const posters = new Map<string, CanvasTexture>();
/** Quadros e cartazes: os mesmos da vista em pixel art. */
function sprite(kind: 'poster' | 'painting', variant: string | undefined, seed: number): CanvasTexture {
  const key = `${kind}:${variant}:${kind === 'painting' ? seed : 0}`;
  let t = posters.get(key);
  if (!t) {
    t = new CanvasTexture(furnitureSprites(kind, variant, 0, { seed }).base.canvas);
    t.colorSpace = SRGBColorSpace;
    t.magFilter = NearestFilter;
    posters.set(key, t);
  }
  return t;
}

export class AreaModel {
  readonly root = new Group();
  readonly palette = new Palette();
  /** O que se vê pelas janelas: segue a luz de fora, não a da sala. */
  readonly views = new Palette();
  private readonly stalls: { id: string; node: Group; free: Group; busy: Group }[] = [];
  /** Abajures (x, z), para o halo da noite. */
  readonly lamps: { x: number; z: number }[] = [];
  private readonly walls: Wall[] = [];
  private readonly live: Live[] = [];
  private readonly owned: (Material | Texture)[] = [];
  /** Folhas de porta que correm: elevador (0 e 1) e a entrada do corredor. */
  readonly leaves: { id: string; node: Group; x: number; z: number; dx: number; dz: number }[] = [];
  private readonly solid = new Shape();
  /** Revestimento do pé das quatro paredes, que nunca se mexe: vira uma malha por material. */
  /** Material das folhas (só há no Natal). */
  private leafy: MeshStandardMaterial | null = null;
  private readonly stubs = new Map<Ground, BufferGeometry[]>();
  private readonly coat = new Map<Ground, MeshStandardMaterial>();
  private readonly flat: { geo: BufferGeometry; into: Group }[] = [];
  private atlas: { ctx: CanvasRenderingContext2D; tex: CanvasTexture; x: number; y: number; row: number } | null = null;
  private drawnAt = -1e9;
  private readonly rect: TileRect;
  /** O que faz sombra de contato: móveis e o pé das paredes. */
  private readonly blocks: Block[] = [];

  constructor(private readonly info: AreaInfo) {
    this.rect = info.layout.rect;
    this.floor();
    this.furniture();
    for (const side of ['north', 'south', 'west', 'east'] as const) this.wall(side);
    this.clad(this.stubs, this.root);
    for (const item of info.layout.wallItems) this.wallItem(item);
    if (info.layout.kind === 'corridor' && !info.layout.id.startsWith('shell')) this.entrance();
    this.root.add(this.solid.build(this.palette));
    this.screens();
    this.contact();
  }

  // ------------------------------------------------------------------ piso

  private ground(kind: FloorPatch['kind']): Ground {
    const { theme } = this.info;
    if (kind === 'tile_white') return 'tile_floor';
    if (!theme || kind !== 'carpet') return kind;
    return theme.deskVariant === 'white' ? 'carpet' : theme.deskVariant === 'dark' ? 'wood_dark' : 'wood';
  }

  /** Fim do piso: com parede ao sul, a última linha da área fica do lado de fora. */
  private bottom(): number {
    const { layout } = this.info;
    return this.rect.y + this.rect.h - (layout.kind !== 'corridor' && layout.walls.some((w) => w.kind === 'south') ? 1 : 0);
  }

  private floor(): void {
    const { layout, theme, season, extra = [] } = this.info;
    const { rect } = this;
    const bottom = this.bottom();
    // as duas primeiras linhas de uma área com parede ao norte são a parede desenhada deitada: o piso começa depois
    const top = layout.kind === 'corridor' ? rect.y : rect.y + 2;
    const byKind = new Map<Ground, BufferGeometry[]>();
    const add = (f: FloorPatch, y0: number, y1: number) => {
      const kind = this.ground(f.kind);
      const z = Math.max(y0, f.y / TILE);
      const d = Math.min(y1, (f.y + f.h) / TILE) - z;
      if (d <= 0) return;
      const { span } = groundOf(kind);
      const g = patch(f.x / TILE, z, f.w / TILE, d, span, kind === 'carpet' ? (theme?.carpet ?? '#ffffff') : '#ffffff');
      byKind.set(kind, [...(byKind.get(kind) ?? []), g]);
    };
    for (const f of layout.floors) add(f, top, bottom);
    for (const f of extra) add(f, -Infinity, Infinity);
    for (const [kind, list] of byKind) {
      const s = groundOf(kind);
      const m = new Mesh(mergeGeometries(list)!, this.palette.add(new MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, roughness: s.roughness, vertexColors: true })));
      for (const g of list) g.dispose();
      m.receiveShadow = true;
      this.root.add(m);
    }
    layout.rugs.forEach((r, i) => {
      const [x, z, w, d] = [r.x / TILE, r.y / TILE, r.w / TILE, r.h / TILE];
      const band = (inset: number, color: string, y: number) => this.solid.slab(w - inset * 2, 0.004, d - inset * 2, color, x + w / 2, y, z + d / 2, 'pile');
      const y = 0.012 + i * 0.012;
      // lã tingida: a cor da vista em pixel art, sem o brilho dela
      const color = season === 'none' ? mix(r.color, '#8b8378', 0.5) : seasonalRugColor(season, r.color);
      const line = season === 'none' ? mix(color, '#f4ecdc', 0.5) : season === 'christmas' ? '#ddb66e' : '#e5a457';
      band(0, color, y);
      if (d < 1.4) return;
      band(0.16, line, y + 0.002);
      band(0.24, color, y + 0.004);
      band(0.33, line, y + 0.006);
      band(0.36, mix(color, '#fff6e6', 0.1), y + 0.008);
    });
  }

  /** Sombra de contato: o mapa de alturas do que está na área, lido pelos materiais dela e de quem anda por ela. */
  private contact(): void {
    const { x, y, w, h } = this.rect;
    const { layout } = this.info;
    // corredor, recepção e copa são abertos de um lado ou dos dois: ali a área vai até o fim
    const north = layout.walls.some((i) => i.kind === 'face') ? this.line('north') : y;
    const south = layout.walls.some((i) => i.kind === 'south') ? this.line('south') : y + h;
    // a parede entra só com a altura do que sobra dela abaixada, para o topo do toco não escurecer
    const wall = (x0: number, x1: number, z0: number, z1: number) => this.blocks.push({ x0, x1, z0, z1, top: STUB });
    const deep = 0.4;
    for (const item of layout.walls) {
      if (item.style.pattern === 'glass') continue;
      const [a, b] = [item.x / TILE, (item.x + item.w) / TILE];
      if (item.kind === 'cap') {
        const west = a === x;
        const at = this.line(west ? 'west' : 'east');
        wall(west ? at - deep : at, west ? at : at + deep, north, south);
        continue;
      }
      const side = item.kind === 'south' ? 'south' : 'north';
      const at = this.line(side);
      let from = a;
      for (const d of [...(item.doorways ?? [])].sort((p, q) => p.x - q.x)) {
        wall(from, d.x / TILE, side === 'south' ? at : at - deep, side === 'south' ? at + deep : at);
        from = (d.x + d.w) / TILE;
      }
      wall(from, b, side === 'south' ? at : at - deep, side === 'south' ? at + deep : at);
    }
    // uma volta de folga além das paredes, zerada: fora do mapa vale a borda
    const rect = [x - 1, north - 1, w + 2, south - north + 2] as const;
    const map = heightTexture(...rect, this.blocks, 0.9);
    this.owned.push(map);
    this.palette.heights(map, ...rect);
  }

  // ------------------------------------------------------------------ móveis

  private furniture(): void {
    const { layout, theme, season } = this.info;
    this.solid.blocks = this.blocks;
    for (const f of layout.furniture) {
      const p = furnitureCenter(f);
      const yaw = furnitureYaw(f, layout.rect);
      const seed = hash32(f.id);
      const leaves = new Foliage();
      this.solid.at(p.x, 0, p.z, yaw, () => {
        const prop = seasonProp(season, f, layout);
        if (prop) drawSeasonProp(this.solid, prop, leaves, mulberry32(seed));
        else drawFurniture(this.solid, f, theme?.accent ?? '#c9713f', seed);
      });
      const green = this.plant(leaves, this.root, p.x, p.z, yaw);
      if (green) green.castShadow = true;
      if (f.kind === 'toilet_stall') this.stall(f.id, p.x, p.z);
      if (f.kind === 'floor_lamp') this.lamps.push(p);
      if (f.kind === 'desk' || f.kind === 'desk_back') this.show('desk', f.id, DESK_PX.w, DESK_PX.h, this.root, p.x, p.z, yaw, SCREEN, seed, layout.spots.find((x) => x.deskId === f.id)?.id);
      if (f.kind === 'arcade') this.show('arcade', f.id, 32, 24, this.root, p.x, p.z, yaw, ARCADE_SCREEN, seed);
    }
    this.solid.blocks = null;
  }

  /** Põe folhas desenhadas em volta da origem no lugar delas. */
  private plant(leaves: Foliage, into: Group, x: number, z: number, yaw: number, y = 0): Mesh | null {
    if (leaves.empty) return null;
    const m = new Mesh(leaves.geometry(), (this.leafy ??= leafy(this.palette)));
    m.position.set(x, y, z);
    m.rotation.y = yaw;
    m.receiveShadow = true;
    into.add(m);
    return m;
  }

  // ------------------------------------------------------------------ telas

  /** Reserva um canto do canvas da área e põe um plano com ele em (x, z), girado; `at` é relativo ao móvel. */
  private show(kind: Live['kind'], id: string, w: number, h: number, into: Group, x: number, z: number, yaw: number, at: { x: number; y: number; z: number; w: number; h: number; rx?: number }, seed: number, seat?: string): void {
    if (!this.atlas) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = ATLAS;
      const tex = new CanvasTexture(canvas);
      tex.colorSpace = SRGBColorSpace;
      this.atlas = { ctx: canvas.getContext('2d')!, tex, x: 0, y: 0, row: 0 };
      this.owned.push(tex);
    }
    const a = this.atlas;
    if (a.x + w > ATLAS) Object.assign(a, { x: 0, y: a.y + a.row + 1, row: 0 });
    const live: Live = { kind, id, seat, seed, x: a.x, y: a.y, w, h };
    a.x += w + 1;
    a.row = Math.max(a.row, h);
    this.live.push(live);
    const g = new PlaneGeometry(at.w, at.h);
    const uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (live.x + uv.getX(i) * w) / ATLAS, 1 - (live.y + (1 - uv.getY(i)) * h) / ATLAS);
    if (at.rx) g.rotateX(at.rx);
    g.translate(at.x, at.y, at.z);
    g.rotateY(yaw);
    g.translate(x, 0, z);
    this.flat.push({ geo: g, into });
  }

  /** Junta as telas em uma malha por grupo (as das paredes descem com elas). */
  private screens(): void {
    if (!this.atlas) return;
    const mat = new MeshBasicMaterial({ map: this.atlas.tex, toneMapped: false });
    this.owned.push(mat);
    const groups = new Map<Group, BufferGeometry[]>();
    for (const { geo, into } of this.flat) groups.set(into, [...(groups.get(into) ?? []), geo]);
    for (const [into, list] of groups) into.add(new Mesh(mergeGeometries(list)!, mat));
    for (const { geo } of this.flat) geo.dispose();
    this.flat.length = 0;
  }

  // ------------------------------------------------------------------ paredes

  /** Trechos da parede de um lado, em tiles ao longo dela, com as passagens. */
  private spans(side: Side): { a: number; b: number; style: WallStyle; holes: { a: number; b: number; h: number; door: boolean }[] }[] {
    const { layout, season } = this.info;
    const { rect } = this;
    const out: { a: number; b: number; style: WallStyle; holes: { a: number; b: number; h: number; door: boolean }[] }[] = [];
    for (const w of layout.walls) {
      const own = w.kind === 'face' ? 'north' : w.kind === 'south' ? 'south' : w.x / TILE === rect.x ? 'west' : 'east';
      if (own !== side) continue;
      if (w.kind === 'cap') {
        out.push({ a: rect.y + 2, b: rect.y + rect.h - (layout.kind === 'room' || rect.y > 0 ? 1 : 0), style: seasonalWallStyle(season, w.style), holes: [] });
        continue;
      }
      // a meia coluna das pontas, no 2D, é o topo da parede lateral
      const a = w.x / TILE - rect.x <= 0.5 ? rect.x : w.x / TILE;
      const b = rect.x + rect.w - (w.x + w.w) / TILE <= 0.5 ? rect.x + rect.w : (w.x + w.w) / TILE;
      const holes = (w.doorways ?? []).map((d) => ({ a: d.x / TILE, b: (d.x + d.w) / TILE, h: DOOR_H, door: true }));
      if (side === 'north')
        for (const i of layout.wallItems) if (i.kind === 'elevator') holes.push({ a: i.cx / TILE - ELEVATOR.half, b: i.cx / TILE + ELEVATOR.half, h: ELEVATOR.h, door: false });
      out.push({ a, b, style: seasonalWallStyle(season, w.style), holes: holes.filter((h) => h.a >= a - 0.01 && h.b <= b + 0.01).sort((p, q) => p.a - q.a) });
    }
    return out;
  }

  /** Linha (z) ou coluna (x) da face interna. */
  private line(side: Side): number {
    const { rect } = this;
    if (side === 'north') return rect.y + 2;
    if (side === 'south') return rect.y + rect.h - 1;
    return side === 'west' ? rect.x + THICK : rect.x + rect.w - THICK;
  }

  private static readonly YAW = { north: 0, south: Math.PI, west: Math.PI / 2, east: -Math.PI / 2 } as const;

  /** Cada parede é montada de frente (interior para +Z, `u` para a direita) e girada para o lugar dela. */
  private wall(side: Side): void {
    const spans = this.spans(side);
    if (!spans.length) return;
    const line = this.line(side);
    const long = side === 'north' || side === 'south';
    const flip = side === 'south' || side === 'west' ? -1 : 1;
    const yaw = AreaModel.YAW[side];
    const [ox, oz] = long ? [0, line] : [line, 0];
    const upper = new Group();
    upper.position.y = STUB;
    this.root.add(upper);
    const high = new Shape();
    const tall = new Map<Ground, BufferGeometry[]>();
    const both = (y0: number, y1: number, fn: (s: Shape, from: number, to: number, base: number) => void) => {
      if (y0 < STUB) fn(this.solid, y0, Math.min(STUB, y1), 0);
      if (y1 > STUB) fn(high, Math.max(STUB, y0), y1, STUB);
    };
    const put = (s: Shape, fn: () => void) => s.at(ox, 0, oz, yaw, fn);
    const piece = (u0: number, u1: number, y0: number, y1: number, style: WallStyle) => {
      if (u1 - u0 < 0.01) return;
      const mid = (u0 + u1) / 2;
      if (style.pattern === 'glass') {
        both(y0, y1, (s, a, b, base) => put(s, () => s.slab(u1 - u0, b - a, 0.03, '#cfe9f4', mid, a - base, -THICK / 2, 'glass')));
        return;
      }
      both(y0, y1, (s, a, b, base) => put(s, () => s.slab(u1 - u0, b - a, THICK - 0.01, '#d9d3c8', mid, a - base, -THICK / 2 - 0.005)));
      let from = 0;
      for (const coat of coats(style)) {
        const [lo, hi] = [Math.max(y0, from), Math.min(y1, coat.to)];
        from = coat.to;
        if (hi - lo < 0.005) continue;
        both(lo, hi, (_, a, b, base) => {
          const g = panel(u0, u1, a, b, coat.kind, coat.color);
          g.translate(mid, (a + b) / 2 - base, 0);
          g.rotateY(yaw);
          g.translate(ox, 0, oz);
          const into = base ? tall : this.stubs;
          into.set(coat.kind, [...(into.get(coat.kind) ?? []), g]);
        });
        if (coat.trim) both(lo, hi, (s, a, b, base) => put(s, () => this.dado(s, coat, u0, u1, a, b, base)));
      }
    };
    for (const span of spans) {
      const u = (w: number) => w * flip;
      const [s0, s1] = [Math.min(u(span.a), u(span.b)), Math.max(u(span.a), u(span.b))];
      const { style } = span;
      const glass = style.pattern === 'glass';
      // o corte da parede é escuro, como em planta; o rodapé, branco
      const top = '#4a4642';
      const skirt = '#f1eee7';
      const holes = span.holes.map((h) => ({ ...h, a: Math.min(u(h.a), u(h.b)), b: Math.max(u(h.a), u(h.b)) })).sort((p, q) => p.a - q.a);
      let at = s0;
      const solids: [number, number][] = [];
      for (const h of holes) {
        solids.push([at, h.a]);
        at = h.b;
      }
      solids.push([at, s1]);
      for (const [a, b] of solids) {
        if (b - a < 0.02) continue;
        piece(a, b, 0, WALL_H, style);
        const mid = (a + b) / 2;
        put(this.solid, () => {
          if (glass) this.solid.box(b - a, 0.08, 0.1, '#aab2be', mid, 0, -THICK / 2, 'metal');
          else this.solid.box(b - a, 0.13, 0.03, skirt, mid, 0, 0.012, 'matte', undefined, 0.006).slab(b - a, 0.02, THICK - 0.008, top, mid, STUB - 0.012, -THICK / 2);
        });
        if (glass)
          for (let x = a; x <= b + 0.01; x += (b - a) / Math.max(1, Math.round((b - a) / 1.4)))
            both(0, WALL_H, (s, y0, y1, base) => put(s, () => s.slab(0.05, y1 - y0, 0.07, '#aab2be', Math.min(b - 0.025, Math.max(a + 0.025, x)), y0 - base, -THICK / 2, 'metal')));
      }
      for (const h of holes) {
        piece(h.a, h.b, h.h, WALL_H, style);
        const [jamb, kind] = h.door ? ['#f1eee7', 'matte' as const] : ['#c3c9d1', 'metal' as const];
        for (const x of [h.a + 0.045, h.b - 0.045]) both(0, h.h, (s, y0, y1, base) => put(s, () => s.box(0.09, y1 - y0, THICK + 0.1, jamb, x, y0 - base, -THICK / 2, kind)));
        put(high, () => high.box(h.b - h.a, 0.1, THICK + 0.1, jamb, (h.a + h.b) / 2, h.h - STUB - 0.05, -THICK / 2, kind));
        if (h.door) put(this.solid, () => this.solid.slab(h.b - h.a, 0.03, 0.26, '#a8703f', (h.a + h.b) / 2, -0.014, -THICK / 2, 'wood'));
      }
      put(high, () => high.box(s1 - s0, 0.08, 0.04, glass ? '#aab2be' : skirt, (s0 + s1) / 2, WALL_H - STUB - 0.08, 0.012, 'matte').slab(s1 - s0, 0.03, THICK + 0.01, top, (s0 + s1) / 2, WALL_H - STUB, -THICK / 2));
    }
    const { season } = this.info;
    if (season !== 'none' && side === 'north') {
      const leaves = new Foliage();
      for (const { a, b } of spans) put(high, () => drawGarland(high, season, a + 0.1, b - 0.1, WALL_H - STUB, leaves));
      this.plant(leaves, upper, ox, oz, yaw);
    }
    this.clad(tall, upper);
    // a parede não faz sombra: o sol "entra" como se ela estivesse sempre abaixada, em qualquer ângulo da câmera
    upper.add(high.build(this.palette, false));
    this.walls.push({ side, upper, open: true, cut: false, k: 1 });
  }

  /** Uma malha por material de parede. */
  private clad(cloth: ReadonlyMap<Ground, BufferGeometry[]>, into: Group): void {
    for (const [kind, list] of cloth) {
      const { map, normalMap, roughness } = groundOf(kind);
      let mat = this.coat.get(kind);
      if (!mat) this.coat.set(kind, (mat = this.palette.add(new MeshStandardMaterial({ map, normalMap, roughness, vertexColors: true }))));
      const m = new Mesh(mergeGeometries(list)!, mat);
      for (const g of list) g.dispose();
      m.receiveShadow = true;
      into.add(m);
    }
  }

  /** Meia parede trabalhada, entre as alturas `a` e `b`: ripas de madeira ou molduras, com o arremate no topo. */
  private dado(s: Shape, { trim, color, to }: Coat, u0: number, u1: number, a: number, b: number, base: number): void {
    const [w, mid] = [u1 - u0, (u0 + u1) / 2];
    if (trim === 'slats') {
      const n = Math.max(1, Math.round(w / 0.085));
      for (let i = 0; i < n; i++) s.slab(0.05, b - a, 0.022, '#a87f58', u0 + ((i + 0.5) / n) * w, a - base, 0.011, 'wood');
    } else {
      // uma moldura a cada tanto, com o miolo na cor da parede
      const n = Math.max(1, Math.round(w / 1.05));
      const [lo, hi] = [0.24, to - 0.12];
      for (let i = 0; i < n; i++) {
        const [x0, x1] = [u0 + (i / n) * w + 0.09, u0 + ((i + 1) / n) * w - 0.09];
        if (x1 - x0 < 0.2) continue;
        for (const x of [x0, x1]) if (Math.min(b, hi) > Math.max(a, lo)) s.slab(0.03, Math.min(b, hi) - Math.max(a, lo), 0.014, color, x, Math.max(a, lo) - base, 0.007);
        for (const y of [lo, hi]) if (y >= a && y < b) s.slab(x1 - x0 + 0.03, 0.03, 0.014, color, (x0 + x1) / 2, y - base - 0.015, 0.007);
      }
    }
    if (b >= to - 0.001) s.box(w, 0.045, 0.045, trim === 'slats' ? '#a87f58' : '#f1eee7', mid, to - base - 0.02, 0.02, trim === 'slats' ? 'wood' : 'matte', undefined, 0.008);
  }

  /** Item de parede, montado de frente para +Z com a base no chão e levado para a parede dele. */
  private wallItem(item: WallItemPlacement): void {
    const { name, theme, season } = this.info;
    const side = item.on === 'south' ? 'south' : 'north';
    const wall = this.walls.find((w) => w.side === side);
    if (!wall) return;
    const accent = theme?.accent ?? '#3d5a80';
    const x = item.cx / TILE;
    const z = this.line(side);
    const yaw = AreaModel.YAW[side];
    const seed = hash32(item.id);
    const s = new Shape();
    const flat = (map: CanvasTexture, w: number, h: number, y: number, dz: number, own = false) => {
      if (own) this.owned.push(map);
      const m = new Mesh(new PlaneGeometry(w, h), this.palette.add(new MeshStandardMaterial({ map, roughness: 0.5 })));
      m.position.set(x + Math.sin(yaw) * dz, y - STUB, z + Math.cos(yaw) * dz);
      m.rotation.y = yaw;
      m.receiveShadow = true;
      wall.upper.add(m);
      return m;
    };
    const frame = (w: number, h: number, y: number, color: string, t = 0.07) => {
      for (const sy of [-1, 1]) s.box(w + t * 2, t, 0.07, color, 0, y + (sy * (h + t)) / 2 - t / 2, 0.03, 'wood');
      for (const sx of [-1, 1]) s.box(t, h, 0.07, color, (sx * (w + t)) / 2, y - h / 2, 0.03, 'wood');
    };
    const live = (kind: Live['kind'], w: number, h: number, at: { y: number; z: number; w: number; h: number }) => this.show(kind, item.id, w, h, wall.upper, x, z, yaw, { x: 0, ...at, y: at.y - STUB }, seed);
    s.at(x, -STUB, z, yaw, () => {
      switch (item.kind) {
        case 'window': {
          const m = flat(landscape(), 1.5, 1.2, 1.6, 0.012);
          (m.material as Material).dispose();
          m.material = this.views.add(new MeshStandardMaterial({ map: landscape(), roughness: 0.15 }));
          if (season === 'christmas') for (let i = 0; i < 7; i++) s.ball(0.13, '#f4f8fa', -0.66 + i * 0.22, 0.95, 0.06, 'matte', { sy: 0.45 + ((seed >> i) & 1) * 0.25, sz: 0.5 }, 8);
          // caixilho branco fundo, peitoril e cortina de linho em pregas
          frame(1.5, 1.2, 1.6, '#f4f1ea', 0.06);
          s.box(0.04, 1.2, 0.045, '#f4f1ea', 0, 1, 0.025, 'matte', undefined, 0.008).box(1.5, 0.035, 0.045, '#f4f1ea', 0, 1.78, 0.025, 'matte', undefined, 0.008).box(1.78, 0.035, 0.17, '#f4f1ea', 0, 0.915, 0.08, 'matte', undefined, 0.01);
          s.cyl(0.011, 0.011, 2.2, '#33363d', 0, 1.28, 0.11, 'metal', { rz: Math.PI / 2 }, 10);
          for (const e of [-1, 1]) s.ball(0.024, '#33363d', e * 1.1, 2.38, 0.11, 'metal', undefined, 12).add(drape(0.42, 1.92, 5), mix(accent, '#ece5d8', 0.72), 'fabric', e * 0.86, 1.41, 0.11);
          break;
        }
        case 'whiteboard':
          live('board', BOARD_PX.w, BOARD_PX.h, { y: 1.55, z: 0.03, w: 2.5, h: 1.09 });
          frame(2.5, 1.09, 1.55, '#c3c9d1', 0.045);
          s.box(1.5, 0.03, 0.1, '#c3c9d1', 0, 0.93, 0.07, 'metal');
          break;
        case 'clock':
          live('clock', 48, 48, { y: 2.05, z: 0.06, w: 0.36, h: 0.36 });
          s.cyl(0.27, 0.27, 0.05, '#5a3b27', 0, 2.05 - 0.025, 0.03, 'wood', { rx: Math.PI / 2 }, 24);
          break;
        case 'sign':
          flat(
            paint(512, 112, (c) => {
              c.fillStyle = mix(accent, '#2b1c12', 0.35);
              c.fillRect(0, 0, 512, 112);
              c.strokeStyle = 'rgba(255,244,220,.75)';
              c.lineWidth = 4;
              c.strokeRect(9, 9, 494, 94);
              c.fillStyle = '#fff6e2';
              c.textAlign = 'center';
              c.textBaseline = 'middle';
              c.font = "600 56px 'Pixelify Sans', system-ui, sans-serif";
              c.fillText(name, 256, 60, 470);
            }),
            2.1,
            0.46,
            2.32,
            0.045,
            true,
          );
          s.box(2.2, 0.55, 0.05, '#33363d', 0, 2.045, 0.012, 'matte');
          break;
        case 'poster':
        case 'painting': {
          const map = sprite(item.kind, item.variant, seed);
          const src = map.image as HTMLCanvasElement;
          const h = item.kind === 'poster' ? 0.86 : 0.95;
          const w = (h * src.width) / src.height;
          flat(map, w, h, 1.62, 0.03);
          if (item.kind === 'poster') frame(w, h, 1.62, '#6b4a38', 0.04);
          break;
        }
        case 'light_switch':
          s.box(0.09, 0.14, 0.02, '#ffffff', 0, 1.15, 0.01, 'gloss').box(0.03, 0.055, 0.02, '#e4e7eb', 0, 1.19, 0.022, 'gloss');
          break;
        case 'tv':
          s.box(1.86, 1.08, 0.07, '#20242c', 0, 1.06, 0.05, 'gloss', undefined, 0.012).prop('credenza', 0, 0, 0.24, { sx: 0.8 }).box(0.9, 0.05, 0.1, '#20242c', 0, 0.56, 0.24, 'gloss');
          live('tv', 64, 36, { y: 1.6, z: 0.09, w: 1.72, h: 0.96 });
          break;
        case 'mirror':
          s.box(0.72, 1.02, 0.03, '#c3c9d1', 0, 1.02, 0.015, 'metal', undefined, 0.012).slab(0.64, 0.94, 0.006, '#c9e2ec', 0, 1.06, 0.032, 'gloss');
          s.slab(0.05, 0.7, 0.004, '#ffffff', -0.12, 1.2, 0.036, 'gloss', { rz: -0.5 }).box(0.5, 0.06, 0.08, '#fff2d6', 0, 2.1, 0.06, 'glow');
          break;
        case 'shelf_wall':
          for (const y of [1.45, 1.95]) {
            s.box(1.7, 0.05, 0.26, '#a8703f', 0, y, 0.13, 'wood');
            for (let i = 0; i < 7; i++) {
              const c = ['#ffffff', '#c9713f', '#6f9bb8', '#e5b34c', '#5d9467'][(i + (seed % 5)) % 5];
              if (y > 1.6 && i % 3 === 0) s.box(0.16, 0.2, 0.14, c, -0.7 + i * 0.23, y + 0.05, 0.13);
              else s.cyl(0.05, 0.042, 0.11, c, -0.7 + i * 0.23, y + 0.05, 0.13, 'gloss', undefined, 10);
            }
          }
          break;
        case 'elevator': {
          // cabine atrás da parede; as duas folhas correm para os lados
          const { half, h } = ELEVATOR;
          s.slab(half * 2, h, 0.04, '#b9a88f', 0, 0, -1.5, 'metal').slab(0.04, h, 1.4, '#cdbfa8', -half, 0, -0.8, 'metal').slab(0.04, h, 1.4, '#cdbfa8', half, 0, -0.8, 'metal');
          s.slab(half * 2, 0.02, 1.42, '#6f6a63', 0, 0.002, -0.79).slab(half * 1.2, 0.03, 0.3, '#fff0cf', 0, h - 0.05, -1.2, 'glow').box(half * 2 + 0.12, 0.08, 1.5, '#8d95a1', 0, h, -0.83, 'matte').box(half * 1.8, 0.04, 0.05, '#e3e7ec', 0, 0.95, -1.44, 'metal');
          s.box(0.13, 0.3, 0.03, '#3a3f4a', half + 0.26, 1.02, 0.02, 'gloss').ball(0.028, '#ffb84d', half + 0.26, 1.22, 0.04, 'glow', undefined, 8).ball(0.028, '#ffb84d', half + 0.26, 1.12, 0.04, 'glow', undefined, 8);
          if (season !== 'none') {
            const leaves = new Foliage();
            drawOverDoor(s, season, h + 0.3, leaves);
            this.plant(leaves, wall.upper, x, z, yaw, -STUB);
          }
          for (const e of [-1, 1]) {
            const leaf = new Shape();
            leaf.at(0, -STUB, 0, yaw, () => void leaf.slab(half - 0.05, h - 0.03, 0.03, '#d5dae1', 0, 0.02, 0, 'metal').slab(0.012, h - 0.03, 0.034, '#8d95a1', (-e * (half - 0.06)) / 2, 0.02, 0, 'metal'));
            const node = leaf.build(this.palette, false);
            const at = { x: x + (e * (half - 0.045)) / 2, z: z - 0.05 };
            node.position.set(at.x, 0, at.z);
            wall.upper.add(node);
            this.leaves.push({ id: item.id, node, ...at, dx: (e * (half - 0.05)) / 4, dz: 0 });
          }
          break;
        }
        default:
          break;
      }
    });
    wall.upper.add(s.build(this.palette, false));
  }

  private stall(id: string, x: number, z: number): void {
    const part = (draw: (s: Shape) => void) => {
      const s = new Shape();
      draw(s);
      return s.build(this.palette, false);
    };
    const [free, busy] = [part((s) => stallLight(s, false)), part((s) => stallLight(s, true))];
    const node = part(stallDoor);
    node.add(free, busy);
    node.position.set(x + STALL_HINGE.x, 0, z + STALL_HINGE.z);
    node.rotation.y = STALL_OPEN;
    this.root.add(node);
    this.stalls.push({ id, node, free, busy });
  }

  /** Porta de vidro da entrada, na ponta oeste do corredor: duas folhas que correm para os lados. */
  private entrance(): void {
    const [x, z] = [this.rect.x + 0.5, ENTRANCE_ROW + 0.5];
    for (const e of [-1, 1]) {
      const leaf = new Shape();
      leaf.slab(0.03, 1.02, 0.46, '#cfe9f4', 0, 0.06, 0, 'glass').slab(0.045, 0.05, 0.48, '#c3c9d1', 0, 1.06, 0, 'metal').slab(0.045, 0.06, 0.48, '#c3c9d1', 0, 0.01, 0, 'metal').slab(0.05, 0.3, 0.03, '#c3c9d1', 0, 0.45, -e * 0.17, 'metal');
      const node = leaf.build(this.palette, false);
      node.position.set(x, 0, z + e * 0.245);
      this.root.add(node);
      this.leaves.push({ id: 'entrance', node, x, z: z + e * 0.245, dx: 0, dz: e * 0.11 });
    }
  }

  // ------------------------------------------------------------------ quadro a quadro

  /** Paredes laterais só ficam em pé na ponta do prédio, sem outra sala do lado. */
  neighbours(west: boolean, east: boolean): void {
    for (const w of this.walls) {
      if (w.side === 'west') w.open = !west;
      else if (w.side === 'east') w.open = !east;
      // a parede sul das salas do norte taparia o corredor
      else if (w.side === 'south') w.open = this.rect.y > 0;
    }
  }

  /**
   * `camera`: direção do alvo para a câmera, igual para o prédio todo; `low`: câmera rente ao chão, quando a parede norte
   * das salas do sul taparia quem anda no corredor; `instant` pula a animação das paredes.
   */
  update(camera: { x: number; z: number }, low: boolean, dt: number, instant = false): void {
    for (const w of this.walls) {
      w.cut = !w.open || (low && w.side === 'north' && this.rect.y > 0) || wallCut(NORMAL[w.side], camera, w.cut);
      const goal = w.cut ? 0 : 1;
      w.k = instant ? goal : w.k + Math.sign(goal - w.k) * Math.min(Math.abs(goal - w.k), dt / 0.26);
      const e = w.k * w.k * (3 - 2 * w.k);
      w.upper.visible = e > 0.01;
      w.upper.scale.y = Math.max(0.01, e);
    }
  }

  /** Reservados do banheiro: porta aberta quando livre, fechada com gente dentro. */
  doors(busy: ReadonlySet<string>, dt: number): void {
    for (const s of this.stalls) {
      const shut = busy.has(s.id);
      s.free.visible = !shut;
      s.busy.visible = shut;
      const goal = shut ? 0 : STALL_OPEN;
      s.node.rotation.y += Math.sign(goal - s.node.rotation.y) * Math.min(Math.abs(goal - s.node.rotation.y), dt * 5);
    }
  }

  /** Telas, quadro e relógio: algumas vezes por segundo bastam. */
  draw(now: number, every: number, state: LiveState): void {
    if (!this.atlas || Math.abs(now - this.drawnAt) < every) return;
    this.drawnAt = now;
    const { ctx, tex } = this.atlas;
    for (const l of this.live) {
      if (l.kind === 'clock') drawDial(ctx, l.x, l.y, l.w / 2, new Date(now));
      else if (l.kind === 'board') drawKanban(ctx, l, state.board);
      else if (l.kind === 'desk') drawDesktop(ctx, l, state.screen(l.seat), now, l.seed);
      // a TV e o fliperama mostram o programa da vista em pixel art, que o filtro da textura amacia
      else if (!drawDesktop(ctx, l, state[l.kind].mode, now, state[l.kind].seed)) drawScreen(ctx, l, state[l.kind].mode, now, state[l.kind].seed);
    }
    tex.needsUpdate = true;
  }

  dispose(): void {
    release(this.root);
    this.root.removeFromParent();
    this.palette.dispose();
    this.views.dispose();
    for (const o of this.owned) o.dispose();
  }
}
