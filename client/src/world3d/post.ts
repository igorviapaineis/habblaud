// Acabamento da imagem: sombra nos cantos (onde duas superfícies se encontram), brilho em volta do que acende e cor de foto.
// A cena vai para uma textura em meia precisão e volta para a tela em três passos pequenos. Em máquina fraca nada disto roda
// (quality.ts decide): a cena sai direto, com o mesmo tom.
import { Color, DepthTexture, HalfFloatType, Matrix4, type PerspectiveCamera, RGBAFormat, RGBFormat, RGFormat, type Scene, ShaderMaterial, type Texture, UnsignedInt101111Type, UnsignedIntType, Vector2, WebGLRenderTarget, type WebGLRenderer } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const VERTEX = /* glsl */ `varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`;

const VIEW = /* glsl */ `uniform sampler2D depth;
  uniform mat4 unproject;
  // a posição é a do ponto lido: em meia resolução 'uv' cai na divisa entre dois, e usar a dela desenhava linhas na tela
  vec3 viewAt(vec2 uv) {
    ivec2 size = textureSize(depth, 0), at = clamp(ivec2(uv * vec2(size)), ivec2(0), size - 1);
    vec4 p = unproject * vec4(vec3((vec2(at) + 0.5) / vec2(size), texelFetch(depth, at, 0).r) * 2.0 - 1.0, 1.0);
    return p.xyz / p.w;
  }`;

/** Oclusão em meia resolução: oito amostras numa espiral, girada ponto a ponto. Sai com a profundidade ao lado (G). */
const OCCLUSION = /* glsl */ `varying vec2 vUv;
  ${VIEW}
  uniform vec2 texel;
  /** Tamanho na tela (UV) de 1 tile a 1 tile de distância. */
  uniform vec2 scale;
  const float RADIUS = 0.42;
  void main() {
    vec3 p = viewAt(vUv);
    vec3 r = viewAt(vUv + vec2(texel.x, 0.0)), l = viewAt(vUv - vec2(texel.x, 0.0));
    vec3 u = viewAt(vUv + vec2(0.0, texel.y)), d = viewAt(vUv - vec2(0.0, texel.y));
    // a diferença menor de cada lado: a borda de um móvel não entorta a normal (na borda da tela, só há um lado)
    vec3 dx = l == p || (r != p && abs(r.z - p.z) < abs(p.z - l.z)) ? r - p : p - l;
    vec3 dy = d == p || (u != p && abs(u.z - p.z) < abs(p.z - d.z)) ? u - p : p - d;
    vec3 n = normalize(cross(dx, dy) + vec3(0.0, 0.0, 1e-6));
    vec2 reach = max(scale * RADIUS / -p.z, texel * 3.0);
    float turn = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float sum = 0.0;
    for (int i = 0; i < 8; i++) {
      float k = (float(i) + 0.5) / 8.0;
      float a = turn + float(i) * 2.4;
      vec3 v = viewAt(vUv + vec2(cos(a), sin(a)) * reach * k) - p;
      float d2 = dot(v, v);
      sum += max(0.0, dot(v, n) - 0.012 + p.z * 0.0006) / (d2 + 0.012) * pow(max(0.0, 1.0 - d2 / (RADIUS * RADIUS * 2.0)), 2.0);
    }
    gl_FragColor = vec4(clamp(1.0 - sum * 0.16, 0.0, 1.0), -p.z, 0.0, 1.0);
  }`;

/** Desfoque da oclusão numa direção: só mistura pontos na mesma profundidade. */
const SOFTEN = /* glsl */ `varying vec2 vUv;
  uniform sampler2D map;
  uniform vec2 step;
  void main() {
    vec2 c = texture2D(map, vUv).rg;
    float sum = c.r, total = 1.0;
    for (int i = -3; i <= 3; i++) {
      if (i == 0) continue;
      vec2 s = texture2D(map, vUv + step * float(i)).rg;
      float w = exp(-float(i * i) / 5.0 - abs(s.g - c.g) * 9.0);
      sum += s.r * w;
      total += w;
    }
    gl_FragColor = vec4(sum / total, c.g, 0.0, 1.0);
  }`;

/** Desfoque do brilho numa direção. Na primeira passada, fica só o que acende: o excesso acima do branco. */
const BLOOM = /* glsl */ `varying vec2 vUv;
  uniform sampler2D map;
  uniform vec2 step;
  uniform bool bright;
  void main() {
    vec3 sum = vec3(0.0);
    float total = 0.0;
    for (int i = -4; i <= 4; i++) {
      float w = exp(-float(i * i) / 7.0);
      vec3 c = texture2D(map, vUv + step * float(i)).rgb;
      if (bright) c = min(max(c - 1.0, 0.0), 3.0);
      sum += c * w;
      total += w;
    }
    gl_FragColor = vec4(sum / total, 1.0);
  }`;

const FINAL = /* glsl */ `varying vec2 vUv;
  uniform sampler2D map;
  uniform sampler2D shade;
  uniform sampler2D halo;
  uniform vec3 dusk;
  #include <tonemapping_pars_fragment>
  void main() {
    vec3 c = max(texture2D(map, vUv).rgb, 0.0);
    float open = texture2D(shade, vUv).r;
    // a sombra do canto guarda um pouco da cor de quem está em volta
    c *= mix(vec3(open), vec3(1.0), dusk * (1.0 - open));
    c += texture2D(halo, vUv).rgb * 0.35;
    c = NeutralToneMapping(c);
    // cor de foto: um pouco mais de contraste e de cor, e as bordas mais escuras
    c = mix(c, c * c * (3.0 - 2.0 * c), 0.12);
    c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.05);
    vec2 v = vUv - 0.5;
    c *= 1.0 - dot(v, v) * 0.22;
    c = sRGBTransferOETF(vec4(clamp(c, 0.0, 1.0), 1.0)).rgb;
    // sem isto, o degradê da parede aparece em faixas
    c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
    gl_FragColor = vec4(c, 1.0);
  }`;

