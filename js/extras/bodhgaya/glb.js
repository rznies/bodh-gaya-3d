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

// texture2D stays outside every branch and loop (the Windows Direct3D compiler lays branches out flat): a missing map
// is a 1x1 stand-in and the mixes below choose between the sample and the scalar. GLTFLoader tags the base-colour map
// THREE.SRGBColorSpace, which three r170 uploads as SRGB8_ALPHA8, so the card itself hands back linear values here —
// no pow() in the shader; the roughness map is linear already. lit() returns linear HDR before the engine's
// tonemapping, exactly like the landmark shaders in js/lmshade.js. No normal map yet: the asset carries no tangents,
// and a screen-space TBN can follow once the silhouette is verified on screen.
const GLB_FS = `
varying vec3 vP, vN;
varying vec2 vUv;
uniform sampler2D uMap;
uniform sampler2D uRough;
uniform vec3 uColor;
uniform float uHasMap;
uniform float uHasRough;
uniform float uRoughVal;
void main() {
  vec3 N = normalize(vN);
  if (dot(N, uCam - vP) < 0.) N = -N;
  vec3 tex = texture2D(uMap, vUv).rgb;
  float rgh = texture2D(uRough, vUv).g;
  vec3 a = uColor * mix(vec3(1.), tex, uHasMap);
  float ro = clamp(uRoughVal * mix(1., rgh, uHasRough), 0.25, 0.95);
  float ao = mix(0.65, 1.0, smoothstep(0.0, 10.0, vP.y));
  vec3 o = lit(a, N, vP, ro, 0.0, 0.04, ao);
  // a subtle warm uplight after dark, strongest at the foot of the building
  o += a * vec3(1.0, 0.70, 0.34) * uNight * 0.78 * smoothstep(46.0, 0.0, vP.y);
  gl_FragColor = vec4(o, 1.0);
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

let depthM = null;
// one DEPTH material serves every caster, as the engine's own landmark casters share one
const depthMat = () => (depthM ??= mat(GLB_VS, DEPTH_FS, {}, { side: 2 }));

// the engine material for a glTF material, made once per source material and shared by every placement of the file
const convert = (src, mats) => {
  let m = mats.get(src);
  if (m) return m;
  const map = src.map || null,
    rough = src.roughnessMap || null;
  m = mat(
    GLB_VS,
    COMMON + GLB_FS,
    {
      uMap: { value: map || WHITE },
      uRough: { value: rough || WHITE },
      uColor: { value: src.color ? src.color.clone() : new THREE.Color(1, 1, 1) },
      uHasMap: { value: map ? 1 : 0 },
      uHasRough: { value: rough ? 1 : 0 },
      uRoughVal: { value: src.roughness ?? 1 },
    },
    { side: 2 }, // double-sided like the engine's landmarks; the shader turns the normal to the viewer
  );
  mats.set(src, m);
  return m;
};

// Loads the .glb once, then stands one placement of it: scaled uniformly so it stands targetHeight metres tall, its
// bottom flush at footY, centred on (east, north) — Three.js (east, footY, -north) — and turned by rotY about its
// vertical axis. Resolves with the meshes once they are in the scene, so an awaited mods.*.init() has them in place
// before ?still screenshots. Rejects on failure: the caller keeps its procedural fallback standing.
export async function loadLitGlb(url, { east, north, footY = 0, targetHeight, rotY = 0, onReady }) {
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
    const mesh = new THREE.Mesh(g, convert(o.material, mats));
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
