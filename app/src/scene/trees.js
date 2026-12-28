// 樹：樹幹＋枝條用幾何，樹冠用「去背的真實枝葉」一叢一叢插滿，從地面和空中看都像樹。
//   camphor：樟樹（大樹，枝幹張開）、small：校園小喬木、juniper：龍柏（整棵的去背照片交叉擺）
import * as THREE from 'three';
import { cardMat, tileMat } from './assets.js';

function rng(seed) {
  let s = (seed * 9301 + 49297) >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

const barkMat = () => new THREE.MeshLambertMaterial({ color: 0x7a6650 });
let bark = null;
// 去背照片本身偏暗，乘上大於 1 的顏色提亮；加一點自發光當作透過葉子的光
const leaves = {};
function leafMat(big) {
  const k = big ? 'big' : 'small';
  if (!leaves[k]) {
    leaves[k] = cardMat(big ? 'leafbroad.webp' : 'leafbanyan.webp', { alphaTest: 0.5 }).clone();
    leaves[k].color.setRGB(...(big ? [1.55, 1.6, 1.2] : [2.1, 2.2, 1.5]));
    leaves[k].emissive = new THREE.Color(0x18220a);
  }
  return leaves[k];
}

// 把很多張葉片卡合成一個幾何；法線改成從樹冠中心往外，光影才會像一整團樹葉
function cardCloud(cards, center) {
  const pos = [];
  const nor = [];
  const uv = [];
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const quad = [[-0.5, -0.5, 0, 0], [0.5, -0.5, 1, 0], [0.5, 0.5, 1, 1], [-0.5, -0.5, 0, 0], [0.5, 0.5, 1, 1], [-0.5, 0.5, 0, 1]];
  for (const m of cards) {
    for (const [x, y, u, w] of quad) {
      v.set(x, y, 0).applyMatrix4(m);
      n.copy(v).sub(center).normalize();
      n.y = n.y * 0.7 + 0.45;
      n.normalize();
      pos.push(v.x, v.y, v.z);
      nor.push(n.x, n.y, n.z);
      uv.push(u, w);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

function limb(a, b, r0, r1, mat) {
  const len = a.distanceTo(b);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, 7), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  m.castShadow = true;
  return m;
}

export function buildTree(g, t, index) {
  bark ??= barkMat();
  const r = rng(index + 3);
  if (t.kind === 'juniper') {
    const h = t.r * 3.4;
    const w = h * 0.62;
    const cards = [];
    for (let i = 0; i < 3; i++) {
      cards.push(new THREE.Matrix4().compose(
        new THREE.Vector3(0, h / 2, 0),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (i * Math.PI) / 3 + r()),
        new THREE.Vector3(w, h, 1)));
    }
    const m = new THREE.Mesh(cardCloud(cards, new THREE.Vector3(0, h * 0.35, 0)), cardMat('juniper.webp', { emissive: 0x16200c }));
    m.castShadow = true;
    g.add(m);
    return h;
  }
  const big = t.kind === 'camphor';
  const trunkH = big ? t.r * 0.62 : Math.max(1.5, t.r * 0.62);
  const crownY = trunkH + t.r * (big ? 0.55 : 0.62);
  const ry = t.r * (big ? 0.62 : 0.72);
  const top = new THREE.Vector3((r() - 0.5) * 0.4, trunkH, (r() - 0.5) * 0.4);
  const rad = big ? 0.34 + t.r * 0.02 : 0.11 + t.r * 0.012;
  g.add(limb(new THREE.Vector3(0, -0.05, 0), top, rad * 1.25, rad * 0.8, bark));
  const arms = big ? 7 : 4;
  for (let i = 0; i < arms; i++) {
    const a = (i / arms) * Math.PI * 2 + r() * 0.7;
    const reach = t.r * (0.5 + r() * 0.25);
    const mid = new THREE.Vector3(Math.cos(a) * reach * 0.45, trunkH + t.r * (0.25 + r() * 0.15), Math.sin(a) * reach * 0.45).add(top.clone().setY(0));
    const end = new THREE.Vector3(Math.cos(a) * reach, crownY + (r() - 0.3) * ry * 0.6, Math.sin(a) * reach);
    g.add(limb(top, mid, rad * 0.55, rad * 0.36, bark), limb(mid, end, rad * 0.36, rad * 0.12, bark));
  }
  // 樹冠：在橢球表面附近灑葉叢，每叢兩張交叉
  const n = Math.round((big ? 34 : 24) + t.r * 5);
  const cards = [];
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const center = new THREE.Vector3(0, crownY, 0);
  for (let i = 0; i < n; i++) {
    const k = (i + 0.5) / n;
    const phi = Math.acos(1 - 1.72 * k); // 底部留空，看得到枝幹
    const th = i * 2.39996 + r() * 0.5;
    const s = 0.62 + r() * 0.3;
    const p = new THREE.Vector3(Math.sin(phi) * Math.cos(th) * t.r * s, crownY + Math.cos(phi) * ry * s, Math.sin(phi) * Math.sin(th) * t.r * s);
    const size = t.r * (0.62 + r() * 0.26);
    for (let c = 0; c < 2; c++) {
      e.set((r() - 0.5) * 0.9 - 0.25, th + c * (Math.PI / 2) + r() * 0.5, (r() - 0.5) * 0.8);
      cards.push(new THREE.Matrix4().compose(p, q.setFromEuler(e), new THREE.Vector3(size, size, 1)));
    }
  }
  const leaf = new THREE.Mesh(cardCloud(cards, center.clone().setY(crownY - ry * 0.4)), leafMat(big));
  leaf.castShadow = true; // 不接收影子：葉叢互相遮會整片變黑
  g.add(leaf);
  return crownY + ry;
}

// 一排去背植物（稻子、菜、草）：每排交叉兩張，寬度方向重複貼
export function plantRows(file, w, d, { height = 0.8, gap = 0.45, per = 1.6, tint = 0xffffff, sway = 0.15 } = {}) {
  const cards = [];
  const r = rng(Math.round(w * 31 + d * 17));
  const rows = Math.max(1, Math.round(d / gap));
  const cols = Math.max(1, Math.round(w / per));
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(-w / 2 + (j + 0.5) * (w / cols) + (r() - 0.5) * 0.2, (height / 2) * (0.9 + r() * 0.2), -d / 2 + (i + 0.5) * (d / rows)),
        new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * sway, (r() - 0.5) * 0.5 + (j % 2 ? Math.PI : 0), 0)),
        new THREE.Vector3((w / cols) * 1.15, height, 1));
      cards.push(m);
    }
  }
  // 直的幾排，側面看才不會是一條線
  for (let j = 0; j < Math.max(2, Math.round(w / 0.9)); j++) {
    cards.push(new THREE.Matrix4().compose(
      new THREE.Vector3(-w / 2 + (j + 0.5) * (w / Math.max(2, Math.round(w / 0.9))), height / 2, 0),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2),
      new THREE.Vector3(d, height, 1)));
  }
  const m = new THREE.Mesh(cardCloud(cards, new THREE.Vector3(0, -4, 0)), cardMat(file, { color: tint }));
  m.receiveShadow = true;
  return m;
}

