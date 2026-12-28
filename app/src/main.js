import * as THREE from 'three';
import { embedded, backToIslands, notifyReady } from './ui/islands.js';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { CSS2DRenderer } from 'three/addons/CSS2DRenderer.js';
import { buildCampus } from './scene/build.js';
import { createHud } from './ui/hud.js';
import { buildCollision } from './player/collision.js';
import { createJoystick } from './player/joystick.js';
import { createWalk } from './player/walk.js';
import { createNav } from './nav/nav.js';
import { createPathLine } from './nav/pathline.js';
import { preloadImages } from './scene/assets.js';
import { createSky } from './scene/sky.js';
import { doorPoint, roomFace, doorU } from './scene/layout.js';

const params = new URLSearchParams(location.search);
const isEdit = params.has('edit');
const isSmall = Math.min(window.innerWidth, window.innerHeight) < 600;
let game = null; // 進行中的小遊戲（?game=…）

const [data] = await Promise.all([
  fetch('./src/data/campus.json', { cache: 'no-store' }).then(r => r.json()),
  preloadImages(), // 要畫進貼圖裡的照片材質、班牌上的校徽
]);

const state = {
  view: 'bird',
  floor: 'all',
  safety: true,
  labels: true,
  reference: isEdit,
  char: 'boy',
};

// ---------- 渲染器、場景、燈光 ----------
const stage = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, isSmall ? 1.5 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
stage.appendChild(renderer.domElement);

const labelsRoot = document.getElementById('labels');
const labelRenderer = new CSS2DRenderer({ element: labelsRoot });
labelRenderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xc9dbe0);
createSky(scene);
const FOG_FAR = scene.fog.far;

// 光線：天空的藍光從上、草地的反光從下，加上一盞太陽
scene.add(new THREE.HemisphereLight(0xdcebf7, 0xb3ac94, 2.2));
const sun = new THREE.DirectionalLight(0xfff1da, 3.0);
const SUN_DIR = new THREE.Vector3(-0.5, 0.78, 0.42).normalize();
sun.castShadow = true;
sun.shadow.mapSize.setScalar(isSmall ? 1536 : 3072);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.05;
scene.add(sun, sun.target);
// 影子只算鏡頭附近：走路時集中在人物四周，影子才清楚；鳥瞰時涵蓋整個校園
const sunAt = new THREE.Vector3(Infinity, 0, 0);
let sunHalf = 0;
function aimSun(center, half) {
  if (half === sunHalf && sunAt.distanceTo(center) < half * 0.12) return;
  sunHalf = half;
  sunAt.copy(center);
  sun.target.position.copy(center);
  sun.position.copy(center).addScaledVector(SUN_DIR, 140);
  Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: 300 });
  sun.shadow.camera.updateProjectionMatrix();
}

// ---------- 相機：鳥瞰（透視）與俯視（正交） ----------
const CENTER = new THREE.Vector3(6, 0, -6);
const CAMPUS_WIDTH = 140; // 校園東西寬約 125 m（加邊界），初始畫面盡量放得下
const BIRD_DIR = new THREE.Vector3(-0.05, 0.68, 0.73).normalize();

const birdCam = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 1400);
function homeDistance() {
  const aspect = window.innerWidth / window.innerHeight;
  const hHalf = Math.atan(Math.tan(THREE.MathUtils.degToRad(birdCam.fov / 2)) * aspect);
  // 直式手機放不下整個校園寬度，改成看操場與大樓為主，其餘用手指拖曳
  const max = aspect < 0.8 ? 165 : 220;
  return THREE.MathUtils.clamp(CAMPUS_WIDTH / 2 / Math.tan(hHalf), 110, max);
}
// 直式手機畫面窄，中心往教學大樓那側移，讓操場和教室都入鏡
function homeTarget() {
  return window.innerWidth / window.innerHeight < 0.8 ? new THREE.Vector3(18, 0, -4) : CENTER.clone();
}
birdCam.position.copy(homeTarget()).addScaledVector(BIRD_DIR, homeDistance());
const birdControls = new OrbitControls(birdCam, renderer.domElement);
birdControls.target.copy(homeTarget());
birdControls.enableDamping = true;
birdControls.maxPolarAngle = Math.PI * 0.47;
birdControls.minDistance = 8;
birdControls.maxDistance = 260;

const topCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000);
topCam.position.set(CENTER.x, 300, CENTER.z + 0.001);
const topControls = new OrbitControls(topCam, renderer.domElement);
topControls.target.copy(CENTER);
topControls.enableRotate = false;
topControls.screenSpacePanning = true;
topControls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
topControls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
topControls.minZoom = 0.5;
topControls.maxZoom = 12;
topControls.enabled = false;

