// 3D 人物：和「太平群島」網站共用同一批模型與處理方式（那邊的 src/scene/characters.js）。
// 讀模型、把真正的太平T 圖案印進衣服貼圖、複製給每個人物。
// 模型都是同一套 24 根骨頭的骨架，身高 1.2 公尺、面向 +z。走路與跑步動作另外放在 move-*.glb。
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/SkeletonUtils.js';

// 每款模型的檔案與胸前圖案：tee＝太平T 正中央，polo＝POLO 左胸校徽，沒寫＝不印（叔公穿背心）。
// cover：AI 貼圖胸口有模糊的字，要先用衣服底色蓋掉（只有最早做的男 1）。
// erase：AI 自己多畫在衣服上的東西，填範圍 [x0, y0, x1, y1]（公尺）就會塗回衣服底色（黃薇胸前的紅蘿蔔）。
const BASE = './public/models/';
const MODELS = {
  'student-m1': { file: 'student-m1.glb', logo: 'tee', cover: true },
  'student-m3': { file: 'student-m3.glb', logo: 'tee' },
  'student-f1': { file: 'student-f1.glb', logo: 'tee' },
  'student-f2': { file: 'student-f2.glb', logo: 'tee' },
  'director-zhuang': { file: 'director-zhuang.glb', logo: 'polo' },
  uncle: { file: 'uncle.glb' },
};
// 圖案位置都用骨架比例算（f：臀到脖子之間的高度比例；w、x：相對肩寬），每位身材不同也對得上
const LOGOS = {
  tee: { src: './public/textures/tee-logo.png', f: 0.5, w: 1.0, x: 0 },
  polo: { src: './public/textures/polo-badge.png', f: 0.68, w: 0.24, x: 0.28 },
};

const loader = new GLTFLoader();

// 求把 (px,py) 對到 (tx,ty) 的 2D 仿射矩陣，給 canvas setTransform 用
function affine([a, b, c], [A, B, C]) {
  const d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
  const m11 = ((B[0] - A[0]) * (c[1] - a[1]) - (C[0] - A[0]) * (b[1] - a[1])) / d;
  const m12 = ((C[0] - A[0]) * (b[0] - a[0]) - (B[0] - A[0]) * (c[0] - a[0])) / d;
  const m21 = ((B[1] - A[1]) * (c[1] - a[1]) - (C[1] - A[1]) * (b[1] - a[1])) / d;
  const m22 = ((C[1] - A[1]) * (b[0] - a[0]) - (B[1] - A[1]) * (c[0] - a[0])) / d;
  return [m11, m21, m12, m22, A[0] - m11 * a[0] - m12 * a[1], A[1] - m21 * a[0] - m22 * a[1]];
}

// 圖案片：太平T 圖案或校徽。cover 時先鋪衣服底色、四邊漸淡，蓋掉 AI 貼圖上模糊的字
function logoPatch(logo, cover) {
  const W = 512, H = cover ? 220 : Math.round((W * logo.height) / logo.width);
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d');
  if (cover) {
    g.fillStyle = cover;
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'destination-in';
    const fade = (x1, y1) => {
      const l = g.createLinearGradient(0, 0, x1, y1);
      l.addColorStop(0, 'rgba(0,0,0,0)');
      l.addColorStop(0.18, '#000');
      l.addColorStop(0.82, '#000');
      l.addColorStop(1, 'rgba(0,0,0,0)');
      return l;
    };
    g.fillStyle = fade(W, 0);
    g.fillRect(0, 0, W, H);
    g.fillStyle = fade(0, H);
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'source-over';
  }
  const lw = cover ? W * 0.78 : W, lh = (lw * logo.height) / logo.width;
  g.drawImage(logo, (W - lw) / 2, (H - lh) / 2, lw, lh);
  return cv;
}

// 骨頭的世界座標
function boneAt(root, name) {
  const v = new THREE.Vector3();
  root.getObjectByName(name).getWorldPosition(v);
  return v;
}

