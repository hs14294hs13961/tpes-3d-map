// 戶外設施：依資料的 kind 畫出來（第三輪依實景照片重畫）。
// 所有座標都是「以項目中心為原點」的局部座標：x＝寬（w）、z＝深（d），朝操場的一面通常是 -z。
import * as THREE from 'three';
import { gateParts, railSegments, pingpongBarrier } from './layout.js';
import { mat, texMat, photoMat, box, cyl, flat, metricUV, gableRoof, shadowAll } from './parts.js';
import { tileMat, groundMat, cardMat, photoPlaneMat, placeModel } from './assets.js';
import { plantRows, xiancaoRows } from './trees.js';
import { buildCoop } from './coop.js';
import {
  playgroundTexture, accessibleTexture, parkingTexture, ribTexture, plaqueTexture,
  clinicFrontTexture, netTexture, meshTexture, plateTexture, flagTexture,
  centerFacadeTexture, verticalPlateTexture, BAY_W,
} from './textures.js';

// 校門磁磚（要重複貼）
let tileMatCache = null;
function gateTileMat() {
  if (!tileMatCache) {
    const m = photoMat('gate-tile.jpg').clone();
    m.map = m.map.clone();
    m.map.wrapS = m.map.wrapT = THREE.RepeatWrapping;
    m.map.needsUpdate = true;
    tileMatCache = m;
  }
  return tileMatCache;
}

// 插在柱子上的國旗：從 (x,y,z) 斜斜往外（-x）伸出
function flagPole(x, y, z) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.z = 0.6; // 往外（-x）傾斜
  g.add(cyl(0.025, 0.025, 1.6, mat(0xd1d5db), 0, 0.8, 0, 6));
  // 旗面長邊貼著旗桿，往下垂（旗桿局部 -x 是斜下方）
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 1.0), texMat(flagTexture(), { side: THREE.DoubleSide }));
  flag.position.set(-0.34, 1.05, 0);
  g.add(flag);
  return g;
}

const CAR_YAW = 0; // 車子模型轉到車頭朝 +x

