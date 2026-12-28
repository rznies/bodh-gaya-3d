// A sculpted .glb stood into the city, shaded by the engine's own light model. The scene holds no THREE.Light, so a raw
// MeshStandardMaterial would render pitch black: every mesh gets a mat() material (js/engine.js injects the G.* global
// uniforms) built on COMMON + lit() from js/shade/common.js, plus a matching DEPTH caster in shadowScene. Placement
// follows the city convention: east and north metres from CITY.origin map to Three.js (east, footY, -north), z being
// minus north (docs/bodh-gaya/LANDMARKS.md).
import * as THREE from 'three';
import { GLTFLoader } from '../../../lib/jsm/loaders/GLTFLoader.js';
import { mat, scene, shadowScene, shadowsDirty } from '../../engine.js';
import { COMMON } from '../../glsl.js';

// js/engine.js keeps its DEPTH fragment shader private; a shadow map never looks at colour, so the same one line serves.
const DEPTH_FS = 'void main(){gl_FragColor=vec4(1.);}';

// Geometry is baked into world space and each mesh stands at the origin, so position is the world point and this one
// vertex shader serves the main camera and the shadow cameras alike (a shadow pass only reads gl_Position).
const GLB_VS = `
varying vec3 vP, vN;
varying vec2 vUv;
void main() {
  vP = position;
  vN = normal;
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
}
`;

// texture2D and dFdx/dFdy stay outside every branch and loop (the Windows Direct3D compiler lays branches out flat):
// a missing map is a 1x1 stand-in and the mixes below choose between the sample and the scalar. GLTFLoader tags the
// base-colour map THREE.SRGBColorSpace, which three r170 uploads as SRGB8_ALPHA8, so the card itself hands back linear
// values here — no pow() in the shader; the ORM and normal maps are linear already. The normal map is applied through
// a screen-space cotangent frame built from dFdx/dFdy (the asset carries no baked tangents), and the glTF ORM texture
// decodes as g = roughness, b = metalness straight into lit(), whose Schlick Fresnel lets gilded finials catch the
// sun. lit() returns linear HDR before the engine's tonemapping, exactly like the landmark shaders in js/lmshade.js.
const GLB_FS = `
varying vec3 vP, vN;
varying vec2 vUv;
uniform sampler2D uMap;
uniform sampler2D uRough;
uniform sampler2D uMetal;
uniform sampler2D uNorm;
uniform vec3 uColor;
uniform float uHasMap;
uniform float uHasRough;
uniform float uHasMetal;
uniform float uHasNorm;
uniform float uRoughVal;
uniform float uMetalVal;
uniform float uNormScale;
uniform float uUplightH;  // WO-047: the warm dusk uplight fades out by this height in metres
uniform float uUplightS;  // and this is its strength
void main() {
  vec3 Ng = normalize(vN);
  float fd = dot(Ng, uCam - vP) < 0. ? -1. : 1.; // double-sided: the normal and its tangent frame turn to the viewer
  Ng *= fd;
  vec3 tex = texture2D(uMap, vUv).rgb;
  vec3 rghOrm = texture2D(uRough, vUv).rgb;
  vec3 metOrm = texture2D(uMetal, vUv).rgb;
  vec3 nTex = texture2D(uNorm, vUv).xyz * 2.0 - 1.0;
  // screen-space cotangent frame, so no baked vertex tangents are needed; fd mirrors it on back faces like the
  // normal. Degenerate UVs leave T and B at zero: the epsilon keeps inversesqrt finite and the +1e-5 keeps
  // normalize off a zero vector, so NaN is impossible on flat triangles.
  vec3 dp1 = dFdx(vP), dp2 = dFdy(vP);
  vec2 duv1 = dFdx(vUv), duv2 = dFdy(vUv);
  vec3 dp2perp = cross(dp2, Ng), dp1perp = cross(Ng, dp1);
  vec3 T = (dp2perp * duv1.x + dp1perp * duv2.x) * fd;
  vec3 B = (dp2perp * duv1.y + dp1perp * duv2.y) * fd;
  float invmax = max(inversesqrt(max(dot(T, T), dot(B, B)) + 1e-8), 0.0);
  // glTF authors normal maps +Y up the image (toward decreasing V), but a derivative frame's bitangent runs toward
  // increasing V, so green is negated here — the same compensation GLTFLoader bakes into normalScale.y for
  // tangent-less meshes (three.js #11438); uNormScale carries normalScale.x, the magnitude.
  vec2 nxy = vec2(nTex.x, -nTex.y) * uNormScale;
  vec3 pertN = normalize(T * invmax * nxy.x + B * invmax * nxy.y + Ng * nTex.z + vec3(1e-5));
  vec3 N = normalize(mix(Ng, pertN, uHasNorm));
  vec3 a = uColor * mix(vec3(1.), tex, uHasMap);
  float ro = clamp(uRoughVal * mix(1., rghOrm.g, uHasRough), 0.12, 0.95);
  float me = clamp(uMetalVal * mix(1., metOrm.b, uHasMetal), 0.0, 1.0);
  // WO-072: height grounding (floor deepened 0.65 -> 0.60, falloff 10 m -> 12 m) times an upward-facing cavity
  // factor: downward faces (overhanging niches, cornice undersides) keep 0.84, upward faces stay 1.0
  float ao = mix(0.60, 1.0, smoothstep(0.0, 12.0, vP.y)) * mix(0.84, 1.0, clamp(Ng.y * 0.5 + 0.5, 0.0, 1.0));
  // a warm-gold gleam on high-metalness texels only (the finial); stone and brick below 0.35 stay untouched
  a = mix(a, a * vec3(1.55, 1.25, 0.58) + vec3(0.18, 0.12, 0.02), smoothstep(0.35, 0.72, me));
  vec3 o = lit(a, N, vP, ro, me, 0.04, ao);
  // a subtle warm uplight after dark, strongest at the foot of the building
  o += a * vec3(1.0, 0.70, 0.34) * uNight * uUplightS * smoothstep(uUplightH, 0.0, vP.y);
  gl_FragColor = vec4(max(o, vec3(0.0)), 1.0);
}
`;

