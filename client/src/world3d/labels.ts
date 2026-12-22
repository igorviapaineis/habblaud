// Etiquetas e balões do protótipo 3D: elementos HTML por cima do canvas (textos nítidos em qualquer zoom), com os
// mesmos textos e a mesma regra de quando aparecer da vista em pixel art.
import type { WorldOptions } from '../world/api';
import { callsText, waitBubbleText } from '../world/render/overlay';
import type { Character } from '../world/sim/character';

const RECENT_MS = 4000;
const BASE = 'position:absolute;left:0;top:0;white-space:nowrap;will-change:transform;';
const TONES = {
  alert: 'background:#ffcf4a;border-color:#c58f10;color:#3b2a00;font-weight:700',
  call: 'background:#ffe08a;border-color:#c58f10;color:#3b2a00;font-weight:700',
  info: 'background:#fffdf8;border-color:#cdbfa8;color:#33291f;font-weight:500',
} as const;

export interface Bubble {
  tone: keyof typeof TONES;
  icon: string;
  text: string;
}

/** O balão de um agente agora, ou null. Pura. */
export function bubbleOf(ch: Character, now: number, mode: WorldOptions['bubbles'], picked: boolean): Bubble | null {
  if (mode === 'none') return null;
  if (ch.urgent) return { tone: 'alert', icon: '✋', text: waitBubbleText(ch.info.waitingFor) };
  if (ch.bubbleText && now < ch.bubbleUntil) return { tone: 'info', icon: ch.bubbleIcon, text: ch.bubbleText };
  if (ch.sayText && now < ch.sayUntil && !ch.leaving) return { tone: 'info', icon: '', text: ch.sayText };
  const act = ch.info.activity;
  const recent = ch.activityChangedAt > 0 && now - ch.activityChangedAt < RECENT_MS;
  if (ch.mode === 'wait' && !ch.leaving && !(act && recent)) return { tone: 'call', icon: '✋', text: picked ? callsText(ch.calls) : '' };
  if (!act || ch.leaving) return null;
  return picked || recent || (mode === 'all' && ch.mode === 'work') ? { tone: 'info', icon: act.icon, text: act.text } : null;
}

interface Item {
  name: HTMLElement;
  bubble: HTMLElement;
  seen: number;
  /** O que está desenhado; começa em '?' para o primeiro quadro estilizar até o balão vazio (sem estilo, ele mede a tela toda). */
  nameKey: string;
  bubbleKey: string;
  /** Pé do bloco (nome embaixo, balão em cima) e o tamanho dele, medido só quando o texto muda. */
  x: number;
  y: number;
  w: number;
  nameH: number;
  h: number;
}

export class Labels {
  readonly root = document.createElement('div');
  private readonly items = new Map<string, Item>();
  private frame = 0;

  constructor(after: HTMLElement) {
    this.root.setAttribute('aria-hidden', 'true');
    this.root.style.cssText = 'position:fixed;inset:0;overflow:hidden;pointer-events:none;font:12px/1.3 system-ui,-apple-system,Roboto,sans-serif';
    after.after(this.root);
  }

  begin(): void {
    this.frame++;
  }

  /** `at` = acima da cabeça, em px CSS. */
  put(ch: Character, at: { x: number; y: number }, showName: boolean, bubble: Bubble | null, picked: boolean): void {
    let it = this.items.get(ch.id);
    if (!it) {
      it = { name: document.createElement('div'), bubble: document.createElement('div'), seen: 0, nameKey: '?', bubbleKey: '?', x: 0, y: 0, w: 0, nameH: 0, h: 0 };
      this.root.append(it.name, it.bubble);
      this.items.set(ch.id, it);
    }
    it.seen = this.frame;
    it.x = Math.round(at.x);
    it.y = Math.round(at.y);
    const name = showName || picked ? (ch.info.codexProfileName ?? ch.info.name) : '';
    const nameKey = `${name}|${picked}|${ch.urgent}`;
    const bubbleKey = bubble ? `${bubble.tone}|${bubble.icon}|${bubble.text}` : '';
    const changed = nameKey !== it.nameKey || bubbleKey !== it.bubbleKey;
    if (nameKey !== it.nameKey) {
      it.nameKey = nameKey;
      it.name.textContent = name;
      it.name.style.cssText = `${BASE}padding:2px 8px;border-radius:9px;color:#fff;font-weight:600;display:${name ? 'block' : 'none'};background:${picked ? 'rgba(18,96,140,.95)' : ch.urgent ? 'rgba(120,78,0,.92)' : 'rgba(22,26,38,.78)'}`;
    }
    if (bubbleKey !== it.bubbleKey) {
      it.bubbleKey = bubbleKey;
      it.bubble.textContent = bubble ? `${bubble.icon} ${bubble.text}`.trim() : '';
      it.bubble.style.cssText = `${BASE}max-width:300px;overflow:hidden;text-overflow:ellipsis;padding:5px 10px;border-radius:12px;border:1.5px solid;box-shadow:0 3px 9px rgba(40,24,10,.28);display:${bubble ? 'block' : 'none'};${bubble ? TONES[bubble.tone] : ''}`;
    }
    if (changed) {
      it.nameH = name ? it.name.offsetHeight + 3 : 0;
      it.w = Math.max(it.name.offsetWidth, it.bubble.offsetWidth);
      it.h = it.nameH + it.bubble.offsetHeight;
    }
  }

  /** Some com quem não apareceu neste quadro e empilha os blocos que se cobririam (o mais baixo na tela fica no lugar). */
  end(): void {
    for (const [id, it] of this.items) {
      if (it.seen === this.frame) continue;
      it.name.remove();
      it.bubble.remove();
      this.items.delete(id);
    }
    // ponytail: O(n²) por quadro; basta para uma sala, o escritório inteiro pede o racionamento do Overlay
    const placed: Item[] = [];
    for (const it of [...this.items.values()].sort((a, b) => b.y - a.y)) {
      for (let moved = true; moved; ) {
        const hit = placed.find((p) => Math.abs(p.x - it.x) < (p.w + it.w) / 2 + 4 && it.y > p.y - p.h - 3 && it.y - it.h < p.y);
        moved = !!hit;
        if (hit) it.y = hit.y - hit.h - 4;
      }
      placed.push(it);
      it.name.style.transform = `translate(${it.x}px,${it.y}px) translate(-50%,-100%)`;
      it.bubble.style.transform = `translate(${it.x}px,${it.y - it.nameH}px) translate(-50%,-100%)`;
    }
  }

  destroy(): void {
    this.root.remove();
  }
}
