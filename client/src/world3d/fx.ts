// Luzes e efeitos por cima da cena em 3D: halos e poças de luz da noite, festa e alarme das salas e a bolinha do
// pingue-pongue. Nada disto é lâmpada de verdade: são manchas somadas à imagem, numa chamada de desenho só.
import {
  AdditiveBlending,
  Color,
  DoubleSide,
  Euler,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three';
import { TILE } from '../art/api';
import { hash32 } from '../../../shared/hash';
import type { TileRect } from '../world/layout/types';
import { beaconFacing, fxFade, reducedMotion } from '../world/render/github-fx';
import type { RoomFx } from '../world/sim/github';
import type { Sim } from '../world/sim/sim';
import { paint } from './shape';

const MAX = 640;
const FLAT = new Quaternion().setFromEuler(new Euler(-Math.PI / 2, 0, 0));

/** Manchas de luz do quadro: refeitas a cada um, então ninguém precisa guardar ou apagar a sua. */
export class Glow {
  readonly mesh: InstancedMesh;
  private readonly face = new Quaternion();
  private readonly eye = new Vector3();
  private readonly at = new Vector3();
  private readonly size = new Vector3();
  private readonly mat = new Matrix4();
  private readonly color = new Color();

  constructor() {
    const map = paint(64, 64, (c) => {
      const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.25, '#8a8a8a');
      g.addColorStop(0.6, '#262626');
      g.addColorStop(1, '#000000');
      c.fillStyle = g;
      c.fillRect(0, 0, 64, 64);
    });
    this.mesh = new InstancedMesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map, blending: AdditiveBlending, transparent: true, depthWrite: false, fog: false, toneMapped: false }), MAX);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    // cria o atributo de cor antes do primeiro quadro, para o material já nascer com ele
    this.mesh.setColorAt(0, this.color);
    this.mesh.count = 0;
  }

  begin(face: Quaternion, eye: Vector3): void {
    this.face.copy(face);
    this.eye.copy(eye);
    this.mesh.count = 0;
  }

  private put(turn: Quaternion, w: number, h: number, color: string, k: number): void {
    const i = this.mesh.count;
    if (i >= MAX || k <= 0.01) return;
    this.mesh.setMatrixAt(i, this.mat.compose(this.at, turn, this.size.set(w, h, 1)));
    this.mesh.setColorAt(i, this.color.set(color).multiplyScalar(k));
    this.mesh.count = i + 1;
  }

  /** Mancha no chão. */
  pool(x: number, z: number, w: number, d: number, color: string, k: number): void {
    this.at.set(x, 0.07, z);
    this.put(FLAT, w, d, color, k);
  }

  /** Halo de uma lâmpada, sempre de frente para a câmera e um pouco à frente do vidro. */
  bulb(x: number, y: number, z: number, size: number, color: string, k: number): void {
    this.at.set(x, y, z);
    this.at.addScaledVector(this.size.copy(this.eye).sub(this.at).normalize(), 0.3);
    this.put(this.face, size, size, color, k);
  }

  end(): void {
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    const m = this.mesh.material as MeshBasicMaterial;
    m.map?.dispose();
    m.dispose();
    this.mesh.dispose();
  }
}

const PIECES = 170;
const PAPER = ['#e05a5a', '#f2c14e', '#4cae6a', '#3f7fd8', '#e47aa8', '#8d66cf', '#ffffff'];
/** Volta do giroflex (ms), a mesma da vista em pixel art. */
const SPIN_MS = 900;

/** Festa (confete) e alarme (piso vermelho e giroflex) de uma sala. */
class RoomScene {
  readonly root = new Group();
  private readonly paper: InstancedMesh | null = null;
  private readonly red: MeshBasicMaterial | null = null;

  constructor(readonly fx: RoomFx, readonly rect: TileRect) {
    const { x, y, w, h } = rect;
    if (fx.kind === 'party') {
      this.paper = new InstancedMesh(new PlaneGeometry(0.1, 0.07), new MeshBasicMaterial({ side: DoubleSide }), PIECES);
      const c = new Color();
      for (let i = 0; i < PIECES; i++) this.paper.setColorAt(i, c.set(PAPER[i % PAPER.length]));
      this.paper.count = 0;
      this.paper.frustumCulled = false;
      this.root.add(this.paper);
      return;
    }
    this.red = new MeshBasicMaterial({ color: '#ff2a36', transparent: true, depthWrite: false });
    const floor = new Mesh(new PlaneGeometry(w - 0.4, h - 3), this.red);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(x + w / 2, 0.06, y + 2 + (h - 3) / 2);
    this.root.add(floor);
    for (const bx of this.spots()) {
      const dome = new Mesh(new SphereGeometry(0.15, 14, 10), new MeshBasicMaterial({ color: '#ff3b3b' }));
      dome.position.set(bx, 2.35, y + 2.15);
      this.root.add(dome);
    }
  }

  private spots(): number[] {
    return [this.rect.x + 0.45, this.rect.x + this.rect.w - 0.45];
  }

