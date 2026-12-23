// O que aparece nos monitores e no quadro branco da vista em 3D, em resolução de tela de verdade. Os modos são os mesmos da
// vista em pixel art (ScreenMode); o texto é só mancha, nunca o que o agente está escrevendo.
import type { ScreenMode } from '../art/api';
import { mulberry32 } from '../../../shared/hash';

type Ctx = CanvasRenderingContext2D;
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Tamanho do desenho de um monitor e do quadro. */
export const DESK_PX = { w: 160, h: 92 } as const;
export const BOARD_PX = { w: 300, h: 130 } as const;

const SYNTAX = ['#7aa2f7', '#9ece6a', '#e0af68', '#bb9af7', '#c0caf5', '#7dcfff', '#f7768e', '#8b93b5'];

/** Linhas de texto como manchas: `line(i)` devolve o recuo e as palavras (largura, cor). */
function text(c: Ctx, x: number, y: number, rows: number, gap: number, size: number, line: (i: number) => { dent: number; words: [number, string][] }): void {
  for (let i = 0; i < rows; i++) {
    const { dent, words } = line(i);
    let at = x + dent;
    for (const [w, color] of words) {
      c.fillStyle = color;
      c.fillRect(at, y + i * gap, w, size);
      at += w + 2;
    }
  }
}

const round = (c: Ctx, x: number, y: number, w: number, h: number, r: number, color: string) => {
  c.fillStyle = color;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
};

/** Janela com barra de título e os três botões. */
function frame(c: Ctx, w: number, h: number, bar: string, body: string): void {
  c.fillStyle = body;
  c.fillRect(0, 0, w, h);
  c.fillStyle = bar;
  c.fillRect(0, 0, w, 8);
  ['#ed6a5e', '#f5bf4f', '#61c554'].forEach((k, i) => {
    c.fillStyle = k;
    c.beginPath();
    c.arc(5 + i * 5, 4, 1.4, 0, 7);
    c.fill();
  });
}

const GREY = '#c3c9d3';
const para = (rnd: () => number, w: number, color: string): { dent: number; words: [number, string][] } => ({ dent: 0, words: [[w * (0.7 + rnd() * 0.3), color]] });

