// 和「太平群島」網站的連接：網址，以及從群島頁面上的全螢幕框打開時（群島 ui/gameOverlay.js）的通知。

/** 群島網站的網址（本機開發、預覽版、正式版各自對應）。 */
export function islandsUrl() {
  if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') return 'http://localhost:5180/';
  return new URL(location.pathname.includes('/preview/') ? '../../tpes-islands/preview/' : '../tpes-islands/', location.href).href;
}

/** 是不是在群島的全螢幕框裡打開的。 */
export const embedded = window.parent !== window && new URLSearchParams(location.search).get('embed') === '1';

const tell = (action) => window.parent.postMessage({ type: 'tpes-game', action }, new URL(islandsUrl()).origin);

/** 告訴群島「畫面出來了」；群島等不到這句話，才會自己補一顆「回到群島」。 */
export function notifyReady() {
  if (embedded) tell('ready');
}

/** 回群島：在框裡就請群島把框收起來，不然直接換頁。 */
export function backToIslands() {
  if (embedded) tell('close');
  else location.href = islandsUrl();
}