// 依 kind 畫戶外設施，回傳物件高度（給標籤定位）
export function buildOutdoor(g, o) {
  const w = o.w ?? 2;
  const d = o.d ?? 2;
  switch (o.kind) {
    case 'stage': return buildStage(g, o, w, d);
    case 'turf':
      g.add(flat(w, d, groundMat('turf', 1.5, { map: playgroundTexture(w, d), macro: 0.4 }), 0.04));
      return 0.5;
    case 'lawn': g.add(flat(w, d, groundMat('lawn', 3, { tint: 0xe2f0d8 }), 0.035)); return 0.5; // 照片：比較深的綠
    case 'paving': {
      if (o.marking === 'accessible') {
        g.add(flat(w, d, groundMat('concrete', 3, { map: accessibleTexture(w, d) }), 0.03));
        // 不鏽鋼欄杆：沿建物牆（+x）一段、沿北側圍牆（-z）一段
        const steel = mat(0xc7ccd1);
        const red = mat(0xdc2626);
        const rail = (x0, z0, x1, z1) => {
          const len = Math.hypot(x1 - x0, z1 - z0);
          const n = Math.max(2, Math.round(len / 0.25));
          const grp = new THREE.Group();
          grp.position.set(x0, 0, z0);
          grp.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
          grp.add(box(len, 0.05, 0.05, steel, len / 2, 0.95, 0));
          grp.add(box(len, 0.04, 0.04, steel, len / 2, 0.15, 0));
          for (let i = 0; i <= n; i++) grp.add(box(0.025, 0.8, 0.025, steel, (i * len) / n, 0.55, 0));
          grp.add(box(0.08, 0.08, 0.08, red, len, 0.97, 0));
          g.add(grp);
        };
        for (const r of railSegments(o)) rail(r.x0, r.z0, r.x1, r.z1);
      } else if (o.marking === 'parking') {
        g.add(flat(w, d, groundMat('asphalt', 3, { map: parkingTexture(w, d) }), 0.03));
      } else {
        g.add(flat(w, d, groundMat('concrete', 3), 0.025));
      }
      return 0.5;
    }
    case 'paddy': {
      // 馬路對面的大片稻田：底色就是稻子的綠，再插幾排立體的稻子
      g.add(flat(w, d, groundMat('turf', 2.2, { tint: 0xdff08a, macro: 0.9 }), 0.25));
      for (let i = 0; i < 4; i++) g.add(box(w, 0.32, 0.4, tileMat('soil', 2, { color: 0xd8e0b0 }), 0, 0.16, -d / 2 + (i * d) / 3));
      g.add(plantRows('rice.webp', w - 0.6, d - 0.6, { height: 0.7, gap: 1.1, per: 2.4, tint: 0xf4ffd0 }));
      return 0.5;
    }
    case 'rice': {
      // 校內小稻田：土埂圍起來，裡面是一排排稻子
      const bank = tileMat('soil', 2, { color: 0xe8dcc8 });
      g.add(flat(w, d, groundMat('soil', 2), 0.03));
      for (const sz of [-1, 1]) g.add(box(w + 0.3, 0.2, 0.15, bank, 0, 0.1, sz * (d / 2 + 0.07)));
      for (const sx of [-1, 1]) g.add(box(0.15, 0.2, d, bank, sx * (w / 2 + 0.07), 0.1, 0));
      g.add(plantRows('rice.webp', w - 0.2, d - 0.2, { height: 0.85, gap: 0.36, per: 1.5 }));
      return 1;
    }
    case 'farm': {
      if (o.crop === 'xiancao') {
        // 仙草田（照片）：南北向一行行高起的畦，邊緣露出黑色塑膠布，開花時是一整片紫色花穗；四周是草和沙土
        g.add(flat(w, d, groundMat('lawn', 2.5), 0.03));
        g.add(flat(w - 1, d - 1, groundMat('soil', 2.2, { tint: 0xfff0dc }), 0.045));
        const n = Math.max(2, Math.round((w - 1.6) / 1.2));
        const len = d - 2;
        const xs = Array.from({ length: n }, (_, i) => -(w - 2.2) / 2 + (i * (w - 2.2)) / (n - 1));
        for (const x of xs) g.add(box(0.98, 0.07, len + 0.2, mat(0x24272a), x, 0.05, 0), box(0.78, 0.17, len, tileMat('soil', 1.5), x, 0.085, 0));
        g.add(xiancaoRows(xs, len));
        return 1.1;
      }
      // 田：土壤底、一行行矮植物
      g.add(flat(w, d, groundMat('soil', 2.5), 0.03));
      const rows = Math.max(2, Math.floor(d / 1.3));
      for (let i = 0; i < rows; i++) {
        const z = -d / 2 + 0.7 + i * ((d - 1.2) / Math.max(1, rows - 1));
        g.add(box(w - 0.8, 0.12, 0.7, tileMat('soil', 1.5), 0, 0.06, z));
      }
      g.add(plantRows('shrub.webp', w - 1, d - 0.9, { height: 0.42, gap: 0.62, per: 1.5, sway: 0.5 }));
      return 0.6;
    }
    case 'pingpong': {
      const th = o.h ?? 0.76;
      g.add(box(w, 0.05, d, mat(0x1d4ed8), 0, th, 0));
      g.add(box(0.05, 0.15, d, mat(0xf8fafc), 0, th + 0.1, 0));
      for (const sx of [-1, 1]) g.add(box(0.1, th, d - 0.3, mat(0x111827), sx * (w / 2 - 0.4), th / 2, 0));
      // 靠牆那側（-z）的藍色擋板
      if (o.barrier) {
        const b = pingpongBarrier(o);
        for (let i = 0; i < 4; i++) g.add(box(b.len / 4 - 0.05, 0.7, 0.05, mat(0x1e40af), -b.len / 2 + (i + 0.5) * (b.len / 4), 0.35, b.z));
      }
      return 1;
    }
    case 'banana': {
      // 香蕉樹：整棵去背照片交叉擺三張
      for (let i = 0; i < 3; i++) {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 3), cardMat('banana.webp'));
        p.position.y = 1.5;
        p.rotation.y = (i * Math.PI) / 3 + (o.x % 1) * 3;
        p.castShadow = true;
        g.add(p);
      }
      return 3;
    }
    case 'carport': {
      const h = o.h ?? 3;
      // 鐵皮頂和橫樑都拆掉了（2026-12），只留下立在地上的鋼管柱與水泥柱腳
      const steel = mat(0x8f959b);
      const n = Math.max(2, Math.round(d / 5) + 1);
      const front = w / 2 - 0.5; // 前排柱比較高
      for (let i = 0; i < n; i++) {
        const z = -d / 2 + 0.3 + (i * (d - 0.6)) / (n - 1);
        for (const [x, y] of [[front, h], [-front, h - 0.6]]) {
          const post = cyl(0.09, 0.09, y, steel, x, y / 2, z, 12);
          const foot = box(0.36, 0.34, 0.36, mat(0xb9b2a6), x, 0.17, z);
          post.castShadow = foot.castShadow = true;
          g.add(post, foot);
        }
      }
      g.add(flat(w, d, groundMat('concrete', 3), 0.025));
      // 停著的車：車頭朝外（+x），顏色照照片
      const colors = [0xffffff, 0x4b5057, 0xb5622c, 0xd9dde0, 0x39424e, 0x8a2b2b];
      const slots = Math.floor((d - 1) / 2.7);
      for (let i = 0; i < slots; i++) {
        if ((i * 7 + Math.round(Math.abs(o.x))) % 5 === 3) continue; // 留幾個空位
        placeModel(g, 'car.glb', { fit: { h: 1.45 }, rotY: CAR_YAW, tint: colors[(i + (o.id.length % 3)) % colors.length], gain: 1.7, z: -d / 2 + 1.7 + i * 2.7, x: -0.2 });
      }
      return h;
    }
    case 'pond': {
      const r = Math.min(w, d) / 2;
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.6, 24, 1, false, Math.PI, Math.PI), tileMat('granite', 1.5));
      rim.position.y = 0.3;
      const water = new THREE.Mesh(new THREE.CylinderGeometry(r - 0.4, r - 0.4, 0.62, 24, 1, false, Math.PI, Math.PI), new THREE.MeshPhongMaterial({ color: 0x35606b, specular: 0xbfd8e0, shininess: 90 }));
      water.position.y = 0.31;
      placeModel(g, 'rock.glb', { fit: { h: 1.5 }, gain: 2, x: -r * 0.42, y: 0.4 });
      g.add(rim, water);
      return 0.6;
    }
    case 'gate': {
      // 磚紅色方塊磁磚；朝外（-x）那一面是校名／拱門貼圖，拱門朝校內那面也有門洞
      let top = 0;
      const tile = gateTileMat();
      for (const p of gateParts(o)) {
        const keep = [];
        const faces = [tile, tile, tile, tile, tile, tile];
        if (p.tex) (faces[1] = photoMat(p.tex)), keep.push(1);
        if (p.back) (faces[0] = photoMat(p.back)), keep.push(0);
        const geo = metricUV(new THREE.BoxGeometry(p.w, p.h, p.d), p.w, p.h, p.d, 1, 1, keep);
        const m = new THREE.Mesh(geo, faces);
        m.position.set(p.lx, p.h / 2, p.lz);
        m.castShadow = m.receiveShadow = true;
        g.add(m);
        if (p.flag) g.add(flagPole(p.lx - p.w / 2 - 0.02, p.h * 0.62, p.lz + p.flag * (p.d / 2 - 0.12)));
        top = Math.max(top, p.h);
      }
      return top;
    }
    case 'hut': {
      const h = o.h ?? 2.5;
      if (o.style === 'coop') {
        return buildCoop(g);
      }
      if (o.style === 'metal') {
        // 警衛室：白色浪板小屋，朝校內（+x）有鐵窗
        const wall = texMat(ribTexture('#eef0ee', '#cfd4d2'));
        const geo = metricUV(new THREE.BoxGeometry(w, h, d), w, h, d, 1, 1);
        g.add(new THREE.Mesh(geo, wall).translateY(h / 2));
        g.add(box(0.06, 1.0, 1.4, mat(0x4e6170), w / 2 + 0.02, 1.6, -0.4));
        for (let i = 0; i < 6; i++) g.add(box(0.04, 1.0, 0.03, mat(0xf8fafc), w / 2 + 0.06, 1.6, -0.4 - 0.65 + i * 0.26));
        g.add(box(w + 0.3, 0.12, d + 0.3, mat(0x7b8794), 0, h + 0.06, 0));
        shadowAll(g);
        return h;
      }
      g.add(box(w, h, d, mat(0xc08a52), 0, h / 2, 0));
      g.add(box(w + 0.4, 0.15, d + 0.4, mat(0x64748b), 0, h + 0.1, 0));
      return h;
    }
    case 'clinic': {
      // 東平里衛生室：一層樓紅磚房，正面（+x，朝校內停車格）上方有磁磚字帶，屋頂有水塔
      const h = o.h ?? 3.4;
      const brick = tileMat('brick', 1.3, { color: 0xffe2d8 });
      const front = texMat(clinicFrontTexture(d, h));
      const geo = metricUV(new THREE.BoxGeometry(w, h, d), w, h, d, 1, 1, [0]);
      g.add(new THREE.Mesh(geo, [front, brick, mat(0x8f8f8a), brick, brick, brick]).translateY(h / 2));
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.8, d), [photoMat('clinic-sign.jpg'), mat(0xd6d3cb), mat(0xd6d3cb), mat(0xd6d3cb), mat(0xd6d3cb), mat(0xd6d3cb)]);
      band.position.set(w / 2 - 0.1, h + 0.4, 0);
      g.add(band);
      g.add(box(1.0, 0.12, d * 0.45, mat(0xd9d2bd), w / 2 + 0.45, 2.75, 0)); // 門口雨遮
      g.add(cyl(0.55, 0.55, 1.1, mat(0x9ca3af), -w / 4, h + 1.1, d / 4, 12));
      g.add(box(1.2, 0.5, 1.2, mat(0x6b7280), -w / 4, h + 0.25, d / 4));
      shadowAll(g);
      return h + 1.6;
    }
    case 'shed': {
      // 消防機房：淺綠色浪板鐵皮屋，紅色收邊，門與門牌在朝操場的 -x 面
      const h = o.h ?? 3;
      const wall = texMat(ribTexture('#bcd6c3', '#9dbfa9'));
      const geo = metricUV(new THREE.BoxGeometry(w, h, d), w, h, d, 1, 1);
      g.add(new THREE.Mesh(geo, wall).translateY(h / 2));
      const red = mat(0xc0392b);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(0.1, h, 0.1, red, sx * (w / 2), h / 2, sz * (d / 2)));
      g.add(box(w + 0.1, 0.12, 0.1, red, 0, h - 0.06, -d / 2));
      g.add(box(w + 0.1, 0.12, 0.1, red, 0, h - 0.06, d / 2));
      const roof = gableRoof(w + 0.5, d + 0.5, 0.6, d > w, mat(0x8fa89a, { side: THREE.DoubleSide }));
      roof.position.y = h;
      g.add(roof);
      g.add(box(0.06, 2.1, 1.1, mat(0x5f7d6c), -w / 2 - 0.03, 1.05, 0));
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.3), texMat(plateTexture('消防機房', '#c0392b', '#ffffff')));
      plate.rotation.y = -Math.PI / 2;
      plate.position.set(-w / 2 - 0.07, 2.45, 0);
      g.add(plate);
      shadowAll(g);
      return h + 0.6;
    }
    case 'treehouse': {
      // 太平樹屋：照實景做的 3D 模型；載入前先顯示程式畫的版本
      const simple = new THREE.Group();
      const h = buildTreehouse(simple, o, w, d);
      placeModel(g, 'treehouse.glb', { gain: 1.8, fit: { w: w + 0.4 }, rotY: -Math.PI / 2, fallback: simple });
      return h;
    }
    case 'bars': {
      // 藍色高低單槓：柱頂黃色頂蓋，橫槓兩端黃色固定環，下方鋪人工草皮
      g.add(flat(w + 1.6, 2.6, mat(0x3f9b4a), 0.035));
      const n = Math.max(2, Math.round(w / 1.5));
      const span = w / n;
      const barH = i => 1.35 + (0.6 * i) / Math.max(1, n - 1);
      const blue = mat(0x1d4ed8);
      const yellow = mat(0xfacc15);
      const steel = mat(0xd1d5db);
      for (let i = 0; i <= n; i++) {
        const h = Math.max(barH(Math.max(0, i - 1)), barH(Math.min(n - 1, i))) + 0.12;
        const x = -w / 2 + i * span;
        g.add(cyl(0.055, 0.055, h, blue, x, h / 2, 0, 10));
        g.add(cyl(0.065, 0.065, 0.06, yellow, x, h + 0.03, 0, 10));
      }
      for (let i = 0; i < n; i++) {
        const h = barH(i);
        const bar = cyl(0.025, 0.025, span, steel, -w / 2 + (i + 0.5) * span, h, 0, 6);
        bar.rotation.z = Math.PI / 2;
        g.add(bar);
        for (const e of [0, 1]) g.add(box(0.1, 0.06, 0.12, yellow, -w / 2 + (i + e) * span + (e ? -0.05 : 0.05), h, 0));
      }
      return 2.2;
    }
    case 'deck': {
      const h = o.h ?? 0.45;
      const wood = tileMat('deck', 1);
      const slab = box(w, h, d, wood, 0, h / 2, 0);
      metricUV(slab.geometry, w, h, d, 1, 1);
      g.add(slab);
      // 後方（靠馬路側）波浪頂的木牆，中間掛圓牌
      const shape = new THREE.Shape();
      shape.moveTo(-w / 2, 0);
      const waves = Math.max(2, Math.round(w / 3));
      for (let i = 0; i <= 40; i++) {
        const x = -w / 2 + (i / 40) * w;
        shape.lineTo(x, 1.55 + 0.22 * Math.cos((i / 40) * waves * Math.PI * 2));
      }
      shape.lineTo(w / 2, 0);
      shape.closePath();
      const wallGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: false });
      const back = new THREE.Mesh(wallGeo, tileMat('deck', 1, { color: 0xe6d6cc }));
      back.position.set(0, h, d / 2 - 0.12);
      back.castShadow = back.receiveShadow = true;
      g.add(back);
      const disc = cyl(0.28, 0.28, 0.03, mat(0xf1f5f9), 0, h + 1.15, d / 2 - 0.14, 20);
      disc.rotation.x = Math.PI / 2;
      g.add(disc);
      return h + 1.8;
    }
    case 'swing': return buildSwing(g, o, w, d);
    case 'seesaw': return buildSeesaw(g, w, d);
    case 'goal': {
      // 足球門：開口朝 +x，白色門框、網子往後收
      const h = o.h ?? 2;
      const white = mat(0xf8fafc);
      for (const sz of [-1, 1]) {
        g.add(cyl(0.05, 0.05, h, white, w / 2, h / 2, sz * (d / 2), 8));
        // 側邊斜桿：從後柱頂（-x，0.6h）接到門框頂（+x，h）
        const back = cyl(0.03, 0.03, Math.hypot(w, h * 0.4), white, 0, h * 0.8, sz * (d / 2), 6);
        back.rotation.z = Math.atan2(-w, h * 0.4);
        g.add(back);
        g.add(cyl(0.03, 0.03, h * 0.6, white, -w / 2, h * 0.3, sz * (d / 2), 6));
      }
      const top = cyl(0.05, 0.05, d, white, w / 2, h, 0, 8);
      top.rotation.x = Math.PI / 2;
      g.add(top);
      const ground = cyl(0.03, 0.03, d, white, -w / 2, 0.03, 0, 6);
      ground.rotation.x = Math.PI / 2;
      g.add(ground);
      const net = texMat(netTexture(), { transparent: true, side: THREE.DoubleSide, depthWrite: false });
      const netGeo = metricUV(new THREE.BoxGeometry(w, h, d), w, h, d, 0.25, 0.25);
      const netBox = new THREE.Mesh(netGeo, [mat(0, { visible: false }), net, net, mat(0, { visible: false }), net, net]);
      netBox.position.y = h / 2;
      g.add(netBox);
      return h;
    }
    case 'hoop': {
      // 固定式籃球架：藍色柱子在後（-x，端線外），橫臂伸過來，籃板朝 +x；w＝柱子到籃板的距離
      const h = o.h ?? 3.05;
      const blue = mat(0x1d4ed8);
      const px = -w / 2 + 0.1;
      const arm = w - 0.3;
      g.add(cyl(0.09, 0.11, h + 0.9, blue, px, (h + 0.9) / 2, 0, 10));
      g.add(box(arm, 0.1, 0.1, blue, px + arm / 2, h + 0.6, 0));
      g.add(box(0.05, 1.05, d, mat(0xf8fafc), px + arm, h + 0.45, 0));
      g.add(box(0.06, 0.45, 0.59, mat(0xdc2626), px + arm + 0.02, h + 0.4, 0));
      g.add(box(0.07, 0.38, 0.5, mat(0xf8fafc), px + arm + 0.03, h + 0.42, 0));
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.02, 6, 20).rotateX(Math.PI / 2), mat(0xf97316));
      rim.position.set(px + arm + 0.28, h, 0);
      g.add(rim);
      return h + 1;
    }
    case 'banners': {
      // 山牆上的紅色布條（素面，不寫字），面向 -x
      const n = o.count ?? 4;
      const bw = (d - (n - 1) * 0.2) / n;
      const len = 3.4;
      for (let i = 0; i < n; i++) {
        const z = -d / 2 + bw / 2 + i * (bw + 0.2);
        g.add(box(0.03, len, bw, mat(i % 2 ? 0xd62839 : 0xc81e3a), 0, (o.h ?? 7.6) - len / 2, z));
        g.add(box(0.035, len - 0.3, bw - 0.25, mat(0xe8475c), -0.005, (o.h ?? 7.6) - len / 2, z));
      }
      return o.h ?? 7.6;
    }
    case 'plaque': {
      const h = o.h ?? 2.6;
      const ph = 1.5;
      const face = texMat(plaqueTexture());
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, ph, d), [mat(0x111111), face, mat(0x111111), mat(0x111111), mat(0x111111), mat(0x111111)]);
      m.position.y = h - ph / 2;
      g.add(m);
      return h;
    }
    case 'center': return buildCommunityCenter(g, o, w, d);
    case 'ditch': {
      // 巷子北側的水溝：深色溝槽＋兩側水泥邊
      g.add(flat(w, Math.max(0.2, d - 0.16), mat(0x3f4447), 0.012));
      for (const sz of [-1, 1]) g.add(box(w, 0.06, 0.08, mat(0xb8b5ad), 0, 0.03, sz * (d / 2 - 0.04)));
      return 0.3;
    }
    case 'model':
      placeModel(g, o.model, { fit: o.fit });
      return o.fit.h ?? 1.5;
    case 'context': {
      const h = o.h ?? 6;
      g.add(box(w, h, d, mat(0xd6d3d1), 0, h / 2, 0));
      const roof = gableRoof(w + 0.6, d + 0.6, 2, d > w, mat(0xb4533c));
      roof.position.y = h;
      g.add(roof);
      return h;
    }
    default:
      g.add(box(w, o.h ?? 1, d, mat(0x94a3b8), 0, (o.h ?? 1) / 2, 0));
      return o.h ?? 1;
  }
}

