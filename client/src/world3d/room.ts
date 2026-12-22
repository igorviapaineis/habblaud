// A sala em 3D: piso pintado (com a sombra de contato dos móveis), quatro paredes que abaixam, itens de parede e
// monitores. Lê o mesmo layout da vista antiga e não decide nada: só desenha.
import { Color, DoubleSide, Group, LinearFilter, Mesh, MeshBasicMaterial, MeshStandardMaterial, NearestFilter, PlaneGeometry, PointLight, SRGBColorSpace, CanvasTexture, TorusGeometry } from 'three';
import { drawBoard, drawScreen, furnitureSprites } from '../art';
import { FURNITURE, TILE, type RoomTheme, type ScreenMode, type WallStyle } from '../art/api';
import { mix } from '../art/core/color';
import { hash32, mulberry32 } from '../../../shared/hash';
import type { AreaLayout, WallItemPlacement } from '../world/layout/types';
import { drawFurniture, foliage, furnitureCenter, furnitureYaw, SCREEN } from './furniture';
import { paint, release, Shape } from './shape';
import { FLOOR, WALL_H, wallCut } from './view';

/** Altura do que sobra da parede abaixada. */
const STUB = 0.34;
const THICK = 0.16;
const DOOR = { x0: 7, x1: 9, h: 2.12 } as const;
const W = FLOOR.x1 - FLOOR.x0;
const D = FLOOR.z1 - FLOOR.z0;
/** Pixels por tile na textura do piso. */
const PX = 128;

interface Wall {
  normal: { x: number; z: number };
  upper: Group;
  cut: boolean;
  /** 1 = inteira, 0 = abaixada. */
  k: number;
}

interface Screen {
  seat?: string;
  seed: number;
  ctx: CanvasRenderingContext2D;
  tex: CanvasTexture;
}

export interface RoomInfo {
  name: string;
  theme: RoomTheme;
  layout: AreaLayout;
  seed: number;
}

