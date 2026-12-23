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

export class Meter {
  level: Level = 2;
  private seen = 0;
  private late = 0;

  /** Um quadro que levou `ratio` vezes o esperado. Devolve se nem o último degrau dá conta. */
  push(ratio: number): boolean {
    if (ratio > (this.level ? SLOW : HOPELESS)) this.late++;
    if (++this.seen < WINDOW) return false;
    const bad = this.late >= LATE;
    this.reset();
    if (!bad) return false;
    if (!this.level) return true;
    this.level--;
    return false;
  }

  /** Recomeça a contagem: enquanto o prédio é montado, a demora não é da placa de vídeo. */
  reset(): void {
    this.seen = this.late = 0;
  }
}