// 東平里民活動中心（街景）：兩層樓、灰白小磁磚牆、紅瓦雙斜屋頂（屋脊沿巷子）。
// 正面朝巷子（-z），前面留 1.8 m 放戶外樓梯：從東往西爬上二樓，上方是彎弧形鐵皮雨遮。
function buildCommunityCenter(g, o, w, d) {
  const h = o.h ?? 6.8;
  const floorH = 3.3;
  const stairW = 1.8;
  const dw = d - stairW; // 建物本體深度
  const cz = stairW / 2; // 本體中心（往後讓出樓梯）
  const front = -d / 2 + stairW;
  const wall = texMat(centerFacadeTexture(floorH));
  const gray = mat(0xa9adad);
  const body = new THREE.Mesh(metricUV(new THREE.BoxGeometry(w, h, dw), w, h, dw, BAY_W, floorH), [wall, wall, gray, gray, wall, wall]);
  body.position.set(0, h / 2, cz);
  g.add(body);
  const roof = gableRoof(w + 1, dw + 1, 2.0, false, [mat(0xd9dcdc), mat(0xc4553c, { side: THREE.DoubleSide })]);
  roof.position.set(0, h, cz);
  g.add(roof);
  g.add(box(w + 1.2, 0.18, 0.5, gray, 0, floorH + 0.1, front - 0.25)); // 二樓樓板外緣（雨遮）
  g.add(box(1.6, 2.3, 0.06, mat(0x2b2f33), -w / 2 + 9.5, 1.15, front - 0.03)); // 一樓大門

  // 戶外樓梯：底在東、頂在西（二樓平台在最西端）
  const top = floorH + 0.2;
  const steps = 19;
  const tread = 0.28;
  const run = steps * tread;
  const x0 = -w / 2 + 0.3; // 平台西緣
  const landing = 2.0;
  const sz = -d / 2 + stairW / 2;
  const stepMat = mat(0xb9b6ae);
  g.add(box(landing, 0.2, stairW - 0.2, stepMat, x0 + landing / 2, top - 0.1, sz));
  g.add(box(0.3, top - 0.2, 0.3, gray, x0 + 0.2, (top - 0.2) / 2, sz - stairW / 2 + 0.3));
  for (let i = 0; i < steps; i++) {
    const sh = (top * (i + 1)) / steps;
    g.add(box(tread, sh, stairW - 0.2, stepMat, x0 + landing + run - (i + 0.5) * tread, sh / 2, sz));
  }
  const slope = Math.atan2(top, run);
  const len = Math.hypot(run, top);
  const midX = x0 + landing + run / 2;
  const rail = box(len, 0.06, 0.06, mat(0x9ca3af), midX, top / 2 + 0.95, -d / 2 + 0.12);
  rail.rotation.z = -slope;
  g.add(rail);
  // 半圓形鐵皮雨遮，順著樓梯斜度
  const canopyGeo = new THREE.CylinderGeometry(0.95, 0.95, len + 1.2, 16, 1, true, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).rotateY(Math.PI / 2);
  const canopy = new THREE.Mesh(canopyGeo, mat(0x8f969a, { side: THREE.DoubleSide }));
  canopy.position.set(midX - 0.4, top / 2 + 2.3, sz);
  canopy.rotation.z = -slope;
  g.add(canopy);

  // 直式紅底金字木牌
  for (const [text, x, y, pw] of [['東平里活動中心', -w / 2 + 11.2, floorH + 1.7, 0.42], ['東平里集會所', -w / 2 + 8.3, 1.8, 0.36]]) {
    const n = [...text].length;
    const ph = (pw * (40 + n * 52)) / 64;
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), texMat(verticalPlateTexture(text)));
    plate.rotation.y = Math.PI;
    plate.position.set(x, y, front - 0.04);
    g.add(plate);
  }
  shadowAll(g);
  return h + 2;
}

