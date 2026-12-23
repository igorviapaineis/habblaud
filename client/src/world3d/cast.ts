// Quem é quem: a pessoa pronta mais parecida com a aparência que o agente já tinha. Só contas, sem nada de desenho.
import { Color } from 'three';
import type { Appearance } from '../art/api';
import { hash32 } from '../../../shared/hash';

export interface Actor {
  file: string;
  look: 'f' | 'm';
  /** Tom médio da pele e do cabelo na foto (medidos por scripts/assets3d/people.mjs). */
  skin: string;
  hair: string;
  /** Cabelos do escritório que lembram o dela. */
  styles: readonly Appearance['hairStyle'][];
  tops: readonly Appearance['topStyle'][];
  beard?: boolean;
  cap?: boolean;
}

export const CAST: readonly Actor[] = [
  { file: 'Business_Female_01', look: 'f', skin: '#94613c', hair: '#19140e', styles: ['short', 'buzz', 'side_part'], tops: ['jacket', 'shirt_tie'] },
  { file: 'Business_Female_02', look: 'f', skin: '#a47659', hair: '#8f7a5c', styles: ['bob', 'short'], tops: ['jacket', 'sweater'] },
  { file: 'Pilot_Female_02', look: 'f', skin: '#94613c', hair: '#171410', styles: ['bun', 'short', 'ponytail', 'buzz'], tops: ['blouse', 'polo', 'tshirt'] },
  { file: 'Female_Adult_01', look: 'f', skin: '#b48564', hair: '#a47d59', styles: ['ponytail', 'pigtails'], tops: ['blouse', 'polo'] },
  { file: 'Female_Adult_02', look: 'f', skin: '#c1896c', hair: '#221711', styles: ['ponytail', 'pigtails', 'bun'], tops: ['sweater', 'shirt_tie'] },
  { file: 'Female_Adult_08', look: 'f', skin: '#b98665', hair: '#1f1712', styles: ['long', 'wavy'], tops: ['tshirt', 'hoodie'] },
  { file: 'Female_Adult_11', look: 'f', skin: '#bc855a', hair: '#221913', styles: ['bun', 'curly', 'afro'], tops: ['sweater'] },
  { file: 'Female_Adult_13', look: 'f', skin: '#b98864', hair: '#ae8c66', styles: ['short', 'spiky', 'mohawk', 'side_part'], tops: ['tshirt', 'jacket', 'polo'] },
  { file: 'Female_Adult_14', look: 'f', skin: '#b58361', hair: '#35271e', styles: ['bob', 'short', 'wavy'], tops: ['sweater', 'jacket'] },
  { file: 'Female_Adult_15', look: 'f', skin: '#9f6a4e', hair: '#563b2f', styles: ['long', 'wavy', 'curly'], tops: ['blouse', 'shirt_tie'] },
  { file: 'Female_Adult_17', look: 'f', skin: '#c38f6c', hair: '#967049', styles: ['bun', 'ponytail'], tops: ['tshirt', 'blouse'] },
  { file: 'Female_Party_02', look: 'f', skin: '#c08554', hair: '#251b12', styles: ['afro', 'curly', 'wavy'], tops: ['tshirt', 'blouse', 'hoodie'] },
  { file: 'Business_Male_05', look: 'm', skin: '#a06c4a', hair: '#2d1f17', styles: ['short', 'buzz', 'side_part'], tops: ['jacket', 'shirt_tie'] },
  { file: 'Business_Male_07', look: 'm', skin: '#cb8866', hair: '#8f929b', styles: ['bald', 'buzz'], tops: ['shirt_tie'] },
  { file: 'Male_Adult_02', look: 'm', skin: '#be9170', hair: '#231a13', styles: ['side_part', 'wavy', 'short'], tops: ['sweater'] },
  { file: 'Male_Adult_04', look: 'm', skin: '#8d5e42', hair: '#1e1713', styles: ['afro', 'curly'], tops: ['jacket', 'hoodie', 'tshirt'], beard: true },
  { file: 'Male_Adult_06', look: 'm', skin: '#c18a6a', hair: '#3a281c', styles: ['wavy', 'long', 'bob', 'curly'], tops: ['sweater', 'tshirt'] },
  { file: 'Male_Adult_08', look: 'm', skin: '#b37c5b', hair: '#21170f', styles: ['short', 'spiky', 'mohawk'], tops: ['polo', 'shirt_tie', 'blouse'] },
  { file: 'Male_Adult_09', look: 'm', skin: '#c4936e', hair: '#241f1c', styles: ['ponytail', 'bun', 'long'], tops: ['tshirt'] },
  { file: 'Male_Adult_12', look: 'm', skin: '#533323', hair: '#17130f', styles: ['buzz', 'short', 'bald'], tops: ['jacket', 'tshirt'] },
  { file: 'Male_Adult_16', look: 'm', skin: '#c89576', hair: '#a98863', styles: ['short', 'buzz', 'spiky', 'side_part'], tops: ['tshirt', 'polo'] },
  { file: 'Male_Adult_17', look: 'm', skin: '#784f2e', hair: '#181714', styles: ['short', 'buzz'], tops: ['hoodie', 'jacket'], beard: true, cap: true },
  { file: 'Male_Adult_20', look: 'm', skin: '#af7c64', hair: '#372118', styles: ['short', 'side_part', 'buzz'], tops: ['hoodie', 'sweater'] },
];