const pass = (fragmentShader: string, uniforms: Record<string, { value: unknown }>) =>
  new FullScreenQuad(new ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false }));

/** Cor sem transparência: a compacta gasta metade da memória, mas nem toda placa desenha nela. */
const COMPACT = { format: RGBFormat, type: UnsignedInt101111Type } as const;
const PLAIN = { format: RGBAFormat, type: HalfFloatType } as const;

export class Post {
  private readonly scene: WebGLRenderTarget;
  private readonly small = [0, 1].map(() => new WebGLRenderTarget(1, 1, { format: RGFormat, type: HalfFloatType, depthBuffer: false }));
  private readonly halo: WebGLRenderTarget[];
  private readonly unproject = new Matrix4();
  private readonly occlusion: FullScreenQuad;
  private readonly soften = pass(SOFTEN, { map: { value: null }, step: { value: new Vector2() } });
  private readonly bloom = pass(BLOOM, { map: { value: null }, step: { value: new Vector2() }, bright: { value: false } });
  private readonly final: FullScreenQuad;
  private readonly size = new Vector2();
  private held = false;

  private constructor(
    private readonly renderer: WebGLRenderer,
    colour: typeof COMPACT | typeof PLAIN,
  ) {
    this.scene = new WebGLRenderTarget(1, 1, { ...colour, samples: 4, depthTexture: new DepthTexture(1, 1, UnsignedIntType) });
    this.halo = [0, 1].map(() => new WebGLRenderTarget(1, 1, { ...colour, depthBuffer: false }));
    this.occlusion = pass(OCCLUSION, { depth: { value: this.scene.depthTexture }, unproject: { value: this.unproject }, texel: { value: new Vector2() }, scale: { value: new Vector2() } });
    this.final = pass(FINAL, { map: { value: this.scene.texture }, shade: { value: this.small[0].texture }, halo: { value: this.halo[0].texture }, dusk: { value: new Color(0.34, 0.24, 0.18) }, toneMappingExposure: { value: 1 } });
  }

  /** O acabamento, ou null se a placa de vídeo não desenha nas texturas dele. */
  static create(renderer: WebGLRenderer): Post | null {
    for (const colour of [COMPACT, PLAIN]) {
      const post = new Post(renderer, colour);
      if (post.fits()) return post;
      post.dispose();
    }
    return null;
  }

  private fits(): boolean {
    const gl = this.renderer.getContext();
    const ok = [this.scene, this.small[0], this.halo[0]].every((t) => {
      this.renderer.setRenderTarget(t);
      return gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    });
    this.renderer.setRenderTarget(null);
    return ok;
  }

  private run(quad: FullScreenQuad, from: Texture, to: WebGLRenderTarget, x: number, y: number): void {
    const u = (quad.material as ShaderMaterial).uniforms;
    u.map.value = from;
    u.step.value.set(x / to.width, y / to.height);
    if (u.bright) u.bright.value = from === this.scene.texture;
    this.renderer.setRenderTarget(to);
    quad.render(this.renderer);
  }

  render(scene: Scene, camera: PerspectiveCamera): void {
    this.held = true;
    const { renderer, size, small, halo } = this;
    renderer.getDrawingBufferSize(size);
    if (size.x !== this.scene.width || size.y !== this.scene.height) {
      // em tela Retina o ponto já é miúdo: metade das amostras economiza uns 15% do quadro e quase não se nota
      this.scene.samples = renderer.getPixelRatio() > 1.4 ? 2 : 4;
      this.scene.setSize(size.x, size.y);
      for (const t of small) t.setSize(Math.ceil(size.x / 2), Math.ceil(size.y / 2));
      for (const t of halo) t.setSize(Math.ceil(size.x / 6), Math.ceil(size.y / 6));
    }
    renderer.setRenderTarget(this.scene);
    renderer.render(scene, camera);
    this.unproject.copy(camera.projectionMatrixInverse);
    const u = (this.occlusion.material as ShaderMaterial).uniforms;
    u.texel.value.set(1 / small[0].width, 1 / small[0].height);
    u.scale.value.set(camera.projectionMatrix.elements[0] / 2, camera.projectionMatrix.elements[5] / 2);
    renderer.setRenderTarget(small[0]);
    this.occlusion.render(renderer);
    this.run(this.soften, small[0].texture, small[1], 1, 0);
    this.run(this.soften, small[1].texture, small[0], 0, 1);
    this.run(this.bloom, this.scene.texture, halo[1], 1, 0);
    this.run(this.bloom, halo[1].texture, halo[0], 0, 1);
    (this.final.material as ShaderMaterial).uniforms.toneMappingExposure.value = renderer.toneMappingExposure;
    renderer.setRenderTarget(null);
    this.final.render(renderer);
  }

  /** Solta as texturas de tela enquanto o acabamento não é usado; o próximo `render` as cria de novo. */
  free(): void {
    if (!this.held) return;
    this.held = false;
    for (const t of [this.scene, ...this.small, ...this.halo]) t.dispose();
  }

  dispose(): void {
    this.held = true;
    this.free();
    for (const p of [this.occlusion, this.soften, this.bloom, this.final]) {
      (p.material as ShaderMaterial).dispose();
      p.dispose();
    }
  }
}
