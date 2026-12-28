// 依 campus.json 畫出整個校園。
// 規則：每個資料項目都是一個 Group，Group 的位置＝資料的 x/z、旋轉＝rot（度），
// 子物件一律用「以項目中心為原點」的局部座標，這樣編輯模式拖動 Group 就等於改資料。
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/CSS2DRenderer.js';
import { makeGroundPlane, makeReferencePlane, makeRoad, makeTrack, makeCourt } from './ground.js';
import { wingLayout, stairLayout, roomFace, insideItem, toWorld, toLocal, bodyPieces, doorU, DOOR_W, rcx, rcz, rw, rd } from './layout.js';
import { setPhotoLoader, mat, texMat, box, metricUV, gableRoof, mergeStatic } from './parts.js';
import { tileMat, photoPlaneMat } from './assets.js';
import { buildTree } from './trees.js';
import { buildOutdoor } from './outdoor.js';
import {
  BAY_W, SIGN_W, SIGN_H, facadeTexture, gableTexture, solarTexture, signTexture, readingSignTexture,
} from './textures.js';

export const ROOM_COLORS = {
  class: 0xf8fafc,
  admin: 0xfdba74,
  special: 0xfde047,
  support: 0xa3e635,
  other: 0x93c5fd,
  wc: 0xc4b5fd,
};

export const SAFETY_ICONS = {
  assembly: '🚩',
  cmd: '⛺',
  med: '➕',
  shelter: '🏃',
  aed: '❤️',
  comm: '📻',
  food: '🌾',
  tool: '🛠️',
  pickup: '👨‍👧',
  hydrant: '🚒',
  extinguisher: '🧯',
};

const SAFETY_COLORS = {
  assembly: 0x16a34a, cmd: 0xeab308, med: 0xdc2626, shelter: 0x16a34a, aed: 0xe11d48,
  comm: 0xeab308, food: 0xf97316, tool: 0xeab308, pickup: 0xf97316, hydrant: 0xdc2626, extinguisher: 0xdc2626,
};
// 只顯示圖示、不顯示文字的防災點（數量多，避免畫面太擠）
const ICON_ONLY = new Set(['hydrant', 'extinguisher']);