/** Cada tom de pele do escritório como ele sai numa foto: mais escuro e menos rosa que o do desenho. */
const FLESH: readonly (readonly [drawn: string, real: string])[] = [
  ['#ffe2cc', '#d2a283'],
  ['#f6cfb0', '#c89576'],
  ['#eab894', '#b98360'],
  ['#d69f78', '#a5704d'],
  ['#bd8560', '#8d5e3f'],
  ['#9a6444', '#724930'],
  ['#7a4a31', '#573625'],
  ['#5a3623', '#44291c'],
];

const [a, b] = [new Color(), new Color()];
const apart = (x: string, y: string) => {
  a.set(x);
  b.set(y);
  return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
};
const light = (hex: string) => {
  a.set(hex);
  return 0.2126 * a.r + 0.7152 * a.g + 0.0722 * a.b;
};

export const fleshOf = (skin: string): string => FLESH.reduce((x, y) => (apart(y[0], skin) < apart(x[0], skin) ? y : x))[1];

/** Quanto a pele de `p` muda para chegar ao tom do agente (1 = nada), em cada canal de luz. */
export function toneOf(p: Actor, skin: string): Color {
  const [to, from] = [new Color(fleshOf(skin)), new Color(p.skin)];
  const k = (x: number, y: number) => Math.min(1.75, Math.max(0.14, x / y));
  return to.setRGB(k(to.r, from.r), k(to.g, from.g), k(to.b, from.b));
}

/** Quanto menor, mais parecida. A roupa só desempata (a cor dela é a do agente), e a pele é acertada depois (toneOf). */
function distance(p: Actor, q: Appearance): number {
  const beard = !!q.facialHair && q.facialHair !== 'none' && q.facialHair !== 'stubble';
  const cap = q.accessory === 'cap' || q.accessory === 'beanie';
  return (
    (p.look === q.look ? 0 : 99) +
    Math.abs(Math.log(light(p.skin) / light(fleshOf(q.skin)))) * 1.1 +
    apart(p.hair, q.hair) * 1.2 +
    (p.styles.includes(q.hairStyle) ? 0 : 0.25) +
    (p.tops.includes(q.topStyle) ? 0 : 0.12) +
    (beard === !!p.beard ? 0 : 0.1) +
    (cap === !!p.cap ? 0 : 0.15)
  );
}

/** Preço de repetir alguém que já está na sala: só quando os outros são bem menos parecidos. */
const TWIN = 2;

/**
 * Sempre a mesma pessoa para a mesma aparência e a mesma turma. Quem fica quase empatado é sorteado, para o escritório ter
 * mais gente; `taken` diz quantas vezes cada um já aparece na sala.
 */