const DRAW: Partial<Record<ScreenMode, (c: Ctx, w: number, h: number, t: number, seed: number) => void>> = {
  off: (c, w, h) => {
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#1b1e25');
    g.addColorStop(0.5, '#0e1014');
    g.addColorStop(1, '#090a0d');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  },
  idle: (c, w, h, t, seed) => {
    const hue = (seed * 47) % 360;
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, `hsl(${hue} 42% 26%)`);
    g.addColorStop(1, `hsl(${(hue + 50) % 360} 46% 46%)`);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 3; i++) {
      c.fillStyle = `hsl(${(hue + 30 + i * 18) % 360} 50% ${40 + i * 7}% / .35)`;
      c.beginPath();
      c.arc(w * (0.75 - i * 0.12), h * (1.05 + i * 0.1) + Math.sin(t / 4000 + i) * 2, h * (0.75 - i * 0.12), 0, 7);
      c.fill();
    }
    round(c, w / 2 - 34, h - 9, 68, 6.5, 2.4, 'rgba(255,255,255,.28)');
    for (let i = 0; i < 7; i++) round(c, w / 2 - 30 + i * 9, h - 7.8, 4.4, 4.4, 1.2, `hsl(${i * 51} 60% 62%)`);
  },
  code: (c, w, h, t, seed) => {
    frame(c, w, h, '#16171f', '#1c1e29');
    c.fillStyle = '#181a23';
    c.fillRect(0, 8, 30, h);
    const files = mulberry32(seed);
    text(c, 4, 13, 12, 6, 2, (i) => ({ dent: (i % 4 ? 3 : 0) + (i % 3 ? 1 : 0), words: [[8 + files() * 11, i === seed % 12 ? '#c0caf5' : '#535a78']] }));
    // o arquivo rola devagar: a linha nova entra por baixo
    const top = Math.floor(t / 900) + (seed % 300);
    c.fillStyle = '#23263a';
    c.fillRect(30, 13 + 11 * 5 - 1.2, w - 30, 4.4);
    text(c, 41, 13, 15, 5, 2, (i) => {
      const rnd = mulberry32(seed * 31 + top + i);
      const kind = rnd();
      if (kind < 0.12) return { dent: 0, words: [] };
      const dent = Math.floor(rnd() * 4) * 5;
      return { dent, words: Array.from({ length: 1 + Math.floor(rnd() * 5) }, (): [number, string] => [3 + rnd() * 13, kind < 0.2 ? '#565f89' : SYNTAX[Math.floor(rnd() * SYNTAX.length)]]) };
    });
    text(c, 34, 13, 15, 5, 1.6, () => ({ dent: 0, words: [[3, '#3b4261']] }));
    if (Math.floor(t / 500) % 2) {
      c.fillStyle = '#c0caf5';
      c.fillRect(96 + (top % 5) * 6, 67.4, 1, 3.4);
    }
    c.fillStyle = '#3d59a1';
    c.fillRect(0, h - 4, w, 4);
  },
  terminal: (c, w, h, t, seed) => {
    frame(c, w, h, '#24262e', '#101217');
    const top = Math.floor(t / 420) + (seed % 200);
    text(c, 5, 13, 14, 5.2, 2, (i) => {
      const rnd = mulberry32(seed * 17 + top + i);
      const k = rnd();
      if (k < 0.22) return { dent: 0, words: [[3, '#7ee787'], [10 + rnd() * 14, '#79c0ff'], [12 + rnd() * 40, '#d0d7de']] };
      return { dent: 0, words: Array.from({ length: 1 + Math.floor(rnd() * 4) }, (): [number, string] => [6 + rnd() * 26, k < 0.6 ? '#8b949e' : k < 0.85 ? '#56d364' : '#e3b341']) };
    });
  },
  progress: (c, w, h, t, seed) => {
    DRAW.terminal!(c, w, h, 0, seed);
    const k = (t / 9000 + (seed % 10) / 10) % 1;
    c.fillStyle = '#101217';
    c.fillRect(0, h * 0.55, w, h * 0.45);
    round(c, 12, h * 0.68, w - 24, 6, 3, '#2b303b');
    round(c, 12, h * 0.68, Math.max(6, (w - 24) * k), 6, 3, '#56d364');
    text(c, 12, h * 0.6, 1, 5, 2.2, () => ({ dent: 0, words: [[26, '#d0d7de'], [14, '#8b949e']] }));
  },
  browser: (c, w, h, t, seed) => {
    frame(c, w, h, '#dfe3e9', '#ffffff');
    round(c, 22, 1.8, w - 60, 4.6, 2.3, '#ffffff');
    const hue = (seed * 67) % 360;
    const g = c.createLinearGradient(0, 8, w, 40);
    g.addColorStop(0, `hsl(${hue} 55% 42%)`);
    g.addColorStop(1, `hsl(${(hue + 40) % 360} 60% 58%)`);
    c.fillStyle = g;
    c.fillRect(0, 8, w, 32);
    text(c, 12, 17, 2, 6, 3, (i) => ({ dent: 0, words: [[i ? 40 : 62, i ? 'rgba(255,255,255,.7)' : '#ffffff']] }));
    round(c, 12, 30, 20, 6, 2, '#ffffff');
    for (let i = 0; i < 3; i++) {
      round(c, 12 + i * 47, 46, 42, 40, 2.5, '#f1f3f7');
      round(c, 14 + i * 47, 48, 38, 18, 2, `hsl(${(hue + i * 40) % 360} 38% 72%)`);
      const rnd = mulberry32(seed + i);
      text(c, 15 + i * 47, 70, 3, 4.4, 1.8, () => para(rnd, 32, GREY));
    }
  },
  search: (c, w, h, t, seed) => {
    frame(c, w, h, '#dfe3e9', '#ffffff');
    round(c, 14, 13, w - 60, 8, 4, '#eef1f5');
    text(c, 20, 16, 1, 1, 2.2, () => ({ dent: 0, words: [[24, '#5b6472'], [14, '#5b6472']] }));
    const rnd = mulberry32(seed + Math.floor(t / 7000));
    for (let i = 0; i < 4; i++) {
      const y = 27 + i * 16;
      text(c, 14, y, 1, 1, 2.8, () => ({ dent: 0, words: [[40 + rnd() * 40, '#2f62c9']] }));
      text(c, 14, y + 5, 2, 3.8, 1.7, () => para(rnd, w - 50, GREY));
    }
  },
  chat: (c, w, h, t, seed) => {
    frame(c, w, h, '#e6e9ee', '#ffffff');
    c.fillStyle = '#f3f5f8';
    c.fillRect(0, 8, 38, h);
    for (let i = 0; i < 6; i++) {
      c.fillStyle = `hsl(${(seed * 40 + i * 70) % 360} 38% 66%)`;
      c.beginPath();
      c.arc(7, 16 + i * 13, 3.4, 0, 7);
      c.fill();
      text(c, 13, 14 + i * 13, 2, 3.6, 1.6, (k) => ({ dent: 0, words: [[k ? 18 : 12, k ? GREY : '#5b6472']] }));
    }
    const from = Math.floor(t / 2600);
    for (let i = 0; i < 5; i++) {
      const rnd = mulberry32(seed + from + i);
      const mine = rnd() < 0.5;
      const bw = 34 + rnd() * 42;
      const x = mine ? w - 6 - bw : 44;
      round(c, x, 13 + i * 15.5, bw, 12.5, 3.5, mine ? '#3b72e0' : '#eceff4');
      text(c, x + 4, 16.4 + i * 15.5, 2, 4, 1.7, () => para(rnd, bw - 9, mine ? 'rgba(255,255,255,.85)' : '#8a93a3'));
    }
  },
  docs: (c, w, h, t, seed) => {
    frame(c, w, h, '#dfe3e9', '#e9ecf1');
    c.fillStyle = '#ffffff';
    c.fillRect(30, 13, w - 60, h);
    const rnd = mulberry32(seed + Math.floor(t / 12000));
    text(c, 40, 20, 1, 1, 3.6, () => ({ dent: 0, words: [[46, '#2b303b']] }));
    text(c, 40, 29, 13, 4.7, 1.8, (i) => (i % 5 === 4 ? { dent: 0, words: [] } : para(rnd, w - 82, '#a7aebb')));
  },
  tasks: (c, w, h, t, seed) => {
    frame(c, w, h, '#dfe3e9', '#ffffff');
    text(c, 14, 14, 1, 1, 3.4, () => ({ dent: 0, words: [[44, '#2b303b']] }));
    const done = 2 + (Math.floor(t / 5000) % 4);
    const rnd = mulberry32(seed);
    for (let i = 0; i < 7; i++) {
      const y = 23 + i * 9.4;
      round(c, 14, y, 5, 5, 1.3, i < done ? '#3fae5c' : '#d7dce4');
      text(c, 24, y + 1.4, 1, 1, 2.2, () => para(rnd, w - 70, i < done ? '#c9ced7' : '#6b7382'));
    }
  },
  alert: (c, w, h, t) => {
    const on = Math.floor(t / 600) % 2;
    c.fillStyle = on ? '#f2a93b' : '#c77d1e';
    c.fillRect(0, 0, w, h);
    round(c, w / 2 - 36, h / 2 - 25, 72, 50, 5, '#fffaf0');
    c.fillStyle = '#e08a1e';
    c.beginPath();
    c.moveTo(w / 2, h / 2 - 18);
    c.lineTo(w / 2 + 12, h / 2 + 4);
    c.lineTo(w / 2 - 12, h / 2 + 4);
    c.fill();
    c.fillStyle = '#fffaf0';
    c.fillRect(w / 2 - 1.2, h / 2 - 11, 2.4, 8);
    c.fillRect(w / 2 - 1.2, h / 2 - 0.8, 2.4, 2.4);
    text(c, w / 2 - 22, h / 2 + 10, 2, 5, 2.2, (i) => ({ dent: i * 6, words: [[i ? 32 : 44, '#a88b62']] }));
  },
};