export function buildCampus(data, { loader, onLabelClick }) {
  setPhotoLoader(loader);
  const root = new THREE.Group();
  root.name = 'campus';
  const registry = []; // { obj, vis: { type, floor } }
  const groups = new Map(); // "collection:id" → Group
  const s = data.settings;

  const reg = (obj, type, floor = 1) => registry.push({ obj, vis: { type, floor } });

  function itemGroup(collection, item, id = item.id) {
    const g = new THREE.Group();
    g.position.set(item.x, 0, item.z);
    g.rotation.y = THREE.MathUtils.degToRad(-(item.rot || 0));
    g.userData.ref = { collection, id };
    groups.set(`${collection}:${id}`, g);
    root.add(g);
    return g;
  }

  // pri：標籤重疊時，數字大的優先顯示
  function label(parent, text, cls, y, ref, pri = 60) {
    const el = document.createElement('div');
    el.className = `lbl ${cls}`;
    el.textContent = text;
    el.dataset.key = `${ref.collection}:${ref.id}`;
    el.dataset.pri = pri;
    el.addEventListener('pointerdown', e => e.stopPropagation());
    el.addEventListener('click', e => {
      e.stopPropagation();
      onLabelClick?.(ref);
    });
    const obj = new CSS2DObject(el);
    obj.position.set(0, y, 0);
    obj.center.set(0.5, 1);
    parent.add(obj);
    return obj;
  }

  // ---------- 地面 ----------
  root.add(makeGroundPlane());
  for (const road of data.roads || []) root.add(makeRoad(road));
  for (const wall of data.walls || []) root.add(buildWall(wall));

  if (data.reference) {
    const g = itemGroup('reference', data.reference, 'aerial');
    g.userData.noPick = true;
    g.add(makeReferencePlane(data.reference, loader));
    reg(g, 'reference');
  }

  for (const sp of data.sports || []) {
    const g = itemGroup('sports', sp);
    g.add(sp.kind === 'track' ? makeTrack(sp) : makeCourt(sp));
    reg(g, 'always');
  }

  // ---------- 教學大樓（照片：灰色洗石子外牆、白色浪板山牆、卡其綠屋頂） ----------
  const fh = s.floorHeight;
  const base = s.buildingBase;
  const granite = tileMat('granite', 1.5);
  const tile = tileMat('terrazzo', 1.2);
  const cream = mat(0xf3ecdc);
  const ceiling = mat(0xf6f3ea, { emissive: 0x6b6a64 }); // 天花板朝下照不到光，補一點亮度
  const capMat = mat(0xc9c9c3);
  const yellow = mat(0xf0c33a);
  const lamp = mat(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.55 });
  const roofMat = tileMat('roof', 3, { color: 0xdde3c4, side: THREE.DoubleSide });
  const facade = kind => texMat(facadeTexture(kind, fh));
  // 方塊：貼圖照公尺數重複
  const mbox = (w, h, d, m, x, y, z) => {
    const b = new THREE.Mesh(metricUV(new THREE.BoxGeometry(w, h, d), w, h, d, 1, 1), m);
    b.position.set(x, y, z);
    b.castShadow = b.receiveShadow = true;
    return b;
  };

  for (const w of data.buildings || []) {
    const g = itemGroup('buildings', w);
    const { body, corr, side, alongX, columns, spans } = wingLayout(w, data.buildings);
    const ridgeX = w.ridge !== 'z';
    const flatRoof = w.ridge === 'flat';

    // 一樓地坪（走廊頂面是磨石子地磚）
    const plinth = mbox(w.w, base, w.d, [granite, granite, tile, granite, granite, granite], 0, base / 2, 0);
    g.add(plinth);
    reg(plinth, 'always');

    // 外牆每一面的樣式：朝走廊＝米白＋洗石子牆腳；山牆那兩端＝整面洗石子沒有窗；其他＝洗石子＋窗
    const corrFace = { east: 0, west: 1, south: 4, north: 5 }[side];
    const endFaces = flatRoof ? [] : ridgeX ? [0, 1] : [4, 5];
    const pieces = bodyPieces(w, body, alongX, data.stairs);
    for (let f = 1; f <= w.floors; f++) {
      const y0 = base + (f - 1) * fh;
      const faceMats = [0, 1, 2, 3, 4, 5].map(i => {
        if (i === 2 || i === 3) return granite;
        if (i === corrFace) return facade('corr');
        if (endFaces.includes(i)) return facade('end');
        return facade('ext');
      });
      const shell = new THREE.Group();
      for (const pc of pieces) {
        const m = new THREE.Mesh(metricUV(new THREE.BoxGeometry(rw(pc), fh, rd(pc)), rw(pc), fh, rd(pc), BAY_W, fh), faceMats);
        m.position.set(rcx(pc), y0 + fh / 2, rcz(pc));
        m.castShadow = m.receiveShadow = true;
        shell.add(m);
      }
      g.add(shell);
      reg(shell, 'shell', f);

      if (!corr) continue;
      const parts = new THREE.Group();
      const top = new THREE.Group(); // 走廊天花板、樑、燈：剖面時要拿掉
      if (f > 1) {
        // 二樓樓板：上面磨石子、下面是一樓走廊的天花板
        parts.add(mbox(rw(corr), 0.25, rd(corr), [granite, granite, tile, ceiling, granite, granite], rcx(corr), y0 - 0.125, rcz(corr)));
      }
      if (f === w.floors) top.add(mbox(rw(corr), 0.12, rd(corr), ceiling, rcx(corr), y0 + fh - 0.06, rcz(corr)));
      // 走廊外緣的柱子：整根洗石子，朝走廊的兩個角貼黃色護角；柱頂有橫樑
      const inward = { south: { x: 0, z: -1 }, north: { x: 0, z: 1 }, west: { x: 1, z: 0 }, east: { x: -1, z: 0 } }[side];
      const cw = alongX ? rd(corr) : rw(corr);
      for (const { x: px, z: pz } of columns) {
        parts.add(mbox(0.5, fh, 0.5, granite, px, y0 + fh / 2, pz));
        for (const t of [-1, 1]) {
          const gx = px + (alongX ? t * 0.255 : inward.x * 0.255);
          const gz = pz + (alongX ? inward.z * 0.255 : t * 0.255);
          parts.add(box(0.05, 1.25, 0.05, yellow, gx, y0 + 0.45 + 0.625, gz));
        }
        const bx = px + inward.x * (cw / 2 - 0.3);
        const bz = pz + inward.z * (cw / 2 - 0.3);
        top.add(box(alongX ? 0.32 : cw - 0.1, 0.34, alongX ? cw - 0.1 : 0.32, ceiling, bx, y0 + fh - 0.42, bz));
      }
      // 日光燈，沿走廊中線
      const cl = alongX ? rw(corr) : rd(corr);
      for (let t = 2; t < cl - 1; t += 4) {
        const lx = alongX ? corr.x0 + t : rcx(corr);
        const lz = alongX ? rcz(corr) : corr.z0 + t;
        top.add(box(alongX ? 1.2 : 0.1, 0.06, alongX ? 0.1 : 1.2, lamp, lx, y0 + fh - 0.62, lz));
      }
      if (f > 1) {
        // 二樓走廊外側：灰色實心矮牆＋壓頂
        const parapet = (cx, cz, sw, sd) => {
          parts.add(mbox(sw, 1.0, sd, granite, cx, y0 + 0.5, cz));
          parts.add(box(sw + (sw > sd ? 0 : 0.1), 0.06, sd + (sd > sw ? 0 : 0.1), capMat, cx, y0 + 1.03, cz));
        };
        for (const { a, b } of spans) {
          parapet((a.x + b.x) / 2, (a.z + b.z) / 2, Math.max(0.25, Math.abs(b.x - a.x)), Math.max(0.25, Math.abs(b.z - a.z)));
        }
        // 走廊盡頭朝戶外的那一端也有矮牆（接到其他棟、接樓梯間的那一端不擋）
        for (const end of [-1, 1]) {
          if (end > 0 && w.corridor.trimEnd) continue;
          const ex = alongX ? (end < 0 ? corr.x0 : corr.x1) : rcx(corr);
          const ez = alongX ? rcz(corr) : end < 0 ? corr.z0 : corr.z1;
          const out = toWorld(w, ex + (alongX ? end * 0.6 : 0), ez + (alongX ? 0 : end * 0.6));
          if (data.buildings.some(o => o.id !== w.id && insideItem(o, out.x, out.z))) continue;
          if (alongX) parapet(ex - end * 0.125, ez, 0.25, rd(corr));
          else parapet(ex, ez - end * 0.125, rw(corr), 0.25);
        }
      }
      // 走廊外緣上方的樑（二樓地板高度的那一條灰帶）
      for (const { a, b } of spans) {
        const sw = Math.max(0.3, Math.abs(b.x - a.x));
        const sd = Math.max(0.3, Math.abs(b.z - a.z));
        top.add(mbox(sw, 0.45, sd, granite, (a.x + b.x) / 2, y0 + fh - 0.225, (a.z + b.z) / 2));
      }
      g.add(parts, top);
      reg(parts, 'slab', f);
      reg(top, 'ceiling', f);
    }

    // 屋頂。roof：屋頂實際蓋到哪裡（兩棟相接時互相插進去，就會自然形成屋頂的交接溝）
    const eave = base + w.floors * fh;
    if (flatRoof) {
      const slab = new THREE.Group();
      slab.add(mbox(w.w + 0.3, 0.3, w.d + 0.3, [granite, granite, tileMat('concrete', 3), granite, granite, granite], 0, eave + 0.15, 0));
      g.add(slab);
      reg(slab, 'roof');
    } else {
      const c = toLocal(w, w.roof?.x0 ?? w.x - w.w / 2 - 0.5, w.roof?.z0 ?? w.z - w.d / 2 - 0.5);
      const e = toLocal(w, w.roof?.x1 ?? w.x + w.w / 2 + 0.5, w.roof?.z1 ?? w.z + w.d / 2 + 0.5);
      const rw0 = e.lx - c.lx;
      const rd0 = e.lz - c.lz;
      const span = ridgeX ? rd0 : rw0;
      const rise = span * 0.19;
      const roof = gableRoof(rw0, rd0, rise, !ridgeX, [texMat(gableTexture(span, rise)), roofMat]);
      roof.position.set((c.lx + e.lx) / 2, eave, (c.lz + e.lz) / 2);
      g.add(roof);
      reg(roof, 'roof');
      const solar = solarArrays(w.w + 1, w.d + 1, rise, !ridgeX, eave, w.solar);
      g.add(solar);
      reg(solar, 'roof');
      if (!w.noLabel) reg(label(g, w.name, 'bldg', eave + rise + 1, { collection: 'buildings', id: w.id }, 50), 'roof');
    }
  }

  // ---------- 教室 ----------
  for (const r of data.rooms || []) {
    const g = itemGroup('rooms', r);
    const h = fh - 0.5;
    const y0 = base + (r.floor - 1) * fh;
    g.add(box(r.w - 0.3, h, r.d - 0.3, mat(ROOM_COLORS[r.category] ?? 0xe2e8f0), 0, y0 + h / 2 + 0.02, 0));
    label(g, r.name, 'room', y0 + h + 0.6, { collection: 'rooms', id: r.id }, 70);
    reg(g, 'room', r.floor);

    // 朝走廊的門窗與班牌（在建物群組裡，樓層剖面時也看得到）
    const face = roomFace(r, data.buildings);
    if (face) {
      const fg = buildRoomFacade(r, face, y0, fh, { granite, cream, yellow, mbox });
      fg.userData.ref = { collection: 'rooms', id: r.id };
      groups.get(`buildings:${face.wing.id}`).add(fg);
      reg(fg, 'facade', r.floor);
    } else {
      // 不在大樓本體裡的空間（司令台後面的體育器材室）：平時看得到的是水泥牆和門
      const og = new THREE.Group();
      og.position.copy(g.position);
      og.userData.ref = { collection: 'rooms', id: r.id };
      og.add(mbox(r.w, fh, r.d, [cream, cream, tileMat('concrete', 3), cream, cream, cream], 0, base + fh / 2, 0));
      og.add(mbox(r.w + 0.04, 1.0, r.d + 0.04, granite, 0, base + 0.5, 0));
      root.add(og);
      reg(og, 'solid', r.floor);
    }
  }

  // ---------- 折返式樓梯（形狀與碰撞共用 stairLayout） ----------
  const stepMat = tile;
  const noseMat = mat(0x8d8f8c);
  const steel = mat(0xc4c9cd);
  const RAINBOW = [0xd9534a, 0xe58a3a, 0xe8c547, 0x6fb562, 0x4a9ec4, 0x7a6bb5]; // 照片：西側樓梯的立面貼了彩色標語
  for (const st of data.stairs || []) {
    const g = itemGroup('stairs', st);
    const L = stairLayout(st, s);
    const P3 = (u, v, y) => { const l = L.toLocal(u, v); return new THREE.Vector3(l.lx, y, l.lz); };
    // (u,v) 範圍的方塊，從 y0 到 y1
    const uvBox = (u0, u1, v0, v1, y0, y1, m) => {
      const a = L.toLocal(u0, v0);
      const b = L.toLocal(u1, v1);
      return mbox(Math.abs(b.lx - a.lx), y1 - y0, Math.abs(b.lz - a.lz), m, (a.lx + b.lx) / 2, (y0 + y1) / 2, (a.lz + b.lz) / 2);
    };
    const bar = (a, b, r) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, a.distanceTo(b), 6), steel);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      return m;
    };
    const steps = new THREE.Group();
    const half = L.W / 2;
    const dv = L.run / L.steps;
    const rise = L.fh / 2 / L.steps;
    for (let i = 0; i < L.steps; i++) {
      const y1 = L.base + (i + 1) * rise;
      const y2 = L.base + L.fh - i * rise;
      steps.add(uvBox(0.1, half - 0.08, i * dv, (i + 1) * dv, 0, y1, stepMat));
      steps.add(uvBox(0.1, half - 0.08, i * dv - 0.01, i * dv + 0.05, y1 - 0.02, y1 + 0.012, noseMat)); // 止滑條
      // 第二段下面留空（樓梯底下看得到斜板），只做 0.35 m 厚
      steps.add(uvBox(half + 0.08, L.W - 0.1, i * dv, (i + 1) * dv, Math.max(L.base, y2 - 0.42), y2, stepMat));
      steps.add(uvBox(half + 0.08, L.W - 0.1, (i + 1) * dv - 0.05, (i + 1) * dv + 0.01, y2 - 0.02, y2 + 0.012, noseMat));
      if (st.id === 'stair-west') steps.add(uvBox(0.25, half - 0.2, i * dv - 0.012, i * dv, y1 - rise + 0.03, y1 - 0.03, mat(RAINBOW[i % RAINBOW.length])));
      // 欄杆直桿
      if (i % 2 === 0) {
        steps.add(bar(P3(half - 0.12, (i + 0.5) * dv, y1), P3(half - 0.12, (i + 0.5) * dv, y1 + 0.92), 0.018));
        steps.add(bar(P3(half + 0.12, (i + 0.5) * dv, y2), P3(half + 0.12, (i + 0.5) * dv, y2 + 0.92), 0.018));
      }
    }
    const mid = L.base + L.fh / 2;
    steps.add(uvBox(0.1, L.W - 0.1, L.run, L.L - 0.1, mid - 0.25, mid, stepMat)); // 中間平台
    for (const [u, ya, yb] of [[half - 0.12, L.base + rise, mid], [half + 0.12, L.base + L.fh, mid + rise]]) {
      for (const h of [0.92, 0.5]) steps.add(bar(P3(u, 0.1, ya + h), P3(u, L.run - 0.05, yb + h), h > 0.9 ? 0.03 : 0.018));
    }
    for (let k = 0; k <= 4; k++) { // 二樓開口邊（第一段上方）的欄杆
      const u = 0.12 + (k * (half - 0.2)) / 4;
      steps.add(bar(P3(u, 0.02, L.base + L.fh), P3(u, 0.02, L.base + L.fh + 1), 0.018));
    }
    steps.add(bar(P3(0.1, 0.02, L.base + L.fh + 1), P3(half, 0.02, L.base + L.fh + 1), 0.03));
    g.add(steps);
    reg(steps, 'always');
    // 樓梯間的三面牆，分樓層（剖面時二樓的要藏起來）
    for (let f = 1; f <= 2; f++) {
      const y0 = f === 1 ? 0 : L.base + L.fh;
      const y1 = L.base + f * L.fh;
      const walls = new THREE.Group();
      const fy = L.base + (f - 1) * L.fh;
      for (const [u0, u1, v0, v1] of [[0, 0.1, 0, L.L], [L.W - 0.1, L.W, 0, L.L], [0, L.W, L.L - 0.1, L.L]]) {
        walls.add(uvBox(u0, u1, v0, v1, y0, y1, cream));
        const o = 0.02; // 牆腳 1 m 洗石子
        walls.add(uvBox(u0 - (v1 - v0 > 0.2 ? o : 0), u1 + (v1 - v0 > 0.2 ? o : 0), v0 - (v1 - v0 > 0.2 ? 0 : o), v1 + 0.01, f === 1 ? 0 : fy, fy + 1, granite));
      }
      g.add(walls);
      reg(walls, 'slab', f);
    }
    const lid = uvBox(-0.15, L.W + 0.15, 0, L.L + 0.3, L.base + 2 * L.fh, L.base + 2 * L.fh + 0.2, capMat);
    g.add(lid);
    reg(lid, 'roof');
    reg(label(g, st.name, 'stair', L.base + L.fh + 1.6, { collection: 'stairs', id: st.id }, 75), 'stair');
  }

  // ---------- 戶外設施 ----------
  for (const o of data.outdoor || []) {
    const g = itemGroup('outdoor', o);
    const h = buildOutdoor(g, o);
    if (!o.noLabel) {
      label(g, o.name, o.needsCheck ? 'check' : '', h + 1.2, { collection: 'outdoor', id: o.id });
    }
    reg(g, 'always');
  }

  // ---------- 樹 ----------
  (data.trees || []).forEach((t, i) => {
    const g = itemGroup('trees', t, i);
    buildTree(g, t, i);
    reg(g, 'always');
  });

  // ---------- 防災點 ----------
  for (const sf of data.safety || []) {
    const g = itemGroup('safety', sf);
    const y0 = sf.floor > 1 ? base + (sf.floor - 1) * fh : 0;
    const color = SAFETY_COLORS[sf.type] ?? 0xdc2626;
    const pin = new THREE.Group(); // 鳥瞰時才看得到的大圖釘
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.6, 6), mat(0x475569));
    pole.position.y = y0 + 0.8;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 8), mat(color));
    head.position.y = y0 + 1.8;
    pin.add(pole, head);
    pin.position.copy(g.position);
    pin.userData.ref = { collection: 'safety', id: sf.id };
    root.add(pin); // 不放進 g：g 裡的零件會合併成一塊，就不能分開顯示了
    reg(pin, 'pin', sf.floor || 1);
    const prop = new THREE.Group(); // 走近看的實物
    prop.position.y = y0;
    buildSafetyProp(prop, sf.type, color);
    g.add(prop);
    const icon = SAFETY_ICONS[sf.type] || '⚠️';
    const text = ICON_ONLY.has(sf.type) ? icon : `${icon} ${sf.name}`;
    label(g, text, 'safety', y0 + 3, { collection: 'safety', id: sf.id }, sf.type === 'assembly' ? 90 : ICON_ONLY.has(sf.type) ? 30 : 45);
    reg(g, 'safety', sf.floor || 1);
  }

  // 合併同材質的小零件（柱子、欄杆、台階、樹…），畫面不變、手機比較順
  for (const { obj } of registry) if (obj.isGroup) mergeStatic(obj);
  for (const o of root.children) if (o.isGroup && !o.userData.ref) mergeStatic(o); // 圍牆
  return { root, registry, groups };
}