// 從正面把胸口範圍的三角形投影到圖案片上，逐一畫進貼圖的 UV 位置，圖案就會跟著衣服彎
function bakeLogo(root, logo, spec, { cover, erase }) {
  root.updateMatrixWorld(true);
  let mesh;
  root.traverse((o) => { if (o.isSkinnedMesh) mesh = o; });
  const hips = boneAt(root, 'Hips'), neck = boneAt(root, 'neck');
  const shoulders = Math.abs(boneAt(root, 'LeftArm').x - boneAt(root, 'RightArm').x);
  const y = hips.y + (neck.y - hips.y) * spec.f, x0 = shoulders * spec.x;
  const { index, attributes: { uv } } = mesh.geometry;
  const img = mesh.material.map.image, W = img.width, H = img.height;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const pixels = g.getImageData(0, 0, W, H).data;
  const colorAt = (u, v) => {
    const i = (Math.floor(v * H) * W + Math.floor(u * W)) * 4;
    return [pixels[i], pixels[i + 1], pixels[i + 2]];
  };

  // 衣服顏色取身體中線（男 1 胸口有字，改取腰部）；之後只印在顏色接近的三角形上，避開頭髮與手
  const plain = new THREE.Raycaster(new THREE.Vector3(0, hips.y + (neck.y - hips.y) * (cover ? 0.18 : 0.72), 2), new THREE.Vector3(0, 0, -1))
    .intersectObject(mesh, false)[0];
  const [sr, sg, sb] = colorAt(plain.uv.x, plain.uv.y);
  const isShirt = ([r, gg, b]) => Math.abs(r - sr) + Math.abs(gg - sg) + Math.abs(b - sb) < 90;

  // 掃過範圍，從每個點往外找「不是衣服色」的相連像素塗回底色（圖案可能被接縫切成好幾片）；限制半徑，不會跑到別的部位
  if (erase) {
    const data = g.getImageData(0, 0, W, H), d = data.data;
    const away = (i) => Math.abs(d[i] - sr) + Math.abs(d[i + 1] - sg) + Math.abs(d[i + 2] - sb) > 36;
    const ray = new THREE.Raycaster();
    for (let ey = erase[1]; ey <= erase[3]; ey += 0.005) {
      for (let ex = erase[0]; ex <= erase[2]; ex += 0.005) {
        ray.set(new THREE.Vector3(ex, ey, 2), new THREE.Vector3(0, 0, -1));
        const hit = ray.intersectObject(mesh, false)[0];
        const cx = Math.floor(hit.uv.x * W), cy = Math.floor(hit.uv.y * H), R = 22;
        if (!away((cy * W + cx) * 4)) continue;
        const stack = [[cx, cy]];
        while (stack.length) {
          const [px, py] = stack.pop();
          for (let dy = -2; dy <= 2; dy++) {
            for (let dx = -2; dx <= 2; dx++) { // 連邊緣的漸層一起塗掉
              const i = ((py + dy) * W + px + dx) * 4;
              d[i] = sr; d[i + 1] = sg; d[i + 2] = sb;
            }
          }
          for (const [nx, ny] of [[px + 3, py], [px - 3, py], [px, py + 3], [px, py - 3]]) {
            if (Math.hypot(nx - cx, ny - cy) <= R && away((ny * W + nx) * 4)) stack.push([nx, ny]);
          }
        }
      }
    }
    g.putImageData(data, 0, 0);
  }

  const patch = logoPatch(logo, cover ? `rgb(${sr},${sg},${sb})` : null);
  const PW = patch.width, PH = patch.height, w = (shoulders * spec.w) / (cover ? 0.78 : 1), h = (w * PH) / PW;

  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  for (let i = 0; i < index.count; i += 3) {
    const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    ids.forEach((k, j) => mesh.getVertexPosition(k, v[j]).applyMatrix4(mesh.matrixWorld)); // 套用骨架後的實際位置
    n.crossVectors(e1.subVectors(v[1], v[0]), e2.subVectors(v[2], v[0])).normalize();
    const cx = (v[0].x + v[1].x + v[2].x) / 3, cy = (v[0].y + v[1].y + v[2].y) / 3, cz = (v[0].z + v[1].z + v[2].z) / 3;
    if (n.z < 0.25 || cz < 0 || Math.abs(cx - x0) > w / 2 + 0.03 || Math.abs(cy - y) > h / 2 + 0.03) continue;
    if (!cover && !isShirt(colorAt((uv.getX(ids[0]) + uv.getX(ids[1]) + uv.getX(ids[2])) / 3, (uv.getY(ids[0]) + uv.getY(ids[1]) + uv.getY(ids[2])) / 3))) continue;
    const P = v.map((q) => [((q.x - x0 + w / 2) / w) * PW, ((y + h / 2 - q.y) / h) * PH]);
    const T = ids.map((k) => [uv.getX(k) * W, uv.getY(k) * H]);
    // 三角形往外撐開不到 1 像素，避免接縫露出原本的字
    const ctr = [(T[0][0] + T[1][0] + T[2][0]) / 3, (T[0][1] + T[1][1] + T[2][1]) / 3];
    g.save();
    g.beginPath();
    T.forEach(([tx, tz], j) => {
      const dx = tx - ctr[0], dz = tz - ctr[1], l = Math.hypot(dx, dz) || 1;
      g[j ? 'lineTo' : 'moveTo'](tx + (dx / l) * 0.8, tz + (dz / l) * 0.8);
    });
    g.closePath();
    g.clip();
    g.setTransform(...affine(P, T));
    g.drawImage(patch, 0, 0);
    g.restore();
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  mesh.material.map = tex;
  mesh.material.needsUpdate = true;
}

// 走路時大腿往後擺，原本屁股的皮膚跟著大腿轉，左右兩半就一上一下錯開（從背後拉近看很嚇人）。
// 把髖關節附近和以上的皮膚改成跟著骨盆，往下一小段再慢慢交還給大腿；背面的屁股比正面的大腿根低，所以背面多留一點。
const HIP_BAND = 0.42; // 交接區的長度，佔大腿長度的比例
export function firmHips(root) {
  root.updateMatrixWorld(true);
  let mesh;
  root.traverse((o) => { if (o.isSkinnedMesh) mesh = o; });
  const bones = mesh.skeleton.bones;
  const hips = bones.findIndex((b) => b.name === 'Hips');
  const legs = ['LeftUpLeg', 'RightUpLeg'].map((n) => bones.findIndex((b) => b.name === n));
  if (hips < 0 || legs.includes(-1)) return;
  const joint = boneAt(root, 'LeftUpLeg'), knee = boneAt(root, 'LeftLeg');
  const band = (joint.y - knee.y) * HIP_BAND;
  const { skinIndex: si, skinWeight: sw } = mesh.geometry.attributes;
  const get = ['getX', 'getY', 'getZ', 'getW'], set = ['setX', 'setY', 'setZ', 'setW'];
  const v = new THREE.Vector3();
  for (let i = 0; i < si.count; i++) {
    mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);
    const top = joint.y - band * (v.z < joint.z ? 0.45 : 0.4); // 這個高度以上完全跟著骨盆（前面包含衣服下襬，抬腿時才不會被扯起來）
    const f = 1 - THREE.MathUtils.smoothstep(top - v.y, 0, band);
    if (f <= 0) continue;
    const idx = get.map((g) => si[g](i)), w = get.map((g) => sw[g](i));
    let moved = 0;
    for (let k = 0; k < 4; k++) {
      if (!legs.includes(idx[k]) || w[k] <= 0) continue;
      moved += w[k] * f;
      w[k] *= 1 - f;
    }
    if (moved <= 0) continue;
    let slot = idx.findIndex((b, k) => b === hips && w[k] > 0);
    if (slot < 0) slot = w.indexOf(Math.min(...w)); // 沒有骨盆的欄位：借用份量最小的那一格
    if (idx[slot] !== hips) { idx[slot] = hips; w[slot] = 0; }
    w[slot] += moved;
    const sum = w[0] + w[1] + w[2] + w[3];
    for (let k = 0; k < 4; k++) {
      si[set[k]](i, idx[k]);
      sw[set[k]](i, w[k] / sum);
    }
  }
  for (const a of [si, sw]) {
    if (a.isInterleavedBufferAttribute) a.data.needsUpdate = true;
    else a.needsUpdate = true;
  }
}

