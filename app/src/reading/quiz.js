// 閱讀挑戰賽的答題畫面：選回合 → 作答（計時、朗讀、解析）→ 成績、錯題回顧、閱冠王徽章。
import { bestScore, saveScore, passed, hasBadge, PASS } from './challenges.js';

const MARKS = ['①', '②', '③', '④', '⑤'];
const DEFAULT_TIME = 30;
const TIMER_KEY = 'tpes3d-reading-timer';

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function button(label, cls, onClick) {
  const b = el('button', cls, label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}
const shuffle = (a) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
// 選項互相提到（以上皆是、①和②）就不能洗牌
const fixedOrder = (q) => q.options.some((o) => /以上|皆是|皆非|都對|都不|[①②③④]/.test(o) && o.length < 12);

export function createQuiz({ challenges, onClose, onScore }) {
  const root = el('div', 'quiz');
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', '閱讀挑戰賽');
  const box = el('div', 'quiz-box');
  root.append(box);
  document.body.append(root);

  let timerOn = true;
  try { timerOn = localStorage.getItem(TIMER_KEY) !== 'off'; } catch { /* 預設有計時 */ }
  let tick = 0;
  let run = null; // 進行中的回合
  let returnFocus = null;

  const canSpeak = 'speechSynthesis' in window;
  function speak(text) {
    if (!canSpeak) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'zh-TW';
    u.rate = 0.9;
    const v = speechSynthesis.getVoices().find((x) => /zh[-_]TW/i.test(x.lang));
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  }
  const hush = () => canSpeak && speechSynthesis.cancel();

  function show(...kids) {
    clearInterval(tick);
    box.replaceChildren(...kids);
    box.scrollTop = 0;
    if (root.hidden) returnFocus = document.activeElement;
    root.hidden = false;
    document.body.classList.add('quizzing');
  }
  function close() {
    clearInterval(tick);
    hush();
    run = null;
    root.hidden = true;
    document.body.classList.remove('quizzing');
    returnFocus?.focus?.();
    onClose?.();
  }
  const closeBtn = () => {
    const b = button('✕', 'quiz-close', () => (run && !run.over ? confirmLeave() : close()));
    b.setAttribute('aria-label', '關閉');
    return b;
  };

  function head(c) {
    const h = el('div', 'quiz-cover');
    h.style.backgroundImage = `url("./public/tex/${encodeURIComponent(c.cover)}")`;
    const t = el('div', 'quiz-cover-text');
    t.append(el('span', 'quiz-month', c.month), el('h2', '', c.title), el('p', '', c.subtitle || ''));
    h.append(t);
    return h;
  }

  /** 所有月份的總表 */
  function openList() {
    run = null;
    const grid = el('div', 'quiz-grid');
    for (const c of [...challenges].reverse()) { // 最新的在最前面
      const b = button('', 'quiz-item', () => open(c.id));
      const img = el('img');
      img.src = `./public/tex/${c.cover}`;
      img.alt = '';
      const cap = el('span', 'quiz-item-text');
      cap.append(el('b', '', `${c.month} ${c.title}`), el('small', '', `${c.rounds.length} 回合・共 ${c.rounds.reduce((n, r) => n + r.questions.length, 0)} 題`));
      b.append(img, cap);
      if (hasBadge(c)) b.append(badge('quiz-item-badge'));
      grid.append(b);
    }
    const got = challenges.filter(hasBadge).length;
    show(closeBtn(), el('h2', 'quiz-title', '📚 閱讀挑戰賽'),
      el('p', 'quiz-lead', got ? `你已經收集 ${got}／${challenges.length} 枚閱冠王徽章！` : `選一個主題開始挑戰，答對八成就能拿到閱冠王徽章。`), grid);
    box.querySelector('.quiz-item')?.focus();
  }
  function badge(cls) {
    const i = el('img', cls);
    i.src = './public/textures/badge-reader.webp';
    i.alt = '閱冠王徽章';
    return i;
  }

  /** 某個月的介紹與回合 */
  function open(cid) {
    const c = challenges.find((x) => x.id === cid);
    if (!c) return openList();
    run = null;
    const list = el('div', 'quiz-rounds');
    for (const r of c.rounds) {
      const s = bestScore(c.id, r.id);
      const b = button('', 'quiz-round', () => start(c, r, r.questions));
      const t = el('span');
      t.append(el('b', '', r.name), el('small', '', `${r.questions.length} 題${s ? `・最佳成績答對 ${s.right} 題` : ''}`));
      b.append(t, el('span', 'quiz-round-go', passed(s) ? '🏅 再挑戰' : '開始 ▶'));
      list.append(b);
    }
    const sw = el('label', 'quiz-switch');
    const cb = el('input');
    cb.type = 'checkbox';
    cb.checked = timerOn;
    cb.addEventListener('change', () => {
      timerOn = cb.checked;
      try { localStorage.setItem(TIMER_KEY, timerOn ? 'on' : 'off'); } catch { /* 不記也沒關係 */ }
    });
    sw.append(cb, ' 每題計時（低年級可以關掉慢慢想）');
    const foot = el('div', 'quiz-btns');
    foot.append(button('看其他月份', 'btn', openList), button('回共讀站', 'btn', close));
    show(closeBtn(), head(c), list, sw, foot);
    list.querySelector('button')?.focus();
  }

  function start(c, r, questions, review = false) {
    const items = shuffle(questions.map((q) => {
      const order = q.options.map((_, i) => i);
      return { q, order: fixedOrder(q) ? order : shuffle(order) };
    }));
    run = { c, r, items, i: 0, right: 0, wrong: [], review, over: false };
    ask();
  }

  function ask() {
    const { items, i, r } = run;
    const { q, order } = items[i];
    run.answered = false;
    const top = el('div', 'quiz-top');
    const dots = el('div', 'quiz-dots');
    dots.setAttribute('aria-hidden', 'true');
    items.forEach((it, k) => dots.append(el('i', k < i ? (it.ok ? 'ok' : 'no') : k === i ? 'now' : '')));
    top.append(el('span', 'quiz-count', `${run.review ? '錯題練習' : r.name}　第 ${i + 1}／${items.length} 題`), dots);
    const bar = el('div', 'quiz-timer');
    const fill = el('i');
    bar.append(fill);
    bar.hidden = !timerOn;
    const ques = el('h2', 'quiz-q', q.q);
    ques.tabIndex = -1;
    const opts = el('div', `quiz-opts${order.some((k) => q.options[k].length > 14) ? ' long' : ''}`);
    order.forEach((k, n) => {
      const b = button('', `quiz-opt c${n}`, () => answer(k));
      b.dataset.k = k;
      b.append(el('span', 'quiz-mark', MARKS[n]), el('span', '', q.options[k]));
      opts.append(b);
    });
    const after = el('div', 'quiz-after');
    after.setAttribute('aria-live', 'polite');
    const kids = [closeBtn(), top, bar, ques];
    if (canSpeak) kids.push(button('🔊 唸給我聽', 'quiz-speak', () => speak(`${q.q}。${order.map((k, n) => `${n + 1}，${q.options[k]}`).join('。')}`)));
    show(...kids, opts, after);
    ques.focus({ preventScroll: true });

    if (timerOn) {
      const total = (q.time || DEFAULT_TIME) * 1000;
      let left = total;
      let last = performance.now();
      tick = setInterval(() => {
        const now = performance.now();
        if (!document.hidden && !root.querySelector('.quiz-confirm')) left -= now - last; // 切走畫面就暫停
        last = now;
        fill.style.width = `${Math.max(0, (left / total) * 100)}%`;
        bar.classList.toggle('hurry', left < 8000);
        if (left <= 0) answer(-1);
      }, 100);
    }
  }

  function answer(k) {
    if (!run || run.answered) return;
    run.answered = true;
    clearInterval(tick);
    hush();
    const item = run.items[run.i];
    const { q } = item;
    item.ok = k === q.answer;
    if (item.ok) run.right++;
    else run.wrong.push(q);
    box.querySelectorAll('.quiz-opt').forEach((b) => {
      b.disabled = true;
      const n = Number(b.dataset.k);
      b.classList.add(n === q.answer ? 'right' : n === k ? 'wrong' : 'dim');
    });
    const after = box.querySelector('.quiz-after');
    const lastOne = run.i + 1 >= run.items.length;
    const next = button(lastOne ? '看成績' : '下一題 ▶', 'btn primary', () => {
      run.i++;
      if (lastOne) finish();
      else ask();
    });
    const msg = el('div', `quiz-msg ${item.ok ? 'ok' : 'no'}`);
    msg.append(el('b', '', item.ok ? '⭕ 答對了！' : k < 0 ? '⏰ 時間到' : '❌ 再想一想'));
    if (!item.ok) msg.append(el('p', '', `正確答案：${q.options[q.answer]}`));
    if (q.explain) msg.append(el('p', '', q.explain));
    after.replaceChildren(msg, next);
    next.focus({ preventScroll: true });
    after.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function finish() {
    const { c, r, items, right, wrong, review } = run;
    run.over = true;
    const total = items.length;
    const first = !review && !hasBadge(c);
    const record = !review && saveScore(c.id, r.id, right, total);
    const ok = right / total >= PASS;
    const kids = [closeBtn(), el('div', 'quiz-count', `${c.month} ${c.title}・${review ? '錯題練習' : r.name}`)];
    if (!review && ok) kids.push(badge('quiz-badge'));
    kids.push(
      el('h2', 'quiz-score', `答對 ${right}／${total} 題`),
      el('p', 'quiz-lead', review
        ? (wrong.length ? '還有幾題要再想想，加油！' : '錯的題目全部學會了，太棒了！')
        : ok ? (first ? '恭喜你拿到閱冠王徽章！' : '又一次達標，你真的很厲害！') : `答對 ${Math.ceil(total * PASS)} 題就能拿到閱冠王徽章，去翻翻書再來挑戰！`),
    );
    if (record && !first) kids.push(el('p', 'quiz-record', '🏅 刷新自己的最佳紀錄'));
    if (wrong.length) {
      const d = el('details', 'quiz-review');
      d.open = wrong.length <= 3;
      d.append(el('summary', '', `看看答錯的 ${wrong.length} 題`));
      for (const q of wrong) {
        const it = el('div', 'quiz-review-item');
        it.append(el('b', '', q.q), el('p', '', `✅ ${q.options[q.answer]}`));
        if (q.explain) it.append(el('p', 'why', q.explain));
        d.append(it);
      }
      kids.push(d);
    }
    const btns = el('div', 'quiz-btns');
    if (wrong.length) btns.append(button('練習錯的題目', 'btn primary', () => start(c, r, wrong, true)));
    btns.append(button('再挑戰一次', `btn${wrong.length ? '' : ' primary'}`, () => start(c, r, r.questions)), button('選其他回合', 'btn', () => open(c.id)), button('回共讀站', 'btn', close));
    show(...kids, btns);
    box.querySelector('.btn.primary')?.focus({ preventScroll: true });
    if (!review) onScore?.(c.id);
  }

  function confirmLeave() {
    if (box.querySelector('.quiz-confirm')) return;
    const d = el('div', 'quiz-confirm');
    d.append(el('b', '', '還沒做完，要離開嗎？'), button('繼續作答', 'btn primary', () => d.remove()), button('離開', 'btn', close));
    box.append(d);
    d.querySelector('button').focus();
  }

  window.addEventListener('keydown', (e) => {
    if (root.hidden) return;
    e.stopPropagation(); // 作答時方向鍵、WASD 不要讓人物走動
    if (e.key === 'Escape') {
      if (run && !run.over) confirmLeave();
      else close();
    } else if (run && !run.answered && !run.over && /^[1-5]$/.test(e.key)) {
      box.querySelectorAll('.quiz-opt')[Number(e.key) - 1]?.click();
    }
  }, true);

  return { open, openList, close, get isOpen() { return !root.hidden; } };
}