// 防災設備的實物大小：滅火器、消防栓箱、AED 箱，其餘是小立牌
function buildSafetyProp(g, type, color) {
  const cyl = (r0, r1, h, m, x, y, z = 0) => {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, 16), m);
    c.position.set(x, y, z);
    c.castShadow = true;
    g.add(c);
    return c;
  };
  const block = (w, h, d, m, x, y, z = 0) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z);
    b.castShadow = true;
    g.add(b);
  };
  const red = mat(0xc4161c);
  const dark = mat(0x23272b);
  if (type === 'extinguisher') {
    for (const x of [-0.13, 0.13]) {
      cyl(0.085, 0.085, 0.4, red, x, 0.24);
      cyl(0.03, 0.085, 0.07, red, x, 0.475);
      cyl(0.02, 0.02, 0.06, dark, x, 0.53);
      block(0.03, 0.025, 0.16, dark, x, 0.57, 0.02);
      cyl(0.012, 0.012, 0.3, dark, x + 0.1, 0.36, 0.03);
      block(0.1, 0.14, 0.01, mat(0xf4f1ea), x, 0.27, 0.085);
    }
    block(0.56, 0.05, 0.28, mat(0xb9bec4), 0, 0.025);
  } else if (type === 'hydrant') {
    block(0.75, 1.15, 0.24, red, 0, 0.75);
    block(0.6, 0.5, 0.01, mat(0xd9b3b3), 0, 0.95, 0.125);
    block(0.06, 0.06, 0.03, mat(0xe8e8e8), 0.28, 0.6, 0.13);
  } else if (type === 'aed') {
    block(0.45, 0.45, 0.2, mat(0xf4f6f8), 0, 1.15);
    block(0.36, 0.3, 0.01, mat(0xe11d48), 0, 1.13, 0.105);
    block(0.42, 0.9, 0.16, mat(0xd7dbe0), 0, 0.46);
  } else {
    cyl(0.025, 0.025, 1.3, mat(0x9aa3ab), 0, 0.65);
    cyl(0.2, 0.22, 0.05, dark, 0, 0.025);
    block(0.5, 0.34, 0.03, mat(color), 0, 1.35);
  }
}