// 模型的站姿手臂張開約 60 度（A 字），站著不動時很僵硬，往下收一點比較自然。
// 原本的站姿記在 userData.rest0，套走路動作時要用原本的站姿算差值。單位：弧度
const ARM_DOWN = 0.26;
export function lowerArms(root) {
  root.updateMatrixWorld(true);
  root.traverse((o) => { if (o.isBone && !o.userData.rest0) o.userData.rest0 = o.quaternion.clone(); });
  const fwd = new THREE.Vector3(0, 0, 1);
  for (const [name, side] of [['LeftArm', 1], ['RightArm', -1]]) {
    const bone = root.getObjectByName(name);
    if (!bone) continue;
    const parent = bone.parent.getWorldQuaternion(new THREE.Quaternion());
    const down = new THREE.Quaternion().setFromAxisAngle(fwd, -side * ARM_DOWN);
    bone.quaternion.premultiply(parent.clone().invert().multiply(down).multiply(parent));
  }
  root.updateMatrixWorld(true);
}

// ── 走路與跑步動作 ─────────────────────────────────
// 動作檔只有骨架（tools/models/extract_motion.py 抽出來的），全部人物共用。
// 每個人的站姿、骨頭長度都不同，所以搬「世界座標裡轉了多少」，不直接套骨頭角度。
const MOVES = { walk: 'move-walk.glb', run: 'move-run.glb' };
// 動作來自一般身材的人，Q 版人物身體比較圓，手臂要往外張開一點點，才不會黏在身上、插進衣服裡。單位：弧度
const ARM_OUT = { walk: 0.14, run: 0.2 };
// 同樣因為身體圓，腰照原動作彎會把肚子擠出皺褶：骨盆與脊椎只取一部分的轉動（1＝照原動作）
const TORSO = { walk: 0.6, run: 0.5 };
const BEND = 0.3; // 脊椎相對骨盆多彎的部分再打折
const LIMBS = ['LeftArm', 'LeftForeArm', 'RightArm', 'RightForeArm', 'LeftUpLeg', 'LeftLeg', 'RightUpLeg', 'RightLeg'];
const FPS = 30;

