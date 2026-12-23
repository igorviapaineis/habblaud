// O escritório inteiro em 3D (a vista padrão), no lugar da vista em pixel art. A simulação é a mesma (world/sim); aqui ficam só o
// desenho, a câmera e a entrada, pelo mesmo contrato WorldApi que a interface já usa (specs/012-escritorio-3d).
import {
  Color,
  DirectionalLight,
  Fog,
  Group,
  InstancedMesh,
  MOUSE,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  NeutralToneMapping,
  type Object3D,
  PMREMGenerator,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  RingGeometry,
  SRGBColorSpace,
  Scene,
  TOUCH,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { onlyProject } from '../../../shared/projects';
import * as artModule from '../art';
import { TILE, type ArtModule, type ScreenMode } from '../art/api';
import type { OfficeStore } from '../net/store';
import { DEFAULT_WORLD_OPTIONS, seasonalThemeFor, type SeasonalTheme, type Selection, type SocialEvent, type SoundCue, type ViewInsets, type WorldApi, type WorldOptions, type WorldPlayback } from '../world/api';
import { Camera } from '../world/camera';
import { BUILDING_H, COL_W, coreCols, CORRIDOR_Y, SOUTH_Y } from '../world/constants';
import { createDebug, type WorldDebug } from '../world/debug';
import { modalOpen, type Hit } from '../world/input';
import { inRect, slotAt } from '../world/layout/geometry';
import { slotShell } from '../world/layout/exterior';
import type { AreaLayout, FloorPatch, FurniturePlacement } from '../world/layout/types';
import { ACTIVE_GRACE_MS, frameCapFor, sleepsBetweenFrames } from '../world/pacing';
import { rebaseSnapshot } from '../world/playback';
import { buildAnim } from '../world/render/anim';
import { type Ambient, ambientAt, approachAmbient, daylightModeOf, effectiveHour, mixRgb, parseHourParam, type Rgb } from '../world/render/daylight';
import type { Renderer } from '../world/render/renderer';
import { seasonalCostume } from '../world/render/seasonal';
import { screenModeFor } from '../world/sim/behavior';
import type { Character } from '../world/sim/character';
import type { RoomState } from '../world/sim/room-state';
import { Sim } from '../world/sim/sim';
import { forget3d, safeLocalStorage } from '../ui/prefs';
import { SoundCues } from '../world/sound-cues';
import { AreaModel, type LiveState } from './area';
import { Cars } from './cars';
import { Exterior, shellLayout, SKY } from './exterior';
import { Effects, Glow } from './fx';
import { Hud, OFF } from './hud';
import { tr } from '../../../shared/i18n';
import { type Actor as Role, Casting } from './cast';
import { doubleOf, Person, personReady } from './person';
import { Post } from './post';
import { Meter, PROBE } from './quality';
import { closeUp, reliefAt } from './light';
import { detail, paint } from './shape';
import { WALL_H } from './surface';
import { direction, fitDistance, standOf, type Vec } from './view';

export { loadKit } from './assets';

const art: ArtModule = artModule;
const FOV = 30;
/** Ângulo inicial do prédio (quase de frente: ele é comprido) e de uma sala. */
const HOME = { azimuth: 0.22, elevation: 0.82 };
const ROOM = { azimuth: 0.62, elevation: 0.68 };
const LOOK_Y = 0.75;
/** Abaixo deste ângulo (rad), uma parede em pé tapa quem anda no corredor atrás dela. */
const LOW = 0.58;
const MAX_FAILED = 10;
/** Placa de vídeo parada (ms): o navegador costuma devolvê-la sozinho; passou disto, volta para a vista de sempre. */
const MAX_LOST = 5000;
const SUN = 2.5;
/** Força do abajur e do poste (light.ts). */
const LAMP = 6;
const POST = 9;
/** Quanto a malha simplificada pode errar, em pixels: o prédio inteiro tem uns 14 pixels por tile. */
const COARSE = 1.6;
const SUN_DIR = new Vector3(7.5, 12, 6.5).normalize();
/** Lado do mapa de sombras (px). */
const SHADOW = 2048;
/** Quem está mais longe que isto da câmera só tem a mancha no chão. */
const PERSON_SHADOW = 45;
/** Descanso depois de montar algo, antes de voltar a medir a máquina (ms). */
const SETTLE = 1500;
/** ponytail: do 513º em diante a pessoa fica sem a mancha no chão; aumentar se um escritório chegar lá. */
const MAX_BLOBS = 512;
/** Tempo por quadro para montar salas novas (ms): o prédio aparece aos poucos, sem travar. */
const BUILD_BUDGET = 10;
const DARK: Rgb = [104, 104, 128];
const BLACK: Rgb = [0, 0, 0];
const TV: ScreenMode[] = ['browser', 'idle', 'chat', 'code'];

interface Actor extends Spot {
  body: Person;
  /** De quem é o corpo: pode ser o de um substituto, até o arquivo certo chegar. */
  who: Role;
}

/** Alguém na tela, com ou sem corpo. */
interface Spot {
  ch: Character;
  /** Pés e topo da cabeça na tela (px CSS), e a distância da câmera. */
  feet: Vector2;
  head: Vector2;
  depth: number;
}

interface Area {
  id: string;
  key: string;
  layout: AreaLayout;
  model: AreaModel;
  room?: RoomState;
  /** Luz das áreas que acendem com gente (0..1). */
  lit: number;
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
  try {
    return build(canvas, store);
  } catch (err) {
    console.error('[world3d]', err);
    leave3d();
    return null;
  }
}

/**
 * Há texto escrito que recarregar a página apagaria? O que não está na tela (rascunho de outro agente, anexo, janela
 * fechada) responde ao aviso, como em `beforeunload` (`holdReload` em ui/dom.ts).
 */
const unsaved = (): boolean =>
  !window.dispatchEvent(new Event('habblaud:reload', { cancelable: true })) ||
  [...document.querySelectorAll<HTMLTextAreaElement | HTMLInputElement>('textarea, input')].some((e) => e.getClientRects().length && e.value !== e.defaultValue && !/^(checkbox|radio|range)$/.test(e.type));

/** O endereço como a página abriu: um link de agente ou entrega que ainda não foi seguido vai junto na volta. */
const OPENED = location.href;

/**
 * O canvas da página já é 3D e não volta a desenhar em 2D: recarrega sem a opção. O `3d=0` garante a vista de sempre
 * mesmo se a preferência não puder ser gravada (senão a página recarregaria sem parar).
 */
function leave3d(): void {
  forget3d(safeLocalStorage());
  const url = new URL(OPENED);
  url.searchParams.set('3d', '0');
  location.replace(url);
}

function build(canvas: HTMLCanvasElement, store: OfficeStore): WorldApi & { debug: WorldDebug; stats: () => unknown } {
  let options: WorldOptions = { ...DEFAULT_WORLD_OPTIONS };
  /** Timelapse ligado: relógio próprio do mundo (`worldNow`), acelerado pelo fator de animação. */
  let playback: WorldPlayback | null = null;
  let worldNow = 0;
  let project: string | null = null;
  let sim = new Sim(art, () => options, undefined, { cars: true });

  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.02;
  // a cena e o passe de sombras contam juntos em `stats`
  renderer.info.autoReset = false;
  canvas.style.imageRendering = 'auto';
  canvas.style.touchAction = 'none';
  canvas.style.cursor = 'grab';

  const scene = new Scene();
  const sky = (scene.background = SKY.clone());
  const fog = (scene.fog = new Fog(SKY.clone(), 100, 200));
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.34;
  pmrem.dispose();
  const sun = new DirectionalLight('#ffe9cd', SUN);
  sun.castShadow = true;
  sun.shadow.mapSize.set(SHADOW, SHADOW);
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 4;
  // o resto da luz (céu, preenchimento, luminárias) está em light.ts
  scene.add(sun, sun.target);

  const post = Post.create(renderer);
  const meter = new Meter();
  /** `?simples=1` ou `2`: começa um ou dois degraus abaixo, para comparar. */
  const lower = Number(new URLSearchParams(location.search).get('simples'));
  if (lower === 1 || lower === 2) meter.level = lower === 1 ? 1 : 0;
  /** Última vez que uma sala ou pessoa foi montada: até assentar, a demora não conta. */
  let builtAt = 0;

  const camera = new PerspectiveCamera(FOV, 1, 0.5, 400);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.screenSpacePanning = false;
  controls.minPolarAngle = 0.12;
  controls.maxPolarAngle = 1.32;
  controls.minDistance = 4;
  controls.mouseButtons = { LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE };
  controls.touches = { ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_ROTATE };

  let hud = new Hud(canvas, sim);
  /** Câmera plana equivalente, para os sons saberem o que está à vista. */
  const ear = new Camera();
  let cues = new SoundCues(sim, ear);
  const mark = new Mesh(new RingGeometry(0.4, 0.48, 40), new MeshBasicMaterial({ transparent: true, depthWrite: false }));
  mark.rotation.x = -Math.PI / 2;
  mark.position.y = 0.05;
  const people = new Group();
  const glow = new Glow();
  const cars = new Cars();
  const effects = new Effects();
  scene.add(people, mark, cars.root, effects.root, glow.mesh);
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
  /** Uma mancha no chão por pessoa, todas numa malha só. */
  const blobs = new InstancedMesh(new PlaneGeometry(0.85, 0.85).rotateX(-Math.PI / 2), blobMat, MAX_BLOBS);
  blobs.frustumCulled = false;
  blobs.count = 0;
  people.add(blobs);

  const selectCbs = new Set<(s: Selection) => void>();
  const hoverCbs = new Set<(id: string | null) => void>();
  const pickCbs = new Set<(id: string) => void>();
  const socialCbs = new Set<(e: SocialEvent) => void>();
  const soundCbs = new Set<(c: SoundCue) => void>();
  const menuCbs = new Set<(roomId: string, at: { x: number; y: number }) => void>();
  const actors = new Map<string, Actor>();
  const casting = new Casting(safeLocalStorage());
  /** Quem ainda espera o corpo: o balão, a mão levantada e o clique já valem. */
  const bodiless = new Map<string, Spot>();
  const areas = new Map<string, Area>();
  const insets: ViewInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  const abort = new AbortController();
  const { signal } = abort;
  let exterior: Exterior | null = null;
  let exteriorKey = '';
  /** Assentos do prédio, por id do móvel. */
  const chairs = new Map<string, FurniturePlacement>();
  let chairsAt = -1;
  let selection: Selection = null;
  let hover: string | null = null;
  let follow: string | null = null;
  /** Para onde a câmera está indo (null = parada, na mão do usuário). */
  let goal: { target: Vector3; distance: number; azimuth?: number; elevation?: number } | null = null;
  let userMoved = false;
  let framedCols = -1;
  let viewW = 0;
  let viewH = 0;
  let raf = 0;
  let timer: ReturnType<typeof setTimeout> | 0 = 0;
  let lastTs = 0;
  let lastInput = 0;
  let frameCap = 0;
  /** Algo andou no último quadro: define o ritmo do próximo (world/pacing.ts). */
  let motion = true;
  let cameraMoved = false;
  let suspended = false;
  let awayAt = 0;
  let ambient: Ambient | null = null;
  let season: SeasonalTheme = 'none';
  /** Câmera rente ao chão (ver LOW). */
  let low = false;
  /** Hora fixa da URL (`?hora=`) ou da depuração. */
  const clock = { hourOverride: parseHourParam(location.search) };

  // ------------------------------------------------------------------ câmera

  const free = () => ({ w: Math.max(120, viewW - insets.left - insets.right), h: Math.max(120, viewH - insets.top - insets.bottom) });
  const dprOf = () => (options.powerSave || !meter.level ? 1 : Math.min(2, window.devicePixelRatio || 1));

  const resize = () => {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    const dpr = dprOf();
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

  const fitOf = (size: Vec, at: typeof HOME) => {
    const f = free();
    return fitDistance(size, direction(at.azimuth, at.elevation), Math.tan((FOV * Math.PI) / 360) * (f.h / viewH), f.w / f.h);
  };

  /** Enquadra o prédio inteiro na área livre. */
  const home = (instant = false) => {
    follow = null;
    const w = sim.building.cols * COL_W;
    const fit = fitOf({ x: w + 1, y: WALL_H, z: BUILDING_H - 1 }, HOME);
    controls.maxDistance = fit * 1.25;
    goal = { target: new Vector3(w / 2, LOOK_Y, BUILDING_H / 2 + 0.5), distance: fit, ...HOME };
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
  /** Pixels (CSS) de 1 tile a `d` da câmera. */
  const pxPerTile = (d: number) => viewH / (2 * Math.tan((FOV * Math.PI) / 360) * d);
  const zoomBy = (factor: number) => {
    if (!Number.isFinite(factor) || factor <= 0) return;
    userMoved = true;
    const d = (goal?.distance ?? distance()) / factor;
    goal = { ...(goal ?? { target: controls.target.clone() }), distance: Math.min(controls.maxDistance, Math.max(controls.minDistance, d)) };
  };
  const turnBy = (az: number) => {
    userMoved = true;
    const at = camera.position.clone().sub(controls.target);
    goal = { elevation: Math.asin(at.y / at.length()), ...(goal ?? { target: controls.target.clone(), distance: distance() }), azimuth: (goal?.azimuth ?? Math.atan2(at.x, at.z)) + az };
  };
  /** Anda pelo prédio na direção da tela, uma fração da distância. */
  const panBy = (right: number, down: number) => {
    userMoved = true;
    follow = null;
    const step = distance() * 0.12;
    const az = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
    const target = (goal?.target ?? controls.target).clone();
    target.x += (Math.cos(az) * right + Math.sin(az) * down) * step;
    target.z += (-Math.sin(az) * right + Math.cos(az) * down) * step;
    goal = { ...(goal ?? { distance: distance() }), target: clampTarget(target) };
  };
  const clampTarget = (t: Vector3) => t.clamp(new Vector3(-6, 0, -4), new Vector3(sim.building.cols * COL_W + 6, 2, BUILDING_H + 8));
  controls.addEventListener('start', () => {
    userMoved = true;
    goal = null;
    follow = null;
  });

  // ------------------------------------------------------------------ áreas do prédio

  /** Com as salas que mudaram de vaga e ainda esvaziam no endereço antigo (`ghost`): sem placa nem menu, como no 2D. */
  const present = () => [...sim.rooms.values()].filter((r) => r.present);

  /** O que o prédio tem agora: áreas fixas, salas, corredor e a fachada dos lotes vazios. */
  const wanted = (): { id: string; key: string; layout: AreaLayout; room?: RoomState; extra?: FloorPatch[]; name?: string }[] => {
    const { cols, core, corridor } = sim.building;
    const rooms = present();
    const taken = new Set(rooms.map((r) => r.slot));
    const list: ReturnType<typeof wanted> = core.map((layout) => ({ id: layout.id, key: 'core', layout, name: layout.id === 'core:recepcao' ? 'Habblaud' : '' }));
    for (const room of rooms) list.push({ id: room.id, key: `${room.slot}|${room.version}|${room.info.name}`, layout: room.layout, room });
    // a parede norte das áreas do sul fica 2 tiles para dentro, e a sul das do norte, 1: o piso do corredor vai até elas
    const strip = (x: number, north: boolean): FloorPatch => ({ kind: 'concrete', x: x * TILE, y: (north ? CORRIDOR_Y - 1 : SOUTH_Y) * TILE, w: COL_W * TILE, h: (north ? 1 : 2) * TILE, seed: 0 });
    // recepção e copa são abertas para o corredor: o piso delas já vai até ele
    const extra = [...core.filter((l) => l.rect.y > CORRIDOR_Y), ...rooms.map((r) => r.layout)].map((l) => strip(l.rect.x, l.rect.y < CORRIDOR_Y));
    list.push({ id: corridor.id, key: `${cols}|${[...taken].sort().join()}`, layout: corridor, extra });
    for (let col = coreCols(); col < cols; col++)
      for (const side of ['north', 'south'] as const) {
        const slot = slotAt(col, side);
        if (!taken.has(slot)) list.push({ id: `shell:${slot}`, key: 'shell', layout: shellLayout(slotShell(slot, col === cols - 1)) });
      }
    for (const w of list) w.key += `|${season}`;
    return list;
  };

  const syncAreas = () => {
    season = seasonalThemeFor(options.theme, new Date(playback ? worldNow : Date.now()));
    const list = wanted();
    const started = performance.now();
    const ids = new Set(list.map((w) => w.id));
    for (const [id, a] of areas) {
      if (ids.has(id)) continue;
      a.model.dispose();
      areas.delete(id);
    }
    const occupied = new Set<string>();
    for (const w of list) if (w.room || w.id.startsWith('core:')) occupied.add(`${w.layout.rect.x}|${w.layout.rect.y}`);
    const at = direction(azimuth(), 0);
    for (const w of list) {
      const old = areas.get(w.id);
      if (old?.key === w.key) continue;
      if (performance.now() - started > BUILD_BUDGET) break;
      old?.model.dispose();
      builtAt = performance.now();
      const model = new AreaModel({ name: w.room?.ghost ? '' : (w.room?.info.name ?? w.name ?? ''), theme: w.room?.theme, layout: w.layout, season, extra: w.extra });
      areas.set(w.id, { id: w.id, key: w.key, layout: w.layout, model, room: w.room, lit: old?.lit ?? 0 });
      model.update(at, low, 0, true);
      scene.add(model.root);
    }
    for (const a of areas.values()) {
      const { x, y } = a.layout.rect;
      a.model.neighbours(occupied.has(`${x - COL_W}|${y}`), occupied.has(`${x + COL_W}|${y}`));
    }
    const { cols } = sim.building;
    const empty = list.flatMap((w) => (w.id.startsWith('shell:') ? [Number(w.id.slice(6))] : []));
    const key = `${cols}|${empty.join()}`;
    if (key !== exteriorKey) {
      exteriorKey = key;
      exterior?.dispose();
      exterior = new Exterior(cols, empty);
      scene.add(exterior.root);
    }
    if (chairsAt !== sim.layoutVersion) {
      chairsAt = sim.layoutVersion;
      chairs.clear();
      for (const l of [...sim.building.core, sim.building.corridor, ...present().map((r) => r.layout)]) for (const f of l.furniture) chairs.set(f.id, f);
    }
    if (cols !== framedCols) {
      const first = framedCols < 0;
      framedCols = cols;
      if (!userMoved) home(first);
    }
  };

  const areaAt = (x: number, z: number): Area | undefined => {
    for (const a of areas.values()) if (!a.id.startsWith('shell:') && inRect(a.layout.rect, Math.floor(x), Math.floor(z))) return a;
    return undefined;
  };

  /** De onde vem a luz de quem está em (x, z): na soleira, do lado de fora da parede, ainda é a do corredor (`strip`). */
  const lightAt = (x: number, z: number): Area | undefined => {
    const a = areaAt(x, z);
    if (!a || a.layout.kind === 'corridor') return a;
    const doorstep = a.layout.rect.y > CORRIDOR_Y ? z < SOUTH_Y + 2 : !!a.room && z >= CORRIDOR_Y - 1;
    return (doorstep && areas.get(sim.building.corridor.id)) || a;
  };

  const azimuth = () => Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);

  // ------------------------------------------------------------------ luz

  const c0 = new Color();
  const rgb = (c: Rgb, out = c0) => out.setRGB(c[0] / 255, c[1] / 255, c[2] / 255, SRGBColorSpace);
  const outside = new Color(1, 1, 1);

  const syncLight = (now: number, dt: number) => {
    const target = ambientAt(effectiveHour(daylightModeOf(options), clock.hourOverride, new Date(now)));
    ambient = ambient ? approachAmbient(ambient, target, 1 - Math.exp(-dt * 3)) : target;
    sim.street.hour = target.hour;
    rgb(ambient.outside, outside);
    exterior?.palette.tint(outside);
    sky.copy(SKY).multiply(outside);
    fog.color.copy(sky);
    for (const a of areas.values()) {
      const kind = a.layout.kind;
      if (kind === 'cafe' || kind === 'lounge' || kind === 'restroom') {
        const busy = [...actors.values()].some((p) => inRect(a.layout.rect, p.ch.tx, p.ch.ty)) ? 1 : 0;
        a.lit += (busy - a.lit) * (1 - Math.exp(-dt * 3.5));
      } else a.lit = a.room ? a.room.light(now) : 1;
      a.model.palette.tint(rgb(lightOf(a, ambient)));
      a.model.palette.power(a.lit);
      a.model.views.tint(outside);
      const k = a.lit * (0.25 + ambient.night * 0.6);
      // de dia a lâmpada continua acesa, mas quase não ilumina
      const power = a.lit * (0.04 + ambient.night * 0.8) * LAMP;
      a.model.lamps.forEach((l, i) => {
        glow.bulb(l.x, 1.56, l.z, 1.5, '#ffcf7a', k);
        a.model.palette.lamp(i, l.x, 1.5, l.z, power);
      });
    }
    cars.palette.tint(outside);
    if (cars.sync(sim.street.cars, glow, ambient.night, now)) motion = true;
    if (exterior) {
      const { lamps, palette } = exterior;
      if (ambient.night > 0.05) for (const l of lamps) glow.bulb(l.x, 2.85, l.z, 2.4, '#ffd08a', ambient.night);
      // os postes ficam em fila, com o mesmo espaço entre eles
      if (lamps.length > 1) palette.lamp(0, lamps[0].x, 2.75, lamps[0].z, ambient.night * POST, lamps[1].x - lamps[0].x, lamps.length - 1);
      palette.power(0.25 + ambient.night);
      cars.palette.follow(palette);
    }
    if (effects.sync(sim, now, glow)) motion = true;
  };

  /** Cor de multiplicação de uma área (a conta de Lighting.areaColor, da vista em pixel art). */
  const lightOf = (a: Area, amb: Ambient): Rgb => {
    // à noite a sala baixa um pouco, para o abajur aparecer
    if (a.room) return mixRgb(DARK, mixRgb(amb.inside, BLACK, amb.night * 0.2), a.lit);
    if (a.layout.kind === 'corridor') return mixRgb(amb.inside, amb.dim, 0.18);
    return mixRgb(amb.dim, amb.inside, a.lit);
  };

  sun.shadow.autoUpdate = false;
  let shadowKey = '';
  let shadowAt = 0;
  /**
   * A sombra acompanha a câmera: nítida de perto, larga de longe. O mapa é o que mais pesa no quadro, então só é refeito
   * quando a área coberta muda (em passos de 1/8), quando o prédio muda ou, de perto, enquanto alguém se mexe.
   */
  const syncShadow = (moving: boolean) => {
    const half = Math.min(72, Math.max(12, Math.ceil((distance() * 0.52) / 6) * 6));
    const step = half / 8;
    const x = Math.round(controls.target.x / step) * step;
    const z = Math.round(controls.target.z / step) * step;
    const key = `${half}|${x}|${z}|${sim.layoutVersion}|${[...areas.values()].map((a) => a.key).join()}`;
    const t = performance.now();
    if (key === shadowKey && !(moving && t - shadowAt > 60)) return;
    if (key !== shadowKey) {
      const cam = sun.shadow.camera;
      Object.assign(cam, { left: -half, right: half, top: half, bottom: -half, near: 1, far: half * 2 + 60 });
      cam.updateProjectionMatrix();
      sun.target.position.set(x, 0, z);
      sun.position.copy(SUN_DIR).multiplyScalar(half + 30).add(sun.target.position);
    }
    shadowKey = key;
    shadowAt = t;
    sun.shadow.needsUpdate = true;
  };

  // ------------------------------------------------------------------ personagens

  const dropActor = (id: string) => {
    const a = actors.get(id);
    if (!a) return;
    a.body.dispose();
    actors.delete(id);
  };

  const v = new Vector3();
  const toScreen = (x: number, y: number, z: number, out: Vector2): Vector2 => {
    v.set(x, y, z).project(camera);
    // atrás da câmera, a projeção espelha: manda para longe da tela
    if (v.z > 1) return out.set(OFF, OFF);
    return out.set(((v.x + 1) / 2) * viewW, ((1 - v.y) / 2) * viewH);
  };

  const spotAt = new Matrix4();
  const syncPeople = (now: number, dt: number) => {
    mark.visible = false;
    // montar uma pessoa leva quase um quadro: entram aos poucos (ao menos uma por quadro), e a troca de roupa espera a vez
    const until = performance.now() + BUILD_BUDGET;
    let built = false;
    const seen = new Set<string>();
    casting.sync(sim.people());
    blobs.count = 0;
    bodiless.clear();
    for (const ch of sim.people()) {
      if (ch.inside || ch.alpha <= 0.05 || now < ch.hiddenUntil) continue;
      const spot = ch.seated ? sim.spots.get(ch.atSpot) : undefined;
      const at = standOf(ch, spot, spot?.furnitureId ? chairs.get(spot.furnitureId) : undefined);
      seen.add(ch.id);
      let a = actors.get(ch.id);
      const costume = seasonalCostume(season, ch.info.seed);
      const own = casting.of(ch.id);
      const stale = !a || a.body.look !== ch.appearance || a.body.costume !== costume;
      if (stale || a?.who !== own) {
        // com um substituto na tela, o arquivo certo continua sendo pedido
        const who = personReady(own) ? own : stale ? doubleOf(own) : undefined;
        if (!who) {
          // o arquivo dela ainda está chegando
          motion ||= stale;
        } else if (!built || performance.now() < until) {
          built = true;
          builtAt = performance.now();
          dropActor(ch.id);
          a = { ch, who, body: new Person(ch.appearance, who, costume), feet: new Vector2(), head: new Vector2(), depth: 0 };
          people.add(a.body.root);
          actors.set(ch.id, a);
        } else motion = true;
      }
      if (!a) {
        const depth = camera.position.distanceTo(v.set(at.x, 0, at.z));
        const [feet, head] = [toScreen(at.x, 0, at.z, new Vector2()), toScreen(at.x, 1.85, at.z, new Vector2())];
        bodiless.set(ch.id, { ch, feet, head, depth });
        hud.person(ch, { x: head.x, y: head.y, feetX: feet.x, feetY: feet.y, w: pxPerTile(depth) * 0.6, depth });
        continue;
      }
      a.ch = ch;
      if (ch.pose === 'walk' || ch.pose === 'run') motion = true;
      a.body.update(at, ch.pose, ch.held, now / 1000 + (ch.info.seed % 97), dt);
      const p = a.body.root.position;
      if (blobs.count < MAX_BLOBS) blobs.setMatrixAt(blobs.count++, spotAt.makeTranslation(p.x, 0.035, p.z));
      a.depth = camera.position.distanceTo(p);
      a.body.shadow = a.depth < PERSON_SHADOW;
      const area = lightAt(p.x, p.z);
      a.body.light(area && ambient ? rgb(lightOf(area, ambient)) : outside, area ? area.model.palette : exterior?.palette);
      toScreen(p.x, 0, p.z, a.feet);
      toScreen(p.x, a.body.top + 0.1, p.z, a.head);
      hud.person(ch, { x: a.head.x, y: a.head.y, feetX: a.feet.x, feetY: a.feet.y, w: pxPerTile(a.depth) * 0.6, depth: a.depth });
      const selected = selection?.type === 'agent' && selection.id === ch.id;
      if ((selected || hover === ch.id) && (!mark.visible || selected)) {
        mark.visible = true;
        mark.position.x = p.x;
        mark.position.z = p.z;
        mark.material.color.set(selected ? '#7fe3ff' : '#ffffff');
        mark.material.opacity = 0.75 + Math.sin(now / 260) * 0.2;
      }
    }
    blobs.instanceMatrix.needsUpdate = true;
    for (const id of [...actors.keys()]) if (!seen.has(id)) dropActor(id);
  };

  // ------------------------------------------------------------------ telas e placas

  /** Tela do monitor: a mesma regra da vista em pixel art (Renderer.deskScreen). */
  const screenOf = (room: RoomState | undefined, seat: string | undefined): ScreenMode => {
    if (room && room.light(sim.now) < 0.3) return 'off';
    const owner = seat ? sim.spots.ownerOf(seat) : undefined;
    const ch = owner ? sim.chars.get(owner) : undefined;
    if (!ch || ch.leaving) return 'off';
    if (ch.mode === 'wait') return 'alert';
    if (ch.atSpot !== seat) return 'idle';
    return ch.mode === 'work' ? screenModeFor(ch.info.activity?.kind) : ch.mode === 'shell' ? 'progress' : 'idle';
  };

  const syncModels = (now: number, dt: number) => {
    const at = direction(azimuth(), 0);
    low = Math.asin((camera.position.y - controls.target.y) / (distance() || 1)) < (low ? LOW + 0.04 : LOW);
    const far = distance() > 70;
    const football = sim.social.tvScreen();
    const arcade = sim.social.arcadeSeed();
    const tv: LiveState['tv'] = football ?? { mode: TV[Math.floor(now / 9000) % TV.length], seed: 5 };
    for (const a of areas.values()) {
      a.model.update(at, low, dt);
      a.model.doors(sim.stallBusy, dt);
      const { x, y, w } = a.layout.rect;
      a.model.leaves.forEach((leaf, i) => {
        const door = (leaf.id === 'entrance' ? sim.entrance : sim.elevators[i >> 1])?.door ?? 0;
        leaf.node.position.x = leaf.x + leaf.dx * door;
        leaf.node.position.z = leaf.z + leaf.dz * door;
      });
      const anim = a.room ? buildAnim(a.room.phase, a.room.progress(now)) : null;
      if (anim) {
        if (anim.mode !== 'none') motion = true;
        // ponytail: a sala sobe em bloco; móvel a móvel, como no 2D, pediria uma malha por móvel
        a.model.root.scale.y = Math.max(0.001, anim.walls);
        a.model.root.visible = anim.floor > 0.05;
      }
      // de longe as telas são meia dúzia de pixels: basta uma troca de vez em quando
      a.model.draw(now, far || Math.hypot(x + w / 2 - controls.target.x, y + 7 - controls.target.z) > 26 ? 900 : 200, {
        screen: (seat) => screenOf(a.room, seat),
        tv,
        arcade: { mode: arcade === null ? 'idle' : 'game', seed: arcade ?? 3 },
        board: a.room?.board ?? [],
      });
      if (a.id.startsWith('shell:') || a.layout.kind === 'corridor' || a.room?.ghost) continue;
      toScreen(x + w / 2, WALL_H + 0.15, y + 2, pin);
      hud.area(a.id, a.room, pin.x, pin.y);
    }
  };
  const pin = new Vector2();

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
    userMoved = true;
    follow = o.follow ? id : null;
    const at = standOf(ch);
    const far = distance() > 20;
    goal = { target: new Vector3(at.x, 0.95, at.z), distance: Math.min(distance(), 13), ...(far ? ROOM : {}) };
    wake();
  };

  const focusRoom = (id: string) => {
    const room = sim.rooms.get(id);
    if (!room?.present) return;
    userMoved = true;
    follow = null;
    const { x, y, w, h } = room.layout.rect;
    goal = { target: new Vector3(x + w / 2, LOOK_Y, y + h / 2 + 0.5), distance: fitOf({ x: w + 0.4, y: 2.3, z: h - 2.4 }, ROOM), ...ROOM };
    wake();
  };

  const caster = new Raycaster();
  const shown = (o: Object3D | null): boolean => !o || (o.visible && shown(o.parent));
  /** O primeiro pedaço à vista da área que o raio encontra (o Raycaster não olha `visible`). */
  const nearest = (a: Area) => caster.intersectObject(a.model.root, true).find((h) => shown(h.object));
  /**
   * A cabeça está atrás de um móvel ou de uma parede? (Monitor na frente do corpo não conta: ele ainda está à vista.)
   * ponytail: testa os triângulos da área da pessoa, então só no clique; para valer no cursor, pede uma BVH.
   */
  const covered = (a: Actor): boolean => {
    const p = a.body.root.position;
    const area = areaAt(p.x, p.z);
    if (!area) return false;
    const to = p.clone().setY(a.body.top - 0.12).sub(camera.position);
    caster.set(camera.position, to.clone().normalize());
    caster.far = to.length() - 0.35;
    const hit = !!nearest(area);
    caster.far = Infinity;
    return hit;
  };

  const aim = (x: number, y: number) => caster.setFromCamera(new Vector2((x / viewW) * 2 - 1, 1 - (y / viewH) * 2), camera);
  /** Sala do que está sob o cursor: piso, móvel, parede ou placa. */
  const roomIdAt = (x: number, y: number): string | null => {
    aim(x, y);
    let best: Area | undefined;
    let depth = Infinity;
    for (const a of areas.values()) {
      const d = nearest(a)?.distance ?? Infinity;
      if (d < depth) [best, depth] = [a, d];
    }
    return best?.room && !best.room.ghost ? best.room.id : null;
  };

  const pick = (x: number, y: number, click = false): Hit => {
    let best: string | null = null;
    let depth = Infinity;
    for (const [id, a] of [...actors, ...bodiless]) {
      if (a.feet.x === OFF || a.head.x === OFF) continue;
      // distância do cursor ao segmento pés–cabeça, com a largura do corpo na escala da tela
      const len = a.feet.distanceTo(a.head) || 1;
      const t = Math.min(1, Math.max(0, ((x - a.feet.x) * (a.head.x - a.feet.x) + (y - a.feet.y) * (a.head.y - a.feet.y)) / (len * len)));
      const off = Math.hypot(x - a.feet.x - (a.head.x - a.feet.x) * t, y - a.feet.y - (a.head.y - a.feet.y) * t);
      const own = actors.get(id);
      if (off < Math.max(7, len * 0.26) && a.depth < depth && !(click && own && covered(own))) {
        depth = a.depth;
        best = id;
      }
    }
    if (best) return { type: 'agent', id: best };
    const room = click ? roomIdAt(x, y) : null;
    return room ? { type: 'room', id: room } : null;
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
  let down: { x: number; y: number; button: number } | null = null;
  const input = () => {
    lastInput = performance.now();
    wake();
  };
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      input();
      down = e.isPrimary && e.button !== 1 ? { ...local(e), button: e.button } : null;
    },
    { signal },
  );
  canvas.addEventListener('pointercancel', () => void (down = null), { signal });
  canvas.addEventListener(
    'pointerup',
    (e) => {
      const at = local(e);
      const click = down && Math.hypot(at.x - down.x, at.y - down.y) < 5 ? down.button : -1;
      down = null;
      if (click < 0) return;
      const hit = pick(at.x, at.y, true);
      // botão direito parado: menu da sala (o `contextmenu` do sistema sai antes de saber se é arrasto)
      if (click === 2) {
        const id = hit?.type === 'agent' ? sim.chars.get(hit.id)?.roomId : hit?.id;
        if (id && sim.rooms.has(id)) menuCbs.forEach((cb) => cb(id, { x: e.clientX, y: e.clientY }));
        return;
      }
      setSelection(hit);
      if (hit?.type === 'agent') pickCbs.forEach((cb) => cb(hit.id));
    },
    { signal },
  );
  canvas.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
  canvas.addEventListener('wheel', input, { signal, passive: true });
  canvas.addEventListener(
    'pointermove',
    (e) => {
      input();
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
  const overview = () => {
    userMoved = false;
    home();
    wake();
  };
  window.addEventListener(
    'keydown',
    (e) => {
      const t = e.target as HTMLElement | null;
      if (suspended || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable || t.getAttribute?.('role') === 'radio')) return;
      if (modalOpen(t)) return;
      const act: (() => void) | undefined = {
        arrowleft: () => panBy(-1, 0),
        a: () => panBy(-1, 0),
        arrowright: () => panBy(1, 0),
        d: () => panBy(1, 0),
        arrowup: () => panBy(0, -1),
        w: () => panBy(0, -1),
        arrowdown: () => panBy(0, 1),
        s: () => panBy(0, 1),
        q: () => turnBy(-Math.PI / 8),
        e: () => turnBy(Math.PI / 8),
        '+': () => zoomBy(1.25),
        '=': () => zoomBy(1.25),
        '-': () => zoomBy(0.8),
        _: () => zoomBy(0.8),
        '0': overview,
      }[e.key.toLowerCase()];
      if (!act) return;
      e.preventDefault();
      input();
      act();
    },
    { signal },
  );

  // ------------------------------------------------------------------ dados e laço

  const onSnapshot = () => {
    const full = store.snapshot;
    if (!full) return;
    const snap = project ? onlyProject(full, project) : full;
    try {
      if (playback) sim.applySnapshot(rebaseSnapshot(snap, worldNow - snap.serverTime), worldNow);
      else sim.applySnapshot(snap, Date.now());
    } catch (err) {
      console.error('[world3d]', err);
    }
  };
  const offSnapshot = store.on('snapshot', onSnapshot);
  onSnapshot();
  document.fonts?.addEventListener?.('loadingdone', () => hud.resetCaches(), { signal });

  /** O mesmo console de depuração da vista 2D (`habblaud.world.debug`), com os atalhos de câmera refeitos para o 3D. */
  const makeDebug = () => ({
    ...createDebug(sim, clock as unknown as Renderer, new Camera(), () => {}),
    lookAt: (tx: number, ty: number, zoom = 3, azimuth = ROOM.azimuth, elevation = ROOM.elevation) => {
      userMoved = true;
      follow = null;
      goal = { target: new Vector3(tx, LOOK_Y, ty), distance: pxPerTile(1) / (TILE * zoom), azimuth, elevation };
      glide(1);
    },
    lookAtRoom: (key: string) => {
      const room = present().find((r) => r.id === key || r.info.name === key);
      if (room) focusRoom(room.id);
    },
  });
  let debug = makeDebug();
  /** Recomeça a simulação do zero (timelapse ou troca de projeto): a mesma regra de world/index.ts. */
  const rebuild = () => {
    sim.social.wallets.save(Date.now());
    sim = new Sim(art, () => options, playback ? null : undefined, { cars: true });
    for (const id of [...actors.keys()]) dropActor(id);
    for (const a of areas.values()) a.model.dispose();
    areas.clear();
    chairsAt = -1;
    framedCols = -1;
    hud.destroy();
    hud = new Hud(canvas, sim);
    cues = new SoundCues(sim, ear);
    debug = makeDebug();
    setHover(null);
  };

  const frame = (now: number, dt: number, realDt: number) => {
    resize();
    motion = false;
    sim.update(dt, now);
    const events = sim.social.events;
    if (!playback) for (const e of events) for (const cb of socialCbs) cb(e);
    events.length = 0;
    syncAreas();
    const followed = follow ? sim.person(follow) : undefined;
    if (follow && !followed) follow = null;
    if (followed) {
      const at = standOf(followed);
      goal = { ...(goal ?? { distance: distance() }), target: new Vector3(at.x, 0.95, at.z) };
    }
    const from = camera.position.clone();
    if (goal) glide(1 - Math.exp(-realDt * 7));
    else controls.update(realDt);
    // o alvo não sai do terreno: a câmera volta junto, para não girar
    const t = controls.target.clone();
    clampTarget(controls.target);
    camera.position.add(controls.target).sub(t);
    camera.updateMatrixWorld();
    cameraMoved = from.distanceTo(camera.position) > 1e-3;
    const d = distance();
    fog.near = Math.max(70, d * 1.3);
    fog.far = fog.near * 2.4;
    const far = fog.far + 20;
    const near = Math.max(0.5, d * 0.04);
    if (Math.abs(camera.far - far) > 1 || Math.abs(camera.near - near) > 0.05) {
      camera.far = far;
      camera.near = near;
      camera.updateProjectionMatrix();
    }
    hud.begin(viewW, viewH, Math.min(2, window.devicePixelRatio || 1), pxPerTile(d));
    glow.begin(camera.quaternion, camera.position);
    syncLight(now, realDt);
    glow.end();
    syncPeople(now, dt);
    syncModels(now, dt);
    syncShadow(d < PERSON_SHADOW || motion);
    if (hud.particles.count) motion = true;
    if (selection?.type === 'agent' && !sim.chars.has(selection.id)) setSelection(null);
    if (selection?.type === 'room' && !sim.rooms.has(selection.id)) setSelection(null);
    // máquina que já desceu um degrau fica mais tempo na malha simples
    detail.cell = (meter.level === 2 ? COARSE : COARSE * 1.5) / pxPerTile(d);
    closeUp.value = reliefAt(pxPerTile(d) * renderer.getPixelRatio());
    renderer.info.reset();
    if (post && meter.level === 2 && !options.powerSave) post.render(scene, camera);
    else {
      post?.free();
      renderer.render(scene, camera);
    }
    hud.draw(now, dt, options, { agent: selection?.type === 'agent' ? selection.id : null, hover });
    if (soundCbs.size && !playback) {
      ear.setView(viewW, viewH, 1);
      ear.zoom = Math.max(0.25, pxPerTile(d) / TILE);
      ear.x = controls.target.x * TILE;
      ear.y = controls.target.z * TILE;
      cues.update(now, (c) => soundCbs.forEach((cb) => cb(c)));
    }
  };

  /** Abaixo de 30 quadros por segundo, dorme num timer (o mesmo ritmo da vista em pixel art). */
  const schedule = (cap: number) => {
    if (sleepsBetweenFrames(cap))
      timer = setTimeout(() => {
        timer = 0;
        raf = requestAnimationFrame(loop);
      }, Math.max(0, 1000 / cap - 1000 / 60));
    else raf = requestAnimationFrame(loop);
  };
  const wake = () => {
    if (!timer || suspended) return;
    clearTimeout(timer);
    timer = 0;
    raf = requestAnimationFrame(loop);
  };

  /** Quadros seguidos com erro: um tropeço passa, mas tela parada volta para a vista de sempre. */
  let failed = 0;
  /** Quando a placa de vídeo parou (0 = funcionando). */
  let lostAt = 0;
  /** Quadros sem desenhar, para saber se quem está lento é o navegador (Meter.judge). */
  let probe: number[] | null = null;
  /** O 3D acabou: só falta recarregar em pixel art, quando não houver texto por mandar. */
  let over = false;
  let notice: HTMLButtonElement | null = null;
  const quit = () => {
    over = true;
    pause(true);
    if (!unsaved()) return leave3d();
    if (!notice) {
      notice = Object.assign(document.createElement('button'), { className: 'ui-btn ui-stopped', type: 'button', textContent: tr('O 3D parou. Mande o que está escrevendo, ou clique para recarregar sem mandar') });
      notice.setAttribute('role', 'alert');
      notice.addEventListener('click', leave3d);
      (document.getElementById('ui') ?? document.body).append(notice);
    }
    setTimeout(quit, 2000);
  };
  const loop = (ts: number) => {
    if (probe) {
      probe.push(ts - lastTs);
      lastTs = ts;
      if (probe.length < PROBE) {
        raf = requestAnimationFrame(loop);
        return;
      }
      const hopeless = meter.judge(probe);
      probe = null;
      if (hopeless && !unsaved()) {
        console.warn('[world3d] máquina sem folga para o 3D');
        return quit();
      }
    }
    const cap = frameCapFor({
      uiCap: frameCap,
      active: cameraMoved || !!goal || !!playback || performance.now() - lastInput < ACTIVE_GRACE_MS,
      focused: document.hasFocus(),
      powerSave: !!options.powerSave,
      motion,
    });
    schedule(cap);
    if (cap && !sleepsBetweenFrames(cap) && lastTs && ts - lastTs < 1000 / cap - 2) return;
    const realDt = lastTs ? Math.min(0.25, Math.max(0, (ts - lastTs) / 1000)) : 1 / 60;
    lastTs = ts;
    const dt = realDt * (playback ? Math.max(0, playback.scale()) : 1);
    if (playback) worldNow += dt * 1000;
    try {
      frame(playback ? worldNow : Date.now(), dt, realDt);
      failed = 0;
      // sem a placa de vídeo, a biblioteca deixa de desenhar sem avisar
      lostAt = renderer.getContext().isContextLost() ? lostAt || ts : 0;
      if (ts - builtAt < SETTLE) meter.reset();
      // escritório parado desenha devagar de propósito: esse quadro não diz nada
      else if (!(cap && cap < 30) && meter.push(realDt * 1000, cap ? 1000 / cap : 0)) probe = [];
      if (!lostAt || ts - lostAt < MAX_LOST) return;
    } catch (err) {
      console.error('[world3d]', err);
      if (++failed < MAX_FAILED) return;
    }
    quit();
  };

  /** Aba escondida ou cidade aberta: para, e na volta a simulação recupera o tempo que passou. */
  const pause = (on: boolean) => {
    cancelAnimationFrame(raf);
    clearTimeout(timer);
    timer = 0;
    probe = null;
    if (on || over) {
      awayAt ||= Date.now();
      setHover(null);
      return;
    }
    if (awayAt && Date.now() - awayAt > 5000) sim.fastForward(playback ? worldNow : Date.now());
    awayAt = 0;
    lastTs = 0;
    lostAt = 0;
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
    onSound: on(soundCbs),
    onRoomContextMenu: on(menuCbs),
    focusAgent,
    focusRoom,
    overview,
    zoomBy: (factor) => {
      zoomBy(factor);
      wake();
    },
    getOptions: () => ({ ...options }),
    setOptions: (o) => {
      options = { ...options, ...o };
      if (o.followSelected !== undefined) follow = o.followSelected && selection?.type === 'agent' ? selection.id : null;
      wake();
    },
    screenPositionOf: (id) => {
      const a = actors.get(id) ?? bodiless.get(id);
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
      if (root === project) return;
      project = root;
      rebuild();
      onSnapshot();
      overview();
    },
    setPlayback: (p) => {
      playback = p;
      worldNow = p ? p.clock() : 0;
      rebuild();
    },
    setSuspended: (off) => {
      if (off === suspended) return;
      suspended = off;
      hud.canvas.hidden = off;
      pause(off || document.hidden);
    },
    setFrameCap: (fps) => {
      frameCap = Math.max(0, fps);
      wake();
    },
    destroy: () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      abort.abort();
      offSnapshot();
      controls.dispose();
      for (const id of [...actors.keys()]) dropActor(id);
      for (const a of areas.values()) a.model.dispose();
      exterior?.dispose();
      cars.dispose();
      effects.dispose();
      glow.dispose();
      post?.dispose();
      hud.destroy();
      renderer.dispose();
    },
    get debug() {
      return debug;
    },
    /** Peso do último quadro, para as medições. */
    stats: () => ({
      ...renderer.info.render,
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
      dpr: renderer.getPixelRatio(),
      level: meter.level,
      post: !!post,
      view: [viewW, viewH],
      areas: areas.size,
      rooms: present().length,
      people: actors.size,
      render: () => (frame(Date.now(), 1 / 60, 1 / 60), renderer.getContext()),
      renderer,
      scene,
    }),
  };
}
