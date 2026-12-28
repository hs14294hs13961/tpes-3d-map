// 27號夢想雞舍：照實景照片蓋的。木屋（東邊）＋鐵絲網活動區（西邊），正面朝停車格與水池。
// 做的時候正面朝 +z、木屋在 -x，最後整座轉 180 度，正面就朝北。
import * as THREE from 'three';
import { mat, texMat, photoMat, box, cyl, flat, metricUV } from './parts.js';
import { tileMat } from './assets.js';
import { meshTexture, pebbleTexture, ribTexture } from './textures.js';

const STEEL = 0x9aa3a8;
const TRIM = 0x8a5326;

// 疊板木牆：貼圖照公尺重複
function pine(w, h, d, x, y, z) {
  const m = new THREE.Mesh(metricUV(new THREE.BoxGeometry(w, h, d), w, h, d, 1, 1), tileMat('pine', 1.45));
  m.position.set(x, y, z);
  return m;
}

function wire(w, h, x, y, z, rotY = 0) {
  const geo = new THREE.PlaneGeometry(w, h);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / 0.11, (uv.getY(i) * h) / 0.11);
  const m = new THREE.Mesh(geo, texMat(meshTexture(), { transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  m.position.set(x, y, z);
  m.rotation.y = rotY;
  return m;
}

// 一隻雞：身體、脖子、頭、雞冠、嘴、尾巴、腳
function hen(x, z, turn, color, pecking = false) {
  const g = new THREE.Group();
  const body = mat(color);
  const ball = (r, m, px, py, pz, sx = 1, sy = 1, sz = 1) => {
    const b = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 9), m);
    b.position.set(px, py, pz);
    b.scale.set(sx, sy, sz);
    g.add(b);
    return b;
  };
  ball(0.13, body, 0, 0.25, 0, 0.85, 0.9, 1.25);
  const tail = ball(0.09, body, 0, 0.36, -0.17, 0.45, 1.25, 0.7);
  tail.rotation.x = -0.5;
  const hy = pecking ? 0.13 : 0.45, hz = pecking ? 0.27 : 0.15;
  const neck = cyl(0.035, 0.065, 0.2, body, 0, (hy + 0.29) / 2, (hz + 0.08) / 2, 8);
  neck.rotation.x = pecking ? 2.2 : 0.35;
  g.add(neck);
  ball(0.052, body, 0, hy, hz);
  const red = mat(0xc8322b);
  g.add(box(0.012, 0.05, 0.07, red, 0, hy + 0.06, hz), box(0.02, 0.04, 0.02, red, 0, hy - 0.05, hz + 0.045));
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.05, 6).rotateX(Math.PI / 2), mat(0xe0a030));
  beak.position.set(0, hy, hz + 0.07);
  g.add(beak);
  for (const s of [-0.05, 0.05]) g.add(cyl(0.01, 0.01, 0.15, mat(0xd9a441), s, 0.075, 0, 5), box(0.05, 0.01, 0.08, mat(0xd9a441), s, 0.008, 0.02));
  g.position.set(x, 0.07, z);
  g.rotation.y = turn;
  return g;
}