// 教室朝走廊的牆面。照片：每 3 公尺多一根外凸的柱子（上米白、下洗石子、黃色護角），
// 柱子之間是洗石子窗台＋兩段式鋁窗，其中一格是門；門邊伸出班牌。座標是建物局部座標
function buildRoomFacade(r, face, y0, fh, { granite, cream, yellow, mbox }) {
  const g = new THREE.Group();
  const { len, origin, dirU, normal } = face;
  const alongX = Math.abs(dirU.x) > 0.5;
  const at = (u, n) => ({ x: origin.x + dirU.x * u + normal.x * n, z: origin.z + dirU.z * u + normal.z * n });
  // 貼著牆的方塊：u0～u1、離牆 0～n
  const slab = (u0, u1, y, h, n, m) => {
    const c = at((u0 + u1) / 2, n / 2);
    g.add(mbox(alongX ? u1 - u0 : n, h, alongX ? n : u1 - u0, m, c.x, y0 + y + h / 2, c.z));
  };
  const pane = (u, y, w, h, n, m) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    const c = at(u, n);
    p.position.set(c.x, y0 + y + h / 2, c.z);
    p.rotation.y = Math.atan2(normal.x, normal.z);
    p.receiveShadow = true;
    g.add(p);
  };
  const SILL = 1.0;
  const WH = 1.95;
  const COL = 0.42;
  const wc = r.category === 'wc';
  const winMat = photoPlaneMat('window.jpg');
  const doorMat = photoPlaneMat('door.jpg');
  slab(0, len, SILL, fh - SILL, 0.04, cream);
  slab(0, len, 0, SILL, 0.05, granite);

  // 門的位置固定（和「帶我去」的終點一致），其餘照 3 公尺左右一格平均分
  const du = doorU(r, len);
  const isReading = r.interior === 'reading';
  const doorHalf = isReading ? 1.25 : DOOR_W / 2;
  const cols = [];
  const zones = [[COL / 2, du - doorHalf - 0.1], [du + doorHalf + 0.1, len - COL / 2]];
  cols.push(0, len);
  for (const [a, b] of zones) {
    const span = b - a;
    if (span < 0.9) continue;
    const n = Math.max(1, Math.round(span / 3.1));
    for (let i = 0; i < n; i++) {
      const z0 = a + (span * i) / n;
      const z1 = a + (span * (i + 1)) / n;
      if (i) cols.push(z0);
      const w = z1 - z0 - COL - 0.1;
      if (wc) { pane((z0 + z1) / 2, 2.15, Math.min(w, 2), 0.7, 0.06, winMat); continue; }
      pane((z0 + z1) / 2, SILL, w, WH, 0.06, winMat);
      slab(z0 + COL / 2, z1 - COL / 2, SILL - 0.04, 0.07, 0.2, granite); // 窗台
      slab(z0 + COL / 2, z1 - COL / 2, 0, SILL - 0.04, 0.16, granite);
      slab(z0 + COL / 2, z1 - COL / 2, SILL + WH, 0.1, 0.14, cream); // 窗楣
    }
  }
  if (isReading) {
    // 共讀站門口：兩扇玻璃門，上面是「幸福閱讀站」橫幅
    const frame = mat(0x2a2320);
    slab(du - 1.25, du + 1.25, 0, 2.95, 0.1, frame);
    pane(du, 0.06, 2.34, 2.05, 0.115, photoPlaneMat('mural.jpg'));
    pane(du, 2.16, 2.34, 0.74, 0.115, texMat(readingSignTexture()));
    slab(du - 0.03, du + 0.03, 0, 2.12, 0.14, frame);
  } else if (wc) {
    slab(du - DOOR_W / 2, du + DOOR_W / 2, 0, 2.3, 0.06, mat(0x565b60));
    slab(du - DOOR_W / 2 - 0.08, du + DOOR_W / 2 + 0.08, 2.3, 0.1, 0.12, granite);
  } else {
    pane(du, 0, DOOR_W, 2.6, 0.08, doorMat);
    slab(du - DOOR_W / 2 - 0.05, du + DOOR_W / 2 + 0.05, 2.6, 0.12, 0.13, cream);
    slab(du - DOOR_W / 2, du + DOOR_W / 2, 0, 0.05, 0.14, granite);
  }
  for (const u of cols) {
    const a = Math.max(0, u - COL / 2);
    const b = Math.min(len, u + COL / 2);
    slab(a, b, SILL, fh - SILL, 0.3, cream);
    slab(a, b, 0, SILL, 0.31, granite);
    for (const e of [a, b]) {
      if (e < 0.05 || e > len - 0.05) continue;
      const c = at(e, 0.31);
      g.add(box(0.05, 1.25, 0.05, yellow, c.x, y0 + 0.45 + 0.625, c.z));
    }
  }

  if (r.sign) {
    // 班牌在門邊（門往教室外側那一邊），垂直牆面伸出 0.66 m，兩面都看得到
    const sg = new THREE.Group();
    const su = THREE.MathUtils.clamp(r.doorSide === 'left' ? du - doorHalf - 0.3 : du + doorHalf + 0.3, 0.15, len - 0.15);
    const p = at(su, 0.3);
    sg.position.set(p.x, y0 + 2.45, p.z);
    sg.rotation.y = Math.atan2(-normal.z, normal.x); // 局部 +x 指向走廊
    // 兩片背對背：從走廊兩個方向看，字都是正的
    const signMat = texMat(signTexture(r.sign), { alphaTest: 0.5 });
    for (const back of [false, true]) {
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(SIGN_W, SIGN_H), signMat);
      plate.position.set(0.08 + SIGN_W / 2, 0, back ? -0.012 : 0.012);
      if (back) plate.rotation.y = Math.PI;
      sg.add(plate);
    }
    sg.add(box(SIGN_W - 0.1, SIGN_H - 0.06, 0.02, mat(0x4a3022), 0.08 + SIGN_W / 2, 0, 0)); // 木板厚度
    const wood = mat(0x4a3022);
    sg.add(box(0.05, SIGN_H + 0.12, 0.06, wood, 0.025, 0, 0)); // 牆上的底座
    sg.add(box(0.1, 0.035, 0.035, wood, 0.08, SIGN_H / 2 - 0.03, 0));
    g.add(sg);
  }
  return g;
}

