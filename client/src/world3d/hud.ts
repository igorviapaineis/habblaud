// Tudo o que flutua por cima da cena em 3D: nomes, balões, placas das salas, ícones das cabeças, faixas e partículas. É o
// mesmo desenho da vista em pixel art (world/render/overlay.ts e particles.ts), num canvas por cima do 3D: aqui os pontos
// já chegam projetados, e uma câmera parada faz 1 px de mundo valer `zoom` px de tela.
import * as art from '../art';
import { TILE, type IconName } from '../art/api';
import type { WorldOptions } from '../world/api';
import { Camera } from '../world/camera';
import { COL_W, ROOM_H } from '../world/constants';
import { fxFade, reducedMotion } from '../world/render/github-fx';
import { Overlay } from '../world/render/overlay';
import { Particles } from '../world/render/particles';
import type { HeadInfo, Renderer } from '../world/render/renderer';
import type { AreaVis } from '../world/render/scene';
import { countBadge } from '../world/render/shell-sprites';
import type { Character } from '../world/sim/character';
import type { RoomState } from '../world/sim/room-state';
import { cobwebScale, hourglassIcon, STORM_LIFT } from '../world/sim/shell';
import type { Sim } from '../world/sim/sim';

/** Coordenada de quem está atrás da câmera: longe da tela. */
export const OFF = -1e5;
/** De perto, ícones e partículas param de crescer. */
const MAX_ZOOM = 2.6;

export interface Pin {
  /** Topo da cabeça e pés na tela (px CSS), largura do corpo e distância da câmera. */
  x: number;
  y: number;
  feetX: number;
  feetY: number;
  w: number;
  depth: number;
}

export class Hud {
  readonly canvas = document.createElement('canvas');
  readonly particles = new Particles();
  private readonly ctx = this.canvas.getContext('2d')!;
  private readonly camera = new Camera();
  private readonly heads = new Map<string, HeadInfo>();
  private readonly areas = new Map<string, AreaVis>();
  private readonly rooms = new Map<string, RoomState>();
  private readonly overlay: Overlay;
  private dpr = 1;

  constructor(after: HTMLElement, private readonly sim: Sim) {
    this.canvas.setAttribute('aria-hidden', 'true');
    this.canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none';
    after.after(this.canvas);
    // a simulação é a de verdade, menos o lugar das salas, que é o da tela
    const facade = Object.create(sim, { rooms: { value: this.rooms } }) as Sim;
    const renderer = { heads: this.heads, areas: this.areas, signRect: () => null, signIsDark: () => false } as unknown as Renderer;
    this.overlay = new Overlay(this.ctx, facade, renderer, this.camera);
  }

  resetCaches(): void {
    this.overlay.resetCaches();
  }

  /** Começa o quadro: `pxPerTile` é a escala no alvo da câmera. */
  begin(w: number, h: number, dpr: number, pxPerTile: number): void {
    this.dpr = dpr;
    const [cw, ch] = [Math.floor(w * dpr), Math.floor(h * dpr)];
    if (this.canvas.width !== cw || this.canvas.height !== ch) {
      this.canvas.width = cw;
      this.canvas.height = ch;
    } else {
      this.ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.ctx.clearRect(0, 0, cw, ch);
    }
    this.camera.setView(w, h, dpr);
    this.camera.zoom = Math.min(MAX_ZOOM, Math.max(0.3, pxPerTile / TILE));
    this.camera.x = w / 2 / this.camera.zoom;
    this.camera.y = h / 2 / this.camera.zoom;
    this.areas.clear();
    this.rooms.clear();
    for (const h of this.heads.values()) h.visible = false;
  }

  /** Placa flutuante de uma área: (x, y) na tela é onde a placa se apoia. */
  area(id: string, room: RoomState | undefined, x: number, y: number): void {
    const k = this.camera.zoom * TILE;
    const rect = { x: x / k - COL_W / 2, y: y / k - 6 / TILE, w: COL_W, h: ROOM_H };
    this.areas.set(id, { id, room, layout: { rect } } as unknown as AreaVis);
    if (room && this.sim.roomFx.active.has(id)) this.rooms.set(id, Object.create(room, { layout: { value: { rect } } }) as RoomState);
  }

  person(ch: Character, p: Pin): void {
    const k = this.camera.zoom;
    let h = this.heads.get(ch.id);
    if (!h) this.heads.set(ch.id, (h = { x: 0, y: 0, feetY: 0, visible: false, bx: 0, by: 0, bw: 0, bh: 0, depth: 0 }));
    h.x = p.x / k;
    h.y = p.y / k;
    h.feetY = p.feetY / k;
    h.visible = p.x !== OFF;
    h.bw = p.w / k;
    h.bx = h.x - h.bw / 2;
    h.by = h.y;
    h.bh = h.feetY - h.y;
    h.depth = -p.depth;
  }

