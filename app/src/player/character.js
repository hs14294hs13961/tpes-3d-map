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
    size = person.root.scale.y * (height / 1.2);
    person.root.scale.multiplyScalar(height / 1.2);
    root.remove(body);
    root.add(person.root);
    root.updateWorldMatrix(true, true);
    const toRoot = root.matrixWorld.clone().invert();
    restInv = Object.fromEntries(['LeftHand', 'Spine02'].map((n) => {
      const local = toRoot.clone().multiply(person.root.getObjectByName(n).matrixWorld);
      return [n, { inv: local.clone().invert(), pos: new THREE.Vector3().setFromMatrixPosition(local) }];
    }));
    return person;
  });
  let size = 1;
  let breath = Math.random() * 6;

  // 右手提著東西走（吹葉機）：obj 的位置＝離手的距離，每一格都跟著手
  let held = null;
  const hand = new THREE.Vector3();
  function hold(obj) {
    root.add(obj);
    held = { obj, off: obj.position.clone() };
    ready.then((p) => p?.setGrip(true));
  }

  // 把東西固定在某根骨頭上（接力棒、號碼布），跟著身體動。obj 的位置以「站直時」的人物座標給；
  // atBone＝true 時改成以那根骨頭為原點
  let restInv = null;
  function attach(obj, boneName, atBone = false) {
    const at = obj.userData.at ??= { p: obj.position.clone(), q: obj.quaternion.clone() };
    root.add(obj);
    ready.then((p) => {
      if (!p || obj.parent !== root) return; // 模型讀不到，或已經交給下一個人
      const rest = restInv[boneName];
      const m = new THREE.Matrix4().compose(atBone ? at.p.clone().add(rest.pos) : at.p, at.q, new THREE.Vector3(1, 1, 1));
      m.premultiply(rest.inv).decompose(obj.position, obj.quaternion, obj.scale);
      p.root.getObjectByName(boneName).add(obj);
    });
  }
  function detach(obj) {
    obj.removeFromParent();
    obj.position.copy(obj.userData.at.p);
    obj.quaternion.copy(obj.userData.at.q);
    obj.scale.set(1, 1, 1);
  }

  let phase = 0;
  // speed：公尺／秒
  function animate(speed, dt) {
    if (person) {
      person.move((speed * 1.2) / height, dt);
      breath += dt;
      person.root.scale.y = size * (1 + Math.sin(breath * 2.2) * 0.005); // 站著也有呼吸
      if (held) {
        person.root.getObjectByName('RightHand').getWorldPosition(hand);
        held.obj.position.copy(root.worldToLocal(hand)).add(held.off);
      }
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

  return { root, animate, ready, marker, hold, attach, detach };
}
