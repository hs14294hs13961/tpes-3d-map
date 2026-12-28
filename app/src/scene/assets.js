// 照片材質、去背植物、3D 模型的載入與共用。
// 材質都是用學校實景照片整理出來的（來源與做法見 tools/textures/prepare_ai_textures.py）。
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';

const TEX = './public/tex/';
const images = new Map(); // 名稱 → Image（要畫進 canvas 的，開場先載好）
const textures = new Map();
const materials = new Map();

const loadImage = (src) => new Promise((resolve) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => resolve(null); // 少一張圖也要能開，頂多比較素
  img.src = src;
});

const NEEDED = {
  granite: 'granite.jpg', terrazzo: 'terrazzo.jpg', plaster: 'plaster.jpg', brick: 'brick.jpg', winext: 'winext.jpg', readsign: 'readsign.jpg',
  logo: '../logo.png',
};
export async function preloadImages() {
  await Promise.all(Object.entries(NEEDED).map(async ([k, f]) => images.set(k, await loadImage(TEX + f))));
}
export const image = (name) => images.get(name) || null;

const loader = new THREE.TextureLoader();
function setup(tex) {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// 會重複貼的材質：UV 用公尺，meters＝一張貼圖涵蓋幾公尺（[寬, 高] 或單一數字）
export function tileTex(name, meters = 1) {
  const [mx, my] = Array.isArray(meters) ? meters : [meters, meters];
  const key = `${name}:${mx}:${my}`;
  if (!textures.has(key)) {
    const t = setup(loader.load(`${TEX}${name}.jpg`));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / mx, 1 / my);
    textures.set(key, t);
  }
  return textures.get(key);
}
// 整張貼一次的圖（門、窗、壁畫、去背植物）
export function photoTex(file) {
  if (!textures.has(file)) textures.set(file, setup(loader.load(TEX + file)));
  return textures.get(file);
}

export function tileMat(name, meters = 1, opts = {}) {
  const key = `tile:${name}:${meters}:${JSON.stringify(opts)}`;
  if (!materials.has(key)) materials.set(key, new THREE.MeshLambertMaterial({ map: tileTex(name, meters), ...opts }));
  return materials.get(key);
}
export function photoPlaneMat(file, opts = {}) {
  const key = `photo:${file}:${JSON.stringify(opts)}`;
  if (!materials.has(key)) materials.set(key, new THREE.MeshLambertMaterial({ map: photoTex(file), ...opts }));
  return materials.get(key);
}
// 去背的植物、樹葉：半透明邊緣用 alphaTest，不必排序也不會互相遮錯
export const cardMat = (file, opts = {}) => photoPlaneMat(file, { alphaTest: 0.45, side: THREE.DoubleSide, ...opts });

// 大片地面：同一張材質再用很大的倍率疊一次明暗，鳥瞰時才不會看到棋盤格
export function groundMat(name, meters, { macro = 0.55, tint = 0xffffff, map = null, detail = 1 } = {}) {
  const key = `ground:${name}:${meters}:${macro}:${tint}:${map?.uuid || ''}:${detail}`;
  if (materials.has(key)) return materials.get(key);
  const mat = new THREE.MeshLambertMaterial({ color: tint, map, transparent: !!map });
  const tex = tileTex(name, 1);
  mat.onBeforeCompile = (s) => {
    s.uniforms.gTex = { value: tex };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;\nuniform sampler2D gTex;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 gd = texture2D(gTex, vGround / ${meters.toFixed(2)}).rgb;
        vec3 gavg = textureLod(gTex, vec2(0.5), 9.0).rgb;
        float gm = dot(texture2D(gTex, vGround.yx / ${(meters * 11.3).toFixed(2)}).rgb - gavg, vec3(0.6)) * ${macro.toFixed(2)};
        ${map ? `diffuseColor.rgb *= mix(vec3(1.0), gd / max(gavg, vec3(0.02)), ${detail.toFixed(2)}) * (1.0 + gm);` : 'diffuseColor.rgb *= gd * (1.0 + gm * 2.0);'}`);
  };
  mat.customProgramCacheKey = () => key;
  materials.set(key, mat);
  return mat;
}

// ---------- 3D 模型 ----------
const gltf = new GLTFLoader();
const models = new Map();
export function loadModel(file) {
  if (!models.has(file)) {
    models.set(file, new Promise((resolve) => {
      gltf.load(`./public/models/${file}`, resolve, undefined, (e) => {
        console.warn('模型載入失敗', file, e?.message || e);
        resolve(null);
      });
    }));
  }
  return models.get(file);
}

// 把模型縮放到指定大小、底部貼地、放進群組。fit：{ w|d|h: 公尺 }（以哪個方向為準）
// 模型還沒載好前先顯示 fallback（程式畫的簡單版），載好就換掉
export function placeModel(group, file, { fit, rotY = 0, x = 0, y = 0, z = 0, tint = null, gain = 1, fallback = null } = {}) {
  if (fallback) group.add(fallback);
  loadModel(file).then((g) => {
    if (!g) return;
    const obj = g.scene.clone(true);
    obj.rotation.y = rotY;
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3());
    const k = fit.w ? fit.w / size.x : fit.d ? fit.d / size.z : fit.h / size.y;
    const c = box.getCenter(new THREE.Vector3());
    const wrap = new THREE.Group();
    obj.position.set(-c.x, -box.min.y, -c.z);
    wrap.add(obj);
    wrap.scale.setScalar(k);
    wrap.position.set(x, y, z);
    obj.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true;
      const src = o.material;
      o.material = new THREE.MeshLambertMaterial({ map: src.map, color: tint ?? 0xffffff, side: src.side });
      o.material.color.multiplyScalar(gain); // 模型貼圖偏暗時提亮
      if (src.map) src.map.anisotropy = 4;
    });
    if (fallback) group.remove(fallback);
    group.add(wrap);
  });
}
