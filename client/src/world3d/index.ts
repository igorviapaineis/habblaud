// Protótipo: uma sala do escritório em 3D (`?3d=1`), no lugar da vista em pixel art. A simulação é a mesma (world/sim);
// aqui ficam só o desenho, a câmera e o clique, pelo mesmo contrato WorldApi que a interface já usa.
// ponytail: uma sala por vez, sem corredor, rua, temas sazonais, som e timelapse (specs/011-prototipo-sala-3d).
import {
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MOUSE,
  NeutralToneMapping,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  PMREMGenerator,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { projectRoot, sameRoot } from '../../../shared/projects';
import * as artModule from '../art';
import { TILE, type ArtModule, type ScreenMode } from '../art/api';
import type { OfficeStore } from '../net/store';
import { DEFAULT_WORLD_OPTIONS, type Selection, type SocialEvent, type ViewInsets, type WorldApi, type WorldOptions } from '../world/api';
import { Camera } from '../world/camera';
import { createDebug, type WorldDebug } from '../world/debug';
import { modalOpen, type Hit } from '../world/input';
import { inRect } from '../world/layout/geometry';
import type { Renderer } from '../world/render/renderer';
import { screenModeFor } from '../world/sim/behavior';
import type { RoomState } from '../world/sim/room-state';
import { Sim } from '../world/sim/sim';
import { bubbleOf, Labels } from './labels';
import { Person } from './person';
import { lawn, ring, RoomModel } from './room';
import { paint } from './shape';
import { CENTER, direction, FLOOR, fitDistance, onFloor, standOf, type Vec } from './view';

const art: ArtModule = artModule;
const FOV = 30;
/** Ângulo inicial: a sala vista de sudeste, com as paredes sul e leste abaixadas. */
const HOME = { azimuth: 0.62, elevation: 0.68 };
const LOOK_Y = 0.75;
const SUN = 2.5;
const FILL = 0.8;
/** Até onde a câmera afasta; numa tela estreita, a sala inteira pede mais (home). */
const MAX_DISTANCE = 46;
/** Coordenada de tela de quem está atrás da câmera. */
const OFF = -1e4;
const BOX: Vec = { x: FLOOR.x1 - FLOOR.x0 + 0.6, y: 2.3, z: FLOOR.z1 - FLOOR.z0 + 0.6 };

interface Actor {
  body: Person;
  blob: Mesh;
  /** Pés e topo da cabeça na tela (px CSS), e a distância da câmera. */
  feet: Vector2;
  head: Vector2;
  depth: number;
}

/** O mundo em 3D, ou null se o navegador não tem WebGL 2 (quem chama fica com a vista em pixel art). */
export function createWorld3d(canvas: HTMLCanvasElement, store: OfficeStore): (WorldApi & { debug: WorldDebug; stats: () => unknown }) | null {
  // testado num canvas à parte: um canvas que já deu um contexto WebGL não serve mais para a vista 2D
  try {
    const probe = new WebGLRenderer();
    probe.dispose();
    probe.forceContextLoss();
  } catch {
    return null;
  }

  let options: WorldOptions = { ...DEFAULT_WORLD_OPTIONS };
  // null: as carteiras ficam só na memória. O protótipo não separa o timelapse do ao vivo, e um replay não pode mexer nas
  // moedinhas guardadas no navegador.
  const sim = new Sim(art, () => options, null, { cars: false });
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.02;
  canvas.style.imageRendering = 'auto';
  canvas.style.touchAction = 'none';
  canvas.style.cursor = 'grab';

  const scene = new Scene();
  scene.background = new Color('#b9dcea');
  const fog = (scene.fog = new Fog('#b9dcea', MAX_DISTANCE, MAX_DISTANCE * 1.85));
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.22;
  pmrem.dispose();
  const sun = new DirectionalLight('#ffd9a0', SUN);
  sun.position.set(7.5, 12, 6.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 9, bottom: -9, near: 2, far: 32 });
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 5;
  const fill = new HemisphereLight('#fff0dc', '#b98a5e', FILL);
  // o lado que o sol não alcança: sem isso, as paredes sul e leste (erguidas quando a câmera gira) ficam cinza
  const bounce = new DirectionalLight('#ffe3c2', 0.7);
  bounce.position.set(-8, 7, -9);
  scene.add(sun, fill, bounce, lawn());

  const camera = new PerspectiveCamera(FOV, 1, 0.5, 140);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.09;
  controls.minPolarAngle = 0.18;
  controls.maxPolarAngle = 1.32;
  controls.minDistance = 4;
  controls.maxDistance = MAX_DISTANCE;
  controls.mouseButtons = { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN };
  controls.target.set(0, LOOK_Y, 0);

  const labels = new Labels(canvas);
  const mark = ring();
  mark.visible = false;
  const people = new Group();
  scene.add(people, mark);
  const blobMat = new MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    map: paint(64, 64, (c) => {
      const g = c.createRadialGradient(32, 32, 2, 32, 32, 31);
      g.addColorStop(0, 'rgba(40,20,8,.5)');
      g.addColorStop(1, 'rgba(40,20,8,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 64, 64);
    }),
  });
  const blobGeo = new PlaneGeometry(0.85, 0.85);

  const selectCbs = new Set<(s: Selection) => void>();
  const hoverCbs = new Set<(id: string | null) => void>();
  const pickCbs = new Set<(id: string) => void>();
  const socialCbs = new Set<(e: SocialEvent) => void>();
  const actors = new Map<string, Actor>();
  const insets: ViewInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  const abort = new AbortController();
  const { signal } = abort;
  let model: RoomModel | null = null;
  let modelKey = '';
  let shown: string | null = null;
  let project: string | null = null;
  let selection: Selection = null;
  let hover: string | null = null;
  let follow: string | null = null;
  /** Para onde a câmera está indo (null = parada, na mão do usuário). */
  let goal: { target: Vector3; distance: number; azimuth?: number; elevation?: number } | null = null;
  let userMoved = false;
  let viewW = 0;
  let viewH = 0;
  let raf = 0;
  let lastTs = 0;
  let frameCap = 0;
  let suspended = false;
  let awayAt = 0;

  // ------------------------------------------------------------------ câmera

  const free = () => ({ w: Math.max(120, viewW - insets.left - insets.right), h: Math.max(120, viewH - insets.top - insets.bottom) });

  const resize = () => {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    const dpr = options.powerSave ? 1 : Math.min(2, window.devicePixelRatio || 1);
    if (w === viewW && h === viewH && renderer.getPixelRatio() === dpr) return;
    viewW = w;
    viewH = h;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    lens();
  };

  /** O centro da câmera cai no meio da área livre dos painéis. */
  const lens = () => {
    const f = free();
    camera.aspect = viewW / viewH;
    camera.setViewOffset(viewW, viewH, viewW / 2 - (insets.left + f.w / 2), viewH / 2 - (insets.top + f.h / 2), viewW, viewH);
    if (!userMoved) home(true);
  };

  /** Enquadra a sala inteira na área livre. */
  const home = (instant = false) => {
    follow = null;
    const f = free();
    const dir = direction(HOME.azimuth, HOME.elevation);
    const tan = Math.tan((FOV * Math.PI) / 360) * (f.h / viewH);
    const fit = fitDistance(BOX, dir, tan, f.w / f.h);
    controls.maxDistance = fog.near = Math.max(MAX_DISTANCE, fit * 1.1);
    fog.far = fog.near * 1.85;
    camera.far = Math.max(140, fog.far + 20);
    camera.updateProjectionMatrix();
    goal = { target: new Vector3(0, LOOK_Y, 0), distance: fit, azimuth: HOME.azimuth, elevation: HOME.elevation };
    if (instant) glide(1);
  };

  /** Anda uma fração do caminho até o destino da câmera. */
  const glide = (k: number) => {
    if (!goal) return;
    const at = camera.position.clone().sub(controls.target);
    const dist = at.length();
    let az = Math.atan2(at.x, at.z);
    let el = Math.asin(Math.min(1, at.y / (dist || 1)));
    if (goal.azimuth !== undefined) az += Math.atan2(Math.sin(goal.azimuth - az), Math.cos(goal.azimuth - az)) * k;
    if (goal.elevation !== undefined) el += (goal.elevation - el) * k;
    const d = dist + (goal.distance - dist) * k;
    controls.target.lerp(goal.target, k);
    const dir = direction(az, el);
    camera.position.set(controls.target.x + dir.x * d, controls.target.y + dir.y * d, controls.target.z + dir.z * d);
    camera.lookAt(controls.target);
    const off = goal.azimuth === undefined ? 0 : Math.abs(Math.sin((goal.azimuth - az) / 2)) + Math.abs((goal.elevation ?? el) - el);
    if (!follow && controls.target.distanceTo(goal.target) + Math.abs(d - goal.distance) * 0.2 + off < 0.01) goal = null;
  };

  const distance = () => camera.position.distanceTo(controls.target);
  const zoomBy = (factor: number) => {
    if (!Number.isFinite(factor) || factor <= 0) return;
    userMoved = true;
    const d = (goal?.distance ?? distance()) / factor;
    goal = { ...(goal ?? { target: controls.target.clone() }), distance: Math.min(controls.maxDistance, Math.max(controls.minDistance, d)) };
  };
  const turnBy = (az: number, el: number) => {
    userMoved = true;
    const at = camera.position.clone().sub(controls.target);
    const a = goal?.azimuth ?? Math.atan2(at.x, at.z);
    const e = goal?.elevation ?? Math.asin(at.y / at.length());
    goal = { target: goal?.target ?? controls.target.clone(), distance: goal?.distance ?? distance(), azimuth: a + az, elevation: Math.min(1.38, Math.max(0.26, e + el)) };
  };
  controls.addEventListener('start', () => {
    userMoved = true;
    goal = null;
    follow = null;
  });

  // ------------------------------------------------------------------ sala à mostra

  const rooms = () => [...sim.rooms.values()].filter((r) => r.present && !r.ghost && (!project || sameRoot(projectRoot(r.info.path), project)));

  /** A sala onde o agente está agora (ele pode sentar numa vizinha); fora de todas, a dele. */
  const roomOf = (ch: { x: number; y: number; roomId: string }) =>
    rooms().find((r) => inRect(r.layout.rect, Math.floor(ch.x / TILE), Math.floor(ch.y / TILE)))?.id ?? ch.roomId;

  /** A sala com mais agentes, enquanto ninguém escolhe outra. */
  const busiest = (): RoomState | undefined => {
    const count = (r: RoomState) => [...sim.chars.values()].filter((c) => c.roomId === r.id && !c.leaving).length;
    return rooms().sort((a, b) => count(b) - count(a) || a.slot - b.slot)[0];
  };

  const syncRoom = (): RoomState | undefined => {
    const room = rooms().find((r) => r.id === shown) ?? busiest();
    shown = room?.id ?? null;
    const key = room ? `${room.id}|${room.slot}|${room.version}` : '';
    if (key === modelKey) return room;
    modelKey = key;
    model?.dispose();
    model = null;
    for (const id of [...actors.keys()]) dropActor(id);
    if (room) {
      model = new RoomModel({ name: room.info.name, theme: room.theme, layout: room.layout, seed: room.seed });
      model.root.position.set(-CENTER.x, 0, -CENTER.z);
      model.update(camera.position, 0, true);
      scene.add(model.root);
    }
    return room;
  };

  const show = (id: string | undefined) => {
    if (rooms().some((r) => r.id === id)) shown = id!;
    syncRoom();
  };

  // ------------------------------------------------------------------ personagens

  const dropActor = (id: string) => {
    const a = actors.get(id);
    if (!a) return;
    a.body.dispose();
    a.blob.removeFromParent();
    actors.delete(id);
  };

  const v = new Vector3();
  const toScreen = (x: number, y: number, z: number, out: Vector2): Vector2 => {
    v.set(x, y, z).project(camera);
    // atrás da câmera, a projeção espelha: manda para longe da tela
    if (v.z > 1) return out.set(OFF, OFF);
    return out.set(((v.x + 1) / 2) * viewW, ((1 - v.y) / 2) * viewH);
  };

  const syncPeople = (room: RoomState | undefined, now: number, dt: number) => {
    labels.begin();
    mark.visible = false;
    const seen = new Set<string>();
    if (room)
      for (const ch of sim.chars.values()) {
        if (ch.inside || ch.alpha <= 0.05 || now < ch.hiddenUntil) continue;
        const spot = ch.seated ? sim.spots.get(ch.atSpot) : undefined;
        const chair = spot?.furnitureId ? room.layout.furniture.find((f) => f.id === spot.furnitureId) : undefined;
        const at = standOf(ch, room.layout.rect, spot, chair);
        if (!onFloor(at.x, at.z)) continue;
        seen.add(ch.id);
        let a = actors.get(ch.id);
        if (a && a.body.look !== ch.appearance) {
          dropActor(ch.id);
          a = undefined;
        }
        if (!a) {
          a = { body: new Person(ch.appearance), blob: new Mesh(blobGeo, blobMat), feet: new Vector2(), head: new Vector2(), depth: 0 };
          a.blob.rotation.x = -Math.PI / 2;
          a.blob.position.y = 0.035;
          people.add(a.body.root, a.blob);
          actors.set(ch.id, a);
        }
        a.body.update({ ...at, x: at.x - CENTER.x, z: at.z - CENTER.z }, ch.pose, ch.held, now / 1000 + (ch.info.seed % 97), dt);
        const p = a.body.root.position;
        a.blob.position.x = p.x;
        a.blob.position.z = p.z;
        a.depth = camera.position.distanceTo(p);
        toScreen(p.x, 0, p.z, a.feet);
        toScreen(p.x, a.body.top + 0.12, p.z, a.head);
        const picked = hover === ch.id || (selection?.type === 'agent' && selection.id === ch.id);
        labels.put(ch, a.head, options.showNames, bubbleOf(ch, now, options.bubbles, picked), picked);
        if (picked && (!mark.visible || hover !== ch.id)) {
          mark.visible = true;
          mark.position.x = p.x;
          mark.position.z = p.z;
          mark.material.color.set(selection?.type === 'agent' && selection.id === ch.id ? '#7fe3ff' : '#ffffff');
          mark.material.opacity = 0.75 + Math.sin(now / 260) * 0.2;
        }
      }
    for (const id of [...actors.keys()]) if (!seen.has(id)) dropActor(id);
    labels.end();
  };

  /** Tela do monitor: a mesma regra da vista em pixel art (Renderer.deskScreen). */
  const screenOf = (room: RoomState, seat: string | undefined): ScreenMode => {
    if (room.light(sim.now) < 0.3) return 'off';
    const owner = seat ? sim.spots.ownerOf(seat) : undefined;
    const ch = owner ? sim.chars.get(owner) : undefined;
    if (!ch || ch.leaving) return 'off';
    if (ch.mode === 'wait') return 'alert';
    if (ch.atSpot !== seat) return 'idle';
    return ch.mode === 'work' ? screenModeFor(ch.info.activity?.kind) : ch.mode === 'shell' ? 'progress' : 'idle';
  };

  // ------------------------------------------------------------------ seleção e clique

  const setSelection = (sel: Selection, focus = false) => {
    const same = sel === selection || (!!sel && !!selection && sel.type === selection.type && sel.id === selection.id);
    selection = sel;
    if (options.followSelected) follow = sel?.type === 'agent' ? sel.id : null;
    if (focus && sel) {
      if (sel.type === 'agent') focusAgent(sel.id, { follow: options.followSelected });
      else focusRoom(sel.id);
    }
    if (!same) selectCbs.forEach((cb) => cb(selection));
  };

  const focusAgent = (id: string, o: { follow?: boolean } = {}) => {
    const ch = sim.person(id);
    if (!ch) return;
    show(roomOf(ch));
    syncPeople(sim.rooms.get(shown ?? ''), Date.now(), 0);
    const a = actors.get(id);
    userMoved = true;
    follow = o.follow ? id : null;
    // fora da sala (corredor, copa): fica o enquadramento da sala dele
    if (!a) return home();
    const p = a.body.root.position;
    goal = { target: new Vector3(p.x, 0.95, p.z), distance: Math.min(distance(), 10) };
  };

  const focusRoom = (id: string) => {
    if (!rooms().some((r) => r.id === id)) return;
    show(id);
    userMoved = false;
    home();
  };

  const caster = new Raycaster();
  const floorPlane = new Plane(new Vector3(0, 1, 0), 0);
  /**
   * A cabeça está atrás de um móvel ou de uma parede? (Monitor na frente do corpo não conta: ele ainda está à vista.)
   * ponytail: testa todos os triângulos da sala (uns 9 ms), então só no clique; para valer no cursor, pede uma BVH.
   */
  const covered = (a: Actor): boolean => {
    if (!model) return false;
    const to = a.body.root.position.clone().setY(a.body.top - 0.12).sub(camera.position);
    caster.set(camera.position, to.clone().normalize());
    caster.far = to.length() - 0.35;
    const hit = caster.intersectObject(model.root, true).some((h) => h.object.visible && h.object.parent?.visible);
    caster.far = Infinity;
    return hit;
  };
  const pick = (x: number, y: number, click = false): Hit => {
    let best: string | null = null;
    let depth = Infinity;
    for (const [id, a] of actors) {
      if (a.feet.x === OFF || a.head.x === OFF) continue;
      // distância do cursor ao segmento pés–cabeça, com a largura do corpo na escala da tela
      const len = a.feet.distanceTo(a.head) || 1;
      const t = Math.min(1, Math.max(0, ((x - a.feet.x) * (a.head.x - a.feet.x) + (y - a.feet.y) * (a.head.y - a.feet.y)) / (len * len)));
      const off = Math.hypot(x - a.feet.x - (a.head.x - a.feet.x) * t, y - a.feet.y - (a.head.y - a.feet.y) * t);
      if (off < Math.max(12, len * 0.24) && a.depth < depth && !(click && covered(a))) {
        depth = a.depth;
        best = id;
      }
    }
    if (best) return { type: 'agent', id: best };
    caster.setFromCamera(new Vector2((x / viewW) * 2 - 1, 1 - (y / viewH) * 2), camera);
    const hit = caster.ray.intersectPlane(floorPlane, v);
    return hit && shown && onFloor(hit.x + CENTER.x, hit.z + CENTER.z) ? { type: 'room', id: shown } : null;
  };

  const setHover = (id: string | null) => {
    if (id === hover) return;
    hover = id;
    canvas.style.cursor = id ? 'pointer' : 'grab';
    hoverCbs.forEach((cb) => cb(id));
  };

  const local = (e: MouseEvent) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  let down: { x: number; y: number } | null = null;
  canvas.addEventListener('pointerdown', (e) => void (down = e.isPrimary && e.button === 0 ? local(e) : null), { signal });
  canvas.addEventListener('pointercancel', () => void (down = null), { signal });
  canvas.addEventListener(
    'pointerup',
    (e) => {
      const at = local(e);
      const click = down && Math.hypot(at.x - down.x, at.y - down.y) < 5;
      down = null;
      if (!click) return;
      const hit = pick(at.x, at.y, true);
      setSelection(hit);
      if (hit?.type === 'agent') pickCbs.forEach((cb) => cb(hit.id));
    },
    { signal },
  );
  canvas.addEventListener(
    'pointermove',
    (e) => {
      const at = local(e);
      // passou do limite uma vez, é arrasto: voltar ao ponto de partida não vira clique
      if (down && Math.hypot(at.x - down.x, at.y - down.y) >= 5) down = null;
      if (e.buttons || e.pointerType === 'touch') return;
      const hit = pick(at.x, at.y);
      setHover(hit?.type === 'agent' ? hit.id : null);
    },
    { signal },
  );
  canvas.addEventListener('pointerleave', () => setHover(null), { signal });
  canvas.addEventListener(
    'dblclick',
    (e) => {
      const at = local(e);
      const hit = pick(at.x, at.y, true);
      if (hit?.type === 'agent') focusAgent(hit.id, { follow: true });
      else if (hit) focusRoom(hit.id);
    },
    { signal },
  );
  window.addEventListener(
    'keydown',
    (e) => {
      const t = e.target as HTMLElement | null;
      if (suspended || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
      if (modalOpen(t)) return;
      const act = {
        ArrowLeft: () => turnBy(-Math.PI / 8, 0),
        ArrowRight: () => turnBy(Math.PI / 8, 0),
        ArrowUp: () => turnBy(0, 0.14),
        ArrowDown: () => turnBy(0, -0.14),
        '+': () => zoomBy(1.25),
        '=': () => zoomBy(1.25),
        '-': () => zoomBy(0.8),
        '0': () => overview(),
      }[e.key];
      if (!act) return;
      e.preventDefault();
      act();
    },
    { signal },
  );

  const overview = () => {
    userMoved = false;
    home();
  };

  // ------------------------------------------------------------------ dados e laço

  const onSnapshot = () => {
    if (!store.snapshot) return;
    try {
      sim.applySnapshot(store.snapshot, Date.now());
    } catch (err) {
      console.error('[world3d]', err);
    }
  };
  const offSnapshot = store.on('snapshot', onSnapshot);
  onSnapshot();

  const frame = (now: number, dt: number) => {
    resize();
    sim.update(dt, now);
    const events = sim.social.events;
    for (const e of events) for (const cb of socialCbs) cb(e);
    events.length = 0;
    const room = syncRoom();
    const followed = follow ? actors.get(follow) : undefined;
    if (follow && !sim.person(follow)) follow = null;
    if (followed) {
      const p = followed.body.root.position;
      goal = { ...(goal ?? { distance: distance() }), target: new Vector3(p.x, 0.95, p.z) };
    }
    if (goal) glide(1 - Math.exp(-dt * 7));
    else controls.update(dt);
    // o alvo não sai da sala
    controls.target.clamp(v.set(-8, 0, -5), new Vector3(8, 2, 5));
    camera.updateMatrixWorld();
    model?.update(camera.position, dt);
    syncPeople(room, now, dt);
    if (room && model) {
      const light = room.light(now);
      model.live(now, light, (seat) => screenOf(room, seat), room.board);
      sun.intensity = SUN * (0.3 + 0.7 * light);
      fill.intensity = FILL * (0.45 + 0.55 * light);
    }
    if (selection?.type === 'agent' && !sim.chars.has(selection.id)) setSelection(null);
    if (selection?.type === 'room' && !sim.rooms.has(selection.id)) setSelection(null);
    renderer.render(scene, camera);
  };

  const loop = (ts: number) => {
    raf = requestAnimationFrame(loop);
    if (frameCap && lastTs && ts - lastTs < 1000 / frameCap - 2) return;
    const dt = lastTs ? Math.min(0.25, Math.max(0, (ts - lastTs) / 1000)) : 1 / 60;
    lastTs = ts;
    try {
      frame(Date.now(), dt);
    } catch (err) {
      console.error('[world3d]', err);
    }
  };

  /** Aba escondida ou cidade aberta: para, e na volta a simulação recupera o tempo que passou. */
  const pause = (on: boolean) => {
    cancelAnimationFrame(raf);
    if (on) {
      awayAt ||= Date.now();
      setHover(null);
      return;
    }
    if (awayAt && Date.now() - awayAt > 5000) sim.fastForward(Date.now());
    awayAt = 0;
    lastTs = 0;
    raf = requestAnimationFrame(loop);
  };
  document.addEventListener('visibilitychange', () => pause(document.hidden || suspended), { signal });
  resize();
  raf = requestAnimationFrame(loop);

  const on = <T,>(set: Set<T>) => (cb: T) => {
    set.add(cb);
    return () => void set.delete(cb);
  };

  return {
    select: (sel, o) => setSelection(sel, !!o?.focus),
    getSelection: () => selection,
    onSelect: on(selectCbs),
    onHover: on(hoverCbs),
    onPick: on(pickCbs),
    onSocialEvent: on(socialCbs),
    focusAgent,
    focusRoom,
    overview,
    zoomBy,
    getOptions: () => ({ ...options }),
    setOptions: (o) => {
      options = { ...options, ...o };
      if (o.followSelected !== undefined) follow = o.followSelected && selection?.type === 'agent' ? selection.id : null;
    },
    screenPositionOf: (id) => {
      const a = actors.get(id);
      if (!a || a.head.x < 0 || a.head.y < 0 || a.head.x > viewW || a.head.y > viewH) return null;
      return { x: a.head.x, y: a.head.y };
    },
    setViewInsets: (ins) => {
      for (const k of ['top', 'right', 'bottom', 'left'] as const) {
        const n = ins[k];
        if (typeof n === 'number' && Number.isFinite(n)) insets[k] = Math.max(0, n);
      }
      if (viewW) lens();
    },
    social: (id) => sim.social.info(id),
    setDismissed: (ids) => sim.setDismissed(ids),
    setCalls: (calls) => sim.setCalls(calls),
    getProject: () => project,
    setProject: (root) => {
      project = root;
      shown = null;
      overview();
    },
    setSuspended: (off) => {
      if (off === suspended) return;
      suspended = off;
      labels.root.hidden = off;
      pause(off || document.hidden);
    },
    setFrameCap: (fps) => void (frameCap = Math.max(0, fps)),
    destroy: () => {
      cancelAnimationFrame(raf);
      abort.abort();
      offSnapshot();
      controls.dispose();
      model?.dispose();
      for (const id of [...actors.keys()]) dropActor(id);
      labels.destroy();
      renderer.dispose();
    },
    // o mesmo console de depuração da vista 2D (`habblaud.world.debug`); os atalhos de câmera dele não valem aqui
    debug: createDebug(sim, { hourOverride: null } as unknown as Renderer, new Camera(), () => {}),
    /** Peso do último quadro, para as medições do protótipo. */
    stats: () => ({ ...renderer.info.render, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, dpr: renderer.getPixelRatio(), view: [viewW, viewH], render: () => (frame(Date.now(), 1 / 60), renderer.getContext()) }),
  };
}