/** Desenha um monitor. Devolve false se o modo não é de monitor (programa de TV, jogo). */
export function drawDesktop(c: Ctx, r: Box, mode: ScreenMode, t: number, seed: number): boolean {
  const draw = DRAW[mode === 'standby' ? 'idle' : mode];
  if (!draw) return false;
  c.save();
  c.beginPath();
  c.rect(r.x, r.y, r.w, r.h);
  c.clip();
  c.translate(r.x, r.y);
  c.scale(r.w / DESK_PX.w, r.h / DESK_PX.h);
  draw(c, DESK_PX.w, DESK_PX.h, t, seed % 1000);
  c.restore();
  return true;
}

const NOTES = { pending: ['#f6df7a', '#f3c9a0'], in_progress: ['#a9cdf2', '#c9b8ec'], completed: ['#b3dfae', '#a8ddd2'] } as const;
const ORDER = ['pending', 'in_progress', 'completed'] as const;

/** Quadro branco com as tarefas em papeizinhos, uma coluna por situação. */
export function drawKanban(c: Ctx, r: Box, items: readonly { status: (typeof ORDER)[number] }[]): void {
  c.save();
  c.beginPath();
  c.rect(r.x, r.y, r.w, r.h);
  c.clip();
  c.translate(r.x, r.y);
  c.fillStyle = '#f7f8f9';
  c.fillRect(0, 0, r.w, r.h);
  const col = r.w / 3;
  ORDER.forEach((status, k) => {
    if (k) {
      c.fillStyle = '#ccd2da';
      c.fillRect(k * col, 10, 1.2, r.h - 20);
    }
    c.fillStyle = ['#c98a1d', '#2f62c9', '#2f8a4c'][k];
    c.fillRect(k * col + 12, 9, col * 0.42, 3.4);
    const mine = items.filter((i) => i.status === status);
    const [side, per] = [19, 4];
    mine.slice(0, per * 4).forEach((_, i) => {
      const rnd = mulberry32(k * 97 + i);
      c.save();
      c.translate(k * col + 12 + (i % per) * (side + 3.4) + side / 2, 20 + Math.floor(i / per) * (side + 5) + side / 2);
      c.rotate((rnd() - 0.5) * 0.12);
      c.fillStyle = 'rgba(40,40,60,.16)';
      c.fillRect(-side / 2 + 1, -side / 2 + 1.6, side, side);
      c.fillStyle = NOTES[status][i % 2];
      c.fillRect(-side / 2, -side / 2, side, side);
      c.fillStyle = 'rgba(50,50,70,.45)';
      for (let l = 0; l < 3; l++) c.fillRect(-side / 2 + 2.6, -side / 2 + 4 + l * 4.4, 6 + rnd() * 8, 1.3);
      c.restore();
    });
  });
  c.restore();
}
