// YouTube row in the linked-accounts pane, its summary on the profile page, the account chip and the "ถูกใจ" tab.
import { getMyChannel, getMyLikedVideos } from './search-client.js';
import { loadServerConfig, resolveGoogleClientId } from '../os/server-config.js';
import {
  getLinkedAccount, saveLinkedAccount, getYoutubeToken, requestYoutubeToken, unlinkYoutube
} from '../os/youtube-account.js';
import { $, showToast } from '../os/ui.js';

const CHIP_PUBLIC = 'ไม่ผูกบัญชี YouTube · ดูแบบสาธารณะ';

export function createYoutubeLink(os, { onLikedChanged }) {
  let clientId = '';
  let liked = { videos: null, error: '', isLoading: false };

  function paint() {
    const account = getLinkedAccount();
    const chipText = $('yt-acct')?.querySelector('span');
    if (chipText) chipText.textContent = account ? `บัญชี ${account.title}` : CHIP_PUBLIC;
    $('yt-acct')?.classList.toggle('linked', Boolean(account));
    const likedTab = document.querySelector('#yt-tabs [data-yttab="liked"]');
    if (likedTab) likedTab.hidden = !account;
    const summary = $('acct-sum');
    if (summary) summary.textContent = account ? `เชื่อมกับ ${account.title} แล้ว` : 'ยังไม่ได้เชื่อม';
    $('acct-yt')?.classList.toggle('linked', Boolean(account));
    $('prof-acct-yt')?.classList.toggle('linked', Boolean(account));

    const btn = $('btn-yt-link');
    const hint = $('yt-link-hint');
    if (!btn || !hint) return;
    if (!clientId) {
      btn.disabled = true;
      btn.textContent = 'เชื่อมบัญชี YouTube';
      hint.textContent = 'ยังเชื่อมบัญชีไม่ได้ เพราะผู้ดูแลระบบยังไม่ได้ตั้งค่า Google Client ID บนเซิร์ฟเวอร์';
      return;
    }
    btn.disabled = false;
    btn.textContent = account ? 'ยกเลิกการเชื่อม' : 'เชื่อมบัญชี YouTube';
    hint.textContent = account
      ? `เชื่อมกับ ${account.title} แล้ว ดูคลิปที่ถูกใจได้ที่แท็บ "ถูกใจ" ในหน้า YouTube`
      : 'เชื่อมบัญชีเพื่อดูคลิปที่คุณกดถูกใจบนจอรถ BlipPlay ขอสิทธิ์อ่านอย่างเดียว ไม่โพสต์หรือกดอะไรแทนคุณ';
  }

  async function link() {
    try {
      await requestYoutubeToken(clientId);
      saveLinkedAccount(await getMyChannel());
      liked = { videos: null, error: '', isLoading: false };
      paint();
      showToast('เชื่อมบัญชี YouTube แล้ว');
      loadLiked();
    } catch (err) {
      showToast(err.message || 'เชื่อมบัญชีไม่สำเร็จ ลองอีกครั้ง');
    }
  }

  function unlink() {
    unlinkYoutube();
    liked = { videos: null, error: '', isLoading: false };
    paint();
    onLikedChanged();
    showToast('ยกเลิกการเชื่อมบัญชี YouTube แล้ว');
  }

  async function loadLiked() {
    if (liked.isLoading || !getLinkedAccount()) return;
    if (!getYoutubeToken()) {
      liked = { videos: null, error: 'needs-link', isLoading: false };
      onLikedChanged();
      return;
    }
    liked.isLoading = true;
    try {
      const page = await getMyLikedVideos({}, os.state.settings);
      liked = { videos: page.items || [], error: '', isLoading: false };
    } catch (err) {
      liked = { videos: null, error: err.needsLink ? 'needs-link' : err.message, isLoading: false };
    }
    onLikedChanged();
  }

  $('btn-yt-link')?.addEventListener('click', () => (getLinkedAccount() ? unlink() : link()));
  $('yt-acct')?.addEventListener('click', () => os.openView('settings', { pane: 'accounts' }));

  loadServerConfig().then(() => {
    clientId = resolveGoogleClientId(os.state.settings);
    paint();
  });
  paint();

  return {
    getLiked: () => liked,
    loadLiked,
    relink: link
  };
}
