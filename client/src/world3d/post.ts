// Acabamento da imagem: sombra nos cantos (onde duas superfícies se encontram), brilho em volta do que acende e cor de foto.
// A cena vai para uma textura em meia precisão e volta para a tela em três passos pequenos. Em máquina fraca nada disto roda
// (index.ts decide): a cena sai direto, com o mesmo tom.
import { Color, DepthTexture, HalfFloatType, LinearFilter, Matrix4, type PerspectiveCamera, RedFormat, type Scene, ShaderMaterial, type Texture, UnsignedByteType, UnsignedIntType, Vector2, WebGLRenderTarget, type WebGLRenderer } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const VERTEX = /* glsl */ `varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`;

const VIEW = /* glsl */ `uniform sampler2D depth;
  uniform mat4 unproject;
  vec3 viewAt(vec2 uv) {
    vec4 p = unproject * vec4(vec3(uv, texture2D(depth, uv).r) * 2.0 - 1.0, 1.0);
    return p.xyz / p.w;
  }`;

/** Oclusão em meia resolução: dez amostras numa espiral, girada ponto a ponto. */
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
    // a diferença menor de cada lado: a borda de um móvel não entorta a normal
    vec3 dx = abs(r.z - p.z) < abs(p.z - l.z) ? r - p : p - l;
    vec3 dy = abs(u.z - p.z) < abs(p.z - d.z) ? u - p : p - d;
    vec3 n = normalize(cross(dx, dy) + vec3(0.0, 0.0, 1e-6));
    vec2 reach = max(scale * RADIUS / -p.z, texel * 3.0);
    float turn = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float sum = 0.0;
    for (int i = 0; i < 10; i++) {
      float k = (float(i) + 0.5) / 10.0;
      float a = turn + float(i) * 2.4;
      vec3 v = viewAt(vUv + vec2(cos(a), sin(a)) * reach * k) - p;
      float d2 = dot(v, v);
      sum += max(0.0, dot(v, n) - 0.012 + p.z * 0.0006) / (d2 + 0.012) * pow(max(0.0, 1.0 - d2 / (RADIUS * RADIUS * 2.0)), 2.0);
    }
    gl_FragColor = vec4(clamp(1.0 - sum * 0.075, 0.0, 1.0));
  }`;

/** Desfoque numa direção; com `keep`, só mistura pontos na mesma profundidade. */
const BLUR = /* glsl */ `varying vec2 vUv;
  ${VIEW}
  uniform sampler2D map;
  uniform vec2 step;
  uniform bool keep;
  uniform bool bright;
  void main() {
    float z = keep ? viewAt(vUv).z : 0.0;
    vec4 sum = vec4(0.0);
    float total = 0.0;
    for (int i = -4; i <= 4; i++) {
      vec2 at = vUv + step * float(i);
      float w = exp(-float(i * i) / 7.0);
      if (keep) w *= exp(-abs(viewAt(at).z - z) * 9.0);
      vec4 c = texture2D(map, at);
      // só o que acende: o excesso acima do branco
      if (bright) c.rgb = min(max(c.rgb - 1.0, 0.0), 3.0);
      sum += c * w;
      total += w;
    }
    gl_FragColor = sum / total;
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
    c = mix(c, c * c * (3.0 - 2.0 * c), 0.22);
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

export class Post {
  private readonly scene = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4, depthTexture: new DepthTexture(1, 1, UnsignedIntType) });
  private readonly small = [0, 1].map(() => new WebGLRenderTarget(1, 1, { format: RedFormat, type: UnsignedByteType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter }));
  private readonly halo = [0, 1].map(() => new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false }));
  private readonly unproject = new Matrix4();
  private readonly occlusion = pass(OCCLUSION, { depth: { value: this.scene.depthTexture }, unproject: { value: this.unproject }, texel: { value: new Vector2() }, scale: { value: new Vector2() } });
  private readonly blur = pass(BLUR, { depth: { value: this.scene.depthTexture }, unproject: { value: this.unproject }, map: { value: null }, step: { value: new Vector2() }, keep: { value: true }, bright: { value: false } });
  private readonly final = pass(FINAL, { map: { value: this.scene.texture }, shade: { value: this.small[0].texture }, halo: { value: this.halo[0].texture }, dusk: { value: new Color(0.34, 0.24, 0.18) }, toneMappingExposure: { value: 1 } });
  private readonly size = new Vector2();

  constructor(private readonly renderer: WebGLRenderer) {}

  private soften(from: Texture, to: WebGLRenderTarget, x: number, y: number, keep: boolean, bright = false): void {
    const u = (this.blur.material as ShaderMaterial).uniforms;
    u.map.value = from;
    u.step.value.set(x / to.width, y / to.height);
    u.keep.value = keep;
    u.bright.value = bright;
    this.renderer.setRenderTarget(to);
    this.blur.render(this.renderer);
  }

  render(scene: Scene, camera: PerspectiveCamera): void {
    const { renderer, size, small, halo } = this;
    renderer.getDrawingBufferSize(size);
    if (size.x !== this.scene.width || size.y !== this.scene.height) {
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
    this.soften(small[0].texture, small[1], 1, 0, true);
    this.soften(small[1].texture, small[0], 0, 1, true);
    this.soften(this.scene.texture, halo[1], 1, 0, false, true);
    this.soften(halo[1].texture, halo[0], 0, 1, false);
    (this.final.material as ShaderMaterial).uniforms.toneMappingExposure.value = renderer.toneMappingExposure;
    renderer.setRenderTarget(null);
    this.final.render(renderer);
  }

  dispose(): void {
    for (const t of [this.scene, ...this.small, ...this.halo]) t.dispose();
    for (const p of [this.occlusion, this.blur, this.final]) {
      (p.material as ShaderMaterial).dispose();
      p.dispose();
    }
  }
}