const V = () => new THREE.Vector3();
const Q = () => new THREE.Quaternion();
const boneDir = (b) => b.children[0].getWorldPosition(V()).sub(b.getWorldPosition(V())).normalize();
const bonesOf = (root) => {
  const map = {};
  root.traverse((o) => { if (o.name && o.parent && (o.isBone || o.children.length || /Hand|Toe|Head/.test(o.name))) map[o.name] ??= o; });
  return map;
};

/**
 * 把動作搬到某個人物身上。回傳動作片段，以及：
 * speed：照原速播放時，踩在地上的腳往後推的速度（公尺／秒）；腳步配合它，腳才不會在地上滑。
 * offset：左腳跨到最前面的時間點（0～1），走路和跑步混合時用來對齊左右腳。
 */
function retarget(name, move, tgt) {
  const src = move.scene;
  const clip = move.animations[0];
  const mixer = new THREE.AnimationMixer(src);
  const sb = bonesOf(src), tb = bonesOf(tgt);
  const names = [];
  tgt.traverse((o) => { if (o.isBone && sb[o.name] && clip.tracks.some((t) => t.name === `${o.name}.quaternion`)) names.push(o.name); });

  // 站姿：來源用動作檔的預設姿勢，人物用原本的站姿（還沒把手放下來之前）
  src.updateMatrixWorld(true);
  const now = names.map((n) => tb[n].quaternion.clone());
  names.forEach((n) => tb[n].quaternion.copy(tb[n].userData.rest0));
  tgt.updateMatrixWorld(true);
  const rest = {};
  for (const n of names) {
    const s0 = sb[n].getWorldQuaternion(Q()), t0 = tb[n].getWorldQuaternion(Q());
    // 四肢先轉到和來源同方向，站姿張手的角度不同也不影響
    if (LIMBS.includes(n)) t0.premultiply(Q().setFromUnitVectors(boneDir(tb[n]), boneDir(sb[n])));
    rest[n] = { sInv: s0.invert(), t0 };
  }
  const hipS = sb.Hips.getWorldPosition(V()), hipT = tb.Hips.getWorldPosition(V());
  const floorY = Math.min(tb.LeftToeBase.getWorldPosition(V()).y, tb.RightToeBase.getWorldPosition(V()).y);
  const k = hipT.y / hipS.y;
  const upper = tb.Hips.parent;

  const N = Math.max(8, Math.round(clip.duration * FPS));
  const quats = Object.fromEntries(names.map((n) => [n, []]));
  const hips = [], feet = [];
  const action = mixer.clipAction(clip).play();
  const first = V(), last = V();
  action.time = 0; mixer.update(0); src.updateMatrixWorld(true); sb.Hips.getWorldPosition(first);
  action.time = clip.duration - 1e-4; mixer.update(0); src.updateMatrixWorld(true); sb.Hips.getWorldPosition(last);
  const out = new THREE.Vector3(0, 0, 1), w = Q(), p = V(), pelvis = Q();
  for (let i = 0; i <= N; i++) {
    action.time = Math.min((i / N) * clip.duration, clip.duration - 1e-4);
    mixer.update(0);
    src.updateMatrixWorld(true);
    // 臀部：去掉往前走的位移，只留上下起伏與左右擺動
    sb.Hips.getWorldPosition(p).sub(hipS);
    p.x -= (last.x - first.x) * (i / N) + first.x - hipS.x;
    p.z -= (last.z - first.z) * (i / N) + first.z - hipS.z;
    tb.Hips.position.copy(upper.worldToLocal(p.multiplyScalar(k).add(hipT)));
    for (const n of names) { // 由上往下，先算父骨頭再算子骨頭
      sb[n].getWorldQuaternion(w).multiply(rest[n].sInv);
      if (n === 'Hips') pelvis.copy(w.slerp(Q(), 1 - TORSO[name]));
      if (n.startsWith('Spine')) w.slerp(pelvis, 1 - BEND);
      if (n === 'LeftArm' || n === 'RightArm') w.premultiply(Q().setFromAxisAngle(out, (n === 'LeftArm' ? 1 : -1) * ARM_OUT[name]));
      if (n === 'LeftForeArm' || n === 'RightForeArm') w.premultiply(Q().setFromAxisAngle(out, (n === 'LeftForeArm' ? 1 : -1) * ARM_OUT[name] * 0.2));
      w.multiply(rest[n].t0);
      tb[n].quaternion.copy(tb[n].parent.getWorldQuaternion(Q()).invert().multiply(w));
      tb[n].updateMatrixWorld(true);
      quats[n].push(...tb[n].quaternion.toArray());
    }
    hips.push(tb.Hips.position.clone());
    feet.push(['LeftToeBase', 'RightToeBase'].map((n) => tb[n].getWorldPosition(V())));
  }
  mixer.stopAllAction();

  // 最低的腳剛好踩到地
  const low = Math.min(...feet.flat().map((f) => f.y));
  const drop = upper.worldToLocal(new THREE.Vector3(0, floorY - low, 0)).sub(upper.worldToLocal(V()));
  hips.forEach((h) => h.add(drop));

  const dt = clip.duration / N;
  const push = [];
  let offset = 0, far = -Infinity;
  for (let i = 0; i < N; i++) {
    const lead = feet[i][0].z - feet[i][1].z;
    if (lead > far) (far = lead), (offset = i / N);
    for (const f of [0, 1]) if (Math.max(feet[i][f].y, feet[i + 1][f].y) - low < 0.03) push.push((feet[i][f].z - feet[i + 1][f].z) / dt);
  }
  push.sort((x, y) => x - y);
  const speed = push[push.length >> 1] || 1;

  // 還原成站姿
  names.forEach((n, i) => tb[n].quaternion.copy(now[i]));
  tb.Hips.position.copy(upper.worldToLocal(hipT.clone()));
  tgt.updateMatrixWorld(true);
  const times = Array.from({ length: N + 1 }, (_, i) => i * dt);
  const tracks = names.map((n) => new THREE.QuaternionKeyframeTrack(`${n}.quaternion`, times, quats[n]));
  tracks.push(new THREE.VectorKeyframeTrack('Hips.position', times, hips.flatMap((h) => h.toArray())));
  return { clip: new THREE.AnimationClip(name, clip.duration, tracks), speed, offset };
}

