// 共讀站室內：一個獨立的 3D 場景。座標：x 沿房間長邊（左＝北）、z 正向是走廊那一面牆（門在那裡）。
// 閱讀挑戰賽的展板沿著對面的牆自動排開，資料多一個月就多一塊。
import * as THREE from 'three';
import { tileMat, photoPlaneMat, cardMat, placeModel } from '../scene/assets.js';
import { readingSignTexture } from '../scene/textures.js';
import { createCharacter } from '../player/character.js';
import { hasBadge } from './challenges.js';

const H = 3.3;
const BOARD_W = 2.3;

function boxUV(w, h, d, mat, x, y, z) { // UV 用公尺，木紋、牆面大小才一致
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let i = 0; i < uv.count; i++) {
    const [a, b] = dims[Math.floor(i / 4)];
    uv.setXY(i, uv.getX(i) * a, uv.getY(i) * b);
  }
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// 一塊展板：上面主視覺、下面月份與主題；拿到徽章會貼上去
function drawBoard(canvas, { cover, month, title, subtitle, note, badge }) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const S = canvas.height;
  ctx.fillStyle = '#fffaf0';
  ctx.fillRect(0, 0, W, S);
  if (cover) ctx.drawImage(cover, 0, 0, W, W * 0.5625);
  const y = W * 0.5625;
  ctx.fillStyle = '#0f766e';
  roundRect(ctx, 34, y - 46, 40 + month.length * 46, 92, 46);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 56px "PingFang TC", "Noto Sans TC", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(month, 62, y + 2);
  ctx.fillStyle = '#1f2937';
  const fit = (text, size, max) => {
    let s = size;
    do { ctx.font = `900 ${s}px "PingFang TC", "Noto Sans TC", sans-serif`; s -= 4; } while (ctx.measureText(text).width > max && s > 28);
  };
  fit(title, 92, W - 80);
  ctx.fillText(title, 40, y + 118);
  fit(subtitle, 42, W - 80);
  ctx.fillStyle = '#6b7280';
  ctx.fillText(subtitle, 42, y + 192);
  ctx.fillStyle = '#b45309';
  ctx.font = '800 40px "PingFang TC", "Noto Sans TC", sans-serif';
  ctx.fillText(note, 42, y + 252);
  if (badge) ctx.drawImage(badge, W - 230, y - 60, 200, 200 * (badge.height / badge.width));
}

const loadImg = (src) => new Promise((ok) => {
  const i = new Image();
  i.onload = () => ok(i);
  i.onerror = () => ok(null);
  i.src = src;
});