// 太平樹屋（照片：從操場看，東側是三角屋頂小屋、西側是有欄杆的平台，
// 下方紅邊綠內、藍邊橘內兩個大涵管，最西邊是竹編屏風與樓梯）
function buildTreehouse(g, o, w, d) {
  const h = o.h ?? 5;
  const wood = mat(0x5c4a3d);
  const woodLight = mat(0x6e5847);
  const deckY = 2.3;
  for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) {
    g.add(box(0.2, deckY, 0.2, wood, sx * (w / 2 - 0.15), deckY / 2, sz * (d / 2 - 0.15)));
  }
  g.add(box(w, 0.2, d, woodLight, 0, deckY, 0));

  // 兩個涵管（軸向沿 z，從操場這側看得到管口）
  const r = Math.min(1.05, (deckY - 0.15) / 2);
  const L = Math.min(2.6, d * 0.55);
  const cz = -d / 2 + L / 2 + 0.1;
  const concrete = mat(0xd8d2c4);
  [[0.22, 0xd62828, 0x5cbf4a], [-0.08, 0x1d4ed8, 0xe08a3c]].forEach(([fx, rim, inner]) => {
    const x = fx * w;
    const outer = new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, 24, 1, true).rotateX(Math.PI / 2), concrete);
    const inside = new THREE.Mesh(new THREE.CylinderGeometry(r - 0.12, r - 0.12, L, 24, 1, true).rotateX(Math.PI / 2), mat(inner, { side: THREE.BackSide }));
    for (const m of [outer, inside]) {
      m.position.set(x, r, cz);
      m.castShadow = true;
      g.add(m);
    }
    for (const e of [-1, 1]) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.12, r, 24), mat(rim, { side: THREE.DoubleSide }));
      ring.position.set(x, r, cz + (e * L) / 2);
      g.add(ring);
    }
    g.add(box(1.3, 0.06, L, mat(0x6b5a4b), x, 0.32, cz)); // 管內木地板
  });

  // 最西邊：竹編屏風
  g.add(box(1.1, deckY - 0.2, 0.06, mat(0xc8a46a), -w / 2 + 0.7, (deckY - 0.2) / 2, -d / 2 + 0.3));
  for (let i = 0; i < 8; i++) g.add(box(0.03, deckY - 0.2, 0.08, mat(0xa98450), -w / 2 + 0.2 + i * 0.14, (deckY - 0.2) / 2, -d / 2 + 0.3));

  // 東側三角屋頂小屋（前面山牆掛「太平樹屋」木牌），屋頂斜木在頂端交叉
  const ax = w / 4 + 0.15;
  const aw = w / 2 - 0.4;
  const ad = d * 0.65;
  const az = -d / 2 + ad / 2 + 0.05;
  const ah = Math.min(2.8, h - deckY + 0.6);
  const aframe = gableRoof(aw, ad, ah, true, [mat(0x4a3b30), mat(0x55606a, { side: THREE.DoubleSide })]);
  aframe.position.set(ax, deckY + 0.1, az);
  g.add(aframe);
  // 從屋簷沿斜面往上，超過屋脊 0.7 m，兩根在頂端交叉成 X
  const slopeLen = Math.hypot(ah, aw / 2);
  for (const sx of [-1, 1]) {
    const ux = (-sx * aw) / 2 / slopeLen;
    const uy = ah / slopeLen;
    const len = slopeLen + 0.7;
    const ex = ax + (sx * aw) / 2;
    const ey = deckY + 0.1;
    const rafter = box(0.12, len, 0.12, wood, ex + (ux * len) / 2, ey + (uy * len) / 2, az - ad / 2 - 0.08);
    rafter.rotation.z = Math.atan2(-ux, uy);
    g.add(rafter);
  }
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.32), texMat(plateTexture('太平樹屋', '#3a2e26', '#f8fafc')));
  plate.position.set(ax, deckY + 0.75, az - ad / 2 - 0.02);
  plate.rotation.y = Math.PI;
  g.add(plate);

  // 西側平台欄杆（前方與西側）
  const railH = 1.0;
  const rail = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const grp = new THREE.Group();
    grp.position.set(x0, deckY + 0.1, z0);
    grp.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
    grp.add(box(len, 0.08, 0.08, wood, len / 2, railH, 0));
    const n = Math.max(2, Math.round(len / 0.3));
    for (let i = 0; i <= n; i++) grp.add(box(0.05, railH, 0.05, woodLight, (i * len) / n, railH / 2, 0));
    g.add(grp);
  };
  rail(-w / 2 + 0.05, -d / 2 + 0.05, ax - aw / 2, -d / 2 + 0.05);
  rail(-w / 2 + 0.05, -d / 2 + 0.05, -w / 2 + 0.05, d / 2 - 0.05);
  rail(-w / 2 + 0.05, d / 2 - 0.05, w / 2 - 0.05, d / 2 - 0.05);
  shadowAll(g);
  return h;
}

