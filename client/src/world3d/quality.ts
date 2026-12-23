// Máquina que não acompanha o 3D (specs/015-3d-realista): primeiro sai o acabamento da imagem, depois a nitidez de tela
// Retina, e por fim a vista volta para a pixel art. Só desce: subir de novo faria a imagem piscar entre dois degraus.

/** Acabamento e nitidez; só nitidez; nenhum dos dois. */
export type Level = 2 | 1 | 0;

/** Quadros de cada avaliação, e quantos deles precisam vir atrasados. */
export const WINDOW = 60;
const LATE = 45;
/** Atraso que faz descer um degrau, e o que faz desistir do 3D no último (vezes a duração esperada do quadro). */
const SLOW = 1.6;
const HOPELESS = 6;
/** Quadros sem desenhar nada, para saber o ritmo do próprio navegador. */
export const PROBE = 12;
/** O ritmo mais lento que um navegador impõe (30 quadros por segundo, com folga). */
const SLEEPY = 40;

export class Meter {
  level: Level = 2;
  /** Quanto dura um quadro neste navegador (ms). Economia de bateria corta para 30 por segundo, e isso não é lentidão. */
  private beat = 1000 / 60;
  private seen = 0;
  private late = 0;

  /** Um quadro que levou `ms`, com no mínimo `due` pedidos pela página. Devolve se está lento: aí quem decide é `judge`. */
  push(ms: number, due = 0): boolean {
    if (ms > Math.max(this.beat, due) * (this.level ? SLOW : HOPELESS)) this.late++;
    if (++this.seen < WINDOW) return false;
    const bad = this.late >= LATE;
    this.reset();
    return bad;
  }

  /** `idle`: a duração de PROBE quadros sem desenhar. Desce um degrau, ou devolve que nem o último dá conta. */
  judge(idle: readonly number[]): boolean {
    const rest = Math.min(SLEEPY, [...idle].sort((a, b) => a - b)[idle.length >> 1]);
    // nem parado ele vai mais rápido: a demora é do navegador
    // ponytail: o ritmo achado vale até recarregar a página
    if (rest > this.beat * 1.3) this.beat = rest;
    else if (!this.level) return true;
    else this.level--;
    return false;
  }

  /** Recomeça a contagem: enquanto o prédio é montado, a demora não é da placa de vídeo. */
  reset(): void {
    this.seen = this.late = 0;
  }
}
