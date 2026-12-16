// BlipPlay Phase 1 Bootstrapper
// Assembles Layer 3 (Stax OS Kernel), Layer 2 (Player HUD), and Layer 1 (Home/Search/YouTube, Music, Live TV, Theater, Settings/Consent).
import { createStaxOS } from './os/kernel.js';
import { createHudController } from './hud/hud-controller.js';
import { createHomeApp } from './apps/home-app.js';
import { createMusicApp } from './apps/music-app.js';
import { createTvApp } from './apps/tv-app.js';
import { createTheaterApp } from './apps/theater-app.js';
import { createSettingsApp } from './apps/settings-app.js';
import { createNotifications } from './os/notifications.js';
import { createQueues } from './os/queue.js';
import { enableDragScroll } from './os/drag-scroll.js';

const os = createStaxOS();
const hud = createHudController(os);
const home = createHomeApp(os);
const music = createMusicApp(os);
const tv = createTvApp(os);
const theater = createTheaterApp(os);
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
  theater,
  settings,
  notifications,
  queues
};

os.boot();