// 鞦韆（照片＋空拍）：南北向，三個深灰色倒 U 拱架，拱頂用一根長橫桿串起來；
// 南邊一格一般座椅、北邊（靠圍牆）一格鳥巢鞦韆，往東西方向擺盪。長邊是 d（沿 z）
function buildSwing(g, o, w, d) {
  const h = o.h ?? 2.6;
  const steel = mat(0x3b4148);
  const chain = mat(0x6b7280);
  const black = mat(0x111827);
  const r = w / 2 - 0.08; // 拱頂半圓
  const end = d / 2 - 0.1;
  for (const z of [-end, 0, end]) {
    for (const x of [-r, r]) g.add(cyl(0.08, 0.08, h - r, steel, x, (h - r) / 2, z, 12));
    const arc = new THREE.Mesh(new THREE.TorusGeometry(r, 0.08, 8, 20, Math.PI), steel);
    arc.position.set(0, h - r, z);
    g.add(arc);
  }
  const beam = cyl(0.08, 0.08, end * 2, steel, 0, h, 0, 12);
  beam.rotation.x = Math.PI / 2;
  g.add(beam);
  const rope = (from, to) => {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
    const m = cyl(0.016, 0.016, a.distanceTo(b), chain, 0, 0, 0, 5);
    m.position.lerpVectors(a, b, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), a.sub(b).normalize());
    g.add(m);
  };
  // 南：一般座椅
  const zs = end / 2;
  for (const k of [-0.27, 0.27]) rope([0, h, zs + k], [0, 0.52, zs + k]);
  g.add(box(0.22, 0.05, 0.6, black, 0, 0.52, zs));
  // 北：鳥巢
  const zn = -end / 2;
  for (const kz of [-1, 1]) for (const kx of [-1, 1]) rope([0, h, zn + kz * 0.6], [kx * 0.36, 0.62, zn + kz * 0.36]);
  const nest = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.07, 8, 24).rotateX(Math.PI / 2), black);
  nest.position.set(0, 0.6, zn);
  g.add(nest, cyl(0.48, 0.48, 0.03, mat(0x1f2937), 0, 0.6, zn, 20));
  shadowAll(g);
  return h;
}

