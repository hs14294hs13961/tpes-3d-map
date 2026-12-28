// 走路角色：穿太平T 的學生 3D 模型（身高約 1.3 m），面向局部 +z。
// 模型還沒載好時，先用方塊造型頂著。
import * as THREE from 'three';
import { loadPerson, spawnPerson } from './people.js';

const SKIN = 0xf2c9a0;
const HAIR = 0x2b2118;
const TEE = 0xb8e0d3; // 太平T：海藍色（設計稿色票）
const TEE_RIB = 0x9fcdbd; // 領口羅紋

// 胸前 70 週年圖案（從設計稿裁切、去背），男女共用一張
let teeLogo = null;
function teeLogoMat() {
  if (!teeLogo) {
    const tex = new THREE.TextureLoader().load('./public/textures/tee-logo.png');
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    teeLogo = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.4 });
  }
  return teeLogo;
}

function part(w, h, d, color, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

// 以「關節」為原點的肢體：子物件往下長，旋轉 pivot 就是擺動
function limb(w, h, d, color, x, y, extra) {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, 0);
  pivot.add(part(w, h, d, color, 0, -h / 2, 0));
  if (extra) pivot.add(extra);
  return pivot;
}

// kind → 模型與身高（公尺）
const PEOPLE = {
  boy: ['student-m1', 1.3], boy2: ['student-m3', 1.3], girl: ['student-f1', 1.3], girl2: ['student-f2', 1.27],
  uncle: ['uncle', 1.68], director: ['director-zhuang', 1.72],
};
const STRIDE = 1.15; // 走路動作一個循環大約走幾公尺（1.3 m 的學生）

export function createCharacter(kind = 'boy') {
  const root = new THREE.Group();
  const body = new THREE.Group(); // 走路時上下彈跳
  root.add(body);

  const girl = kind.startsWith('girl');
  const shirt = TEE;
  const bottom = girl ? 0xb91c1c : 0x1e3a8a;

  // 腿與鞋
  const shoe = () => part(0.16, 0.08, 0.24, 0x1f2937, 0, -0.58, 0.03);
  const legL = limb(0.14, 0.55, 0.16, girl ? SKIN : bottom, -0.1, 0.6, shoe());
  const legR = limb(0.14, 0.55, 0.16, girl ? SKIN : bottom, 0.1, 0.6, shoe());
  body.add(legL, legR);

  // 身體：太平T（圓領短袖），胸前印 70 週年圖案
  body.add(part(0.42, 0.44, 0.24, shirt, 0, 0.82, 0));
  body.add(part(0.2, 0.035, 0.02, TEE_RIB, 0, 1.02, 0.125));
  const logo = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.114), teeLogoMat());
  logo.position.set(0, 0.9, 0.1205);
  body.add(logo);
  if (girl) body.add(part(0.48, 0.22, 0.3, bottom, 0, 0.58, 0)); // 裙子
  else body.add(part(0.42, 0.14, 0.25, bottom, 0, 0.6, 0)); // 短褲腰

  // 手臂：短袖＋皮膚
  const armL = limb(0.11, 0.18, 0.13, shirt, -0.27, 1.02, part(0.1, 0.24, 0.11, SKIN, 0, -0.3, 0));
  const armR = limb(0.11, 0.18, 0.13, shirt, 0.27, 1.02, part(0.1, 0.24, 0.11, SKIN, 0, -0.3, 0));
  body.add(armL, armR);

  // 頭、頭髮、眼睛
  const head = new THREE.Group();
  head.position.y = 1.2;
  head.add(part(0.3, 0.3, 0.3, SKIN));
  head.add(part(0.32, 0.09, 0.32, HAIR, 0, 0.17, 0));
  head.add(part(0.32, 0.18, 0.06, HAIR, 0, 0.06, -0.14));
  if (girl) {
    head.add(part(0.3, 0.32, 0.07, HAIR, 0, -0.06, -0.16)); // 長髮
    head.add(part(0.08, 0.2, 0.08, HAIR, -0.19, -0.02, -0.08));
    head.add(part(0.08, 0.2, 0.08, HAIR, 0.19, -0.02, -0.08));
  }
  head.add(part(0.05, 0.05, 0.02, 0x111827, -0.07, 0.01, 0.151));
  head.add(part(0.05, 0.05, 0.02, 0x111827, 0.07, 0.01, 0.151));
  head.add(part(0.08, 0.025, 0.02, 0xc2410c, 0, -0.08, 0.151));
  body.add(head);

  // 腳下的光圈：遠看也找得到自己
  const marker = new THREE.Mesh(
    new THREE.RingGeometry(0.45, 0.6, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x14b8a6, transparent: true, opacity: 0.85, depthWrite: false })
  );
  marker.position.y = 0.09; // 高過跑道與球場貼圖，避免閃爍
  marker.renderOrder = 9;
  root.add(marker);

  // 3D 模型載好就換掉方塊人
  let person = null;
  const [key, height] = PEOPLE[kind] || PEOPLE.boy;
  const ready = loadPerson(key).then((model) => {
    if (!model) return null;
    person = spawnPerson(model);
    person.root.scale.multiplyScalar(height / 1.2);
    root.remove(body);
    root.add(person.root);
    return person;
  });
  let weight = 0;
  let lean = 0;

  // 把東西交給人物拿著（位置以身高 1.3 m 的比例換算，跟著人物走）
  function hold(obj) {
    root.add(obj);
  }

  let phase = 0;
  // speed：公尺／秒
  function animate(speed, dt) {
    if (person) {
      // 站著＝原本站姿，走路＝走路動作；切換時慢慢混合，腳步快慢跟著實際速度
      const want = speed > 0.05 ? 1 : 0;
      weight += (want - weight) * Math.min(1, dt * 9);
      person.walk.setEffectiveWeight(weight);
      person.walk.timeScale = Math.min(3.2, ((speed / STRIDE) * person.walk.getClip().duration * 1.3) / height);
      person.mixer.update(dt);
      // 跑起來身體前傾、上下彈跳
      lean += (Math.min(0.2, Math.max(0, speed - 1.8) * 0.045) - lean) * Math.min(1, dt * 6);
      person.root.rotation.x = lean;
      phase += dt * speed * 3.4;
      person.root.position.y = Math.abs(Math.sin(phase)) * Math.min(0.07, Math.max(0, speed - 1.8) * 0.02);
      return;
    }
    const amp = Math.min(1, speed / 2.5);
    if (speed > 0.05) phase += dt * (5 + speed * 2.5);
    else phase *= 0.85; // 停下時慢慢收回
    const swing = Math.sin(phase) * 0.7 * amp;
    legL.rotation.x = swing;
    legR.rotation.x = -swing;
    armL.rotation.x = -swing * 0.9;
    armR.rotation.x = swing * 0.9;
    body.position.y = Math.abs(Math.sin(phase)) * 0.04 * amp;
  }

  return { root, animate, ready, marker, hold };
}