export function createReadingRoom({ length, depth, doorX, challenges }) {
  const W = length;
  const D = depth;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf3ead9);
  const blocks = []; // 碰撞：{ x0, x1, z0, z1 } 或 { x, z, r }
  const picks = []; // 可以點的展板
  const add = (o) => (scene.add(o), o);
  const solid = (x, z, w, d) => blocks.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 });

  // ---------- 光 ----------
  scene.add(new THREE.HemisphereLight(0xfff6e6, 0xb58d62, 2.3));
  const key = new THREE.DirectionalLight(0xfff0d8, 1.7);
  key.position.set(3, 9, 7);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(2048);
  Object.assign(key.shadow.camera, { left: -W / 2, right: W / 2, top: 8, bottom: -8, near: 1, far: 24 });
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.03;
  scene.add(key);

  // ---------- 地板、天花板、牆 ----------
  const wood = tileMat('woodlight', 1.2);
  const plaster = tileMat('plaster', 2.4, { color: 0xfff6e4 });
  const flat = (w, d, mat, x, y, z, down = false) => {
    const geo = new THREE.PlaneGeometry(w, d).rotateX(down ? Math.PI / 2 : -Math.PI / 2);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * d);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.receiveShadow = !down;
    return add(m);
  };
  flat(W, D, tileMat('woodfloor', 2.2), 0, 0, 0);
  flat(W, D, new THREE.MeshLambertMaterial({ color: 0xfffaf0, emissive: 0x5a554a }), 0, H, 0, true);
  const wall = (w, h, x, y, z, ry, mat) => {
    const geo = new THREE.PlaneGeometry(w, h);
    if (mat.map?.repeat && mat !== null && mat.userData.photo !== true) {
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
    }
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.receiveShadow = true;
    return add(m);
  };
  const photo = (file, opts) => {
    const m = photoPlaneMat(file, opts);
    m.userData.photo = true;
    return m;
  };
  wall(W, H, 0, H / 2, -D / 2, 0, plaster);
  wall(W, H, 0, H / 2, D / 2, Math.PI, plaster);
  wall(D, H, W / 2, H / 2, 0, -Math.PI / 2, plaster);
  // 左邊整面森林壁畫：同一張圖左右鏡射接起來，接縫看不出來
  const third = D / 3;
  for (let i = 0; i < 3; i++) {
    const geo = new THREE.PlaneGeometry(third, H);
    if (i % 2) {
      const uv = geo.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setX(k, 1 - uv.getX(k));
    }
    const m = new THREE.Mesh(geo, photo('mural.jpg'));
    m.position.set(-W / 2 + 0.01, H / 2, D / 2 - third * (i + 0.5));
    m.rotation.y = Math.PI / 2;
    add(m);
  }
  // 踢腳板與天花板木樑
  for (const z of [-1, 1]) add(boxUV(W, 0.12, 0.04, wood, 0, 0.06, z * (D / 2 - 0.02)));
  for (let x = -W / 2 + 2.1; x < W / 2; x += 2.8) {
    const b = add(boxUV(0.16, 0.18, D, wood, x, H - 0.09, 0));
    b.castShadow = false;
  }

  // ---------- 走廊側：門、窗、窗下矮櫃 ----------
  wall(2.4, 2.15, doorX, 1.075, D / 2 - 0.02, Math.PI, photo('door.jpg'));
  for (const s of [-1, 1]) add(boxUV(0.1, 2.25, 0.1, wood, doorX + s * 1.25, 1.12, D / 2 - 0.05));
  add(boxUV(2.6, 0.1, 0.1, wood, doorX, 2.25, D / 2 - 0.05));
  wall(2.3, 0.73, doorX, 2.72, D / 2 - 0.03, Math.PI, Object.assign(new THREE.MeshLambertMaterial({ map: readingSignTexture() }), { userData: { photo: true } }));
  // 書櫃：照片當正面，rows＝用照片的幾層（共 3 層）
  const shelf = (w, h, d, x, z, ry, rows = 3) => {
    const g = new THREE.Group();
    g.add(boxUV(w, h, d, wood, 0, h / 2, 0));
    const unit = (h / rows) * 3; // 照片是正方形、三層
    const geo = new THREE.PlaneGeometry(w - 0.06, h - 0.06);
    const uv = geo.attributes.uv;
    const n = Math.max(1, Math.round((w / unit) * 4) / 4); // 以格為單位重複，不會切到半格
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * n, uv.getY(i) * (rows / 3));
    const t = shelfRepeat;
    const f = new THREE.Mesh(geo, t);
    f.position.set(0, h / 2, d / 2 + 0.006);
    f.receiveShadow = true;
    g.add(f);
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    add(g);
    const side = Math.abs(Math.sin(ry)) > 0.5;
    solid(x, z, side ? d : w, side ? w : d);
    return g;
  };
  const st = new THREE.TextureLoader().load('./public/tex/shelf.jpg');
  st.wrapS = st.wrapT = THREE.RepeatWrapping;
  st.colorSpace = THREE.SRGBColorSpace;
  st.anisotropy = 8;
  const shelfRepeat = new THREE.MeshLambertMaterial({ map: st });
  // 從室內看出去的窗：外面是亮的
  const wc = document.createElement('canvas');
  wc.width = 512;
  wc.height = 340;
  {
    const c = wc.getContext('2d');
    const g = c.createLinearGradient(0, 0, 0, 340);
    [[0, '#eaf4fb'], [0.5, '#dcebe6'], [0.62, '#a9c79a'], [1, '#8fb07c']].forEach(([k, v]) => g.addColorStop(k, v));
    c.fillStyle = g;
    c.fillRect(0, 0, 512, 340);
    c.filter = 'blur(9px)';
    for (let i = 0; i < 26; i++) {
      c.fillStyle = ['#7fa56a', '#9dbd86', '#6c9560'][i % 3];
      c.beginPath();
      c.arc((i * 97) % 512, 196 + ((i * 41) % 46), 24 + ((i * 13) % 22), 0, 7);
      c.fill();
    }
    c.filter = 'none';
    c.fillStyle = 'rgba(255,255,255,0.28)';
    for (const x of [40, 300]) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 70, 0); c.lineTo(x - 30, 340); c.lineTo(x - 100, 340); c.fill(); }
    c.strokeStyle = '#5b524a';
    c.lineWidth = 16;
    c.strokeRect(8, 8, 496, 324);
    c.lineWidth = 10;
    for (const x of [128, 256, 384]) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 340); c.stroke(); }
    c.beginPath(); c.moveTo(0, 104); c.lineTo(512, 104); c.stroke();
  }
  const wt = new THREE.CanvasTexture(wc);
  wt.colorSpace = THREE.SRGBColorSpace;
  const glass = Object.assign(new THREE.MeshLambertMaterial({ map: wt, emissive: 0x8a8a8a, emissiveMap: wt }), { userData: { photo: true } });
  const zones = [[-W / 2 + 0.4, doorX - 1.7], [doorX + 1.7, W / 2 - 0.6]];
  for (const [a, b] of zones) {
    if (b - a < 1.6) continue;
    const n = Math.max(1, Math.round((b - a) / 2.9));
    const w = (b - a) / n;
    for (let i = 0; i < n; i++) {
      const x = a + w * (i + 0.5);
      wall(w - 0.35, 1.7, x, 2.1, D / 2 - 0.02, Math.PI, glass);
      add(boxUV(w - 0.2, 0.07, 0.16, wood, x, 1.22, D / 2 - 0.08));
      shelf(w - 0.35, 0.95, 0.36, x, D / 2 - 0.2, Math.PI, 1);
    }
  }
  // 右邊整面大書牆
  const tall = (D - 0.6) / 4;
  for (let i = 0; i < 4; i++) shelf(tall - 0.05, 2.45, 0.38, W / 2 - 0.21, -D / 2 + 0.3 + tall * (i + 0.5), -Math.PI / 2, 3);

  // ---------- 挑戰賽展板 ----------
  const stands = [];
  const slots = Math.max(6, challenges.length + 1); // 至少排六格的寬度，之後新增月份往右長
  const span = W - 1.6;
  const gap = Math.min(3.1, span / slots);
  const bw = Math.min(BOARD_W, gap - 0.35);
  const x0 = Math.max(-W / 2 + 0.8 + gap / 2, -((challenges.length + 1) * gap) / 2 + gap / 2);
  const bh = bw * (870 / 1024);
  const title = document.createElement('canvas');
  title.width = 1024;
  title.height = 150;
  {
    const c = title.getContext('2d');
    c.fillStyle = '#7a5230';
    roundRect(c, 4, 4, 1016, 142, 40);
    c.fill();
    c.strokeStyle = '#f3d9a4';
    c.lineWidth = 6;
    roundRect(c, 18, 18, 988, 114, 30);
    c.stroke();
    c.fillStyle = '#fff4d6';
    c.font = '900 78px "PingFang TC", "Noto Sans TC", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('太平歲閱　閱讀挑戰賽', 512, 80);
  }
  const titleTex = new THREE.CanvasTexture(title);
  titleTex.colorSpace = THREE.SRGBColorSpace;
  const mid = x0 + ((challenges.length + 1) * gap - gap) / 2;
  wall(4.2, 0.615, mid, 2.86, -D / 2 + 0.03, 0, Object.assign(new THREE.MeshLambertMaterial({ map: titleTex, transparent: true }), { userData: { photo: true } }));

  const frame = tileMat('woodlight', 0.9, { color: 0xc99b66 });
  const makeStand = (i, info) => {
    const x = x0 + i * gap;
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 870;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const y = 0.62 + bh / 2;
    add(boxUV(bw + 0.12, bh + 0.12, 0.07, frame, x, y, -D / 2 + 0.05));
    const face = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), new THREE.MeshLambertMaterial({ map: tex, emissive: 0x5a5a5a, emissiveMap: tex }));
    face.position.set(x, y, -D / 2 + 0.095);
    add(face);
    // 下面的平台：擺幾本立著的書
    add(boxUV(bw + 0.12, 0.5, 0.42, wood, x, 0.25, -D / 2 + 0.21));
    solid(x, -D / 2 + 0.21, bw + 0.12, 0.42);
    const paint = async () => {
      const [cover, badge] = await Promise.all([loadImg(`./public/tex/${info.cover}`), info.badge?.() ? loadImg('./public/textures/badge-reader.webp') : null]);
      drawBoard(canvas, { ...info, cover, badge });
      tex.needsUpdate = true;
    };
    drawBoard(canvas, info.placeholder ?? { ...info, cover: null, badge: null });
    paint();
    // 站到這裡的圓形地墊
    const mat = new THREE.Mesh(new THREE.CircleGeometry(0.55, 40).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: info.id ? 0x2a9d8f : 0xc9b89c }));
    mat.position.set(x, 0.012, -D / 2 + 1.35);
    mat.receiveShadow = true;
    add(mat);
    if (info.id) {
      face.userData.challenge = info.id;
      picks.push(face);
      stands.push({ id: info.id, label: `${info.month} ${info.title}`, x, z: -D / 2 + 1.35, paint });
    }
  };
  challenges.forEach((c, i) => makeStand(i, {
    id: c.id, cover: c.cover, month: c.month, title: c.title, subtitle: c.subtitle || '',
    note: `${c.rounds.map((r) => r.name).join('、')}　走近來挑戰`, badge: () => hasBadge(c),
  }));
  makeStand(challenges.length, { cover: 'quiz-blank.jpg', month: '下一回', title: '新主題準備中', subtitle: '每個月都有新的主題書展', note: '敬請期待' });

  // ---------- 中間：圓桌、地墊、懶骨頭、植物 ----------
  const rug = (x, z, r, c1, c2) => {
    for (const [k, c, y] of [[1, c1, 0.008], [0.82, c2, 0.012], [0.5, c1, 0.016]]) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(r * k, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: c }));
      m.position.set(x, y, z);
      m.receiveShadow = true;
      add(m);
    }
  };
  const tables = [W * 0.08, W * 0.24, W * 0.38];
  for (const x of tables) {
    placeModel(scene, 'table.glb', { fit: { w: 1.9 }, x, z: 0.6, gain: 1.25 });
    blocks.push({ x, z: 0.6, r: 0.85 });
  }
  const cx = -W * 0.3;
  rug(cx, 0.4, 2.1, 0x7fb59a, 0xf1e3c0);
  const bag = (x, z, color) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.46, 24, 16), new THREE.MeshLambertMaterial({ color }));
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) { // 下面攤平、上面有坐下去的凹陷
      const y = p.getY(i);
      const r = Math.hypot(p.getX(i), p.getZ(i));
      p.setY(i, y < 0 ? y * 0.45 : y * 0.95 - Math.max(0, 0.3 - r) * 0.45);
      const k = y < 0.1 ? 1.14 : 1;
      p.setX(i, p.getX(i) * k);
      p.setZ(i, p.getZ(i) * k);
    }
    m.geometry.computeVertexNormals();
    m.position.set(x, 0.21, z);
    m.castShadow = m.receiveShadow = true;
    add(m);
    blocks.push({ x, z, r: 0.48 });
  };
  bag(cx - 1.55, -0.5, 0xe07a5f);
  bag(cx - 1.65, 0.95, 0x3d7ea6);
  bag(cx - 0.3, 2.0, 0xf2b84b);
  bag(cx + 1.2, 1.7, 0x81a969);
  // 地墊旁的矮書櫃（兩面都有書）
  shelf(1.9, 0.95, 0.3, cx + 3.1, 0.45, -Math.PI / 2, 1);
  shelf(1.9, 0.95, 0.3, cx + 3.41, 0.45, Math.PI / 2, 1);
  const plant = (x, z) => {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.4, 20), new THREE.MeshLambertMaterial({ color: 0xe9e2d4 }));
    pot.position.set(x, 0.2, z);
    pot.castShadow = true;
    add(pot);
    for (let i = 0; i < 3; i++) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.2), cardMat('banana.webp'));
      p.position.set(x, 0.92, z);
      p.rotation.y = (i * Math.PI) / 3 + x;
      p.castShadow = true;
      add(p);
    }
    blocks.push({ x, z, r: 0.3 });
  };
  plant(-W / 2 + 0.6, -D / 2 + 0.7);
  plant(-W / 2 + 0.6, D / 2 - 0.9);
  plant(W / 2 - 0.9, -D / 2 + 0.6 + 0.2);

  // 吊燈：燈罩＋微微發光的燈泡
  const shade = new THREE.MeshLambertMaterial({ color: 0xf4e2bd, emissive: 0xc79a4b, emissiveIntensity: 0.55, side: THREE.DoubleSide });
  const bulb = new THREE.MeshBasicMaterial({ color: 0xfff6dc });
  for (const x of [...tables, cx]) {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.34, 0.24, 28, 1, true), shade);
    s.position.set(x, 2.45, 0.6);
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), bulb);
    b.position.set(x, 2.37, 0.6);
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, H - 2.55, 6), new THREE.MeshLambertMaterial({ color: 0x4b3a2a }));
    wire.position.set(x, (H + 2.55) / 2, 0.6);
    add(s); add(b); add(wire);
  }

  // 正在看書的同學
  const readers = [['girl2', cx + 0.2, -0.2, 2.6], ['boy2', W / 2 - 1.1, -2.4, Math.PI / 2 + 0.5]].map(([kind, x, z, ry]) => {
    const c = createCharacter(kind);
    c.marker.visible = false;
    c.root.position.set(x, 0, z);
    c.root.rotation.y = ry;
    const book = new THREE.Group();
    for (const s of [-1, 1]) {
      const p = boxUV(0.15, 0.2, 0.02, new THREE.MeshLambertMaterial({ color: s < 0 ? 0xfaf6ea : 0xf4eedd }), s * 0.072, 0, 0);
      p.rotation.y = s * -0.25;
      const cover = boxUV(0.16, 0.21, 0.012, new THREE.MeshLambertMaterial({ color: 0xd95d39 }), s * 0.074, 0, 0.014);
      cover.rotation.y = s * -0.25;
      book.add(p, cover);
    }
    book.position.set(0, 0.55, 0.3);
    book.rotation.x = -0.7;
    c.hold(book);
    add(c.root);
    blocks.push({ x, z, r: 0.35 });
    return c;
  });

  // ---------- 碰撞與鏡頭 ----------
  const lim = { x: W / 2 - 0.05, z: D / 2 - 0.05 };
  function resolve(x, z, r) {
    for (let k = 0; k < 3; k++) {
      for (const b of blocks) {
        if (b.r) {
          const d = Math.hypot(x - b.x, z - b.z);
          if (d < b.r + r && d > 1e-5) {
            x = b.x + ((x - b.x) / d) * (b.r + r);
            z = b.z + ((z - b.z) / d) * (b.r + r);
          }
          continue;
        }
        const px = Math.max(b.x0, Math.min(b.x1, x));
        const pz = Math.max(b.z0, Math.min(b.z1, z));
        const d = Math.hypot(x - px, z - pz);
        if (d >= r) continue;
        if (d > 1e-5) {
          x = px + ((x - px) / d) * r;
          z = pz + ((z - pz) / d) * r;
        } else {
          const out = [[b.x0 - r - x, 0], [b.x1 + r - x, 0], [0, b.z0 - r - z], [0, b.z1 + r - z]].sort((a, c) => Math.hypot(...a) - Math.hypot(...c))[0];
          x += out[0];
          z += out[1];
        }
      }
      x = Math.max(-lim.x + r, Math.min(lim.x - r, x));
      z = Math.max(-lim.z + r, Math.min(lim.z - r, z));
    }
    return { x, z };
  }
  const collision = {
    resolve,
    move: (x, z, y, nx, nz, r) => ({ ...resolve(nx, nz, r), y: 0, blocked: false }),
    heightAt: () => 0,
    underRoof: () => true,
    floorOf: () => 1,
    // 鏡頭不能穿出牆壁、天花板
    cameraClear(from, to) {
      let t = 1;
      const cut = (a, b, lo, hi) => {
        if (b > hi) t = Math.min(t, (hi - a) / (b - a));
        if (b < lo) t = Math.min(t, (lo - a) / (b - a));
      };
      cut(from.x, to.x, -W / 2 + 0.25, W / 2 - 0.6);
      cut(from.z, to.z, -D / 2 + 0.3, D / 2 - 0.25);
      cut(from.y, to.y, 0.2, H - 0.35);
      return Math.max(0.02, t);
    },
  };

  return {
    scene,
    collision,
    stands,
    picks,
    door: { x: doorX, z: D / 2 - 0.6 },
    spawn: { at: { x: Math.sign(doorX) * Math.min(Math.abs(doorX), W / 2 - 2.2), y: 0, z: D / 2 - 3.2 }, toward: { x: doorX * 0.35, z: -D / 2 } },
    refresh: () => stands.forEach((s) => s.paint()),
    update(dt) { readers.forEach((c) => c.animate(0, dt)); },
  };
}