// 四人翹翹板（照片＋空拍）：南北向，灰色長框＋兩端座板，四角是彩色造型木板。長邊是 depth（沿 z）
function buildSeesaw(root, width, depth) {
  // 先當成橫的做，最後整組轉 90 度：做的時候 +x＝南、+z＝西
  const g = new THREE.Group();
  const w = depth, d = width;
  g.rotation.y = -Math.PI / 2;
  root.add(g);
  const gray = mat(0x9ca3af);
  g.add(cyl(0.18, 0.2, 0.45, mat(0x111827), -0.25, 0.22, -(d / 2 - 0.3), 10), cyl(0.18, 0.2, 0.45, mat(0x111827), -0.25, 0.22, d / 2 - 0.3, 10));
  g.add(cyl(0.18, 0.2, 0.45, mat(0x111827), 0.25, 0.22, -(d / 2 - 0.3), 10), cyl(0.18, 0.2, 0.45, mat(0x111827), 0.25, 0.22, d / 2 - 0.3, 10));
  const frame = new THREE.Group();
  frame.position.y = 0.5;
  frame.rotation.z = 0.06;
  for (const sz of [-1, 1]) frame.add(box(w, 0.08, 0.08, gray, 0, 0, sz * (d / 2 - 0.16)));
  frame.add(box(1.2, 0.04, d - 0.4, mat(0xa1a1aa), 0, 0.03, 0));
  for (const sx of [-1, 1]) {
    frame.add(box(0.45, 0.06, d - 0.25, mat(0x9ca3af), sx * (w / 2 - 0.25), 0.05, 0));
    const handle = cyl(0.025, 0.025, d * 0.8, mat(0xd1d5db), sx * (w / 2 - 0.75), 0.45, 0, 6);
    handle.rotation.x = Math.PI / 2;
    frame.add(handle);
  }
  // 四角造型板：西北紅（高）、東北黃（圓）、西南藍（天鵝）、東南黑（齒輪）
  const panels = [[-1, 1, 0xe5484d, 'tall'], [-1, -1, 0xe0b84c, 'round'], [1, 1, 0x1d9bdb, 'swan'], [1, -1, 0x1b1d20, 'gear']];
  for (const [sx, sz, color, shape] of panels) {
    const s = new THREE.Shape();
    if (shape === 'tall') {
      s.moveTo(-0.25, 0);
      s.lineTo(0.25, 0);
      s.lineTo(0.25, 0.7);
      s.quadraticCurveTo(0, 0.95, -0.25, 0.7);
    } else if (shape === 'gear') {
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        const rr = i % 2 ? 0.32 : 0.38;
        s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, 0.45 + Math.sin(a) * rr);
      }
    } else if (shape === 'swan') { // 身體在外側，脖子往上伸
      s.moveTo(0.4, -0.12);
      s.bezierCurveTo(0.5, 0.15, 0.25, 0.3, -0.08, 0.32);
      s.bezierCurveTo(-0.02, 0.55, -0.05, 0.95, -0.28, 0.95);
      s.bezierCurveTo(-0.5, 0.95, -0.48, 0.7, -0.36, 0.6);
      s.lineTo(-0.36, 0.3);
      s.bezierCurveTo(-0.62, 0.25, -0.5, -0.05, -0.2, -0.12);
      s.bezierCurveTo(0, -0.18, 0.25, -0.2, 0.4, -0.12);
    } else {
      s.absarc(0, 0.42, 0.34, 0, Math.PI * 2, false);
    }
    // 板子沿著長框兩側立起來（板面朝 ±z）
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false }).translate(0, 0, -0.02);
    const m = new THREE.Mesh(geo, mat(color));
    m.position.set(sx * (w / 2 - 0.3), { gear: -0.2, round: -0.1 }[shape] ?? 0.05, sz * (d / 2 - 0.1));
    frame.add(m);
  }
  g.add(frame);
  shadowAll(g);
  return 1.4;
}

