// 程式畫的貼圖（canvas）：外牆、走廊牆、磨石子地磚、山牆、班牌、地面標線…
// 尺寸都以公尺計算；同樣內容只畫一次（快取）。依照第三輪實景照片調整配色。
import * as THREE from 'three';
import { image } from './assets.js';

const cache = new Map();

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return { c, ctx: c.getContext('2d') };
}

function toTexture(c, repeat = true) {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function cached(key, make) {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
}

// 固定亂數，每次畫出來都一樣
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// 洗石子（灰色帶細點）：外牆、柱子、矮牆、牆腳共用
function speckle(ctx, x, y, w, h, base, seed = 1, density = 0.9) {
  ctx.fillStyle = base;
  ctx.fillRect(x, y, w, h);
  const r = rng(seed);
  const n = Math.round(w * h * density * 0.06);
  for (let i = 0; i < n; i++) {
    const v = r();
    ctx.fillStyle = v < 0.45 ? 'rgba(70,72,74,0.3)' : v < 0.8 ? 'rgba(235,235,230,0.4)' : 'rgba(150,140,128,0.3)';
    ctx.fillRect(x + r() * w, y + r() * h, 1 + r() * 1.5, 1 + r() * 1.5);
  }
}

export const GRANITE = '#a9a9a4';
const CREAM = '#efe9dc';
const FRAME = '#4a3427'; // 深咖啡色鋁窗框
const GLASS = '#5f7486';

// 把照片材質畫進 canvas：px＝每公尺像素、meters＝一張圖涵蓋幾公尺
function fillPhoto(ctx, name, x, y, w, h, px, meters, fallback) {
  const img = image(name);
  if (!img) {
    ctx.fillStyle = fallback;
    ctx.fillRect(x, y, w, h);
    return;
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  const t = meters * px;
  for (let i = x; i < x + w; i += t) for (let j = y; j < y + h; j += t) ctx.drawImage(img, i, j, t + 1, t + 1);
  ctx.restore();
}

// 一扇鋁窗：用實景風格的窗戶照片，照片沒載到就畫簡單的框和玻璃
function drawWindow(ctx, x, y, w, h) {
  const img = image('winext');
  if (img) return ctx.drawImage(img, x, y, w, h);
  ctx.fillStyle = FRAME;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = GLASS;
  for (let i = 0; i < 4; i++) ctx.fillRect(x + 4 + (i * w) / 4, y + 4, w / 4 - 8, h - 8);
}

// 建物外牆貼圖：一格 4 m 寬 × 樓高
//   ext：洗石子外牆＋一扇窗；corr：走廊側（上半米白、下 1 m 洗石子）；end：山牆面（洗石子、沒有窗）
export const BAY_W = 4;
export function facadeTexture(kind, fh) {
  return cached(`facade:${kind}:${fh}`, () => {
    const px = 112;
    const { c, ctx } = makeCanvas(BAY_W * px, fh * px);
    const y = m => c.height - m * px; // 由下往上量
    fillPhoto(ctx, 'granite', 0, 0, c.width, c.height, px, 2, GRANITE);
    if (kind === 'corr') {
      ctx.fillStyle = CREAM;
      ctx.fillRect(0, 0, c.width, y(1.0));
    }
    if (kind === 'ext') {
      const [wx, wy, ww, wh] = [0.45 * px, y(2.95), 3.1 * px, 1.95 * px];
      drawWindow(ctx, wx, wy, ww, wh);
      ctx.fillStyle = 'rgba(0,0,0,0.28)'; // 窗楣的陰影
      ctx.fillRect(wx, wy, ww, 0.09 * px);
      ctx.fillStyle = '#c9c9c3';
      ctx.fillRect(wx - 0.08 * px, y(1.0), ww + 0.16 * px, 0.08 * px);
      // 每層樓板的水平線條與兩側柱線
      ctx.fillStyle = 'rgba(40,40,40,0.16)';
      ctx.fillRect(0, 0, c.width, 0.05 * px);
      ctx.fillRect(0, 0, 0.03 * px, c.height);
      ctx.fillRect(c.width - 0.03 * px, 0, 0.03 * px, c.height);
    }
    return toTexture(c);
  });
}

// 山牆三角形：白色浪板＋兩扇拱形窗。UV＝山牆形狀的公尺座標（x：-S/2～S/2，y：0～rise）
export function gableTexture(S, rise) {
  const key = `gable:${S.toFixed(2)}:${rise.toFixed(2)}`;
  return cached(key, () => {
    const px = 72;
    const { c, ctx } = makeCanvas(S * px, rise * px);
    ctx.fillStyle = '#eef0ec';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = 'rgba(160,166,162,0.55)';
    for (let x = 0; x < c.width; x += 0.25 * px) ctx.fillRect(x, 0, 2, c.height);
    // 兩扇拱形窗，各離中線 1.2 m
    const ww = 0.9 * px;
    const wh = Math.min(1.4, rise * 0.45) * px;
    const bottom = c.height - 0.45 * px;
    for (const off of [-1.2, 1.2]) {
      const cx = c.width / 2 + off * px;
      const draw = (inset, color) => {
        const r = ww / 2 - inset;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(cx - r, bottom - inset);
        ctx.lineTo(cx - r, bottom - wh + ww / 2);
        ctx.arc(cx, bottom - wh + ww / 2, r, Math.PI, 0);
        ctx.lineTo(cx + r, bottom - inset);
        ctx.closePath();
        ctx.fill();
      };
      draw(0, '#ffffff');
      draw(4, GLASS);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx - 1.5, bottom - wh, 3, wh);
      ctx.fillRect(cx - ww / 2, bottom - wh * 0.45, ww, 3);
    }
    const tex = toTexture(c);
    tex.repeat.set(1 / S, 1 / rise);
    tex.offset.set(0.5, 0);
    return tex;
  });
}

// 太陽能板：1 m × 1.65 m 一片
export function solarTexture() {
  return cached('solar', () => {
    const { c, ctx } = makeCanvas(64, 106);
    ctx.fillStyle = '#1d3557';
    ctx.fillRect(0, 0, 64, 106);
    ctx.strokeStyle = 'rgba(200,215,230,0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, 62, 104);
    ctx.strokeStyle = 'rgba(200,215,230,0.18)';
    ctx.lineWidth = 1;
    for (let x = 16; x < 64; x += 16) (ctx.beginPath(), ctx.moveTo(x, 0), ctx.lineTo(x, 106), ctx.stroke());
    for (let y = 13; y < 106; y += 13) (ctx.beginPath(), ctx.moveTo(0, y), ctx.lineTo(64, y), ctx.stroke());
    return toTexture(c);
  });
}

// ---------- 班牌 ----------
// 行政／專科教室：膠囊形木框，左側白底校徽、右側青綠底中英文（照片）
// 班級（style: class）：深色木板，綠字白邊，右上角圓弧，右側紅色火焰標誌
// wc：左側改成男女圖示
export const SIGN_W = 0.66;
export const SIGN_H = 0.24;
export function signTexture(sign) {
  const key = `sign:${sign.zh}:${sign.en || ''}:${sign.style || ''}`;
  return cached(key, () => {
    const W = 396;
    const H = 144;
    const { c, ctx } = makeCanvas(W, H);
    const font = (size, weight = 700) => `${weight} ${size}px "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif`;
    const fitText = (text, maxW, size, weight) => {
      let s = size;
      ctx.font = font(s, weight);
      while (s > 10 && ctx.measureText(text).width > maxW) ctx.font = font(--s, weight);
    };
    if (sign.style === 'class') {
      const r = 44;
      ctx.fillStyle = '#4b2f22';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(W - r, 0);
      ctx.arc(W - r, r, r, -Math.PI / 2, 0);
      ctx.lineTo(W, H);
      ctx.lineTo(0, H);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(30,18,12,0.35)'; // 木紋
      ctx.lineWidth = 2;
      for (let y = 10; y < H; y += 13) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(W * 0.3, y + 4, W * 0.6, y - 4, W, y + 2);
        ctx.stroke();
      }
      // 右側紅色火焰標誌
      ctx.fillStyle = '#d23b33';
      ctx.beginPath();
      ctx.ellipse(W - 52, 66, 16, 26, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4b2f22';
      ctx.beginPath();
      ctx.ellipse(W - 46, 72, 8, 16, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineJoin = 'round';
      const outlined = (text, x, y, size, maxW) => {
        fitText(text, maxW, size);
        ctx.lineWidth = Math.max(4, size / 7);
        ctx.strokeStyle = '#f8fafc';
        ctx.strokeText(text, x, y);
        ctx.fillStyle = '#2f9e57';
        ctx.fillText(text, x, y);
      };
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      outlined(sign.zh, 28, 70, 50, W - 120);
      if (sign.en) outlined(sign.en, 22, 118, 24, W - 110);
      return toTexture(c, false);
    }
    // 膠囊形：咖啡色木框，裡面左側白底（斜切）、右側青綠底
    const pillPath = inset => {
      const r = H / 2 - inset;
      ctx.beginPath();
      ctx.moveTo(H / 2, inset);
      ctx.lineTo(W - H / 2, inset);
      ctx.arc(W - H / 2, H / 2, r, -Math.PI / 2, Math.PI / 2);
      ctx.lineTo(H / 2, H - inset);
      ctx.arc(H / 2, H / 2, r, Math.PI / 2, Math.PI * 1.5);
      ctx.closePath();
    };
    ctx.fillStyle = '#5a3a2a';
    pillPath(0);
    ctx.fill();
    ctx.fillStyle = '#2f8f91';
    pillPath(9);
    ctx.fill();
    ctx.save();
    pillPath(9);
    ctx.clip();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(118, 0);
    ctx.lineTo(96, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    if (sign.style === 'wc') {
      ctx.fillStyle = '#1e3a8a';
      ctx.beginPath();
      ctx.arc(46, 46, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(38, 58, 16, 40);
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.arc(76, 46, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(76, 56);
      ctx.lineTo(90, 98);
      ctx.lineTo(62, 98);
      ctx.closePath();
      ctx.fill();
    } else if (image('logo')) {
      ctx.drawImage(image('logo'), 18, 30, 84, 84);
    }
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const cx = (110 + W - 20) / 2;
    fitText(sign.zh, W - 150, 44);
    ctx.fillText(sign.zh, cx, sign.en ? 70 : 88);
    if (sign.en) {
      ctx.fillRect(cx - 100, 84, 200, 2);
      fitText(sign.en, W - 160, 20, 600);
      ctx.fillText(sign.en, cx, 112);
    }
    return toTexture(c, false);
  });
}

// ---------- 國旗 ----------
export function flagTexture() {
  return cached('flag', () => {
    const { c, ctx } = makeCanvas(240, 160);
    ctx.fillStyle = '#d7262e';
    ctx.fillRect(0, 0, 240, 160);
    ctx.fillStyle = '#1c3f94';
    ctx.fillRect(0, 0, 120, 80);
    // 白日：十二道光芒
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    for (let i = 0; i < 24; i++) {
      const a = (i * Math.PI) / 12 - Math.PI / 2;
      const r = i % 2 === 0 ? 30 : 17;
      ctx.lineTo(60 + Math.cos(a) * r, 40 + Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1c3f94';
    ctx.beginPath();
    ctx.arc(60, 40, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(60, 40, 13.5, 0, Math.PI * 2);
    ctx.fill();
    return toTexture(c, false);
  });
}

// ---------- 地面：遊戲區、停車格、稻田 ----------
// 回傳「每公尺 ppm 像素」的 canvas 與畫筆（已縮放成公尺、原點在左上角）
function groundCanvas(w, d, ppm = 40) {
  const { c, ctx } = makeCanvas(w * ppm, d * ppm);
  ctx.scale(ppm, ppm);
  return { c, ctx };
}

function gear(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  const teeth = 10;
  for (let i = 0; i < teeth * 2; i++) {
    const a = (i * Math.PI) / teeth;
    const rr = i % 2 === 0 ? r : r * 0.82;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#6fa860';
  ctx.beginPath();
  ctx.arc(x, y, r * 0.5, 0, Math.PI * 2);
  ctx.fill();
}

// 人工草皮遊戲區：齒輪、四瓣花、南北向的跳格子。位置照正上方空拍量，單位公尺，從西北角算起
export function playgroundTexture(w, d) {
  return cached(`playground:${w}:${d}`, () => {
    const { c, ctx } = groundCanvas(w, d);
    ctx.fillStyle = '#6fa860';
    ctx.fillRect(0, 0, w, d);
    // 鞦韆東側的兩個齒輪
    gear(ctx, 3.3, 5.6, 0.75, '#f3e9b8');
    gear(ctx, 2.7, 7.2, 0.75, '#f3e9b8');
    // 四瓣花
    const cream = '#f3ecc4';
    for (const [x, y, color, turn] of [
      [7.8, 4.2, cream, 0.2], [13.6, 4.4, '#8b3fb0', 0], [8.7, 9.3, '#cf3f46', 0.1],
      [13.2, 10.7, cream, 0.3], [4.7, 12, '#2f8fdc', 0], [1, 11.2, cream, 0.2],
    ]) {
      ctx.fillStyle = color;
      for (let i = 0; i < 4; i++) {
        const a = turn + Math.PI / 4 + (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(a) * 0.42, y + Math.sin(a) * 0.42, 0.46, 0.27, a, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // 跳格子：從南邊的 1 往北跳到 10
    const hx = 19.1, cell = 0.58, south = 11;
    const white = '#f8fafc', purple = '#8b3fb0', red = '#d9363e';
    const rows = [[['1', red]], [['2', purple]], [['3', white]], [['4', white], ['5', purple], ['6', white]], [['7', white]], [['8', purple]], [['9', white]], [['10', red]]];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    rows.forEach((row, i) => {
      const y = south - (i + 0.5) * cell;
      row.forEach(([n, color], j) => {
        const x = hx + (j - (row.length - 1) / 2) * cell;
        ctx.fillStyle = color;
        ctx.beginPath();
        if (n === '1') ctx.arc(x, y - cell / 2, cell * 0.75, 0, Math.PI);
        else if (n === '10') { ctx.moveTo(x - cell * 0.75, y + cell / 2); ctx.lineTo(x + cell * 0.75, y + cell / 2); ctx.lineTo(x, y - cell * 0.5); }
        else ctx.rect(x - cell / 2, y - cell / 2, cell, cell);
        ctx.fill();
        ctx.save();
        ctx.translate(x, y + (n === '10' ? 0.12 : n === '1' ? -0.08 : 0));
        ctx.scale(0.01, 0.01);
        ctx.font = '700 38px sans-serif';
        ctx.fillStyle = color === white ? purple : white;
        ctx.fillText(n, 0, 0);
        ctx.restore();
      });
    });
    return toTexture(c, false);
  });
}

// 水泥地＋無障礙車位（車位長邊平行建物牆，斜線區在牆邊）
export function accessibleTexture(w, d) {
  return cached(`accessible:${w}:${d}`, () => {
    const { c, ctx } = groundCanvas(w, d);
    ctx.fillStyle = '#cfcac0';
    ctx.fillRect(0, 0, w, d);
    const blue = '#2f6fd1';
    const x1 = w - 0.6; // 欄杆內側
    const aisle = 1.5;
    const sw = 3.5;
    const z0 = 0.8;
    const z1 = z0 + 6;
    ctx.strokeStyle = blue;
    ctx.lineWidth = 0.12;
    ctx.strokeRect(x1 - aisle - sw, z0, sw, z1 - z0);
    ctx.strokeRect(x1 - aisle, z0, aisle, z1 - z0);
    ctx.beginPath();
    for (let z = z0 + 0.6; z < z1; z += 0.9) {
      ctx.moveTo(x1 - aisle, z);
      ctx.lineTo(x1, z - 0.6);
    }
    ctx.stroke();
    // 輪椅圖示
    const cx = x1 - aisle - sw / 2;
    const cy = z1 - 1.6;
    ctx.fillStyle = blue;
    ctx.fillRect(cx - 0.8, cy - 0.6, 1.6, 1.2);
    ctx.strokeStyle = '#ffffff';
    ctx.fillStyle = '#ffffff';
    ctx.lineWidth = 0.09;
    ctx.beginPath();
    ctx.arc(cx - 0.05, cy + 0.15, 0.32, 0.2, Math.PI * 1.6);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx - 0.1, cy - 0.38, 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx - 0.12, cy - 0.25);
    ctx.lineTo(cx - 0.05, cy + 0.08);
    ctx.lineTo(cx + 0.3, cy + 0.08);
    ctx.lineTo(cx + 0.42, cy + 0.42);
    ctx.stroke();
    return toTexture(c, false);
  });
}

// 柏油地＋白色停車格（三格，車頭朝 -z）
export function parkingTexture(w, d) {
  return cached(`parking:${w}:${d}`, () => {
    const { c, ctx } = groundCanvas(w, d);
    ctx.fillStyle = '#7a7d80';
    ctx.fillRect(0, 0, w, d);
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 0.1;
    const n = 3;
    const sw = Math.min(2.5, (w - 0.6) / n);
    const x0 = (w - n * sw) / 2;
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      ctx.moveTo(x0 + i * sw, 0.5);
      ctx.lineTo(x0 + i * sw, Math.min(d - 0.5, 5.5));
    }
    ctx.moveTo(x0, 0.5);
    ctx.lineTo(x0 + n * sw, 0.5);
    ctx.stroke();
    return toTexture(c, false);
  });
}

// ---------- 其他小貼圖 ----------
// 浪板（鐵皮屋）：每 0.2 m 一道肋
export function ribTexture(base, rib) {
  return cached(`rib:${base}:${rib}`, () => {
    const { c, ctx } = makeCanvas(64, 64);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = rib;
    for (let x = 0; x < 64; x += 12.8) ctx.fillRect(x, 0, 3, 64);
    return toTexture(c);
  });
}

// 校慶碑：黑底金框、幾行金色字（看不清楚的小字，只表示有文字）
export function plaqueTexture() {
  return cached('plaque', () => {
    const { c, ctx } = makeCanvas(260, 160);
    ctx.fillStyle = '#111111';
    ctx.fillRect(0, 0, 260, 160);
    ctx.strokeStyle = '#c9a54a';
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, 248, 148);
    ctx.fillStyle = 'rgba(214,180,90,0.8)';
    for (let x = 24; x < 240; x += 9) for (let y = 22; y < 140; y += 6) if ((x + y) % 7) ctx.fillRect(x, y, 4, 4);
    return toTexture(c, false);
  });
}

// 東平里衛生室正面：紅磚牆、灰色牆腳、綠框窗、鐵捲門與綠色門
export function clinicFrontTexture(w, h) {
  return cached(`clinic:${w}:${h}`, () => {
    const px = 48;
    const { c, ctx } = makeCanvas(w * px, h * px);
    const y = m => c.height - m * px;
    ctx.fillStyle = '#a8503c';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = 'rgba(220,200,185,0.45)';
    ctx.lineWidth = 1;
    for (let yy = 0; yy < c.height; yy += 4) (ctx.beginPath(), ctx.moveTo(0, yy), ctx.lineTo(c.width, yy), ctx.stroke());
    speckle(ctx, 0, y(0.9), c.width, 0.9 * px, '#a7a59f', 51);
    const mid = c.width / 2;
    // 門：上方鐵捲門盒、下方米色門＋綠色紗門
    ctx.fillStyle = '#d9d2bd';
    ctx.fillRect(mid - 1.1 * px, y(2.7), 2.2 * px, 0.5 * px);
    ctx.fillStyle = '#e2ddcf';
    ctx.fillRect(mid - 1.1 * px, y(2.2), 1.0 * px, 2.2 * px);
    ctx.fillStyle = '#2b2f33';
    ctx.fillRect(mid - 0.05 * px, y(2.2), 1.1 * px, 2.2 * px);
    ctx.fillStyle = '#2f8f7a';
    ctx.fillRect(mid + 0.45 * px, y(2.2), 0.6 * px, 2.2 * px);
    // 兩側綠框窗（有鐵窗）
    for (const wx of [0.5, w - 0.5 - 1.6]) {
      ctx.fillStyle = '#2f7f6a';
      ctx.fillRect(wx * px, y(2.4), 1.6 * px, 1.3 * px);
      ctx.fillStyle = '#4e6170';
      ctx.fillRect((wx + 0.08) * px, y(2.32), 1.44 * px, 1.14 * px);
      ctx.fillStyle = '#2f7f6a';
      for (let i = 1; i < 5; i++) ctx.fillRect((wx + (1.6 * i) / 5) * px - 1, y(2.4), 3, 1.3 * px);
    }
    return toTexture(c, false);
  });
}

// 足球門網子：白色細格、其他透明
export function netTexture() {
  return cached('net', () => {
    const { c, ctx } = makeCanvas(64, 64);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    for (let p = 0; p <= 64; p += 16) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, 64);
      ctx.moveTo(0, p);
      ctx.lineTo(64, p);
      ctx.stroke();
    }
    return toTexture(c);
  });
}

// 雞舍旁的白石子地
export function pebbleTexture() {
  return cached('pebble', () => {
    const { c, ctx } = makeCanvas(512, 512);
    ctx.fillStyle = '#8d9090';
    ctx.fillRect(0, 0, 512, 512);
    let s = 7;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const tones = ['#f3f2ee', '#dfe0de', '#c3c7c9', '#aab0b4', '#e9e4da', '#98a0a6'];
    for (let i = 0; i < 2600; i++) {
      const x = rnd() * 512, y = rnd() * 512, a = 5 + rnd() * 8, b = a * (0.6 + rnd() * 0.3), t = rnd() * 3.14;
      for (const ox of [0, -512, 512]) for (const oy of [0, -512, 512]) { // 超出邊界的補到另一側，接縫才接得起來
        if (x + ox < -14 || x + ox > 526 || y + oy < -14 || y + oy > 526) continue;
        ctx.fillStyle = 'rgba(60,64,66,0.45)';
        ctx.beginPath();
        ctx.ellipse(x + ox + 1.5, y + oy + 2, a, b, t, 0, 6.29);
        ctx.fill();
        ctx.fillStyle = tones[i % tones.length];
        ctx.beginPath();
        ctx.ellipse(x + ox, y + oy, a, b, t, 0, 6.29);
        ctx.fill();
      }
    }
    return toTexture(c);
  });
}

// 雞舍的鐵絲網
export function meshTexture() {
  return cached('wiremesh', () => {
    const { c, ctx } = makeCanvas(32, 32);
    ctx.strokeStyle = 'rgba(200,205,210,0.95)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 16);
    ctx.lineTo(16, 0);
    ctx.lineTo(32, 16);
    ctx.lineTo(16, 32);
    ctx.closePath();
    ctx.stroke();
    return toTexture(c);
  });
}

// 小木牌（樹屋「太平樹屋」、消防機房門牌）
export function plateTexture(text, bg, fg) {
  return cached(`plate:${text}:${bg}:${fg}`, () => {
    const { c, ctx } = makeCanvas(256, 80);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 80);
    ctx.fillStyle = fg;
    ctx.font = '700 44px "Kaiti TC", "BiauKai", "PingFang TC", "Noto Serif TC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 42);
    return toTexture(c, false);
  });
}

// 東平里民活動中心外牆（街景）：灰白色小方塊磁磚，每格 4 m 寬 × 一層樓高一扇深咖啡色窗
export function centerFacadeTexture(floorH) {
  return cached(`center:${floorH}`, () => {
    const px = 100;
    const { c, ctx } = makeCanvas(BAY_W * px, floorH * px);
    const y = m => c.height - m * px;
    ctx.fillStyle = '#d9dcdc';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = 'rgba(150,156,158,0.55)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= c.width; x += 0.12 * px) (ctx.beginPath(), ctx.moveTo(x, 0), ctx.lineTo(x, c.height), ctx.stroke());
    for (let yy = 0; yy <= c.height; yy += 0.12 * px) (ctx.beginPath(), ctx.moveTo(0, yy), ctx.lineTo(c.width, yy), ctx.stroke());
    // 樓板線（灰色水泥帶）
    ctx.fillStyle = '#a9adad';
    ctx.fillRect(0, 0, c.width, 0.25 * px);
    drawWindow(ctx, 0.7 * px, y(2.7), 2.6 * px, 1.8 * px);
    return toTexture(c);
  });
}

// 直式紅底金字木牌（活動中心門口）
export function verticalPlateTexture(text) {
  return cached(`vplate:${text}`, () => {
    const n = [...text].length;
    const { c, ctx } = makeCanvas(64, 40 + n * 52);
    ctx.fillStyle = '#7f1d1d';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = '#c9a54a';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, c.width - 8, c.height - 8);
    ctx.fillStyle = '#e8c766';
    ctx.font = '700 40px "Kaiti TC", "BiauKai", "PingFang TC", "Noto Serif TC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    [...text].forEach((ch, i) => ctx.fillText(ch, 32, 46 + i * 52));
    return toTexture(c, false);
  });
}

// 共讀站門口的橫幅（照片：藍天、稻草人、桐花，中間寫「幸福閱讀站」）
export function readingSignTexture() {
  return cached('readsign', () => {
    const { c, ctx } = makeCanvas(1024, 256);
    const img = image('readsign');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 1024, 256);
    if (img) ctx.drawImage(img, 0, 0, 1024, 256);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#7a3b1e';
    ctx.font = '600 30px "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif';
    ctx.fillText('新竹縣太平國民小學', 560, 74);
    ctx.fillStyle = '#1f2937';
    ctx.font = '800 92px "HanziPen TC", "Hannotate TC", "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif';
    ctx.fillText('幸福閱讀站', 560, 140);
    return toTexture(c, false);
  });
}
