// O FBXLoader do three espera um navegador: o mínimo para ele abrir no Node.
//
// Estes scripts não rodam no build: refazem client/public/assets/3d a partir dos originais (ver CREDITS.md lá). Pedem, numa
// pasta à parte: npm i three @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer sharp
// Copie os .mjs para <pasta>/tools e rode de lá; os originais ficam em <pasta>/src: `av` (pessoas) e `anim` (movimentos) do
// Rocketbox, `ph` (modelos, em gltf 1k), `folha` (folhagem) e `tex` (texturas, que surfaces.mjs baixa) do Poly Haven.
globalThis.self ??= globalThis; globalThis.window ??= globalThis;
globalThis.document = { createElementNS: () => ({ style: {}, addEventListener() {}, removeEventListener() {}, set src(v) {} }) };