export function buildCoop(root) {
  const g = new THREE.Group();
  g.rotation.y = Math.PI;
  root.add(g);
  const steel = mat(STEEL);
  const trim = mat(TRIM);
  const X0 = -2.3, MID = -0.3, X1 = 2.3; // 木屋 X0～MID、活動區 MID～X1
  const ZB = -1.2, ZF = 1.2; // 後、前

  // 白石子地與水泥收邊
  const pebble = texMat(pebbleTexture());
  const pad = flat(6.2, 4.3, pebble, 0.045);
  const uv = pad.geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 6.2 / 1.2, uv.getY(i) * 4.3 / 1.2);
  pad.position.z = 0.35;
  g.add(pad);
  const curb = tileMat('concrete', 2, { color: 0xe2ddd2 });
  for (const [w, d, x, z] of [[6.4, 0.14, 0, 2.55], [6.4, 0.14, 0, -1.85], [0.14, 4.4, 3.15, 0.35], [0.14, 4.4, -3.15, 0.35]]) g.add(box(w, 0.14, d, curb, x, 0.07, z));
  for (const z of [ZB, ZF]) g.add(box(X1 - X0 + 0.16, 0.12, 0.14, curb, 0, 0.06, z));
  for (const x of [X0, X1]) g.add(box(0.14, 0.12, ZF - ZB, curb, x, 0.06, 0));
  // 粗糠地
  const husk = flat(X1 - X0, ZF - ZB, tileMat('soil', 0.8, { color: 0xffd890, emissive: 0x5a4420 }), 0.07);
  g.add(husk);

  // ── 木屋：架高，底下是鐵絲網 ──
  const sw = MID - X0, sx = (X0 + MID) / 2, sd = ZF - ZB;
  const y0 = 0.5, top = 2.18; // 屋簷前高後低，牆頂被屋頂蓋住
  g.add(pine(sw, top - y0, sd, sx, (y0 + top) / 2, 0));
  for (const x of [X0, MID]) for (const z of [ZB, ZF]) g.add(box(0.09, top - y0 + 0.04, 0.09, trim, x, (y0 + top) / 2, z));
  g.add(box(sw + 0.09, 0.08, 0.06, trim, sx, y0 + 0.02, ZF + 0.02), box(sw + 0.09, 0.08, 0.06, trim, sx, y0 + 0.02, ZB - 0.02));
  for (const x of [X0 + 0.02, MID - 0.02]) for (const z of [ZB + 0.02, ZF - 0.02]) g.add(box(0.08, y0, 0.08, steel, x, y0 / 2, z));
  g.add(wire(sw, 0.4, sx, 0.3, ZF), wire(sw, 0.4, sx, 0.3, ZB), wire(sd, 0.4, X0, 0.3, 0, Math.PI / 2));
  // 長條玻璃窗與窗框
  const wz = ZF + 0.012;
  const wy = 1.4, ww = 1.5, wh = 0.42, wx = sx + 0.04;
  g.add(box(ww, wh, 0.03, mat(0x2b3136), wx, wy, wz));
  for (const s of [-1, 1]) g.add(box(ww + 0.1, 0.05, 0.06, trim, wx, wy + s * (wh / 2 + 0.02), wz + 0.01), box(0.05, wh + 0.09, 0.06, trim, wx + s * (ww / 2 + 0.02), wy, wz + 0.01));
  g.add(box(0.035, wh, 0.05, trim, wx + 0.12, wy, wz + 0.012));
  g.add(box(0.62, 0.012, 0.034, mat(0x5d6a72), wx - 0.4, wy + 0.1, wz + 0.002)); // 玻璃反光
  // 集蛋箱：往外凸，上面是掀蓋
  const ez = ZF + 0.22;
  g.add(pine(1.62, 0.52, 0.42, sx + 0.03, 0.83, ez));
  const lid = box(1.78, 0.045, 0.56, mat(0x7a4526), sx + 0.03, 1.13, ez + 0.03);
  lid.rotation.x = 0.13;
  g.add(lid, box(0.05, 0.13, 0.02, steel, sx + 0.12, 1.02, ez + 0.225));
  // 招牌
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.32), signMat());
  sign.position.set(sx + 0.05, 1.86, ZF + 0.03);
  sign.userData.keep = true;
  g.add(sign);
  // 東側的門：木框、鉸鏈、門把
  const dx = X0 - 0.015;
  for (const z of [-0.62, 0.32]) g.add(box(0.05, 1.55, 0.06, trim, dx, 1.32, z));
  for (const y of [0.56, 2.08]) g.add(box(0.05, 0.06, 1.0, trim, dx, y, -0.15));
  for (const y of [0.85, 1.75]) g.add(box(0.04, 0.05, 0.18, steel, dx - 0.02, y, -0.52));
  g.add(box(0.05, 0.12, 0.03, steel, dx - 0.03, 1.3, 0.22));

  // ── 鐵絲網活動區 ──
  const DOOR = 1.55; // 右邊一扇門
  const roofY = (z) => 2.2 + ((z - ZB) / (ZF - ZB)) * 0.22;
  for (const [x, z] of [[MID + 0.08, ZF], [DOOR, ZF], [X1, ZF], [MID + 0.08, ZB], [1, ZB], [X1, ZB], [X1, 0]]) g.add(box(0.07, roofY(z), 0.07, steel, x, roofY(z) / 2, z));
  for (const z of [ZF, ZB]) for (const y of [0.16, 1.12, 2.12]) g.add(box(X1 - MID, 0.05, 0.05, steel, (X1 + MID) / 2, y, z));
  for (const y of [0.16, 1.12, 2.12]) g.add(box(0.05, 0.05, ZF - ZB, steel, X1, y, 0));
  const rw = X1 - MID;
  g.add(wire(rw, 2.0, (X1 + MID) / 2, 1.15, ZF), wire(rw, 2.0, (X1 + MID) / 2, 1.15, ZB), wire(ZF - ZB, 2.0, X1, 1.15, 0, Math.PI / 2));
  g.add(box(0.04, 0.12, 0.05, mat(0x3b4148), DOOR + 0.1, 1.2, ZF + 0.05));
  // 三張認識雞的說明牌
  [0x2f6fb5, 0xd9622b, 0x4b5563].forEach((c, i) => {
    const x = MID + 0.32 + i * 0.32;
    g.add(box(0.25, 0.36, 0.015, mat(0xf6f6f2), x, 1.36, ZF + 0.04), box(0.25, 0.08, 0.018, mat(c), x, 1.5, ZF + 0.042));
    g.add(box(0.12, 0.08, 0.018, mat(0x7c9a6a), x, 1.4, ZF + 0.042));
    for (let k = 0; k < 3; k++) g.add(box(0.19, 0.012, 0.018, mat(0xb8bcc0), x, 1.32 - k * 0.035, ZF + 0.042));
  });

  // ── 屋頂：前高後低，前面伸出去遮雨 ──
  const R = new THREE.Group();
  const slope = Math.atan2(0.22, ZF - ZB);
  R.position.set(0, roofY(0) + 0.07, 0.28);
  R.rotation.x = -slope;
  const rwid = 5.3, rdep = 3.5;
  const sheet = new THREE.Mesh(metricUV(new THREE.BoxGeometry(rwid, 0.05, rdep), rwid, 0.05, rdep, 1, 1), texMat(ribTexture('#aeb6bb', '#8f989e')));
  sheet.position.y = 0.08;
  R.add(sheet, box(rwid - 0.06, 0.02, rdep - 0.06, mat(0xf4f3ee), 0, 0.045, 0)); // 底面是白色隔熱板
  const dark = mat(0x4a5158);
  for (const s of [-1, 1]) R.add(box(rwid + 0.08, 0.17, 0.05, dark, 0, 0.05, s * rdep / 2), box(0.05, 0.17, rdep, dark, s * (rwid / 2 + 0.015), 0.05, 0));
  for (let i = 0; i < 5; i++) R.add(box(0.07, 0.09, rdep - 0.1, steel, -rwid / 2 + 0.3 + i * ((rwid - 0.6) / 4), -0.01, 0));
  g.add(R);
  // 投光燈
  const lamp = new THREE.Group();
  lamp.position.set(MID - 0.05, 2.08, ZF + 0.16);
  lamp.rotation.x = 0.35;
  lamp.add(box(0.27, 0.2, 0.05, mat(0x1f2326)), box(0.22, 0.15, 0.02, mat(0xf4f1df), 0, 0, 0.025));
  g.add(lamp);

  // ── 裡面：棲木、水盆、飼料盤、雞 ──
  const branch = mat(0x6b5442);
  const perch = (x, y, z, len, rz, ry) => {
    const b = cyl(0.03, 0.04, len, branch, x, y, z, 7);
    b.rotation.set(0, ry, rz);
    g.add(b);
  };
  perch(1.0, 0.95, -0.55, 2.3, Math.PI / 2 - 0.08, 0.1);
  perch(0.4, 0.6, -0.6, 1.2, 0.35, 0);
  perch(1.75, 0.55, -0.5, 1.1, -0.3, 0.4);
  g.add(cyl(0.16, 0.11, 0.09, mat(0xb4603c), 1.7, 0.12, 0.3, 14), cyl(0.14, 0.14, 0.01, mat(0x6f95a3), 1.7, 0.16, 0.3, 14));
  g.add(box(0.4, 0.05, 0.16, mat(0x2c2a2e), 0.75, 0.1, 0.35), box(0.34, 0.02, 0.1, mat(0xd9b562), 0.75, 0.125, 0.35));
  g.add(hen(0.55, 0.68, 2.9, 0x26252a, true), hen(1.35, 0.62, 0.7, 0xf4efe4), hen(1.95, -0.35, -1.3, 0xa8663a), hen(0.25, -0.05, 1.3, 0xf4efe4));

  g.traverse((o) => { if (o.isMesh && !o.material.transparent) o.castShadow = o.receiveShadow = true; });
  return 2.7;
}

let signCache = null;
function signMat() {
  if (!signCache) {
    signCache = photoMat('coop-sign.png').clone();
    signCache.alphaTest = 0.5;
  }
  return signCache;
}