// 走路模式：同一台透視相機，鏡頭繞著人物轉
const walkControls = new OrbitControls(birdCam, renderer.domElement);
walkControls.enableDamping = true;
walkControls.enablePan = false;
walkControls.minDistance = 1.5;
walkControls.maxDistance = 22;
walkControls.minPolarAngle = 0.35;
walkControls.maxPolarAngle = 1.45;
walkControls.enabled = false;

function resizeTopCam() {
  // 俯視畫面高度（公尺）：橫向至少放得下大半個校園，直式手機上限 200 m
  const aspect = window.innerWidth / window.innerHeight;
  const h = THREE.MathUtils.clamp(CAMPUS_WIDTH / aspect, 110, 200) / 2;
  Object.assign(topCam, { left: -h * aspect, right: h * aspect, top: h, bottom: -h });
  topCam.updateProjectionMatrix();
}
resizeTopCam();

const active = () => {
  if (state.view === 'top') return { camera: topCam, controls: topControls };
  if (state.view === 'walk') return { camera: birdCam, controls: walkControls };
  return { camera: birdCam, controls: birdControls };
};

// ---------- 鏡頭平滑移動 ----------
let fly = null;
// lift：目標往畫面上方移的比例（手機資訊卡在下方，避免擋住目標）
function flyTo(target, distance, lift = 0) {
  const { camera, controls } = active();
  const from = { target: controls.target.clone(), pos: camera.position.clone(), zoom: camera.zoom };
  let toTarget = target.clone();
  let toPos;
  let toZoom = camera.zoom;
  if (camera === birdCam) {
    // 鏡頭盡量從操場那側看過去（大樓在校園東緣，從操場看才不會被擋住）
    const cur = camera.position.clone().sub(controls.target);
    const toward = new THREE.Vector3(cur.x, 0, cur.z).normalize();
    const fromField = new THREE.Vector3(CENTER.x - target.x, 0, CENTER.z - target.z);
    if (fromField.length() > 10) toward.lerp(fromField.normalize(), 0.7).normalize();
    const dir = toward.clone().multiplyScalar(0.7).setY(1).normalize(); // 俯角約 55 度
    toTarget.addScaledVector(toward, distance * lift);
    toPos = toTarget.clone().addScaledVector(dir, distance);
  } else {
    toZoom = distance ? THREE.MathUtils.clamp(110 / distance, 1, 6) : 1;
    toTarget.z += ((topCam.top - topCam.bottom) / toZoom) * lift;
    toPos = new THREE.Vector3(toTarget.x, 300, toTarget.z + 0.001);
  }
  fly = { camera, controls, from, to: { target: toTarget, pos: toPos, zoom: toZoom }, t0: performance.now(), dur: 900 };
}
function stepFly(now) {
  if (!fly) return;
  const k = Math.min(1, (now - fly.t0) / fly.dur);
  const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
  fly.controls.target.lerpVectors(fly.from.target, fly.to.target, e);
  fly.camera.position.lerpVectors(fly.from.pos, fly.to.pos, e);
  if (fly.camera.isOrthographicCamera) {
    fly.camera.zoom = THREE.MathUtils.lerp(fly.from.zoom, fly.to.zoom, e);
    fly.camera.updateProjectionMatrix();
  }
  if (k >= 1) fly = null;
}
// 使用者自己拖動畫面時，取消自動移動
for (const c of [birdControls, topControls]) c.addEventListener('start', () => (fly = null));

function goHome() {
  if (state.view === 'bird') flyTo(homeTarget(), homeDistance());
  else flyTo(homeTarget(), 0);
}

// ---------- 校園 ----------
let labelsDirty = true; // 標籤需要重新檢查重疊
let lastDeclutter = 0;
const loader = new THREE.TextureLoader();
let campus = null;

function findItem(ref) {
  if (!ref) return null;
  if (ref.collection === 'reference') return data.reference;
  if (ref.collection === 'trees') return data.trees[ref.id];
  return (data[ref.collection] || []).find(it => it.id === ref.id) || null;
}

function findById(id) {
  for (const col of ['rooms', 'outdoor', 'stairs', 'safety', 'sports', 'buildings']) {
    const item = (data[col] || []).find(it => it.id === id);
    if (item) return { collection: col, id };
  }
  return null;
}

function itemFloor(ref, item) {
  if (ref.collection === 'rooms' || ref.collection === 'safety') return item.floor || 1;
  return 1;
}