const loader = new GLTFLoader();
// url -> { p: Promise<GLTF>, mats: Map<source material, ShaderMaterial> }. The promise is cached before it is awaited
// and dropped only when the very promise that failed is still the one cached, so a retry starts clean without
// disturbing a newer attempt.
const cache = new Map();
function loadGlb(url) {
  let e = cache.get(url);
  if (!e) {
    e = { p: loader.loadAsync(url), mats: new Map() };
    cache.set(url, e);
    e.p.catch(() => {
      if (cache.get(url) === e) cache.delete(url);
    });
  }
  return e;
}

// a 1x1 stand-in, so a sampler is never null (sampling a null sampler is undefined)
const WHITE = (() => {
  const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
})();

// the same for a missing normal map: a neutral tangent-space normal, linear like every data map
const FLAT_NORM = (() => {
  const t = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
})();

let depthM = null;
// one DEPTH material serves every caster, as the engine's own landmark casters share one
const depthMat = () => (depthM ??= mat(GLB_VS, DEPTH_FS, {}, { side: 2 }));

// the engine material for a glTF material, made once per source material and shared by every placement of the file.
// A placement may pass a tint hex (WO-024): uColor is multiplied by it so a dark scan can be warmed toward the local
// stone while every PBR map stays untouched. WO-047 adds uplightHeight/uplightStrength for the warm dusk uplight.
// The tint and any non-default uplight join the cache key, so a tinted or re-lit placement never reuses (or
// poisons) the default material cached for the same source — the Mahabodhi entries stay exactly as they were.
const convert = (src, mats, opts = {}) => {
  // backwards-compatible: a bare tint string/number still works as the third argument (WO-024)
  const { tint = null, uplightHeight = 46.0, uplightStrength = 0.78 } =
    opts !== null && typeof opts === 'object' ? opts : { tint: opts };
  const key =
    tint || uplightHeight !== 46.0 || uplightStrength !== 0.78
      ? `${src.uuid}:${tint}:${uplightHeight}:${uplightStrength}`
      : src;
  let m = mats.get(key);
  if (m) return m;
  const map = src.map || null,
    rough = src.roughnessMap || null,
    metal = src.metalnessMap || null,
    norm = src.normalMap || null;
  // the tint multiplies the base colour only; the shader still computes uColor * texture, so all carving survives
  const color = src.color ? src.color.clone() : new THREE.Color(1, 1, 1);
  if (tint) color.multiply(new THREE.Color(tint));
  m = mat(
    GLB_VS,
    COMMON + GLB_FS,
    {
      uMap: { value: map || WHITE },
      uRough: { value: rough || WHITE },
      uMetal: { value: metal || WHITE },
      uNorm: { value: norm || FLAT_NORM },
      uColor: { value: color },
      uHasMap: { value: map ? 1 : 0 },
      uHasRough: { value: rough ? 1 : 0 },
      uHasMetal: { value: metal ? 1 : 0 },
      uHasNorm: { value: norm ? 1 : 0 },
      uRoughVal: { value: src.roughness ?? 1 },
      uMetalVal: { value: src.metalness ?? 0.0 },
      uNormScale: { value: src.normalScale ? src.normalScale.x : 1.0 },
      uUplightH: { value: uplightHeight },
      uUplightS: { value: uplightStrength },
    },
    { side: 2 }, // double-sided like the engine's landmarks; the shader turns the normal to the viewer
  );
  mats.set(key, m);
  return m;
};