  /** Efeitos pedidos pela simulação (os mesmos do Renderer.drainEffects). */
  private effects(now: number): void {
    for (const e of this.sim.effects) {
      const a = this.heads.get(e.charId);
      if (!a?.visible || now - e.at > 1500) continue;
      if (e.kind === 'confetti') this.particles.confetti(a.x, a.y - 4);
      else if (e.kind === 'sparkle') this.particles.sparkle(a.x, a.y + 4);
      else if (e.kind === 'coins') {
        const to = this.heads.get(e.toId);
        if (to?.visible) this.particles.coins(a.x, a.y + 2, to.x, to.y + 2);
      }
    }
    this.sim.effects.length = 0;
  }

  /** Teia no ombro de quem espera um shell há muito tempo. */
  private web(ch: Character, h: HeadInfo, now: number): void {
    if (ch.mode !== 'shell' || !ch.shellSince || ch.leaving || !ch.seated || ch.atSpot !== ch.homeSpot) return;
    const scale = cobwebScale(now - ch.shellSince);
    if (!scale) return;
    const { canvas } = art.iconSprite('cobweb');
    const { ctx } = this;
    for (const side of ch.shellStage === 'nap' ? [-1, 1] : [ch.info.seed & 1 ? 1 : -1]) {
      ctx.save();
      ctx.translate(h.x + side * (h.bw / 2 + 3), h.by + 2);
      ctx.scale(-side * scale, scale);
      ctx.drawImage(canvas, -3, 0);
      ctx.restore();
    }
  }

  private icon(name: IconName, x: number, y: number, badge = 0): void {
    const s = art.iconSprite(name);
    const [ix, iy] = [x - s.ax, y - s.ay];
    this.ctx.drawImage(s.canvas, ix, iy);
    if (badge > 1) {
      const b = countBadge(badge);
      this.ctx.drawImage(b.canvas, ix + s.canvas.width - 1, iy + s.canvas.height - b.ay + 1);
    }
  }

  /** Ícone sobre a cabeça: a regra do Renderer.drawCharacter. */
  private headIcon(ch: Character, h: HeadInfo, now: number, dt: number): void {
    let name: IconName | null = ch.urgent ? 'alert' : ch.icon;
    const shell = ch.mode === 'shell' && ch.shellSince > 0 && !ch.leaving;
    const glass = shell && (!name || name === 'zzz');
    if (glass) name = hourglassIcon(now);
    if (name) {
      const bounce = name === 'alert' ? Math.abs(Math.sin(now / 180)) * 4 : name === 'zzz' ? Math.sin(now / 500) * 1.5 : glass ? 0 : Math.max(0, 1 - (now - ch.iconAt) / 250) * 4;
      const lift = name === 'storm' ? STORM_LIFT : 0;
      this.icon(name, h.x, h.y - 2 - lift - bounce, glass ? ch.shellCount : 0);
      if (name === 'storm' && Math.random() < dt * 24) this.particles.rain(h.x - 3 + Math.random() * 6, h.y - 3 - lift, lift + 1);
    }
    if (shell && ch.shellStage === 'nap' && ch.pose === 'sleep') this.icon('zzz', h.x + 10, h.y - 13 - Math.sin(now / 500) * 1.5);
    if (shell && ch.pose === 'wait' && ch.held === 'popcorn' && now >= ch.popcornAt) {
      ch.popcornAt = now + 450 + Math.random() * 1200;
      this.particles.popcorn(h.x, h.y + h.bh * 0.45);
    }
  }

  /** Balão "!" de quem viu a CI falhar, enquanto o alarme da sala toca. */
  private bang(now: number): void {
    const { ctx } = this;
    for (const fx of this.sim.roomFx.active.values()) {
      const h = fx.kind === 'alarm' && now < fx.end && fx.agentId ? this.heads.get(fx.agentId) : undefined;
      if (!h?.visible) continue;
      const [x, y] = [h.x + 9, h.y - 8 - (reducedMotion() ? 0 : Math.abs(Math.sin((now - fx.start) / 260)) * 2)];
      ctx.globalAlpha = fxFade(fx, now);
      ctx.fillStyle = '#4a0d10';
      ctx.fillRect(x - 5, y - 5, 10, 10);
      ctx.fillStyle = '#e5383b';
      ctx.fillRect(x - 4, y - 4, 8, 8);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - 0.75, y - 3, 1.5, 3.5);
      ctx.fillRect(x - 0.75, y + 1.5, 1.5, 1.5);
      ctx.globalAlpha = 1;
    }
  }

  draw(now: number, dt: number, options: WorldOptions, sel: { agent: string | null; hover: string | null }): void {
    const { ctx, camera, dpr } = this;
    for (const id of this.heads.keys()) if (!this.sim.person(id)) this.heads.delete(id);
    this.effects(now);
    const k = camera.zoom * dpr;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.imageSmoothingEnabled = false;
    for (const ch of this.sim.people()) {
      const h = this.heads.get(ch.id);
      if (!h?.visible) continue;
      ctx.globalAlpha = ch.alpha;
      this.web(ch, h, now);
      this.headIcon(ch, h, now, dt);
    }
    ctx.globalAlpha = 1;
    this.bang(now);
    this.particles.update(dt);
    this.particles.draw(ctx, 0, 0, camera.viewW / camera.zoom, camera.viewH / camera.zoom, now);
    this.overlay.draw(now, options, { ...sel, room: null }, dpr);
  }

  destroy(): void {
    this.canvas.remove();
  }
}
