// Real logos for the channels, stations and YouTube channels the mockup shows with a logo.
// Anything not listed keeps its coloured letter badge, as in mockup/BlipPlay-mockup.html.
const DIR = '/img/logos/';

const LOGO_BY_NAME = {
  'thai pbs': 'thai-pbs.png',
  'ช่อง 3 hd': 'ch3-hd.png',
  'ch3thailand news': 'ch3-hd.png',
  'ช่อง 7hd': 'ch7-hd.png',
  'tnn16': 'tnn16.png',
  'nation tv': 'nation-tv.png',
  'one31': 'one31.png',
  'ไทยรัฐทีวี': 'thairath-tv.png',
  'amarin tv': 'amarin-tv.png',
  'fm 100.5 อสมท': 'fm-100-5.png',
  'fm 100.5 mhz mcot news network': 'fm-100-5.png',
  'fm 96.5 คลื่นความคิด': 'fm-100-5.png',
  'bbc world service': 'bbc-world-service.png',
  'nhk world radio japan': 'nhk-world-radio-japan.png',
  'rfi': 'rfi.png',
  'abc news radio': 'abc-news-radio.png',
  'bloomberg radio': 'bloomberg-radio.png',
  'cool 93 fahrenheit': 'cool-93-fahrenheit.png',
  'cool 93': 'cool-93-fahrenheit.png',
  'spin9': 'spin9.png',
  'pptv hd': 'pptv-hd.png',
  'altv 4': 'altv4.png',
  'ททบ.5 hd': 'ch5-hd.png',
  'mcot hd': 'mcot-hd.png',
  'mono 29': 'mono29.png',
  'true4u': 'true4u.png',
  'nbt 2 hd': 'nbt-2-hd.png',
  'lofi girl': 'lofi-girl.png',
  'boomtharis': 'boomtharis.png',
  'blender studio': 'blender.png',
  'blender': 'blender.png'
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Logo URL for a channel or station name, or '' when the mockup shows letters for it. */
export function logoFor(name) {
  const file = LOGO_BY_NAME[String(name || '').trim().toLowerCase()];
  return file ? DIR + file : '';
}

/**
 * HTML for a round or square badge: the logo on white when we have one, else the letters on the colour.
 * cls is the badge class (pin-av · ch-logo · trk-av · ch-av).
 */
export function badgeHtml(cls, name, letters, color) {
  const url = logoFor(name);
  if (url) {
    return `<span class="${cls} img"><img class="logo-img" src="${url}" alt="${esc(name)}"></span>`;
  }
  return `<span class="${cls}" style="background:${esc(color || '#3F3F46')}">${esc(letters)}</span>`;
}
