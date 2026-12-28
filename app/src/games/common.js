// 3D 校園小遊戲的共用介面：開場說明、上方計時列、結算畫面、回到群島、寫入群島彩蛋。
// 群島網站和 3D 地圖在同一個網域（hs14294hs13961.github.io），localStorage 共用，
// 過關時直接把 `egg:<id>` 寫進群島的訪客進度，回到群島分頁就會跳出彩蛋卡。

const SAVE_KEY = 'tpes-islands-save-v1';
const SLOT_COUNT = 3;

/** 寫入群島彩蛋，回傳是不是第一次拿到。 */
export function awardEgg(id) {
  try {
    let s = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (!s || !Array.isArray(s.slots) || s.slots.length !== SLOT_COUNT || !s.slots[s.slot]) {
      s = { slot: 0, quiet: false, slots: Array.from({ length: SLOT_COUNT }, () => ({})) };
    }
    const slot = s.slots[s.slot];
    if (`egg:${id}` in slot) return false;
    slot[`egg:${id}`] = Date.now();
    localStorage.setItem(SAVE_KEY, JSON.stringify(s));
    return true;
  } catch {
    return false; // 無痕模式存不了：照樣能玩，只是不記彩蛋
  }
}

/** 記下最佳成績（數字越小越好），回傳 { best, isNew }。 */
export function bestTime(id, seconds) {
  const key = `tpes3d-best-${id}`;
  let best = null;
  try {
    best = Number(localStorage.getItem(key)) || null;
    if (seconds != null && (!best || seconds < best)) {
      localStorage.setItem(key, String(seconds));
      return { best: seconds, isNew: true };
    }
  } catch { /* 無痕模式存不了就算了 */ }
  return { best, isNew: false };
}