// 屋頂太陽能板：cfg.side（south／north／east／west／both）、cfg.count（沿屋脊幾組）
function solarArrays(w, d, rise, ridgeAlongZ, eave, cfg) {
  const group = new THREE.Group();
  if (!cfg) return group;
  const L = ridgeAlongZ ? d : w;
  const S = ridgeAlongZ ? w : d;
  const slope = Math.atan2(rise, S / 2);
  const slopeLen = S / 2 / Math.cos(slope);
  const count = Math.max(1, cfg.count || 1);
  const gap = 1.2;
  const along = Math.min(7, (L * 0.8 - gap * (count - 1)) / count);
  const up = Math.min(3.4, slopeLen * 0.4); // 照片：每組大約兩排板子
  const tex = solarTexture().clone();
  tex.needsUpdate = true;
  tex.repeat.set(along / 1.0, up / 1.65);
  const panelMat = new THREE.MeshLambertMaterial({ map: tex });
  const sides = cfg.side === 'both' ? [-1, 1] : [{ south: 1, north: -1, east: 1, west: -1 }[cfg.side] ?? 1];
  for (const sd of sides) {
    for (let i = 0; i < count; i++) {
      const t = -((count - 1) * (along + gap)) / 2 + i * (along + gap);
      const geo = new THREE.BoxGeometry(ridgeAlongZ ? up : along, 0.08, ridgeAlongZ ? along : up);
      if (ridgeAlongZ) {
        // 貼圖的長邊沿屋脊：把頂面 UV 轉 90 度
        const uv = geo.attributes.uv;
        for (let k = 8; k < 12; k++) uv.setXY(k, uv.getY(k), uv.getX(k));
      }
      const panel = new THREE.Mesh(geo, [panelMat, panelMat, panelMat, panelMat, panelMat, panelMat]);
      const off = S / 4;
      const y = eave + rise / 2 + 0.1;
      if (ridgeAlongZ) {
        panel.position.set(sd * off, y, t);
        panel.rotation.z = -sd * slope;
      } else {
        panel.position.set(t, y, sd * off);
        panel.rotation.x = sd * slope;
      }
      group.add(panel);
    }
  }
  return group;
}