// Loads the .glb once, then stands one placement of it: scaled uniformly so it stands targetHeight metres tall, its
// bottom flush at footY, centred on (east, north) — Three.js (east, footY, -north) — and turned by rotY about its
// vertical axis. An optional tint hex multiplies the material colour, warming a dark scan toward the local stone
// without touching its PBR maps. uplightHeight/uplightStrength (WO-047) retune the warm dusk uplight per placement;
// the defaults 46.0 m / 0.78 keep the Mahabodhi Temple exactly as it was. Resolves with the meshes once they are in
// the scene, so an awaited mods.*.init() has them in place before ?still screenshots. Rejects on failure: the caller
// keeps its procedural fallback standing.
export async function loadLitGlb(url, { east, north, footY = 0, targetHeight, rotY = 0, tint = null, uplightHeight = 46.0, uplightStrength = 0.78, onReady }) {
  const { p, mats } = loadGlb(url);
  const gltf = await p;
  gltf.scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(gltf.scene),
    s = targetHeight / box.getSize(new THREE.Vector3()).y,
    cx = (box.min.x + box.max.x) / 2,
    cz = (box.min.z + box.max.z) / 2,
    put = [];
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    // a fresh geometry per placement (the cached original is never mutated): the node transform, then bottom-centre,
    // scale, turn and stand are baked in, so the mesh itself keeps an identity matrix
    const g = o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    g.translate(-cx, -box.min.y, -cz);
    g.scale(s, s, s);
    if (rotY) g.rotateY(rotY);
    g.translate(east, footY, -north);
    if (!g.attributes.normal) g.computeVertexNormals();
    g.computeBoundingBox();
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, convert(o.material, mats, { tint, uplightHeight, uplightStrength }));
    mesh.name = 'glb';
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
    const caster = new THREE.Mesh(g, depthMat());
    caster.name = 'glb shadow';
    caster.matrixAutoUpdate = false;
    shadowScene.add(caster);
    put.push(mesh, caster);
  });
  shadowsDirty();
  if (onReady) onReady();
  return put;
}