/** 群島網站的網址（本機開發、預覽版、正式版各自對應）。 */
export function islandsUrl() {
  if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') return 'http://localhost:5180/';
  return new URL(location.pathname.includes('/preview/') ? '../../tpes-islands/preview/' : '../tpes-islands/', location.href).href;
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function button(label, cls, onClick) {
  const b = el('button', `btn ${cls || ''}`, label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

// 從群島頁面上的全螢幕框打開的（群島 ui/gameOverlay.js）：離開時通知群島把框收起來
const params = new URLSearchParams(location.search);
const embedded = window.parent !== window && params.get('embed') === '1';

function backToIslands() {
  if (embedded) {
    window.parent.postMessage({ type: 'tpes-game', action: 'close' }, new URL(islandsUrl()).origin);
    return;
  }
  location.href = islandsUrl();
}

/** 離開遊戲：在群島裡就收起來，不然回到一般的 3D 校園地圖。 */
function leave() {
  if (embedded) backToIslands();
  else location.href = location.pathname;
}

export function createGameUi({ icon, title }) {
  document.body.classList.add('gaming');
  // 告訴群島「遊戲畫面出來了」；群島等不到這句話，才會自己補一顆「回到群島」
  if (embedded) window.parent.postMessage({ type: 'tpes-game', action: 'ready' }, new URL(islandsUrl()).origin);
  const fromIslands = params.get('from') === 'islands';

  const bar = el('div', 'game-bar');
  const name = el('div', 'game-name', `${icon} ${title}`);
  const stats = el('div', 'game-stats');
  const pauseBtn = button('⏸', 'game-exit game-pause', () => pause());
  pauseBtn.setAttribute('aria-label', '暫停');
  pauseBtn.title = '暫停（Esc）';
  const exit = button('✕', 'game-exit', leave);
  exit.setAttribute('aria-label', embedded ? '離開小遊戲、回到群島' : '離開小遊戲');
  bar.append(name, stats, pauseBtn, exit);

  const panel = el('div', 'game-panel');
  panel.hidden = true;
  const big = el('div', 'game-big');
  big.hidden = true;
  big.setAttribute('aria-live', 'assertive');
  document.body.append(bar, panel, big);

  const statEls = {};
  function setStat(key, label, value) {
    if (!statEls[key]) {
      const s = el('div', 'game-stat');
      s.append(el('span', 'game-stat-label', label), el('b', 'game-stat-value'));
      stats.append(s);
      statEls[key] = s;
    }
    statEls[key].querySelector('b').textContent = value;
  }

  function show(children) {
    const box = el('div', 'game-card');
    box.append(...children);
    panel.replaceChildren(box);
    panel.hidden = false;
    box.querySelector('.btn.primary')?.focus();
  }

  // 暫停：玩到一半按 ⏸ 或 Esc（切到別的分頁也會自動暫停），可以繼續、重新開始或離開。
  // 開場說明、結算畫面開著時不算在玩，不用暫停。
  let paused = false;
  let restart = null;
  function pause() {
    if (paused || !panel.hidden) return;
    paused = true;
    show([
      el('div', 'game-kicker', '⏸ 暫停'),
      el('h2', 'game-title', '休息一下'),
      el('p', 'game-lead', '時間先停住了，準備好再繼續。'),
      el('div', 'game-btns', ''),
    ]);
    panel.querySelector('.game-btns').append(
      button('繼續', 'primary', resume),
      button('重新開始', '', () => { resume(); restart?.(); }),
      button(fromIslands ? '回到群島' : '離開遊戲', '', leave),
    );
  }
  function resume() {
    paused = false;
    panel.hidden = true;
  }
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' && e.key.toLowerCase() !== 'p') return;
    if (paused) resume();
    else pause();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

  /** 開場說明：按「開始」才會 resolve。 */
  function intro({ lead, rules, startLabel = '開始！' }) {
    return new Promise((done) => {
      const list = el('ul', 'game-rules');
      rules.forEach((r) => list.append(el('li', '', r)));
      show([
        el('div', 'game-kicker', `${icon} 太平小遊戲`),
        el('h2', 'game-title', title),
        el('p', 'game-lead', lead),
        list,
        el('div', 'game-btns', ''),
      ]);
      panel.querySelector('.game-btns').append(
        button(startLabel, 'primary', () => { panel.hidden = true; done(); }),
        button('離開', '', leave),
      );
    });
  }

  /** 結算畫面。win：過關；egg：這次是不是第一次拿到彩蛋。 */
  function result({ win, heading, lines, egg, onRetry }) {
    const kids = [
      el('div', 'game-kicker', win ? '🎉 過關！' : '⏰ 再試一次'),
      el('h2', 'game-title', heading),
      ...lines.map((l) => el('p', 'game-lead', l)),
    ];
    if (win) {
      kids.push(el('p', 'game-egg', egg
        ? (fromIslands ? '🥚 你拿到一顆太平小彩蛋！按「回到群島」就能打開它。' : '🥚 你拿到一顆太平小彩蛋！到「太平群島」網站就能打開它。')
        : '🥚 這顆彩蛋你已經收過囉，再挑戰看看能不能更快！'));
    }
    const btns = el('div', 'game-btns');
    btns.append(button('再玩一次', win ? '' : 'primary', () => { panel.hidden = true; onRetry(); }));
    btns.append(button(fromIslands ? '回到群島' : '去太平群島', win ? 'primary' : '', backToIslands));
    if (!embedded) btns.append(button('逛校園', '', leave)); // 在群島裡玩的就不換到整個校園
    kids.push(btns);
    show(kids);
  }

  /** 畫面中間的大字（倒數、「完美接棒！」）。 */
  let bigTimer = 0;
  function flash(text, ms = 900, tone = '') {
    big.textContent = text;
    big.className = `game-big ${tone}`;
    big.hidden = false;
    clearTimeout(bigTimer);
    bigTimer = setTimeout(() => (big.hidden = true), ms);
  }

  return {
    setStat, intro, result, flash, el, button, root: document.body,
    get paused() { return paused; },
    /** 暫停選單的「重新開始」要做什麼（各遊戲的 begin）。 */
    setRestart(fn) { restart = fn; },
  };
}