const logos = {};
const pending = new Map();
let moves = null;

async function build(key) {
  const def = MODELS[key];
  try {
    moves ??= Promise.all(Object.entries(MOVES).map(async ([n, f]) => [n, await loader.loadAsync(BASE + f)]));
    const [gltf, sources] = await Promise.all([loader.loadAsync(BASE + def.file), moves]);
    if (def.logo) {
      logos[def.logo] ??= new THREE.ImageLoader().loadAsync(LOGOS[def.logo].src).catch(() => null);
      const img = await logos[def.logo];
      if (img) bakeLogo(gltf.scene, img, LOGOS[def.logo], def);
    }
    firmHips(gltf.scene);
    lowerArms(gltf.scene);
    const gaits = Object.fromEntries(sources.map(([n, m]) => [n, retarget(n, m, gltf.scene)]));
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false; // 骨架動畫會讓包圍盒跑掉，乾脆不裁切
      o.castShadow = true;
      const map = o.material.map;
      // 不產生縮圖：AI 貼圖接縫沒留邊，縮圖會把隔壁的顏色滲過來，變成衣服上的刮痕
      map.generateMipmaps = false;
      map.minFilter = THREE.LinearFilter;
      map.needsUpdate = true;
      o.material = new THREE.MeshLambertMaterial({ map });
    });
    return { gltf, scene: gltf.scene, gaits };
  } catch (err) {
    console.warn(`人物模型 ${key} 讀取失敗，改用簡單造型`, err);
    return null;
  }
}