// 司令台（照片）：前緣是圓弧的檯子，外圈貼學生彩繪；上面是波浪形的綠白頂棚；背牆是繪本草原壁畫。朝操場的一面是 -x
function buildStage(g, o, w, d) {
  const h = o.h ?? 5;
  const white = tileMat('plaster', 2.5, { color: 0xfffaf0 });
  // 俯視輪廓：前面兩個角是大圓角，從後左走到後右（不含背面）
  const outline = (pad, r) => {
    const x0 = -w / 2 - pad;
    const x1 = w / 2 + Math.min(pad, 0.1);
    const zz = d / 2 + pad;
    const pts = [new THREE.Vector2(x1, -zz)];
    for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 - (i / 10) * (Math.PI / 2); pts.push(new THREE.Vector2(x0 + r + Math.cos(a) * r, -zz + r + Math.sin(a) * r)); }
    for (let i = 0; i <= 10; i++) { const a = Math.PI - (i / 10) * (Math.PI / 2); pts.push(new THREE.Vector2(x0 + r + Math.cos(a) * r, zz - r + Math.sin(a) * r)); }
    pts.push(new THREE.Vector2(x1, zz));
    return pts;
  };
  // 沿輪廓拉起一圈帶狀面；yTop、yBottom 可以是「沿周長的函數」，做出波浪
  const band = (pts, yBottom, yTop, material, sub = 6) => {
    const pos = [];
    const uv = [];
    const idx = [];
    const p = [];
    for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < sub; k++) p.push(pts[i].clone().lerp(pts[i + 1], k / sub));
    p.push(pts[pts.length - 1]);
    let total = 0;
    const at = p.map((q, i) => (total += i ? q.distanceTo(p[i - 1]) : 0));
    p.forEach((q, i) => {
      const t = at[i] / total;
      pos.push(q.x, yBottom(t), q.y, q.x, yTop(t), q.y);
      uv.push(t, 0, t, 1);
      if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k, k - 1, k + 1); }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, material);
  };
  const lid = (pts, y, material, up) => {
    const geo = new THREE.ShapeGeometry(new THREE.Shape(pts)).rotateX(Math.PI / 2);
    const m = new THREE.Mesh(geo, material);
    m.position.y = y;
    return m;
  };
  const base = outline(0, 2.2);
  g.add(band(base, () => 0, () => 1, photoMat('stage-base.jpg').clone()));
  g.children.at(-1).material.side = THREE.DoubleSide;
  g.add(lid(base, 1, tileMat('terrazzo', 1.2, { side: THREE.DoubleSide })));
  const wallH = h - 1.3;
  const wall = new THREE.Mesh(new THREE.BoxGeometry(0.3, wallH, d - 1.6), [white, photoMat('stage-mural.jpg'), white, white, white, white]);
  wall.position.set(w / 2 - 0.3, 1 + wallH / 2, 0);
  g.add(wall);
  // 兩側往外張開的斜柱牆
  for (const sz of [-1, 1]) {
    const shape = new THREE.Shape([new THREE.Vector2(-0.9, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0.5, wallH), new THREE.Vector2(-1.6, wallH)]);
    const fin = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.35, bevelEnabled: false }), white);
    fin.position.set(w / 2 - 1.2, 1, sz * (d / 2 - 0.75) - 0.17);
    g.add(fin);
  }
  // 頂棚：下緣、上緣都是波浪；中間一條綠底葉子
  const roof = outline(0.35, 2.4);
  const wave = (a, k, p) => (t) => a * Math.sin(t * Math.PI * 2 * k + p);
  const lo = wave(0.12, 3, 0.4);
  const hi = wave(0.2, 3, 1.7);
  const y0 = h - 0.35;
  const plainWhite = mat(0xf7f5ee, { side: THREE.DoubleSide });
  g.add(band(roof, (t) => y0 + lo(t), (t) => y0 + 0.45 + lo(t) * 0.7, plainWhite));
  const leaf = photoPlaneMat('canopy.jpg', { side: THREE.DoubleSide });
  g.add(band(outline(0.33, 2.4), (t) => y0 + 0.4 + lo(t) * 0.7, (t) => y0 + 1.0 + hi(t), leaf));
  g.add(band(outline(0.3, 2.4), (t) => y0 + 0.95 + hi(t), (t) => y0 + 1.25 + hi(t) * 1.25, plainWhite));
  g.add(lid(roof, y0 + 0.12, plainWhite));
  g.add(lid(outline(0.25, 2.4), y0 + 0.75, tileMat('concrete', 3, { side: THREE.DoubleSide })));
  // 天花板日光燈
  for (const z of [-3, 0, 3]) g.add(box(0.12, 0.06, 1.4, mat(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.4 }), -0.6, y0 + 0.02, z));
  g.add(cyl(0.05, 0.08, 8, mat(0xd1d5db), w / 2 - 1, h + 4, 0, 10));
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.2, 10, 4), texMat(flagTexture(), { side: THREE.DoubleSide }));
  const fp = flag.geometry.attributes.position;
  for (let i = 0; i < fp.count; i++) fp.setZ(i, Math.sin(fp.getX(i) * 3.2) * 0.14); // 旗面隨風起伏
  flag.geometry.computeVertexNormals();
  flag.position.set(w / 2 - 0.05, h + 7.3, 0);
  g.add(flag);
  shadowAll(g);
  return h + 1.6;
}
