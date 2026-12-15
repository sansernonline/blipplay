// youtube-account.js: token kept per tab, expires, unlink revokes (owner 2026-12-16).
import assert from 'node:assert/strict';

function memoryStorage() {
  const map = new Map();
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
}
globalThis.localStorage = memoryStorage();
globalThis.sessionStorage = memoryStorage();
let revoked = '';
globalThis.window = {
  google: { accounts: { oauth2: {
    initTokenClient: (opts) => ({ requestAccessToken: () => opts.callback({ access_token: 'tok-1', expires_in: 3600 }) }),
    revoke: (token, done) => { revoked = token; done?.(); }
  } } }
};

const acct = await import('../public/js/os/youtube-account.js');

assert.equal(acct.getYoutubeToken(), '', 'no token before linking');
await assert.rejects(acct.requestYoutubeToken(''), /Client ID|ผู้ดูแลระบบ/, 'no client id means no sign-in window');
assert.equal(await acct.requestYoutubeToken('client.apps.googleusercontent.com'), 'tok-1');
assert.equal(acct.getYoutubeToken(), 'tok-1');
assert.match(sessionStorage.getItem('blipplay.ytToken'), /tok-1/, 'token survives a reload of this tab');
assert.equal(localStorage.getItem('blipplay.ytToken'), null, 'token never goes to localStorage');

acct.saveLinkedAccount({ title: 'Somchai Drives', thumb: '' });
assert.equal(acct.getLinkedAccount().title, 'Somchai Drives');

acct.unlinkYoutube();
await new Promise((r) => setTimeout(r, 0)); // revoke waits for Google's script to load
assert.equal(revoked, 'tok-1', 'unlink revokes Google permission');
assert.equal(acct.getYoutubeToken(), '');
assert.equal(acct.getLinkedAccount(), null);
assert.equal(sessionStorage.getItem('blipplay.ytToken'), null);

console.log('youtube-account tests passed');