/** 讀一款人物（同一款只讀一次），讀不到回 null。 */
export function loadPerson(key) {
  if (!pending.has(key)) pending.set(key, build(key));
  return pending.get(key);
}

/** 複製一個人物：回傳根節點與 move()。模型身高 1.2 公尺、面向 +z。 */
export function spawnPerson(model) {
  const root = SkeletonUtils.clone(model.scene);
  const mixer = new THREE.AnimationMixer(root);
  const acts = Object.fromEntries(Object.entries(model.gaits).map(([n, g]) => {
    const a = mixer.clipAction(g.clip);
    a.play();
    a.setEffectiveWeight(0);
    return [n, a];
  }));
  let phase = Math.random();
  let going = 0; // 0＝站著，1＝在動
  let running = 0; // 0＝走路，1＝跑步
  let grip = false; // 右手提著機器：手臂固定，不跟著擺

  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();
  // 把某根骨頭轉到指定方向（人物自己的座標：+z 前、+x 左）
  function aim(name, dir) {
    const b = root.getObjectByName(name);
    b.updateWorldMatrix(true, true);
    b.children[0].getWorldPosition(v1).sub(b.getWorldPosition(v2)).normalize();
    v2.set(...dir).normalize().applyQuaternion(root.getWorldQuaternion(q1));
    q1.setFromUnitVectors(v1, v2).multiply(b.getWorldQuaternion(q2));
    b.quaternion.copy(b.parent.getWorldQuaternion(q2).invert().multiply(q1));
  }

  /** speed：公尺／秒（以身高 1.2 公尺的比例）。腳步快慢由速度決定，腳踩地時不會滑動。 */
  function move(speed, dt) {
    going += ((speed > 0.05 ? 1 : 0) - going) * Math.min(1, dt * 9);
    if (speed > 0.05) running += (THREE.MathUtils.smoothstep(speed, 1.55, 2.1) - running) * Math.min(1, dt * 6);
    const rate = (n) => Math.min(n === 'run' ? 2.6 : 2.3, speed / (model.gaits[n].speed * model.gaits[n].clip.duration)); // 每秒幾個循環
    phase = (phase + dt * THREE.MathUtils.lerp(rate('walk'), rate('run'), running)) % 1;
    for (const n of ['walk', 'run']) {
      const g = model.gaits[n];
      acts[n].time = ((phase + g.offset) % 1) * g.clip.duration;
      acts[n].setEffectiveWeight(going * (n === 'run' ? running : 1 - running));
    }
    mixer.update(0);
    if (grip) {
      aim('RightArm', [-0.42, -1, 0.12]);
      aim('RightForeArm', [-0.12, -0.12, 1]);
    }
  }
  move(0, 0);
  return { root, move, setGrip: (on) => { grip = on; } };
}