function itemPosition(ref, item) {
  const { buildingBase: base, floorHeight: fh } = data.settings;
  const floor = itemFloor(ref, item);
  const y = ref.collection === 'rooms' || (ref.collection === 'safety' && floor > 1) ? base + (floor - 1) * fh : 0;
  return new THREE.Vector3(item.x, y, item.z);
}

function rebuild() {
  if (campus) {
    scene.remove(campus.root);
    campus.root.traverse(o => {
      if (o.isCSS2DObject) o.element.remove();
      if (o.geometry) o.geometry.dispose();
      // 共用的材質（照片、外牆）會留著重用，只釋放每次重畫都新做的貼圖（跑道、球場）
      if (!Array.isArray(o.material) && o.material?.userData.disposable) {
        o.material.map?.dispose();
        o.material.dispose();
      }
    });
  }
  campus = buildCampus(data, { loader, onLabelClick: ref => handlePick(ref) });
  scene.add(campus.root);
  applyVisibility();
  markSelectedLabel();
  return campus;
}

function isVisible({ type, floor }) {
  const fm = state.floor;
  switch (type) {
    case 'always': return true;
    case 'pin': return state.view !== 'walk' && isVisible({ type: 'safety', floor });
    case 'reference': return state.reference;
    case 'roof': return fm === 'all';
    case 'shell': return fm === 'all' || floor < fm;
    case 'room': return fm === floor;
    case 'slab': return fm === 'all' || floor <= fm;
    case 'ceiling': return fm === 'all' || floor < fm;
    case 'solid': return fm === 'all' || floor < fm;
    case 'facade': return fm === 'all' || floor <= fm; // 教室門窗與班牌：走進走廊（剖面）時也看得到
    case 'stair': return fm !== 'all';
    case 'safety': return state.safety && (fm === 'all' ? floor === (state.view === 'walk' ? walkLevel : 1) : floor === fm);
    default: return true;
  }
}

function applyVisibility() {
  for (const { obj, vis } of campus.registry) {
    obj.visible = isVisible(vis);
    if (obj.visible && vis.type === 'reference') obj.traverse(o => o.userData.load?.());
  }
  labelsDirty = true;
}

// 走路時鏡頭退到牆或樓板就停住（不把牆藏起來，走進走廊、爬樓梯才像真的在大樓裡）。
// 只在畫這一格的時候移動鏡頭，畫完還原，使用者轉好的角度與距離不會被改掉。
let walkLevel = 1;
let camPull = 1;
const camKeep = new THREE.Vector3();
const camShown = new THREE.Vector4(); // 上一格實際用來畫的鏡頭位置（w＝有沒有）
function pullCamera(dt, solidWorld) {
  camKeep.copy(birdCam.position);
  const from = walkControls.target;
  const want = solidWorld.cameraClear(from, birdCam.position);
  camPull = want < camPull ? want : Math.min(want, camPull + dt * 1.6); // 靠近要快、退回去要慢，才不會一直跳
  birdCam.position.lerpVectors(from, camKeep, Math.max(0.06, camPull));
  camShown.set(birdCam.position.x, birdCam.position.y, birdCam.position.z, 1);
  walk.root.visible = birdCam.position.distanceTo(from) > 0.75; // 太近就變成第一人稱
}

// ---------- 選取：資訊卡、光圈、網址 ----------
let selected = null;
const ring = new THREE.Mesh(
  new THREE.RingGeometry(0.85, 1, 48).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0x0d9488, transparent: true, opacity: 0.9, depthWrite: false })
);
ring.renderOrder = 10;
ring.visible = false;
scene.add(ring);

function markSelectedLabel() {
  const key = selected ? `${selected.collection}:${selected.id}` : '';
  labelsRoot.querySelectorAll('.lbl.selected').forEach(n => n.classList.remove('selected'));
  if (key) labelsRoot.querySelectorAll(`.lbl[data-key="${CSS.escape(key)}"]`).forEach(n => n.classList.add('selected'));
  labelsDirty = true;
}

function nearbySafety(ref, item) {
  if (ref.collection === 'safety') return [];
  const floor = itemFloor(ref, item);
  return (data.safety || [])
    .filter(s => s.type !== 'assembly' && (s.floor || 1) === floor)
    .map(s => ({ item: s, dist: Math.hypot(s.x - item.x, s.z - item.z) }))
    .filter(n => n.dist <= 30)
    .sort((a, b) => a.dist - b.dist)
    .slice(0, 3);
}