// 仙草花：一叢叢紫色花穗種在畦上。xs：每一行的位置（沿 z 方向長 len 公尺）
let flower = null;
export function xiancaoRows(xs, len) {
  const r = rng(27);
  const cards = [];
  const e = new THREE.Euler();
  const steps = Math.round(len / 0.4);
  for (const x of xs) {
    for (let j = 0; j < steps; j++) {
      const z = -len / 2 + (j + 0.5) * (len / steps) + (r() - 0.5) * 0.16;
      const turn = r() * Math.PI;
      const h = 0.78 + r() * 0.22;
      for (let c = 0; c < 2; c++) {
        cards.push(new THREE.Matrix4().compose(
          new THREE.Vector3(x + (r() - 0.5) * 0.55, 0.1 + h / 2, z),
          new THREE.Quaternion().setFromEuler(e.set((r() - 0.5) * 0.24, turn + c * (Math.PI / 2) + (r() - 0.5) * 0.5, (r() - 0.5) * 0.12)),
          new THREE.Vector3(h * 1.4 * (r() < 0.5 ? -1 : 1), h, 1)));
      }
    }
  }
  if (!flower) {
    flower = cardMat('xiancao.webp', { alphaTest: 0.4 }).clone();
    flower.color.setRGB(0.92, 0.8, 0.98);
    flower.emissive = new THREE.Color(0x140d14);
    // 花片背面也用同一個朝上的法線，不然轉到背面的那幾片會變黑
    flower.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
    };
    flower.customProgramCacheKey = () => 'xiancao';
  }
  const m = new THREE.Mesh(cardCloud(cards, new THREE.Vector3(0, -6, 0)), flower);
  m.receiveShadow = true;
  return m;
}
