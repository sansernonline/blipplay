// Car UI must match mockup/BlipPlay-mockup.html: the values below were measured from the mockup (2026-12-14).
// Static checks on index.html, styles.css, i18n and the logo map; the browser check is tests/e2e/test_car_ui.py.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const html = read('index.html');
const css = read('css/styles.css');
const { EN_DICT } = await import('../public/js/os/i18n.js');
const { logoFor, badgeHtml } = await import('../public/js/apps/logos.js');

/** The declarations of the first rule whose selector is exactly `sel`. */
function rule(sel) {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = css.match(new RegExp(`(^|\\n)${esc} \\{([^}]*)\\}`));
  assert.ok(m, `missing CSS rule ${sel}`);
  return m[2].replace(/\s+/g, ' ');
}
const LIABILITY = 'ความรับผิดของเรามีเพดาน ยกเว้นเรื่องชีวิตและร่างกาย และผู้ที่ฝ่าฝืนข้อห้ามรับผิดในส่วนของตัวเอง';

// 1. Consent screen: 4 terms bullets as in the mockup, the last one is the liability summary (TH + EN)
{
  const terms = html.slice(html.indexOf('id="v-consent"'), html.indexOf('id="v-home"'));
  const firstList = terms.match(/<ul[^>]*>([\s\S]*?)<\/ul>/)[1];
  assert.equal((firstList.match(/<li>/g) || []).length, 4, 'terms card has 4 bullets');
  assert.ok(firstList.includes(LIABILITY), 'liability bullet present');
  assert.match(EN_DICT[LIABILITY] || '', /liability is capped/);
}

// 2. Clearing local data is irreversible: red button, typed word, confirm starts disabled
{
  assert.match(rule('.btn.danger'), /background: #E52222/);
  assert.match(rule('.btn.danger:hover'), /background: #C81B1B/);
  const dlg = html.slice(html.indexOf('id="clear-confirm"'), html.indexOf('id="toasts"'));
  assert.match(dlg, /id="clear-word"[^>]*>ล้างข้อมูล</);
  assert.match(dlg, /<input class="field" id="clear-input"/);
  assert.match(dlg, /id="btn-clear-go" type="button" disabled/);
  assert.equal(EN_DICT['ล้างข้อมูล'], 'Clear data');
}

// 3. Player controls (DESIGN.md player bullet): time chip, thin borders, 24px above the button row
{
  const time = rule('.p-time');
  assert.match(time, /height: 48px/);
  assert.match(time, /background: rgba\(16, 17, 20, 0.9\)/);
  assert.match(time, /border: 1px solid rgba\(255, 255, 255, 0.2\)/);
  assert.match(rule('.hud-btn'), /border: 1px solid rgba\(255, 255, 255, 0.26\)/);
  assert.match(rule('.hud-chip'), /border: 1px solid rgba\(255, 255, 255, 0.2\)/);
  assert.match(rule('.progress'), /gap: 24px/);
  assert.match(rule('.speed-menu'), /min-width: 152px/);
}

// 4. Layout values taken from the mockup
{
  assert.match(rule('.home'), /padding: 24px 32px; gap: 20px/);
  assert.match(rule('.home-search'), /padding: 8px 0/);
  assert.match(rule('.music'), /padding: 24px 32px/);
  assert.match(rule('.cs'), /grid-template-columns: 1fr 400px/);
  assert.match(rule('textarea.field'), /height: 128px/);
  assert.match(rule('input.field'), /height: 56px/);
}

// 5. Real logos: every mapped file exists, unknown names keep the letter badge, text is escaped
{
  for (const name of ['Thai PBS', 'TNN16', 'Spin9', 'Cool 93', 'ช่อง 3 HD', 'ไทยรัฐทีวี', 'BBC World Service']) {
    const url = logoFor(name);
    assert.ok(url, `logo for ${name}`);
    assert.ok(existsSync(join(ROOT, url)), `file ${url}`);
  }
  assert.equal(logoFor('thai pbs'), logoFor('Thai PBS'), 'case-insensitive');
  assert.equal(logoFor('Green Wave 106.5'), '', 'stations with no logo keep letters');
  const { PHASE1_TV_CHANNELS } = await import('../public/js/apps/phase1-data.js');
  for (const ch of PHASE1_TV_CHANNELS) assert.ok(logoFor(ch.name), `TV logo for ${ch.name}`);
  assert.match(badgeHtml('ch-logo', 'Thai PBS', 'PBS', '#000'), /class="ch-logo img"><img class="logo-img" src="\/img\/logos\/thai-pbs.png"/);
  const plain = badgeHtml('pin-av', 'Lofi Night Drive', '<b>', '#6D28D9');
  assert.equal(plain, '<span class="pin-av" style="background:#6D28D9">&lt;b&gt;</span>');
  for (const f of ['disneyplus.png', 'plugshare.png', 'windy.png']) assert.ok(existsSync(join(ROOT, 'img/logos', f)), f);
}

// 6. Cover photos exist and are credited in the app (CC BY / CC BY-SA need attribution)
{
  for (const f of ['img/covers/lofi-night-drive.jpg', 'img/covers/lofi-mini.jpg']) assert.ok(existsSync(join(ROOT, f)), f);
  assert.match(html, /id="photo-credits"[^>]*>[^<]*aotaro \(CC BY 2\.0\)[^<]*Mark Fischer \(CC BY-SA 2\.0\)/);
  assert.match(html, /<img class="ph" src="\/img\/covers\/lofi-night-drive.jpg"/);
}

// 7. Each TV channel plays its own feed (PPTV once pointed at the MONO 29 stream)
{
  const { PHASE1_TV_CHANNELS } = await import('../public/js/apps/phase1-data.js');
  const urls = PHASE1_TV_CHANNELS.map((c) => c.url).filter(Boolean);
  assert.equal(new Set(urls).size, urls.length, 'two TV channels share one stream URL');
}

console.log('ui-parity tests passed');
