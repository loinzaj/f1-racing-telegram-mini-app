// Telegram Mini App integration. Guest mode when opened outside Telegram
// so the game stays playable in a normal browser.
'use strict';

let user = null;
let initData = '';
let inTelegram = false;

export function init() {
  try {
    const tg = typeof window !== 'undefined' && window.Telegram && window.Telegram.WebApp;
    if (tg) {
      inTelegram = true;
      tg.ready();
      tg.expand();
      try { tg.setHeaderColor('#0b0e1a'); } catch (e) { /* older clients */ }
      try { tg.setBackgroundColor('#0b0e1a'); } catch (e) { /* older clients */ }
      initData = tg.initData || '';
      const u = tg.initDataUnsafe && tg.initDataUnsafe.user;
      if (u) user = { id: u.id, username: u.username || '', first_name: u.first_name || '' };
    }
  } catch (e) { inTelegram = false; }
  if (!user) user = { id: 0, username: 'guest', first_name: 'Guest' };
  return { user, initData, inTelegram };
}

export function haptic(type) {
  try {
    const hf = typeof window !== 'undefined' && window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.HapticFeedback;
    if (hf) hf.impactOccurred(type || 'light');
  } catch (e) { /* no-op */ }
}

export const TELEGRAM = {
  init, haptic,
  get user() { return user; },
  get initData() { return initData; },
  get inTelegram() { return inTelegram; },
};
if (typeof window !== 'undefined') window.F1_TELEGRAM = TELEGRAM;
