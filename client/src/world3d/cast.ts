// Quem é quem: a pessoa pronta mais parecida com a aparência que o agente já tinha. Só contas, sem nada de desenho.
import { Color } from 'three';
import type { Appearance } from '../art/api';
import { hash32 } from '../../../shared/hash';

interface Actor {
  file: string;
  look: 'f' | 'm';
  skin: string;
  hair: string;
  /** Cabelos do escritório que lembram o dela. */
  styles: readonly Appearance['hairStyle'][];
  tops: readonly Appearance['topStyle'][];
  beard?: boolean;
}

const CAST: readonly Actor[] = [
  { file: 'Female_Adult_01', look: 'f', skin: '#e2b394', hair: '#b98f58', styles: ['ponytail', 'long', 'bun'], tops: ['blouse', 'polo'] },
  { file: 'Female_Adult_14', look: 'f', skin: '#dba98a', hair: '#3b2a20', styles: ['bob', 'short', 'wavy'], tops: ['sweater', 'jacket'] },
  { file: 'Male_Adult_04', look: 'm', skin: '#a5714f', hair: '#1f1713', styles: ['afro', 'curly'], tops: ['jacket', 'hoodie', 'tshirt'], beard: true },
  { file: 'Male_Adult_08', look: 'm', skin: '#d29b78', hair: '#3f2d20', styles: ['short', 'spiky', 'side_part', 'buzz'], tops: ['polo', 'shirt_tie', 'blouse', 'sweater'] },
];

const [a, b] = [new Color(), new Color()];
const apart = (x: string, y: string) => {
  a.set(x);
  b.set(y);
  return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
};

/** Quanto menor, mais parecida. O tom de pele pesa mais que o cabelo, e a roupa só desempata (a cor dela é a do agente). */
function distance(p: Actor, q: Appearance): number {
  const beard = !!q.facialHair && q.facialHair !== 'none' && q.facialHair !== 'stubble';
  return (p.look === q.look ? 0 : 9) + apart(p.skin, q.skin) * 2 + apart(p.hair, q.hair) + (p.styles.includes(q.hairStyle) ? 0 : 0.25) + (p.tops.includes(q.topStyle) ? 0 : 0.12) + (beard === !!p.beard ? 0 : 0.1);
}

/** Sempre a mesma pessoa para a mesma aparência; quem fica quase empatado é sorteado, para o escritório ter mais gente. */
export function castFor(q: Appearance): { file: string; look: 'f' | 'm' } {
  const luck = (p: Actor) => (hash32(`${p.file}|${q.skin}|${q.hair}|${q.hairStyle}|${q.top}`) / 2 ** 32) * 0.12;
  return CAST.map((p) => ({ p, d: distance(p, q) + luck(p) })).sort((x, y) => x.d - y.d)[0].p;
}