export function castFor(q: Appearance, taken?: ReadonlyMap<string, number>): Actor {
  const cost = (p: Actor) => distance(p, q) + (hash32(`${p.file}|${q.skin}|${q.hair}|${q.hairStyle}|${q.top}`) / 2 ** 32) * 0.12 + (taken?.get(p.file) ?? 0) * TWIN;
  return CAST.map((p) => ({ p, d: cost(p) })).sort((x, y) => x.d - y.d)[0].p;
}

interface Member {
  id: string;
  roomId: string;
  appearance: Appearance;
  info: { kind: string };
}

const KEY = 'habblaud:cast3d';
/** Rostos guardados: os mais antigos dão lugar aos novos. */
const KEEP = 300;

/** O que muda o rosto: quem troca de cabelo ou de pele no editor ganha outro. */
const traits = (q: Appearance): number => hash32(`${q.look}|${q.skin}|${q.hair}|${q.hairStyle}|${q.facialHair ?? ''}`);

/**
 * O elenco do prédio. Quem já ganhou um rosto fica com ele: a chegada de um colega não troca o de ninguém, e `store` guarda
 * a escolha neste navegador (o rosto depende de quem estava na sala, então recalcular daria outro).
 */
export class Casting {
  private readonly roles = new Map<string, { look: Appearance; roomId: string; actor: Actor }>();
  private saved: [id: string, traits: number, file: string][] = [];

  constructor(private readonly store: Pick<Storage, 'getItem' | 'setItem'> | null = null) {
    try {
      const list: unknown = JSON.parse(store?.getItem(KEY) ?? '[]');
      if (Array.isArray(list)) this.saved = list.filter((x) => Array.isArray(x) && x.length === 3);
    } catch {
      // guardado por outra versão ou estragado: começa de novo
    }
  }

  /** Dá um rosto a quem ainda não tem. Os da casa escolhem antes das visitas, sempre na mesma ordem. */
  sync(people: Iterable<Member>): void {
    const fresh: Member[] = [];
    const here = new Set<string>();
    for (const p of people) {
      here.add(p.id);
      const role = this.roles.get(p.id);
      if (role) role.roomId = p.roomId;
      if (role?.look !== p.appearance) fresh.push(p);
    }
    for (const id of this.roles.keys()) if (!here.has(id)) this.roles.delete(id);
    if (!fresh.length) return;
    for (const p of fresh) this.roles.delete(p.id);
    const keptOf = (p: Member): Actor | undefined => {
      const mine = this.saved.find((x) => x[0] === p.id && x[1] === traits(p.appearance));
      return mine && CAST.find((a) => a.file === mine[2]);
    };
    const kept = new Map(fresh.map((p) => [p.id, keptOf(p)]));
    // quem já tem rosto guardado vem antes: o novato é que desvia dele
    fresh.sort((x, y) => Number(!kept.get(x.id)) - Number(!kept.get(y.id)) || Number(x.info.kind === 'sub') - Number(y.info.kind === 'sub') || (x.id < y.id ? -1 : 1));
    for (const { id, roomId, appearance, info } of fresh) {
      const taken = new Map<string, number>();
      for (const r of this.roles.values()) if (r.roomId === roomId) taken.set(r.actor.file, (taken.get(r.actor.file) ?? 0) + 1);
      const actor = kept.get(id) ?? castFor(appearance, taken);
      this.roles.set(id, { look: appearance, roomId, actor });
      // a visita não volta com o mesmo id
      if (!kept.get(id) && info.kind !== 'sub') this.saved = [...this.saved.filter((x) => x[0] !== id), [id, traits(appearance), actor.file] as (typeof this.saved)[number]].slice(-KEEP);
    }
    try {
      this.store?.setItem(KEY, JSON.stringify(this.saved));
    } catch {
      // sem espaço ou sem permissão: vale só até recarregar
    }
  }

  of(id: string): Actor {
    return this.roles.get(id)!.actor;
  }
}