/** Papel de parede de 2 tiles de largura por uma parede de altura. */
function wallpaper(style: WallStyle) {
  const trim = style.trim ?? '#b99f7a';
  return paint(256, 346, (c) => {
    const { width: w, height: h } = c.canvas;
    const y = (m: number) => h - (m / WALL_H) * h;
    c.fillStyle = style.base;
    c.fillRect(0, 0, w, h);
    if (style.pattern === 'stripes') {
      c.fillStyle = mix(style.base, trim, 0.24);
      for (let x = 0; x < w; x += 32) c.fillRect(x, 0, 16, h);
    } else if (style.pattern === 'brick') {
      for (let r = 0; r < 26; r++)
        for (let i = -1; i < 5; i++) {
          c.fillStyle = mix(style.base, '#b5583f', 0.42 + ((r * 7 + i * 5) % 5) * 0.05);
          c.fillRect(i * 64 + (r % 2 ? 32 : 0) + 1.5, r * 13.4 + 1.5, 61, 10.4);
        }
    } else if (style.pattern === 'wood_panel') {
      // lambri até a altura do encosto, com moldura
      c.fillStyle = mix(style.base, trim, 0.2);
      for (let x = 0; x < w; x += 64) c.fillRect(x + 28, 0, 8, y(1.05));
      c.fillStyle = mix('#b98252', trim, 0.3);
      c.fillRect(0, y(1.05), w, h);
      for (let x = 0; x < w; x += 32) {
        c.fillStyle = 'rgba(60,30,12,.3)';
        c.fillRect(x, y(1), 2, h);
        c.fillStyle = 'rgba(255,240,215,.22)';
        c.fillRect(x + 2, y(1), 1.5, h);
      }
      c.fillStyle = mix('#8a5a3c', trim, 0.25);
      c.fillRect(0, y(1.08), w, 9);
    } else {
      c.fillStyle = mix(style.base, trim, 0.16);
      for (let r = 0; r < 11; r++) for (let i = 0; i < 8; i++) c.fillRect(i * 32 + (r % 2 ? 16 : 0) + 14, r * 32 + 14, 4, 4);
    }
    // o canto do piso e o do teto recebem menos luz
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(70,45,30,.12)');
    g.addColorStop(0.16, 'rgba(70,45,30,0)');
    g.addColorStop(0.8, 'rgba(70,45,30,0)');
    g.addColorStop(1, 'rgba(70,45,30,.22)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }, true);
}

/** Céu com nuvens e morros, para a janela. */
function landscape(c: CanvasRenderingContext2D): void {
  const { width: w, height: h } = c.canvas;
  const sky = c.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#7cc0f0');
  sky.addColorStop(0.7, '#dff1fb');
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  c.fillStyle = 'rgba(255,255,255,.9)';
  for (const [x, y, r] of [[0.2, 0.28, 0.07], [0.28, 0.25, 0.1], [0.37, 0.29, 0.07], [0.7, 0.42, 0.05], [0.77, 0.4, 0.075]]) {
    c.beginPath();
    c.arc(x * w, y * h, r * w, 0, 7);
    c.fill();
  }
  for (const [y, color] of [[0.72, '#9ccf8a'], [0.84, '#6fb064']] as const) {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, h);
    for (let x = 0; x <= w; x += 4) c.lineTo(x, h * y + Math.sin((x / w) * 7 + y * 20) * h * 0.05);
    c.lineTo(w, h);
    c.fill();
  }
}

function drawDial(c: CanvasRenderingContext2D, date: Date): void {
  const r = c.canvas.width / 2;
  c.fillStyle = '#fffaf0';
  c.fillRect(0, 0, r * 2, r * 2);
  c.strokeStyle = '#4a3527';
  c.lineCap = 'round';
  const hand = (turn: number, from: number, to: number, width: number) => {
    const a = turn * Math.PI * 2;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(r + Math.sin(a) * from * r, r - Math.cos(a) * from * r);
    c.lineTo(r + Math.sin(a) * to * r, r - Math.cos(a) * to * r);
    c.stroke();
  };
  for (let i = 0; i < 12; i++) hand(i / 12, 0.84, 0.94, i % 3 ? 3 : 7);
  hand((date.getHours() + date.getMinutes() / 60) / 12, -0.08, 0.48, 9);
  hand(date.getMinutes() / 60, -0.1, 0.74, 6);
}

export class RoomModel {
  readonly root = new Group();
  private readonly walls: Wall[] = [];
  private readonly screens: Screen[] = [];
  private readonly lamps: PointLight[] = [];
  private readonly cloth: MeshStandardMaterial;
  private board: { ctx: CanvasRenderingContext2D; tex: CanvasTexture } | null = null;
  private clock: { ctx: CanvasRenderingContext2D; tex: CanvasTexture } | null = null;
  private drawnAt = -1e9;

  constructor(private readonly info: RoomInfo) {
    this.cloth = new MeshStandardMaterial({ map: wallpaper(info.theme.wall), roughness: 0.92 });
    this.floor();
    this.furniture();
    this.wall('north');
    this.wall('south');
    this.wall('west');
    this.wall('east');
    for (const item of info.layout.wallItems) this.wallItem(item);
    this.garden();
  }

  // ------------------------------------------------------------------ piso

  private floor(): void {
    const { layout, theme, seed } = this.info;
    const { rect } = layout;
    const rnd = mulberry32(seed);
    const map = paint(W * PX, D * PX, (c) => {
      c.scale(PX, PX);
      c.translate(-FLOOR.x0, -FLOOR.z0);
      if (theme.deskVariant === 'white') {
        c.fillStyle = theme.carpet;
        c.fillRect(0, 0, 16, 12);
        for (let i = 0; i < 60000; i++) {
          c.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,.13)' : 'rgba(40,40,60,.07)';
          c.fillRect(rnd() * 16, rnd() * 12, 0.014, 0.026);
        }
      } else {
        const wood = theme.deskVariant === 'dark' ? '#8f6446' : '#c4915f';
        for (let r = 0; r * 0.25 < 12; r++)
          for (let x = -rnd() * 2; x < 16; ) {
            const len = 1.3 + rnd() * 1.3;
            const y = r * 0.25;
            c.fillStyle = mix(wood, rnd() < 0.5 ? '#7a4a2a' : '#e8c08d', rnd() * 0.24);
            c.fillRect(x, y, len, 0.25);
            c.strokeStyle = 'rgba(80,45,20,.13)';
            c.lineWidth = 0.008;
            for (let g = 0; g < 4; g++) {
              const gy = y + 0.03 + rnd() * 0.19;
              c.beginPath();
              c.moveTo(x, gy);
              c.bezierCurveTo(x + len * 0.3, gy + 0.03, x + len * 0.7, gy - 0.03, x + len, gy);
              c.stroke();
            }
            c.strokeStyle = 'rgba(60,32,14,.42)';
            c.lineWidth = 0.012;
            c.strokeRect(x, y, len, 0.25);
            x += len;
          }
      }
      // sombra de contato: um retângulo fora do quadro que só projeta a sombra desfocada
      const soft = (x: number, z: number, w: number, d: number, blur: number, alpha: number) => {
        c.save();
        c.shadowColor = `rgba(45,24,12,${alpha})`;
        c.shadowBlur = blur * PX;
        c.shadowOffsetX = 100 * PX;
        c.fillStyle = '#000';
        c.fillRect(x - 100, z, w, d);
        c.restore();
      };
      for (const f of layout.furniture) {
        const p = furnitureCenter(f, rect);
        const fp = FURNITURE[f.kind].footprint;
        const [w, d] = [Math.max(0.5, fp.w * 0.92), Math.max(0.5, fp.h * 0.85)];
        soft(p.x - w / 2, p.z - d / 2, w, d, 0.32, 0.5);
      }
      for (const [x, z, w, d] of [[0, FLOOR.z0 - 1, 16, 1], [0, FLOOR.z1, 16, 1], [FLOOR.x0 - 1, 0, 1, 12], [FLOOR.x1, 0, 1, 12]]) soft(x, z, w, d, 0.55, 0.55);
    });
    const carpet = theme.deskVariant === 'white';
    const floor = new Mesh(new PlaneGeometry(W, D), new MeshStandardMaterial({ map, roughness: carpet ? 1 : 0.5 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set((FLOOR.x0 + FLOOR.x1) / 2, 0, (FLOOR.z0 + FLOOR.z1) / 2);
    floor.receiveShadow = true;
    this.root.add(floor);

    layout.rugs.forEach((r, i) => {
      const w = r.w / TILE;
      const h = r.h / TILE;
      const map = paint(Math.round(w * 72), Math.round(h * 72), (c) => {
        const cw = c.canvas.width;
        const ch = c.canvas.height;
        c.fillStyle = r.color;
        c.fillRect(0, 0, cw, ch);
        for (let y = 0; y < ch; y += 3) {
          c.fillStyle = y % 6 ? 'rgba(255,255,255,.06)' : 'rgba(0,0,0,.05)';
          c.fillRect(0, y, cw, 2);
        }
        c.strokeStyle = mix(r.color, '#fff6e6', 0.6);
        c.lineWidth = 7;
        c.strokeRect(15, 15, cw - 30, ch - 30);
        c.lineWidth = 2.5;
        c.strokeRect(27, 27, cw - 54, ch - 54);
        c.fillStyle = mix(r.color, '#fff6e6', 0.32);
        if (cw > 240 && ch > 160)
          for (let y = 58; y < ch - 40; y += 40)
            for (let x = 58 + ((y / 40) % 2 >= 1 ? 20 : 0); x < cw - 44; x += 40) {
              c.beginPath();
              c.moveTo(x, y - 9);
              c.lineTo(x + 9, y);
              c.lineTo(x, y + 9);
              c.lineTo(x - 9, y);
              c.fill();
            }
      });
      const rug = new Mesh(new PlaneGeometry(w, h), new MeshStandardMaterial({ map, roughness: 1 }));
      rug.rotation.x = -Math.PI / 2;
      rug.position.set((r.x + r.w / 2) / TILE - rect.x, 0.012 + i * 0.003, (r.y + r.h / 2) / TILE - rect.y);
      rug.receiveShadow = true;
      this.root.add(rug);
    });
  }

  // ------------------------------------------------------------------ móveis

  private furniture(): void {
    const { layout, theme } = this.info;
    const s = new Shape();
    for (const f of layout.furniture) {
      const p = furnitureCenter(f, layout.rect);
      const yaw = furnitureYaw(f, layout.rect);
      const seed = hash32(f.id);
      s.at(p.x, 0, p.z, yaw, () => drawFurniture(s, f, theme.accent, seed));
      if (f.kind === 'floor_lamp') {
        const lamp = new PointLight('#ffc27a', 5, 5.5, 1.8);
        lamp.position.set(p.x, 1.55, p.z);
        this.lamps.push(lamp);
        this.root.add(lamp);
      }
      if (f.kind === 'desk' || f.kind === 'desk_back') {
        const { ctx, tex } = this.canvas(32, 18);
        const screen = new Mesh(new PlaneGeometry(SCREEN.w, SCREEN.h), new MeshBasicMaterial({ map: tex, toneMapped: false }));
        const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
        screen.position.set(p.x + SCREEN.x * cos + SCREEN.z * sin, SCREEN.y, p.z + SCREEN.z * cos - SCREEN.x * sin);
        screen.rotation.y = yaw;
        this.root.add(screen);
        this.screens.push({ seat: layout.spots.find((x) => x.deskId === f.id)?.id, seed, ctx, tex });
      }
    }
    this.root.add(s.build());
  }

  /** Canvas pequeno que muda com o tempo (telas, quadro, relógio), nítido como pixel art. */
  private canvas(w: number, h: number): { ctx: CanvasRenderingContext2D; tex: CanvasTexture } {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const tex = new CanvasTexture(c);
    tex.colorSpace = SRGBColorSpace;
    tex.magFilter = NearestFilter;
    return { ctx: c.getContext('2d')!, tex };
  }

  // ------------------------------------------------------------------ paredes

  /** Cada parede é montada de frente (interior para +Z, x para a direita) e girada para o lugar dela. */
  private wall(side: 'north' | 'south' | 'east' | 'west'): void {
    const { layout, theme } = this.info;
    const long = side === 'north' || side === 'south';
    const len = long ? W : D;
    const yaw = { north: 0, south: Math.PI, west: Math.PI / 2, east: -Math.PI / 2 }[side];
    const g = new Group();
    g.position.set(side === 'west' ? FLOOR.x0 : side === 'east' ? FLOOR.x1 : (FLOOR.x0 + FLOOR.x1) / 2, 0, side === 'north' ? FLOOR.z0 : side === 'south' ? FLOOR.z1 : (FLOOR.z0 + FLOOR.z1) / 2);
    g.rotation.y = yaw;
    const upper = new Group();
    upper.position.y = STUB;
    g.add(upper);
    this.root.add(g);
    const sign = side === 'south' ? -1 : 1;
    const mid = (FLOOR.x0 + FLOOR.x1) / 2;
    const door = side === layout.side || (layout.side === undefined && side === 'south');
    // a porta das salas do lado norte fica na parede sul, e vice-versa
    const hasDoor = long && layout.door ? (layout.door.h === 1) === (side === 'south') : door;
    const a = (DOOR.x0 - mid) * sign;
    const b = (DOOR.x1 - mid) * sign;
    const [d0, d1] = [Math.min(a, b), Math.max(a, b)];
    const trim = theme.wall.trim ?? '#b99f7a';
    const out = '#e9dcc6';
    const top = mix(trim, '#5a4232', 0.45);
    const half = len / 2 + (long ? THICK : 0);
    const low = new Shape();
    const high = new Shape();
    /** Um trecho de parede entre x0 e x1, de y0 a y1. */
    const piece = (into: Group, s: Shape, x0: number, x1: number, y0: number, y1: number, base: number) => {
      s.slab(x1 - x0, y1 - y0, THICK - 0.02, out, (x0 + x1) / 2, y0 - base, -THICK / 2 - 0.01);
      const geo = new PlaneGeometry(x1 - x0, y1 - y0);
      const uv = geo.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (x0 + uv.getX(i) * (x1 - x0) + 20) / 2, (y0 + uv.getY(i) * (y1 - y0)) / WALL_H);
      const face = new Mesh(geo, this.cloth);
      face.position.set((x0 + x1) / 2, (y0 + y1) / 2 - base, 0);
      face.receiveShadow = true;
      into.add(face);
    };
    const spans = hasDoor ? [[-half, d0], [d1, half]] : [[-half, half]];
    for (const [x0, x1] of spans) {
      piece(g, low, x0, x1, 0, STUB, 0);
      piece(upper, high, x0, x1, STUB, WALL_H, STUB);
      low.box(x1 - x0, 0.13, 0.03, mix(trim, '#ffffff', 0.35), (x0 + x1) / 2, 0, 0.012, 'gloss');
      low.slab(x1 - x0, 0.02, THICK - 0.03, top, (x0 + x1) / 2, STUB - 0.012, -THICK / 2 - 0.012);
    }
    if (hasDoor) {
      piece(upper, high, d0, d1, DOOR.h, WALL_H, STUB);
      const wood = '#8a5a3c';
      for (const x of [d0 + 0.045, d1 - 0.045]) {
        low.box(0.09, STUB, THICK + 0.07, wood, x, 0, -THICK / 2, 'wood');
        high.box(0.09, DOOR.h - STUB, THICK + 0.07, wood, x, 0, -THICK / 2, 'wood');
      }
      high.box(d1 - d0, 0.1, THICK + 0.07, wood, (d0 + d1) / 2, DOOR.h - STUB - 0.05, -THICK / 2, 'wood');
      low.slab(d1 - d0, 0.03, THICK + 0.1, '#a8703f', (d0 + d1) / 2, -0.01, -THICK / 2, 'wood');
    }
    high.box(half * 2, 0.07, 0.05, mix(trim, '#ffffff', 0.35), 0, WALL_H - STUB - 0.07, 0.02, 'gloss');
    high.slab(half * 2, 0.03, THICK + 0.02, top, 0, WALL_H - STUB, -THICK / 2);
    // a parede não faz sombra: o sol "entra" como se ela estivesse sempre abaixada, em qualquer ângulo da câmera
    for (const [into, s] of [[g, low], [upper, high]] as const) {
      const m = s.build();
      m.traverse((o) => (o.castShadow = false));
      into.add(m);
    }
    this.walls.push({ normal: { x: side === 'east' ? 1 : side === 'west' ? -1 : 0, z: side === 'south' ? 1 : side === 'north' ? -1 : 0 }, upper, cut: false, k: 1 });
  }

  private wallItem(item: WallItemPlacement): void {
    const { layout, theme, name } = this.info;
    const wall = this.walls[item.on === 'south' ? 1 : 0];
    const mid = (FLOOR.x0 + FLOOR.x1) / 2;
    const x = (item.cx / TILE - layout.rect.x - mid) * (item.on === 'south' ? -1 : 1);
    const s = new Shape();
    const g = new Group();
    g.position.set(x, -STUB, 0);
    const flat = (map: CanvasTexture, w: number, h: number, y: number, z: number, basic = false) => {
      const m = new Mesh(new PlaneGeometry(w, h), basic ? new MeshBasicMaterial({ map }) : new MeshStandardMaterial({ map, roughness: 0.5 }));
      m.position.set(0, y, z);
      m.receiveShadow = !basic;
      g.add(m);
    };
    const frame = (w: number, h: number, y: number, color: string, t = 0.07) => {
      for (const sy of [-1, 1]) s.box(w + t * 2, t, 0.07, color, 0, y + (sy * (h + t)) / 2 - t / 2, 0.03, 'wood');
      for (const sx of [-1, 1]) s.box(t, h, 0.07, color, (sx * (w + t)) / 2, y - h / 2, 0.03, 'wood');
    };
    switch (item.kind) {
      case 'window':
        flat(paint(256, 224, landscape), 1.5, 1.2, 1.6, 0.012, true);
        frame(1.5, 1.2, 1.6, '#f7f2e8');
        s.box(0.045, 1.2, 0.05, '#f7f2e8', 0, 1, 0.03, 'wood').box(1.5, 0.045, 0.05, '#f7f2e8', 0, 1.62, 0.03, 'wood').box(1.85, 0.05, 0.2, '#f7f2e8', 0, 0.9, 0.08, 'wood');
        // cortinas
        s.cyl(0.018, 0.018, 2.15, '#b98a4a', 0, 1.28, 0.13, 'metal', { rz: Math.PI / 2 }, 8);
        for (const side of [-1, 1]) for (let i = 0; i < 5; i++) s.cyl(0.05, 0.062, 1.5, mix(theme.accent, '#fff3dd', i % 2 ? 0.42 : 0.52), side * (0.98 - i * 0.075), 0.84, 0.12, 'fabric', undefined, 10);
        break;
      case 'whiteboard': {
        this.board = this.canvas(80, 35);
        flat(this.board.tex, 2.5, 1.09, 1.55, 0.03);
        frame(2.5, 1.09, 1.55, '#c3c9d1', 0.045);
        s.box(1.5, 0.03, 0.1, '#c3c9d1', 0, 0.93, 0.07, 'metal');
        break;
      }
      case 'clock':
        this.clock = this.canvas(128, 128);
        this.clock.tex.magFilter = LinearFilter;
        s.cyl(0.27, 0.27, 0.05, '#5a3b27', 0, 2.05 - 0.025, 0.03, 'wood', { rx: Math.PI / 2 }, 30);
        flat(this.clock.tex, 0.36, 0.36, 2.05, 0.06);
        break;
      case 'sign':
        flat(
          paint(512, 112, (c) => {
            c.fillStyle = mix(theme.accent, '#2b1c12', 0.35);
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
        );
        s.box(2.2, 0.55, 0.05, '#6b4a38', 0, 2.045, 0.012, 'wood');
        break;
      case 'poster': {
        // o mesmo cartaz da vista em pixel art, emoldurado
        const src = furnitureSprites('poster', item.variant).base.canvas;
        const map = new CanvasTexture(src);
        map.colorSpace = SRGBColorSpace;
        map.magFilter = NearestFilter;
        const h = 0.86;
        flat(map, (h * src.width) / src.height, h, 1.62, 0.03);
        frame((h * src.width) / src.height, h, 1.62, '#6b4a38', 0.04);
        break;
      }
      case 'light_switch':
        s.box(0.09, 0.14, 0.02, '#ffffff', 0, 1.15, 0.01, 'gloss').box(0.03, 0.055, 0.02, '#e4e7eb', 0, 1.19, 0.022, 'gloss');
        break;
      default:
        return;
    }
    g.add(s.build());
    wall.upper.add(g);
  }

  // ------------------------------------------------------------------ jardim

  /** Canteiros baixos em volta da casa e o caminho até a porta. */
  private garden(): void {
    const rnd = mulberry32(this.info.seed ^ 0x9a2d);
    const s = new Shape();
    const south = this.info.layout.door?.h === 1;
    for (let i = 0; i < 5; i++) s.box(1.7, 0.05, 0.62, i % 2 ? '#d8cbb6' : '#cdbfa8', 8 + (rnd() - 0.5) * 0.12, -0.05, south ? FLOOR.z1 + 0.62 + i * 0.78 : FLOOR.z0 - 0.62 - i * 0.78, 'matte', { ry: (rnd() - 0.5) * 0.06 });
    const bush = (x: number, z: number) => {
      const r = 0.24 + rnd() * 0.1;
      foliage(s, rnd, x, r * 0.75, z, r, 34, 0.13);
      if (rnd() < 0.6) for (let i = 0; i < 6; i++) s.ball(0.035, ['#f2c14e', '#e47aa8', '#ffffff'][i % 3], x + (rnd() - 0.5) * r * 1.6, r * (1.2 + rnd() * 0.4), z + (rnd() - 0.5) * r * 1.6, 'matte', undefined, 7);
    };
    for (let x = 1.2; x < 15.5; x += 0.95) {
      if (Math.abs(x - 8) > 1.6 || !south) bush(x, FLOOR.z1 + 0.62);
      if (Math.abs(x - 8) > 1.6 || south) bush(x, FLOOR.z0 - 0.66);
    }
    for (let z = 2.6; z < 11; z += 0.95) {
      bush(FLOOR.x0 - 0.66, z);
      bush(FLOOR.x1 + 0.66, z);
    }
    this.root.add(s.build());
  }

  // ------------------------------------------------------------------ quadro a quadro

  /** `camera` em relação ao centro da sala; `instant` pula a animação das paredes. */
  update(camera: { x: number; z: number }, dt: number, instant = false): void {
    for (const w of this.walls) {
      w.cut = wallCut(w.normal, camera, w.cut);
      const goal = w.cut ? 0 : 1;
      w.k = instant ? goal : w.k + Math.sign(goal - w.k) * Math.min(Math.abs(goal - w.k), dt / 0.26);
      const e = w.k * w.k * (3 - 2 * w.k);
      w.upper.visible = e > 0.01;
      w.upper.scale.y = Math.max(0.01, e);
    }
  }

  /** Telas, quadro e relógio: algumas vezes por segundo bastam. */
  live(now: number, light: number, modeOf: (seat: string | undefined) => ScreenMode, board: Parameters<typeof drawBoard>[2]): void {
    if (now - this.drawnAt < 160) return;
    this.drawnAt = now;
    for (const s of this.screens) {
      drawScreen(s.ctx, { x: 0, y: 0, w: 32, h: 18 }, modeOf(s.seat), now, s.seed);
      s.tex.needsUpdate = true;
    }
    if (this.board) {
      this.board.ctx.fillStyle = '#fbfcfd';
      this.board.ctx.fillRect(0, 0, 80, 35);
      drawBoard(this.board.ctx, { x: 2, y: 2, w: 76, h: 31 }, board, now);
      this.board.tex.needsUpdate = true;
    }
    if (this.clock) {
      drawDial(this.clock.ctx, new Date(now));
      this.clock.tex.needsUpdate = true;
    }
    for (const l of this.lamps) l.intensity = 5 * light;
  }

  dispose(): void {
    release(this.root);
    this.root.removeFromParent();
  }
}

/** Gramado em volta da sala, que some na cor do fundo. */
export function lawn(): Mesh {
  const rnd = mulberry32(5);
  const map = paint(512, 512, (c) => {
    c.fillStyle = '#86b567';
    c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) {
      c.strokeStyle = ['rgba(95,145,70,.35)', 'rgba(165,205,125,.32)', 'rgba(70,120,60,.25)'][i % 3];
      c.lineWidth = 1.2;
      const x = rnd() * 512;
      const y = rnd() * 512;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + (rnd() - 0.5) * 4, y - 3 - rnd() * 6);
      c.stroke();
    }
  }, true);
  map.repeat.set(30, 30);
  const m = new Mesh(new PlaneGeometry(160, 160), new MeshStandardMaterial({ map, roughness: 1 }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = -0.06;
  m.receiveShadow = true;
  return m;
}

/** Anel no chão de quem está selecionado, sob o cursor ou esperando por você. */
export function ring(): Mesh<TorusGeometry, MeshBasicMaterial> {
  const m = new Mesh(new TorusGeometry(0.42, 0.028, 8, 40), new MeshBasicMaterial({ color: new Color('#7fe3ff'), transparent: true, side: DoubleSide }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.045;
  return m;
}
