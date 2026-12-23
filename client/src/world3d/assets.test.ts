import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** O que a rede responde: só os nomes desta lista existem. */
const server = vi.hoisted(() => ({ files: new Set<string>(), asked: [] as string[], slow: 0 }));
vi.mock('three/addons/loaders/GLTFLoader.js', async () => {
  const { BoxGeometry, Group, Mesh, MeshStandardMaterial } = await import('three');
  return {
    GLTFLoader: class {
      setMeshoptDecoder() {
        return this;
      }
      async loadAsync(url: string) {
        const name = url.replace(/.*\/|\.glb$/g, '');
        server.asked.push(name);
        if (server.slow) await new Promise((r) => setTimeout(r, server.slow));
        if (!server.files.has(name)) throw new Error('404');
        const scene = new Group();
        for (const part of ['corpo', 'longe']) scene.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial({ name: part })));
        return { scene };
      }
    },
  };
});
const { bodyOf, leaveBody, standIn } = await import('./assets');

const others = ['b1', 'b2', 'b3'];
const settle = () => vi.advanceTimersByTimeAsync(0);

describe('arquivo de pessoa que não chega', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('usa um substituto, pedido um de cada vez, e volta ao certo quando ele chega', async () => {
    server.files.add('b2');
    expect(standIn('a', others)).toBeUndefined();
    bodyOf('a');
    await settle();
    // cada quadro pergunta de novo: b1 falha, b2 chega, b3 nem é pedido
    for (let i = 0; i < 6; i++) {
      standIn('a', others);
      standIn('a', others);
      await settle();
    }
    expect(standIn('a', others)).toBe('b2');
    expect(server.asked).toEqual(['a', 'b1', 'b2']);
    server.files.add('a');
    await vi.advanceTimersByTimeAsync(15000);
    bodyOf('a');
    await settle();
    expect(bodyOf('a')).not.toBeNull();
    expect(standIn('a', others)).toBeUndefined();
  });

  it('com falhas lentas, chega ao último da lista em vez de recomeçar', async () => {
    const all = Array.from({ length: 12 }, (_, i) => `e${i}`);
    server.files.add('e11');
    server.slow = 5000;
    bodyOf('e');
    for (let s = 0; s < 80 && !standIn('e', all); s++) await vi.advanceTimersByTimeAsync(1000);
    server.slow = 0;
    expect(standIn('e', all)).toBe('e11');
  });

  it('com tudo fora do ar, tenta de novo mais tarde', async () => {
    const all = ['c1', 'c2'];
    bodyOf('c');
    for (let i = 0; i < 5; i++) {
      await settle();
      expect(standIn('c', all)).toBeUndefined();
    }
    server.files.add('c1');
    await vi.advanceTimersByTimeAsync(15000);
    standIn('c', all);
    await settle();
    expect(standIn('c', all)).toBe('c1');
  });

  it('o corpo sai da placa de vídeo só quando a última pessoa deixa de usar', async () => {
    server.files.add('d');
    bodyOf('d');
    await settle();
    const body = bodyOf('d')!;
    const freed = vi.fn();
    body.scene.children.forEach((m) => (m as unknown as { geometry: { addEventListener(t: string, f: () => void): void } }).geometry.addEventListener('dispose', freed));
    body.users = 2;
    leaveBody(body);
    expect(freed).not.toHaveBeenCalled();
    leaveBody(body);
    expect(freed).toHaveBeenCalledTimes(1);
  });
});
