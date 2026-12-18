// BlipPlay Phase 1 Bootstrapper
// Assembles Layer 3 (Stax OS Kernel), Layer 2 (Player HUD), and Layer 1 (Home/Search/YouTube, Music, Live TV, Settings/Consent).
import { createStaxOS } from './os/kernel.js';
import { createHudController } from './hud/hud-controller.js?v=2.2.13';
import { createHomeApp } from './apps/home-app.js?v=2.2.12';
import { createMusicApp } from './apps/music-app.js?v=2.2.7';
import { createTvApp } from './apps/tv-app.js?v=2.2.13';
import { createSettingsApp } from './apps/settings-app.js';
import { createNotifications } from './os/notifications.js';
import { createQueues } from './os/queue.js';
import { enableDragScroll } from './os/drag-scroll.js';

const os = createStaxOS();
const hud = createHudController(os);
const home = createHomeApp(os);
const music = createMusicApp(os);
const tv = createTvApp(os);
const settings = createSettingsApp(os);
const notifications = createNotifications(os);
const queues = createQueues(os);
enableDragScroll();

// Expose clean handle for automated Playwright verification & future Stax OS Mini-App SDK
window.StaxOS = {
  ...os,
  hud,
  home,
  music,
  tv,
  settings,
  notifications,
  queues
};

os.boot();
