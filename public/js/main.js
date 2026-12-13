// BlipPlay / Blip OS Bootstrapper:
// Assembles the 3 independent layers:
//   Layer 3: Blip OS Core (os/kernel.js — background services, Media Bus, App Router)
//   Layer 2: Independent Blip HUD Player (hud/hud-controller.js — Expanded + Live Mini HUD + Dock Volume)
//   Layer 1: Separated Web Apps (apps/home-app.js, music-app.js, tv-app.js, theater-app.js, settings-app.js)
import { createBlipOS } from './os/kernel.js';
import { createHudController } from './hud/hud-controller.js';
import { createSettingsApp } from './apps/settings-app.js';
import { createHomeApp } from './apps/home-app.js';
import { createTvApp } from './apps/tv-app.js';
import { createMusicApp } from './apps/music-app.js';
import { createTheaterApp } from './apps/theater-app.js';

const os = createBlipOS();

const settingsApp = createSettingsApp(os);

let tvApp = null;
const homeApp = createHomeApp(os, {
  onOpenSettings: () => settingsApp.open(),
  onImportM3uText: (txt) => tvApp?.importM3uText(txt),
  onImportM3uUrl: (url) => tvApp?.importM3uFromUrl(url)
});

tvApp = createTvApp(os, {
  onOpenItemModal: (item, presetType) => homeApp.openItemModal(item, presetType),
  onOpenManage: () => homeApp.renderManageList()
});

createMusicApp(os, {
  onOpenItemModal: (item, presetType) => homeApp.openItemModal(item, presetType)
});

createTheaterApp(os, {
  onOpenEntry: (entry) => homeApp.openEntry(entry),
  onOpenItemModal: (item, presetType) => homeApp.openItemModal(item, presetType)
});

createHudController(os, {
  onAddChannel: () => homeApp.openItemModal()
});

// Expose Blip OS Kernel globally for inspection & future Blip OS Mini-App SDK
window.BlipOS = os;
os.boot();