  update(now: number, glow: Glow): void {
    const { fx, rect } = this;
    const still = reducedMotion();
    if (this.paper) {
      if (still) return void (this.paper.count = 0);
      const age = (now - fx.start) / 1000;
      const [m, at, turn, one, e] = [new Matrix4(), new Vector3(), new Quaternion(), new Vector3(1, 1, 1), new Euler()];
      let n = 0;
      const want = PIECES * Math.min(1, (fx.end - now) / 2000);
      for (let i = 0; i < want; i++) {
        const h = hash32(`${fx.roomId}:${i}`);
        const [u, w, speed, phase] = [(h & 255) / 255, ((h >>> 8) & 255) / 255, 0.26 + ((h >>> 16) & 63) / 400, ((h >>> 22) & 255) / 255];
        const run = age * speed - phase;
        // cada papel entra por cima, na vez dele
        if (run < 0) continue;
        const t = run % 1;
        at.set(rect.x + 0.6 + u * (rect.w - 1.2) + Math.sin(age * 2 + i) * 0.12, 3.2 * (1 - t) + 0.03, rect.y + 2.3 + w * (rect.h - 3.6));
        this.paper.setMatrixAt(n, m.compose(at, turn.setFromEuler(e.set(age * 5 + i, i, age * 3)), one));
        this.paper.setColorAt(n++, new Color(PAPER[i % PAPER.length]));
      }
      this.paper.count = n;
      this.paper.instanceMatrix.needsUpdate = true;
      this.paper.instanceColor!.needsUpdate = true;
      return;
    }
    const fade = fxFade(fx, now);
    const t = now - fx.start;
    this.red!.opacity = fade * (0.1 + 0.12 * (still ? 0.5 : 0.5 + 0.5 * Math.sin((t / 1100) * Math.PI * 2)));
    const ph = still ? 0 : t / SPIN_MS;
    this.spots().forEach((x, i) => glow.bulb(x, 2.35, rect.y + 2.15, 1.6, '#ff2430', (0.3 + 0.7 * (still ? 0.6 : beaconFacing(ph + i * 0.5))) * fade));
    if (still) return;
    for (let i = 0; i < 2; i++) {
      const a = ph * Math.PI * 2 + i * Math.PI;
      glow.pool(rect.x + rect.w / 2 + Math.cos(a) * rect.w * 0.3, rect.y + 6.5 + Math.sin(a) * 2.7, 7, 7, '#ff2430', 0.5 * fade);
    }
  }

  dispose(): void {
    this.root.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.geometry.dispose();
      (o.material as MeshBasicMaterial).dispose();
    });
    this.paper?.dispose();
    this.root.removeFromParent();
  }
}

export class Effects {
  readonly root = new Group();
  private readonly rooms = new Map<string, RoomScene>();
  private readonly ball = new Mesh(new SphereGeometry(0.045, 10, 8), new MeshBasicMaterial({ color: '#ffffff' }));

  constructor() {
    this.root.add(this.ball);
  }

  /** Devolve se há algo se mexendo. */
  sync(sim: Sim, now: number, glow: Glow): boolean {
    for (const [id, r] of this.rooms) {
      // a sala pode mudar de vaga no meio da festa: a cena vai junto
      if (sim.roomFx.active.get(id) === r.fx && now < r.fx.end && sim.rooms.get(id)?.layout.rect === r.rect) continue;
      r.dispose();
      this.rooms.delete(id);
    }
    for (const [id, fx] of sim.roomFx.active) {
      const room = sim.rooms.get(id);
      if (!room?.present || room.phase === 'dismantling' || now >= fx.end) continue;
      let r = this.rooms.get(id);
      if (!r) {
        this.rooms.set(id, (r = new RoomScene(fx, room.layout.rect)));
        this.root.add(r.root);
      }
      r.update(now, glow);
    }
    this.ball.visible = this.rally(sim, now);
    return this.rooms.size > 0 || this.ball.visible;
  }

  /** Bolinha entre os dois jogadores (a conta de Renderer.drawPingPong). */
  private rally(sim: Sim, now: number): boolean {
    for (const g of sim.social.gatherings) {
      if (g.kind !== 'pingpong' || g.phase !== 'run') continue;
      const [a, b] = g.members.filter((m) => m.role === 'player' && !m.left).map((m) => sim.chars.get(m.id));
      if (!a || !b) continue;
      const [left, right] = a.x < b.x ? [a, b] : [b, a];
      const ph = ((now - g.startAt) % 2200) / 1100;
      const u = ph < 1 ? ph : 2 - ph;
      this.ball.position.set((left.x + 7 + (right.x - left.x - 14) * u) / TILE, 0.8 + Math.sin(Math.PI * ((u * 2) % 1)) * 0.32, (left.y + right.y) / 2 / TILE - 0.35);
      return true;
    }
    return false;
  }

  dispose(): void {
    for (const r of this.rooms.values()) r.dispose();
    this.ball.geometry.dispose();
    (this.ball.material as MeshBasicMaterial).dispose();
    this.root.removeFromParent();
  }
}
