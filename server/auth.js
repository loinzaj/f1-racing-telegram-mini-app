// Telegram WebApp initData validation (per Telegram docs):
// HMAC-SHA256 of the sorted data-check-string, keyed with SHA256(bot_token).
// Rejects initData older than 24h. Returns the parsed user or null.
'use strict';
const crypto = require('crypto');

function validateInitData(initData, botToken) {
  if (!initData || !botToken) return null;
  let params;
  try { params = new URLSearchParams(initData); } catch (e) { return null; }
  const hash = params.get('hash');
  if (!hash) return null;
  const pairs = [];
  for (const [k, v] of params.entries()) {
    if (k === 'hash') continue;
    pairs.push(k + '=' + v);
  }
  pairs.sort();
  const dataCheckString = pairs.join('\n');
  const secretKey = crypto.createHash('sha256').update(botToken).digest();
  const computed = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
  let ok = false;
  try { ok = crypto.timingSafeEqual(Buffer.from(computed, 'hex'), Buffer.from(hash, 'hex')); } catch (e) { ok = false; }
  if (!ok) return null;
  let user = null;
  try { user = JSON.parse(params.get('user') || 'null'); } catch (e) { return null; }
  if (!user || typeof user.id !== 'number') return null;
  const authDate = Number(params.get('auth_date') || 0);
  if (!authDate || Date.now() / 1000 - authDate > 24 * 3600) return null;
  return { id: user.id, username: user.username || '', first_name: user.first_name || '' };
}

module.exports = { validateInitData };