// 圍牆：style＝stone（下段溪石擋土牆＋上段白牆）、brick（低矮紅磚牆＋柱）、concrete（灰色水泥牆）
const wallCache = {};
function wallMats() {
  if (!wallCache.stone) {
    wallCache.stone = tileMat('stone', 1.8);
    wallCache.plaster = tileMat('plaster', 2.2);
    wallCache.brick = tileMat('brick', 1.3);
    wallCache.post = tileMat('plaster', 2.2, { color: 0xf0ebe0 });
    wallCache.concrete = tileMat('concrete', 2.5);
    wallCache.cap = mat(0xd6d3cb);
  }
  return wallCache;
}

function buildWall(wall) {
  const g = new THREE.Group();
  const m = wallMats();
  const h = wall.height ?? 1.6;
  for (let i = 0; i < wall.points.length - 1; i++) {
    const [x0, z0] = wall.points[i];
    const [x1, z1] = wall.points[i + 1];
    const len = Math.hypot(x1 - x0, z1 - z0);
    const seg = new THREE.Group();
    seg.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
    seg.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
    const part = (ph, pd, material, y, tw, th) => {
      const geo = new THREE.BoxGeometry(len, ph, pd);
      if (tw) metricUV(geo, len, ph, pd, tw, th);
      const b = new THREE.Mesh(geo, material);
      b.position.y = y + ph / 2;
      b.castShadow = b.receiveShadow = true;
      seg.add(b);
    };
    const posts = (every, ph, y = 0) => {
      const n = Math.max(1, Math.round(len / every));
      for (let k = 0; k <= n; k++) seg.add(box(0.35, ph, 0.35, m.post, -len / 2 + (k * len) / n, y + ph / 2, 0));
    };
    if (wall.style === 'stone') {
      const low = Math.min(1.4, h * 0.47);
      part(low, 0.45, m.stone, 0, 1, 1);
      part(h - low, 0.25, m.plaster, low, 1, 1);
      posts(3.2, h - low + 0.15, low);
      part(0.06, 0.32, m.cap, h);
    } else if (wall.style === 'brick') {
      part(h, 0.25, m.brick, 0, 1, 1);
      part(0.06, 0.3, m.cap, h);
      posts(3.5, h + 0.15);
    } else {
      part(h, 0.25, wall.style === 'concrete' ? m.concrete : mat(0xe7e5df), 0, 1, 1);
    }
    g.add(seg);
  }
  return g;
}
