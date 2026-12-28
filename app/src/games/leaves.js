// 叔公的吹落葉：限時（TIME 秒）內用吹葉機把操場內場的落葉吹進中間的防水布。
// 障礙：跑來跑去的同學（撞到會暫停）、水窪（走不快）、偶爾起風（落葉被吹散）。
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/CSS2DRenderer.js';
import { createGameUi, awardEgg, bestTime } from './common.js';
import { photoPlaneMat, photoTex, placeModel } from '../scene/assets.js';

const TIME = 100;
const TOTAL = 96;
const GOAL = 30;
const BOUND = { x: 13.2, z: 8.8 }; // 球門之間的內場
const TARP = 2.1; // 防水布半邊長
const REACH = 4; // 吹葉機吹得到的距離
const BLOWER_YAW = 0; // 模型轉到噴嘴朝前（+z）
const CONE = Math.cos(THREE.MathUtils.degToRad(45));
const PUDDLES = [{ x: -7, z: 4.5, r: 1.5 }, { x: 6.5, z: -4.8, r: 1.6 }, { x: 8.5, z: 5.2, r: 1.2 }];
const LEAF_TINTS = [0xffffff, 0xffe9c8, 0xf3d2b0, 0xe8e0c0];

export function startGame({ scene, camera, walkControls, walk, enterWalk, hud, createCharacter, data }) {
  // 活動範圍：可以走上跑道，但不超過最外圈（跑道資料改了會跟著變）
  const track = data?.sports?.find((s) => s.kind === 'track');
  const HS = track?.halfStraight ?? 14.6;
  const OUTER = (track?.innerRadius ?? 10.3) + (track?.lanes ?? 6) * (track?.laneWidth ?? 1.28) - 0.3;
  const TX = track?.x ?? 0;
  const TZ = track?.z ?? 0;
  const ui = createGameUi({ icon: '🍂', title: '叔公的吹落葉' });
  const root = new THREE.Group();
  scene.add(root);

  // 防水布＋四角的石頭
  const tarpGeo = new THREE.PlaneGeometry(TARP * 2, TARP * 2, 24, 24).rotateX(-Math.PI / 2);
  const tp = tarpGeo.attributes.position;
  for (let i = 0; i < tp.count; i++) { // 布面有皺摺，邊緣微微翹起
    const x = tp.getX(i);
    const z = tp.getZ(i);
    const edge = Math.max(Math.abs(x), Math.abs(z)) / TARP;
    tp.setY(i, Math.sin(x * 4.1 + z * 1.7) * Math.sin(z * 3.3 - x) * 0.018 + 0.02 + Math.max(0, edge - 0.9) * 0.6);
  }
  tarpGeo.computeVertexNormals();
  const tarp = new THREE.Mesh(tarpGeo, photoPlaneMat('tarp.jpg', { side: THREE.DoubleSide }));
  tarp.position.y = 0.08;
  tarp.receiveShadow = true;
  root.add(tarp);
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    placeModel(root, 'rock.glb', { fit: { h: 0.26 }, rotY: sx * 2 + sz, x: sx * (TARP - 0.12), y: 0.1, z: sz * (TARP - 0.12), gain: 2.4 });
  }

  // 水窪：深藍水面＋白色水邊＋一圈圈擴散的漣漪＋上方的水滴標記，遠遠就看得到
  // 水面映著天空（貼天空照片）＋亮亮的反光，邊緣是濕掉的深色地面
  const puddleMat = new THREE.MeshPhongMaterial({ map: photoTex('sky.jpg'), color: 0x9fc4dd, specular: 0xffffff, shininess: 160, transparent: true, opacity: 0.92, depthWrite: false });
  const rimMat = new THREE.MeshBasicMaterial({ color: 0x1f3326, transparent: true, opacity: 0.4, depthWrite: false });
  const ripples = [];
  for (const p of PUDDLES) {
    const g = new THREE.Group();
    g.position.set(p.x, 0.1, p.z);
    g.scale.set(1, 1, 0.75);
    // 不規則的水窪形狀
    const blob = (r) => new THREE.ShapeGeometry(new THREE.Shape(Array.from({ length: 40 }, (_, i) => {
      const t = (i / 40) * Math.PI * 2;
      const k = r * (1 + Math.sin(t * 3 + p.x) * 0.07 + Math.sin(t * 5 + p.z) * 0.04);
      return new THREE.Vector2(Math.cos(t) * k, Math.sin(t) * k);
    }))).rotateX(-Math.PI / 2);
    const waterGeo = blob(p.r);
    const wuv = waterGeo.attributes.uv; // 只取天空照片上半部有雲的地方
    for (let i = 0; i < wuv.count; i++) wuv.setXY(i, 0.35 + (wuv.getX(i) / p.r) * 0.05, 0.78 + (wuv.getY(i) / p.r) * 0.12);
    const water = new THREE.Mesh(waterGeo, puddleMat);
    const rim = new THREE.Mesh(blob(p.r + 0.22), rimMat);
    rim.position.y = -0.005;
    g.add(water, rim);
    for (let k = 0; k < 2; k++) {
      const rip = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 40).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false }));
      rip.position.y = 0.01;
      rip.renderOrder = 9;
      g.add(rip);
      ripples.push({ rip, r: p.r, phase: k * 0.5 });
    }
    for (const o of g.children) o.renderOrder = Math.max(o.renderOrder, 8);
    const tag = document.createElement('div');
    tag.className = 'game-tag puddle';
    tag.textContent = '💧 水窪';
    const label = new CSS2DObject(tag);
    label.position.set(0, 1.1, 0);
    g.add(label);
    root.add(g);
  }

  // 落葉：一個 InstancedMesh，每片自己記位置、速度
  // 照片裡有四種葉子（2×2），每一種一個 InstancedMesh；葉面微微捲起
  const leafMat = photoPlaneMat('leaves.webp', { alphaTest: 0.5, side: THREE.DoubleSide });
  const KINDS = 4;
  const color = new THREE.Color();
  const leafMeshes = Array.from({ length: KINDS }, (_, k) => {
    const geo = new THREE.PlaneGeometry(0.42, 0.42, 4, 1).rotateX(-Math.PI / 2);
    const gp = geo.attributes.position;
    for (let i = 0; i < gp.count; i++) gp.setY(i, (gp.getX(i) * 3.4) ** 2 * 0.09);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, ((k % 2) + uv.getX(i)) / 2, (Math.floor(k / 2) + uv.getY(i)) / 2);
    geo.computeVertexNormals();
    const m = new THREE.InstancedMesh(geo, leafMat, TOTAL / KINDS);
    m.frustumCulled = false;
    m.castShadow = true;
    for (let i = 0; i < TOTAL / KINDS; i++) m.setColorAt(i, color.setHex(LEAF_TINTS[i % LEAF_TINTS.length]));
    root.add(m);
    return m;
  });
  const leaves = Array.from({ length: TOTAL }, () => ({ x: 0, z: 0, vx: 0, vz: 0, rot: 0, spin: 0, y: 0, done: 0, gone: false }));

  // 吹葉機的風：前方一圈半透明的扇形
  const wind = new THREE.Mesh(
    new THREE.CircleGeometry(REACH, 24, -Math.acos(CONE), Math.acos(CONE) * 2).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, depthWrite: false }),
  );
  wind.renderOrder = 9;
  root.add(wind);
  // 一條條往前竄的氣流線
  const STREAKS = 26;
  const streakMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.03, 0.55).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }), STREAKS);
  streakMesh.frustumCulled = false;
  streakMesh.renderOrder = 10;
  root.add(streakMesh);
  const streaks = Array.from({ length: STREAKS }, () => ({ a: (Math.random() - 0.5) * 1.1, d: Math.random() * REACH, y: 0.15 + Math.random() * 0.5, v: 7 + Math.random() * 5 }));

  // 玩家扮演叔公，手上拿著吹葉機
  walk.setKind('uncle');
  const blower = new THREE.Group();
  placeModel(blower, 'blower.glb', { fit: { d: 1.05 }, rotY: BLOWER_YAW });
  blower.rotation.x = 0.2;
  const grip = new THREE.Group(); // 位置＝離右手的距離
  grip.position.set(-0.05, -0.47, 0.12);
  grip.add(blower);
  walk.hold(grip);

  // 跑來跑去的同學：繞著不同大小的橢圓跑
  const kids = [
    { kind: 'boy2', rx: 9.5, rz: 5.5, cx: 0, cz: 0, w: 0.42, a: 0 },
    { kind: 'girl', rx: 5, rz: 6.5, cx: -6, cz: 0, w: -0.6, a: 2 },
    { kind: 'girl2', rx: 4.5, rz: 3.5, cx: 7, cz: 1, w: 0.75, a: 4 },
  ].map((k) => {
    const c = createCharacter(k.kind);
    c.root.traverse((o) => { if (o.geometry?.type === 'RingGeometry') o.visible = false; });
    root.add(c.root);
    return { ...k, c, x: 0, z: 0 };
  });

  const tmp = new THREE.Object3D();
  let state = 'intro';
  let timeLeft = TIME;
  let score = 0;
  let stun = 0;
  let hitCooldown = 0;
  let gust = null;
  let nextGust = 0;
  let inPuddle = false;

  walk.setSpeedMul(() => (state !== 'play' || stun > 0 ? 0 : inPuddle ? 0.6 : 1.5)); // 拿著吹葉機走快一點，遊戲節奏才不會拖

  // 按住才吹：空白鍵，或手機右下角的「吹」鍵（左下是搖桿）
  let blowHeld = false;
  const blowBtn = ui.button('🍃 吹', 'game-key blow', () => {});
  blowBtn.hidden = true;
  blowBtn.setAttribute('aria-label', '按住吹落葉');
  document.body.append(blowBtn);
  const hold = (on) => (e) => { e.preventDefault(); blowHeld = on; blowBtn.classList.toggle('hit', on); };
  blowBtn.addEventListener('pointerdown', hold(true));
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) blowBtn.addEventListener(ev, hold(false));
  addEventListener('keydown', (e) => { if (e.key === ' ' && state === 'play') { e.preventDefault(); blowHeld = true; } });
  addEventListener('keyup', (e) => { if (e.key === ' ') blowHeld = false; });
  addEventListener('blur', () => (blowHeld = false));

  function scatter() {
    for (const l of leaves) {
      do {
        l.x = (Math.random() * 2 - 1) * (BOUND.x - 0.5);
        l.z = (Math.random() * 2 - 1) * (BOUND.z - 0.5);
      } while (Math.abs(l.x) < TARP + 2.2 && Math.abs(l.z) < TARP + 2.2);
      Object.assign(l, { tw: Math.random() * 6, size: 0.8 + Math.random() * 0.5, vx: 0, vz: 0, rot: Math.random() * 6.3, spin: 0, y: 0.11, done: 0, gone: false });
    }
  }

  function reset() {
    scatter();
    score = 0;
    timeLeft = TIME;
    stun = 0;
    gust = null;
    nextGust = 18 + Math.random() * 6;
    enterWalk();
    walk.cancel();
    walk.teleport({ x: -10, y: 0, z: 6.5 }, { x: 0, z: 0 });
    followCamera(0, true);
    ui.setStat('time', '時間', `${TIME}`);
    ui.setStat('score', '落葉', `0／${GOAL}`);
  }

  async function begin() {
    reset();
    state = 'intro';
    await ui.intro({
      lead: '今天由你扮演叔公！落葉又掉滿地了，把操場上的落葉吹進中間的藍色防水布吧。',
      rules: [
        `${TIME} 秒內吹進 ${GOAL} 片落葉就過關。`,
        window.matchMedia('(pointer: coarse)').matches ? '左下搖桿往上走、左右轉彎，按住右下「吹」鍵吹你面前的落葉。' : 'W／↑ 往前、S／↓ 後退、A D／← → 轉彎（Shift 跑步），按住空白鍵吹你面前的落葉。',
        '訣竅：先繞到落葉外側，再一邊吹一邊往防水布走。',
        '小心跑來跑去的同學，撞到會停下來道歉；踩到水窪會走不快。',
        '偶爾會起風，把落葉吹散！',
      ],
    });
    state = 'play';
    blowBtn.hidden = false;
    ui.flash('開始！', 700);
  }

  function finish() {
    state = 'over';
    blowBtn.hidden = true;
    blowHeld = false;
    const win = score >= GOAL;
    const egg = win && awardEgg('uncle-toolbox');
    const used = Math.round(TIME - Math.max(0, timeLeft));
    const record = bestTime('leaves', win ? used : null);
    if (win) ui.flash('落葉吹乾淨了！', 1200, 'good');
    ui.result({
      win,
      heading: win ? '操場變乾淨了！' : `還差 ${GOAL - score} 片`,
      lines: win
        ? [`你在 ${used} 秒內吹進了 ${score} 片落葉。叔公說：「多虧有你，謝謝啦！」`, record.isNew ? '🏅 這是你目前最快的紀錄！' : `最快紀錄：${record.best} 秒`]
        : [`時間到，吹進了 ${score} 片。把落葉集中成一堆再一起推過去，會快很多喔！`],
      egg,
      onRetry: begin,
    });
  }

  // 鏡頭跟在人物背後（稍微高一點才看得到地上的落葉）
  // 籃球架、球門在鏡頭和叔公中間時先藏起來，才不會整片擋住畫面
  const blockers = (data?.outdoor || []).filter((o) => o.kind === 'hoop' || o.kind === 'goal').map((o) => {
    let obj = null;
    scene.traverse((n) => { if (n.userData.ref?.collection === 'outdoor' && n.userData.ref.id === o.id) obj ??= n; });
    return obj && { obj, x: o.x, z: o.z, r: Math.max(o.w || 1, o.d || 1) / 2 + 0.6 };
  }).filter(Boolean);
  let camYaw = null;
  const camLook = new THREE.Vector3();
  function followCamera(dt, snap) {
    const p = walk.position;
    const h = walk.heading;
    if (camYaw === null || snap) camYaw = h;
    camYaw += Math.atan2(Math.sin(h - camYaw), Math.cos(h - camYaw)) * Math.min(1, dt * 5);
    const fx = Math.sin(camYaw);
    const fz = Math.cos(camYaw);
    camera.position.set(p.x - fx * 5.2, p.y + 3.6, p.z - fz * 5.2);
    camLook.set(p.x + fx * 2.2, p.y + 0.6, p.z + fz * 2.2);
    walkControls.target.copy(camLook);
    camera.lookAt(camLook);
    for (const b of blockers) { // 點到線段（鏡頭→人物）的距離
      const dx = p.x - camera.position.x;
      const dz = p.z - camera.position.z;
      const t = THREE.MathUtils.clamp(((b.x - camera.position.x) * dx + (b.z - camera.position.z) * dz) / (dx * dx + dz * dz), 0, 1);
      b.obj.visible = Math.hypot(camera.position.x + dx * t - b.x, camera.position.z + dz * t - b.z) > b.r;
    }
  }

  function update(dt) {
    if (ui.paused) return;
    dt = Math.min(dt, 0.05);
    // 只能在操場（內場＋跑道）裡活動，免得走遠找不到落葉
    const me = walk.position;
    const lx = me.x - TX;
    const lz = me.z - TZ;
    const cx = THREE.MathUtils.clamp(lx, -HS, HS); // 跑道是兩條直道＋兩個半圓
    const d = Math.hypot(lx - cx, lz);
    if (d > OUTER) {
      me.x = TX + cx + (lx - cx) * OUTER / d;
      me.z = TZ + lz * OUTER / d;
    }
    followCamera(dt);
    for (const r of ripples) {
      const k = ((performance.now() / 1600 + r.phase) % 1);
      r.rip.scale.setScalar(0.2 + k * r.r * 0.95);
      r.rip.material.opacity = 0.7 * (1 - k);
    }
    const p = walk.position;
    const h = walk.heading;
    const fx = Math.sin(h);
    const fz = Math.cos(h);
    wind.position.set(p.x, 0.12, p.z);
    wind.rotation.y = h - Math.PI / 2;
    wind.visible = state === 'play' && blowHeld && stun === 0;
    wind.material.opacity = 0.07 + Math.sin(performance.now() / 90) * 0.03;
    streakMesh.visible = wind.visible;
    if (wind.visible) {
      streaks.forEach((s, i) => {
        s.d += s.v * dt;
        if (s.d > REACH) { s.d = 0.7; s.a = (Math.random() - 0.5) * 1.1; }
        const a = h + s.a * (0.4 + s.d / REACH * 0.6);
        tmp.position.set(p.x + Math.sin(a) * s.d, s.y * (1.3 - s.d / REACH), p.z + Math.cos(a) * s.d);
        tmp.rotation.set(0, a, 0);
        tmp.scale.setScalar(1 - (s.d / REACH) * 0.6);
        tmp.updateMatrix();
        streakMesh.setMatrixAt(i, tmp.matrix);
      });
      streakMesh.instanceMatrix.needsUpdate = true;
      blower.position.y = Math.random() * 0.006; // 引擎抖動
    }

    // 同學跑步
    for (const k of kids) {
      if (state === 'play') k.a += k.w * dt;
      const x = k.cx + Math.cos(k.a) * k.rx;
      const z = k.cz + Math.sin(k.a) * k.rz;
      const spd = Math.hypot(x - k.x, z - k.z) / dt;
      k.c.root.rotation.y = Math.atan2(x - k.x, z - k.z);
      k.x = x;
      k.z = z;
      k.c.root.position.set(x, 0, z);
      k.c.animate(state === 'play' ? spd : 0, dt);
    }

    if (state !== 'play') return render();

    timeLeft -= dt;
    stun = Math.max(0, stun - dt);
    hitCooldown = Math.max(0, hitCooldown - dt);
    ui.setStat('time', '時間', `${Math.max(0, Math.ceil(timeLeft))}`);

    // 水窪
    const wet = PUDDLES.some((q) => Math.hypot((p.x - q.x), (p.z - q.z) / 0.75) < q.r);
    if (wet && !inPuddle) hud.toast('💧 踩到水窪，走不快！');
    inPuddle = wet;

    // 撞到同學
    if (!hitCooldown && kids.some((k) => Math.hypot(k.x - p.x, k.z - p.z) < 0.85)) {
      stun = 1.2;
      hitCooldown = 2.5;
      hud.toast('😵 撞到同學了！先停下來說對不起');
      // 撞到的那一下，旁邊的落葉被踢散
      for (const l of leaves) {
        if (!l.gone && Math.hypot(l.x - p.x, l.z - p.z) < 2) {
          l.vx += (Math.random() - 0.5) * 6;
          l.vz += (Math.random() - 0.5) * 6;
        }
      }
    }

    // 起風
    nextGust -= dt;
    if (nextGust <= 0 && !gust) {
      const a = Math.random() * Math.PI * 2;
      gust = { x: Math.cos(a), z: Math.sin(a), t: 1.6 };
      hud.toast('🍃 起風了！落葉被吹散了');
    }
    if (gust) {
      gust.t -= dt;
      if (gust.t <= 0) {
        gust = null;
        nextGust = 16 + Math.random() * 8;
      }
    }

    // 落葉物理
    const blowing = stun === 0 && blowHeld;
    for (const l of leaves) {
      if (l.gone) continue;
      if (l.done) {
        l.done += dt; // 進防水布：往中間收、慢慢沉下去
        l.x *= 1 - dt * 2;
        l.z *= 1 - dt * 2;
        if (l.done > 0.8) l.gone = true;
        continue;
      }
      const dx = l.x - p.x;
      const dz = l.z - p.z;
      const d = Math.hypot(dx, dz);
      if (blowing && d < REACH && d > 0.01 && (dx * fx + dz * fz) / d > CONE) {
        const f = 13 * (1 - d / REACH) + 4;
        // 往正前方吹，偏到旁邊的往中線收：落葉會在前面聚成一堆
        const ahead = dx * fx + dz * fz;
        const px = dx - ahead * fx;
        const pz = dz - ahead * fz;
        l.vx += (fx * f - px * 3) * dt;
        l.vz += (fz * f - pz * 3) * dt;
        l.spin = 8;
      }
      // 防水布附近有一點吸力（落葉滑進布裡）
      if (d > 0 && Math.hypot(l.x, l.z) < TARP + 1.6) {
        const c = Math.hypot(l.x, l.z);
        l.vx -= (l.x / c) * 2.2 * dt;
        l.vz -= (l.z / c) * 2.2 * dt;
      }
      if (gust) {
        l.vx += gust.x * 5 * dt;
        l.vz += gust.z * 5 * dt;
        l.spin = 6;
      }
      const drag = Math.exp(-2.6 * dt);
      l.vx *= drag;
      l.vz *= drag;
      l.spin *= drag;
      l.x += l.vx * dt;
      l.z += l.vz * dt;
      l.rot += l.spin * dt;
      // 內場邊緣（球門、跑道）擋住，反彈回來
      if (Math.abs(l.x) > BOUND.x) { l.x = Math.sign(l.x) * BOUND.x; l.vx *= -0.4; }
      if (Math.abs(l.z) > BOUND.z) { l.z = Math.sign(l.z) * BOUND.z; l.vz *= -0.4; }
      const sp = Math.hypot(l.vx, l.vz);
      l.y = 0.11 + Math.min(0.9, sp * 0.11) * (0.6 + 0.4 * Math.sin(l.rot * 1.7 + l.tw)); // 被吹起來會翻滾飛起
      if (Math.abs(l.x) < TARP && Math.abs(l.z) < TARP) { // 碰到防水布就算接住
        l.done = 0.001;
        score++;
        ui.setStat('score', '落葉', `${score}／${GOAL}`);
      }
    }

    if (timeLeft <= 0 || score >= GOAL) finish(); // 達到目標就結束，不用把每一片都找出來
    render();
  }

  function render() {
    for (let i = 0; i < TOTAL; i++) {
      const l = leaves[i];
      tmp.position.set(l.x, l.gone ? -5 : l.done ? 0.11 - l.done * 0.12 : l.y, l.z);
      const air = Math.min(1, (l.y - 0.11) * 3); // 離地越高翻得越厲害
      tmp.rotation.set(Math.sin(l.rot * 1.3) * (0.12 + air), l.rot + l.tw, Math.cos(l.rot) * air);
      tmp.scale.setScalar((l.done ? Math.max(0.01, 1 - l.done) : 1) * l.size);
      tmp.updateMatrix();
      leafMeshes[i % KINDS].setMatrixAt(Math.floor(i / KINDS), tmp.matrix);
    }
    for (const m of leafMeshes) m.instanceMatrix.needsUpdate = true;
  }

  begin();
  walk.setSteer(true);
  ui.setRestart(begin);
  return { update, blockPick: true, ownsCamera: true, get paused() { return ui.paused; } };
}