function selectRef(ref, { fly: doFly = true, updateHash = true } = {}) {
  const item = findItem(ref);
  if (!ref || !item || ref.collection === 'trees' || ref.collection === 'reference') {
    selected = null;
    ring.visible = false;
    hud.hideInfo();
    markSelectedLabel();
    if (!walk.following) pathLine.clear(); // 例如關掉演練結果卡時，順便收起導引線
    if (updateHash && location.hash) history.replaceState(null, '', location.pathname + location.search);
    return;
  }
  selected = ref;

  // 看不到的東西：切到它所在的樓層、打開防災圖層
  const floor = itemFloor(ref, item);
  let changed = false;
  const cut = state.view !== 'walk'; // 走路時不切剖面
  if (cut && ref.collection === 'rooms' && state.floor !== floor) (state.floor = floor), (changed = true);
  if (cut && ref.collection === 'stairs' && state.floor === 'all') (state.floor = 1), (changed = true);
  if (ref.collection === 'safety') {
    if (!state.safety) (state.safety = true), (changed = true);
    const want = floor > 1 ? floor : state.floor === 'all' ? 'all' : 1;
    if (cut && state.floor !== want) (state.floor = want), (changed = true);
  }
  if (changed) {
    hud.syncButtons();
    applyVisibility();
  }

  const pos = itemPosition(ref, item);
  const size = Math.max(item.w || 0, item.d || 0, (item.innerRadius || 0) * 2, 3);
  ring.scale.setScalar(size / 2 + 1.2);
  ring.position.set(pos.x, pos.y + 0.12, pos.z);
  ring.visible = true;

  hud.showInfo(ref, item, nearbySafety(ref, item));
  markSelectedLabel();
  const mobileCard = window.innerWidth < 900;
  if (doFly && state.view !== 'walk') flyTo(pos, THREE.MathUtils.clamp(size * 3, 55, 110), mobileCard ? 0.22 : 0);
  if (updateHash && ref.id) history.replaceState(null, '', `#${encodeURIComponent(ref.id)}`);
}

// ---------- 點選 ----------
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downAt = null;
let editor = null;

