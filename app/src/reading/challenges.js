// 閱讀挑戰賽的資料與成績。
// 每個月一個 JSON（src/data/reading-challenges/），由 tools/reading/add_challenge.py 從題目 Excel 產生；
// index.json 列出要展示哪些月份，順序就是共讀站裡展板的順序。
const DIR = './src/data/reading-challenges/';
const KEY = 'tpes3d-reading-v1';
export const PASS = 0.8; // 答對八成就拿到閱冠王徽章

export async function loadChallenges() {
  const get = (f) => fetch(DIR + f, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${f} ${r.status}`))));
  const { challenges } = await get('index.json');
  // 某一個月的檔案壞掉，其他月份照樣能玩
  const all = await Promise.all(challenges.map((id) => get(`${id}.json`).catch((e) => (console.warn('挑戰賽資料讀取失敗', e.message), null))));
  return all.filter((c) => c?.rounds?.length);
}

function readAll() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
export function bestScore(cid, rid) {
  return readAll()[`${cid}/${rid}`] || null;
}
/** 記下成績（只留最高分），回傳是不是新紀錄。 */
export function saveScore(cid, rid, right, total) {
  const all = readAll();
  const k = `${cid}/${rid}`;
  const old = all[k];
  if (old && old.right / old.total >= right / total) return false;
  all[k] = { right, total };
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* 無痕模式存不了就算了 */ }
  return true;
}
export const passed = (s) => !!s && s.right / s.total >= PASS;
/** 這個月有沒有拿到徽章：任一回合達標就算。 */
export const hasBadge = (c) => c.rounds.some((r) => passed(bestScore(c.id, r.id)));