function visibleChain(o) {
  for (let p = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}

// 回傳點到的資料項目（ref）與點到的位置（point）
function pickHit(clientX, clientY) {
  const cam = active().camera;
  // 畫面上的鏡頭可能被牆擋著往前拉過，用同一個位置來算才點得準
  const pulled = state.view === 'walk' && !game && camShown.w;
  if (pulled) {
    camKeep.copy(cam.position);
    cam.position.set(camShown.x, camShown.y, camShown.z);
    cam.updateMatrixWorld();
  }
  pointer.set((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, cam);
  if (pulled) {
    cam.position.copy(camKeep);
    cam.updateMatrixWorld();
  }
  for (const hit of raycaster.intersectObject(campus.root, true)) {
    if (!visibleChain(hit.object)) continue;
    for (let p = hit.object; p; p = p.parent) {
      if (p.userData.noPick) break;
      if (p.userData.ref) return { ref: p.userData.ref, point: hit.point };
    }
    return { ref: null, point: hit.point };
  }
  return { ref: null, point: null };
}
const pickAt = (x, y) => pickHit(x, y).ref;

// 走路模式下點到這些地方＝走過去，而不是打開介紹
const WALKABLE_KINDS = new Set(['turf', 'lawn', 'paving', 'farm', 'paddy', 'deck']);
function isWalkable(ref) {
  if (!ref) return true;
  if (ref.collection === 'sports') return true;
  return ref.collection === 'outdoor' && WALKABLE_KINDS.has(findItem(ref)?.kind);
}

function handlePick(ref) {
  if (editor) return editor.select(ref);
  // 一般模式點到樹或空地：關閉資訊卡；點到建築外殼時不飛走，避免畫面亂跳
  selectRef(ref?.collection === 'trees' ? null : ref, { fly: ref?.collection !== 'buildings' });
}

renderer.domElement.addEventListener('pointerdown', e => (downAt = { x: e.clientX, y: e.clientY }));
renderer.domElement.addEventListener('pointerup', e => {
  if (!downAt) return;
  const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
  downAt = null;
  if (moved > 6) return;
  if (game?.blockPick) return;
  if (room) return pickInRoom(e.clientX, e.clientY);
  if (editor?.isGizmoActive()) return;
  if (state.view === 'walk') {
    const { ref, point } = pickHit(e.clientX, e.clientY);
    if (!isWalkable(ref)) return handlePick(ref);
    if (!point || drill) return;
    stopGoTo();
    walk.cancel();
    // 有路線就照路線走（會自己繞路、上下樓梯），沒有就直走
    const from = { x: walk.position.x, z: walk.position.z, y: walk.position.y };
    const pts = getNav().route(from, { x: point.x, z: point.z, y: collision.heightAt(point.x, point.z, point.y) });
    if (pts && pts.length > 2) {
      pathLine.show(pts);
      walk.follow(pts, { speed: 2.2, onDone: () => pathLine.clear(), onCancel: () => pathLine.clear() });
    } else {
      pathLine.clear();
      walk.setTarget(point.x, point.z);
    }
    return;
  }
  handlePick(pickAt(e.clientX, e.clientY));
});

// ---------- 介面 ----------
function applyView() {
  fly = null;
  birdControls.enabled = state.view === 'bird';
  topControls.enabled = state.view === 'top';
  walkControls.enabled = state.view === 'walk';
  if (state.view === 'walk' && !walk.active) {
    state.floor = 'all';
    walk.enter();
    if (!params.has('game')) hud.toast(coarse ? '用左下搖桿移動，拖曳畫面轉視角' : 'WASD／方向鍵移動，按住 Shift 跑步，拖曳轉視角');
  } else if (state.view !== 'walk' && walk.active) {
    stopDrill();
    stopGoTo();
    walk.exit();
    // 回到鳥瞰時，從人物所在位置往外看
    birdControls.target.copy(walk.position);
    if (state.floor !== 'all') state.floor = 'all';
    hud.syncButtons();
  }
  editor?.setCamera(active().camera);
}

function enterWalk() {
  if (state.view === 'walk') return;
  state.view = 'walk';
  hud.syncButtons();
  applyView();
  applyVisibility();
}

const hud = createHud({
  state,
  data,
  onSelect: ref => selectRef(ref),
  onGo: ref => goTo(ref),
  onEnter: () => enterRoom(),
  onDrill: roomId => startDrill(roomId),
  onDrillControl: drillControl,
  onChange(key) {
    if (key === 'view') {
      if (state.view !== 'walk') leaveRoom();
      applyView();
    }
    if (key === 'char') return walk.setKind(state.char);
    if (key === 'home') return state.view === 'walk' ? walk.placeCamera() : goHome();
    applyVisibility();
  },
});

rebuild();

const coarse = window.matchMedia('(pointer: coarse)').matches;
const collision = buildCollision(data);
const walk = createWalk({
  scene,
  camera: birdCam,
  controls: walkControls,
  collision,
  joystick: createJoystick(document.getElementById('joystick')),
  // 上下樓時，防災圖示跟著換成那一層的
  onLevelChange(level) {
    if (state.view !== 'walk') return;
    walkLevel = level === 2 ? 2 : 1;
    applyVisibility();
  },
});
walk.setKind(state.char);

// ---------- 路網（第一次用到才建立，約 0.3 秒） ----------
let nav = null;
const getNav = () => (nav ??= createNav(data, collision));
const pathLine = createPathLine(scene);

// ---------- 帶我去：從人物目前位置走到某個地點 ----------
let goingTo = null;
function goTo(ref) {
  const item = findItem(ref);
  if (!item) return;
  leaveRoom();
  stopDrill();
  enterWalk();
  const pts = getNav().routeTo({ x: walk.position.x, z: walk.position.z, y: walk.position.y }, ref.collection, item);
  if (!pts) return hud.toast('找不到可以走過去的路線');
  hud.hideInfo();
  walk.cancel(); // 先結束上一段路線，免得它收尾時把新的導引線清掉
  goingTo = ref;
  pathLine.show(pts);
  hud.toast(`前往「${item.name}」，搖桿一動就會停下`);
  walk.follow(pts, {
    speed: 2.2,
    onDone() {
      pathLine.clear();
      goingTo = null;
      selectRef(ref, { fly: false });
    },
    onCancel(reason) {
      if (goingTo !== ref) return;
      goingTo = null;
      pathLine.clear();
      if (reason === 'stuck') hud.toast('被擋住了，請用搖桿繞過去');
    },
  });
}
function stopGoTo() {
  if (!goingTo) return;
  walk.cancel();
}

// ---------- 疏散演練 ----------
const KID_SPEED = 1.2; // 估算用：學生疏散步行約每秒 1.2 公尺
let drill = null;
function startDrill(roomId) {
  const room = (data.rooms || []).find(r => r.id === roomId);
  const pts = room && getNav().evacuation(roomId);
  if (!pts) return hud.toast('找不到這間教室的疏散路線');
  leaveRoom();
  stopGoTo();
  enterWalk();
  selected = null;
  ring.visible = false;
  markSelectedLabel();
  const stair = (data.stairs || []).find(st => st.id === room.evacuation.stair);
  const total = getNav().length(pts);
  drill = { room, stair, total, paused: false, fast: false };
  walk.cancel();
  walk.teleport(pts[0], pts[1]);
  pathLine.show(pts);
  const route = [room.name, stair?.name, '操場中央'].filter(Boolean).join(' → ');
  hud.showDrill({ title: `🚨 ${route}`, sub: `全程約 ${Math.round(total)} 公尺` });
  walk.follow(pts, {
    speed: 1.6,
    cam: true,
    paused: () => drill?.paused,
    mul: () => (drill?.fast ? 2 : 1),
    onProgress(rest) {
      hud.updateDrill(1 - rest / total, `剩下約 ${Math.max(0, Math.round(rest))} 公尺`);
    },
    onDone() {
      const d = drill;
      drill = null;
      hud.hideDrill();
      const sec = Math.round(d.total / KID_SPEED);
      const time = sec >= 60 ? `${Math.floor(sec / 60)} 分 ${sec % 60} 秒` : `${sec} 秒`;
      hud.showMessage({
        kicker: '🚩 抵達集合點',
        title: '操場中央集合點',
        desc: `從${d.room.name}出發${d.stair ? `，經${d.stair.name}` : ''}，全程約 ${Math.round(d.total)} 公尺，用平常走路的速度大約 ${time}。到達後依班級排好，等老師點名。`,
        tags: ['不推', '不跑', '不語', '不回頭'],
      });
    },
    onCancel() {
      if (!drill) return;
      drill = null;
      hud.hideDrill();
      pathLine.clear();
      hud.toast('已結束演練');
    },
  });
}
function stopDrill() {
  if (drill) walk.cancel('stop');
}
function drillControl(cmd) {
  if (!drill) return false;
  if (cmd === 'pause') return (drill.paused = !drill.paused);
  if (cmd === 'speed') return (drill.fast = !drill.fast);
  if (cmd === 'stop') stopDrill();
  return false;
}

// ---------- 共讀站室內與閱讀挑戰賽 ----------
// 室內是另一個場景，第一次走進去才載入；人物、搖桿、鏡頭沿用走路模式。
let room = null; // 人在室內時才有值
let roomCache = null;
let near = null; // 站在門口或展板前時，下方按鈕要做的事
const roomItem = (data.rooms || []).find(r => r.interior === 'reading');
const roomDoor = roomItem && doorPoint(roomItem, data.buildings, 1.0);
const nearBtn = document.getElementById('near-btn');
const roomBar = document.getElementById('room-bar');

async function loadRoom() {
  if (roomCache) return roomCache;
  const [{ createReadingRoom }, { createQuiz }, { loadChallenges }] = await Promise.all([
    import('./reading/room.js'), import('./reading/quiz.js'), import('./reading/challenges.js'),
  ]);
  const challenges = await loadChallenges();
  const f = roomFace(roomItem, data.buildings);
  // 從走廊走進去時，左手邊是北側：門的位置照立面換算到室內座標
  const doorX = (doorU(roomItem, f.len) - f.len / 2) * Math.sign(f.dirU.z || f.dirU.x);
  const built = createReadingRoom({ length: f.len - 0.3, depth: Math.min(roomItem.w, roomItem.d) - 0.3, doorX, challenges });
  const quiz = createQuiz({ challenges, onScore: () => built.refresh(), onClose: () => renderer.domElement.focus?.() });
  roomCache = { ...built, quiz };
  return roomCache;
}

let entering = false;
async function enterRoom(quizId) {
  if (room || entering || !roomItem) return;
  entering = true;
  hud.toast('走進共讀站…');
  try {
    const r = await loadRoom();
    stopDrill();
    stopGoTo();
    selectRef(null);
    enterWalk();
    pathLine.clear();
    // 校園的地點名稱先收起來；回到校園時標籤會自己重新出現
    labelsRoot.querySelectorAll('.lbl').forEach(n => (n.style.display = 'none'));
    room = r;
    camPull = 1;
    walk.setWorld(r, r.spawn.at, r.spawn.toward);
    document.body.classList.add('in-room');
    roomBar.hidden = false;
    if (quizId) r.quiz.open(quizId);
    notifyReady();
  } catch (e) {
    console.warn('共讀站載入失敗', e);
    hud.toast('共讀站沒有載入成功，請再試一次');
  } finally {
    entering = false;
  }
}
function leaveRoom() {
  if (!room) return;
  if (room.quiz.isOpen) room.quiz.close();
  room = null;
  setNear(null);
  document.body.classList.remove('in-room');
  roomBar.hidden = true;
  const y = data.settings.buildingBase;
  walk.setWorld({ scene, collision }, { x: roomDoor.x, y, z: roomDoor.z }, { x: roomDoor.x, z: roomDoor.z - 5 }); // 面向走廊北端，鏡頭後面才有空間
  labelsDirty = true;
}
const roomExit = document.getElementById('room-exit');
if (embedded) roomExit.textContent = '🏝️ 回到群島';
roomExit.addEventListener('click', () => (embedded ? backToIslands() : leaveRoom()));
document.getElementById('room-list').addEventListener('click', () => room?.quiz.openList());

function setNear(next) {
  if (next?.key === near?.key) return;
  near = next;
  nearBtn.hidden = !near;
  if (near) nearBtn.textContent = near.label;
}
nearBtn.addEventListener('click', () => near?.act());
window.addEventListener('keydown', e => {
  if (!near || e.target.matches?.('input, textarea, select, button')) return;
  if (e.key === 'Enter' || e.key.toLowerCase() === 'e') { e.preventDefault(); near.act(); }
});
function updateNear() {
  if (game || drill || goingTo || state.view !== 'walk') return setNear(null);
  const p = walk.position;
  if (!room) {
    const close = roomDoor && p.y < 1.5 && Math.hypot(p.x - roomDoor.x, p.z - roomDoor.z) < 1.9;
    return setNear(close ? { key: 'enter', label: '🚪 走進共讀站', act: () => enterRoom() } : null);
  }
  if (room.quiz.isOpen) return setNear(null);
  const s = room.stands.map(st => ({ st, d: Math.hypot(p.x - st.x, p.z - st.z) })).sort((a, b) => a.d - b.d)[0];
  if (s && s.d < 1.25) return setNear({ key: s.st.id, label: `📖 挑戰：${s.st.label}`, act: () => room.quiz.open(s.st.id) });
  if (Math.hypot(p.x - room.door.x, p.z - room.door.z) < 0.75) return setNear({ key: 'exit', label: '🚪 回到走廊', act: leaveRoom });
  setNear(null);
}

function pickInRoom(x, y) {
  pointer.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
  const cam = active().camera;
  camKeep.copy(cam.position);
  if (camShown.w) cam.position.set(camShown.x, camShown.y, camShown.z);
  cam.updateMatrixWorld();
  raycaster.setFromCamera(pointer, cam);
  cam.position.copy(camKeep);
  cam.updateMatrixWorld();
  const hit = raycaster.intersectObjects(room.scene.children, true).find(h => !walk.root.getObjectById(h.object.id));
  if (!hit) return;
  if (hit.object.userData.challenge) return room.quiz.open(hit.object.userData.challenge);
  if (hit.point.y < 0.2) walk.setTarget(hit.point.x, hit.point.z);
}

if (isEdit) {
  document.body.classList.add('editing');
  const { createEditor } = await import('./editor/editor.js');
  editor = createEditor({
    data,
    scene,
    renderer,
    getCamera: () => active().camera,
    getControls: () => active().controls,
    rebuild,
    getGroup: ref => campus.groups.get(`${ref.collection}:${ref.id}`),
    findItem,
    state,
    applyVisibility,
    syncButtons: () => hud.syncButtons(),
  });
}

// 分享連結：網址 #教室代碼 直接開到那個地點
function openFromHash() {
  const id = decodeURIComponent(location.hash.slice(1));
  const ref = id && findById(id);
  if (ref) selectRef(ref, { updateHash: false });
}
window.addEventListener('hashchange', openFromHash);

// 太平群島的小遊戲：?game=leaves（叔公的吹落葉）、?game=relay（總務主任的接力賽）
const GAMES = ['leaves', 'relay'];
if (!isEdit && GAMES.includes(params.get('game'))) {
  const [{ startGame }, { createCharacter }] = await Promise.all([
    import(`./games/${params.get('game')}.js`),
    import('./player/character.js'),
  ]);
  selectRef(null, { updateHash: false });
  state.safety = false; // 遊戲裡不顯示防災圖示，畫面才清楚
  applyVisibility();
  game = startGame({ scene, camera: birdCam, birdControls, walkControls, walk, collision, hud, data, enterWalk, createCharacter });
}

document.getElementById('loading').hidden = true;
if (game) { /* 小遊戲自己有開場說明 */ }
else if (!isEdit && params.get('room') === 'reading') enterRoom(params.get('quiz')); // 分享連結：直接走進共讀站（可指定月份）
else if (location.hash) openFromHash();
else if (!isEdit) hud.maybeShowHelp();

// ---------- 標籤避免重疊：優先度高的先放，蓋到別人的就先藏起來 ----------
function declutter(now) {
  if (now - lastDeclutter < 150 && !labelsDirty) return;
  lastDeclutter = now;
  labelsDirty = false;
  const els = [...labelsRoot.querySelectorAll('.lbl')];
  const items = [];
  for (const n of els) {
    if (n.style.display === 'none') continue;
    const r = n.getBoundingClientRect();
    if (r.width === 0) continue;
    const pri = n.classList.contains('selected') ? 1000 : Number(n.dataset.pri || 0);
    items.push({ n, r, pri });
  }
  items.sort((a, b) => b.pri - a.pri);
  const placed = [];
  const pad = 2;
  for (const it of items) {
    const { r } = it;
    const hit = placed.some(p => r.left < p.right + pad && r.right > p.left - pad && r.top < p.bottom + pad && r.bottom > p.top - pad);
    it.n.classList.toggle('culled', hit);
    if (!hit) placed.push(r);
  }
}

// ---------- 指北針：把真實北方投影到畫面上 ----------
const northDeg = data.meta.northAngleDeg ?? 0; // 北方相對平面圖「上方」往左轉幾度
const northDir = new THREE.Vector3(-Math.sin(THREE.MathUtils.degToRad(northDeg)), 0, -Math.cos(THREE.MathUtils.degToRad(northDeg)));
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
function updateCompass() {
  const { camera, controls } = active();
  _a.copy(controls.target).project(camera);
  _b.copy(controls.target).addScaledVector(northDir, 10).project(camera);
  const deg = THREE.MathUtils.radToDeg(Math.atan2((_b.x - _a.x) * window.innerWidth, (_b.y - _a.y) * window.innerHeight));
  hud.setCompass(deg);
}

window.addEventListener('resize', () => {
  birdCam.aspect = window.innerWidth / window.innerHeight;
  birdCam.updateProjectionMatrix();
  resizeTopCam();
  renderer.setSize(window.innerWidth, window.innerHeight);
  labelRenderer.setSize(window.innerWidth, window.innerHeight);
  labelsDirty = true;
});

const ZERO = new THREE.Vector3();
const SUN_CENTER = new THREE.Vector3(2, 0, -5);
// 比較舊的手機跑不順時，自動降低畫面解析度與影子精細度（最多降兩次），讓操作保持順暢
let slowSum = 0;
let slowN = 0;
let lowered = 0;
let shadowSkip = false;
function autoQuality(dt, now) {
  if (lowered >= 2 || now < 6000 || dt > 0.25 || document.hidden) return; // 剛載入、切走畫面時不算
  slowSum += dt;
  if (++slowN < 90) return;
  const avg = slowSum / slowN;
  slowSum = slowN = 0;
  if (avg < 0.045) return; // 每秒 22 格以上就不用動
  lowered++;
  renderer.setPixelRatio(Math.max(0.8, renderer.getPixelRatio() * 0.72));
  shadowSkip = true;
}
let frameNo = 0;
let lastFrame = performance.now();
renderer.setAnimationLoop(now => {
  const dt = (now - lastFrame) / 1000;
  lastFrame = now;
  const { camera, controls } = active();
  stepFly(now);
  if (!game?.paused) walk.update(dt); // 小遊戲暫停時人物也停住
  game?.update(dt, now);
  if (!game?.ownsCamera) controls.update();
  if (ring.visible) ring.material.opacity = 0.55 + 0.35 * Math.sin(now / 250);
  updateCompass();
  scene.fog.far = state.view === 'top' ? 5000 : FOG_FAR; // 俯視鏡頭很高，不要蒙上一層霧
  const walking = state.view === 'walk' && !game?.ownsCamera;
  if (room) room.update(dt);
  else if (walking) aimSun(walk.position, 34);
  else if (game) aimSun(ZERO, 46);
  else aimSun(SUN_CENTER, 105);
  if (walking) pullCamera(dt, room ? room.collision : collision);
  else camShown.w = 0;
  updateNear();
  autoQuality(dt, now);
  renderer.shadowMap.autoUpdate = !shadowSkip || frameNo++ % 3 === 0;
  const world = room ? room.scene : scene;
  renderer.render(world, camera);
  if (!room) labelRenderer.render(scene, camera);
  if (walking) birdCam.position.copy(camKeep);
  declutter(now);
});
