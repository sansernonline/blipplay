// Curated Phase 1 starter media presets (real embeddable YouTube clips, 15 Thai Free TV channels, Music/Radio, and Home Pins).
// Zero sponsor cards in Phase 1.

export const STARTER_VIDEOS = [
  {
    id: 'ssK-5IJ6mrk',
    title: 'รีวิวขับ Tesla Model Y กรุงเทพ–เชียงใหม่ แวะชาร์จกี่รอบ',
    channelTitle: 'Spin9',
    channelBadge: 'S9',
    channelColor: '#B91C1C',
    viewCount: 245000,
    publishedAt: '2026-12-12T10:00:00Z',
    duration: '17:28',
    durationSec: 1048,
    category: 'ev',
    thumb: 'https://i.ytimg.com/vi/ssK-5IJ6mrk/hqdefault.jpg'
  },
  {
    id: 'jfKfPfyJRdk',
    title: 'Lo-Fi Beats สำหรับจอดรอชาร์จกลางคืน 1 ชั่วโมงเต็ม',
    channelTitle: 'Lofi Girl',
    channelBadge: 'LG',
    channelColor: '#6D28D9',
    viewCount: 1200000,
    publishedAt: '2026-11-22T10:00:00Z',
    duration: '58:14',
    durationSec: 3494,
    category: 'music',
    thumb: 'https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg'
  },
  {
    id: 'rEFUA_lvSmg',
    title: 'สรุปข่าวเทคโนโลยีและ AI ประจำสัปดาห์ใน 12 นาที',
    channelTitle: 'Spin9',
    channelBadge: 'S9',
    channelColor: '#0D9488',
    viewCount: 184000,
    publishedAt: '2026-12-13T10:00:00Z',
    duration: '12:05',
    durationSec: 725,
    category: 'news',
    thumb: 'https://i.ytimg.com/vi/rEFUA_lvSmg/hqdefault.jpg'
  },
  {
    id: '5r1BkYT3-lM',
    title: 'พาชิมร้านลับริมทางหลวงสายเอเชีย จุดพักรถ EV ห้ามพลาด',
    channelTitle: 'BoomTharis',
    channelBadge: 'BT',
    channelColor: '#C2410C',
    viewCount: 92000,
    publishedAt: '2026-12-10T10:00:00Z',
    duration: '14:40',
    durationSec: 880,
    category: 'travel',
    thumb: 'https://i.ytimg.com/vi/5r1BkYT3-lM/hqdefault.jpg'
  },
  {
    id: '4xDzrJKXOOY',
    title: 'Synthwave Night Drive เพลงขับรถกลางคืนแบบไม่มีสะดุด',
    channelTitle: 'Lofi Girl',
    channelBadge: 'SW',
    channelColor: '#4338CA',
    viewCount: 540000,
    publishedAt: '2026-12-09T10:00:00Z',
    duration: '11:32',
    durationSec: 692,
    category: 'music',
    thumb: 'https://i.ytimg.com/vi/4xDzrJKXOOY/hqdefault.jpg'
  },
  {
    id: 'aqz-KE-bpKQ',
    title: 'Big Buck Bunny 4K — ทดสอบภาพและเสียงบนจอรถ',
    channelTitle: 'Blender Studio',
    channelBadge: 'BL',
    channelColor: '#DC2626',
    viewCount: 310000,
    publishedAt: '2026-12-14T04:00:00Z',
    duration: '10:34',
    durationSec: 634,
    category: 'ev',
    thumb: 'https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg'
  },
  {
    id: 'LXb3EKWsInQ',
    title: 'ขับรถเที่ยวธรรมชาติ 4K HDR ชาร์จครั้งเดียวถึงไหม',
    channelTitle: 'Roadtrip 4K',
    channelBadge: 'RT',
    channelColor: '#0F766E',
    viewCount: 76000,
    publishedAt: '2026-12-07T10:00:00Z',
    duration: '05:13',
    durationSec: 313,
    category: 'travel',
    thumb: 'https://i.ytimg.com/vi/LXb3EKWsInQ/hqdefault.jpg'
  },
  {
    id: 'ScMzIvxBSi4',
    title: 'คุยข่าวเทคโนโลยีและรถไฟฟ้า EV ประจำสัปดาห์',
    channelTitle: 'EV Podcast TH',
    channelBadge: 'EV',
    channelColor: '#0369A1',
    viewCount: 64000,
    publishedAt: '2026-12-11T10:00:00Z',
    duration: '14:18',
    durationSec: 858,
    category: 'podcast',
    thumb: 'https://i.ytimg.com/vi/ScMzIvxBSi4/hqdefault.jpg'
  }
];

export const DEFAULT_PINS = [
  { id: 'pin-spin9', name: 'Spin9', meta: 'ช่อง YouTube', badge: 'S9', color: '#B91C1C', kind: 'youtube-channel', query: 'Spin9' },
  { id: 'pin-lofi', name: 'Lofi Night Drive', meta: 'เพลย์ลิสต์', badge: 'LF', color: '#6D28D9', kind: 'music', trackId: 'trk-lofi' },
  { id: 'pin-thaipbs', name: 'Thai PBS', meta: 'ทีวีสด', badge: 'PBS', color: '#0369A1', kind: 'tv', channelId: 'th-thaipbs' },
  { id: 'pin-tnn16', name: 'TNN16', meta: 'ทีวีสด', badge: 'TNN', color: '#0F766E', kind: 'tv', channelId: 'th-tnn16' },
  { id: 'pin-cool93', name: 'Cool 93', meta: 'วิทยุสด', badge: '93', color: '#0284C7', kind: 'music', trackId: 'trk-cool93' }
];

export const PHASE1_MUSIC_TRACKS = [
  {
    id: 'trk-lofi',
    name: 'Lo-Fi Night Drive Bangkok',
    subtitle: 'เพลย์ลิสต์ · 42 เพลง',
    badge: 'LF',
    color: '#6D28D9',
    // Photos as in the mockup; credits in public/img/CREDITS.md
    cover: '/img/covers/lofi-night-drive.jpg',
    thumb: '/img/covers/lofi-mini.jpg',
    category: 'drive',
    type: 'audio',
    url: 'https://ice1.somafm.com/dronezone-128-mp3'
  },
  {
    id: 'trk-cool93',
    name: 'Cool 93 Fahrenheit',
    subtitle: 'วิทยุสด · เพลงสบาย ๆ',
    badge: '93',
    color: '#0369A1',
    category: 'radio',
    type: 'audio',
    url: 'https://ice1.somafm.com/groovesalad-128-mp3'
  },
  {
    id: 'trk-greenwave',
    name: 'Green Wave 106.5',
    subtitle: 'วิทยุสด · เพลงฟังง่าย',
    badge: 'GW',
    color: '#15803D',
    category: 'radio',
    type: 'audio',
    url: 'https://ice1.somafm.com/lush-128-mp3'
  },
  {
    id: 'trk-fmone',
    name: 'FM One 103.5',
    subtitle: 'วิทยุสด · เพลงสากล',
    badge: '103',
    color: '#B45309',
    category: 'radio',
    type: 'audio',
    url: 'https://ice1.somafm.com/indiepop-128-mp3'
  },
  {
    id: 'trk-yt-drive',
    name: 'เพลงยาวไม่มีโฆษณา ขับทางไกล',
    subtitle: 'YouTube · 2:04:11',
    badge: 'YT',
    color: '#B91C1C',
    category: 'yt',
    type: 'youtube',
    videoId: 'jfKfPfyJRdk',
    url: 'https://www.youtube.com/watch?v=jfKfPfyJRdk'
  },
  {
    id: 'trk-podcast-ev',
    name: 'คุยเรื่องรถ EV กับช่างจริง ตอน 41',
    subtitle: 'พอดแคสต์ · 48 นาที',
    badge: 'EV',
    color: '#0F766E',
    category: 'podcast',
    type: 'audio',
    url: 'https://ice1.somafm.com/deepspaceone-128-mp3'
  }
];

export const PHASE1_TV_CHANNELS = [
  { id: 'th-thaipbs', num: '01', name: 'Thai PBS', program: 'ข่าวค่ำ Thai PBS', badge: 'PBS', color: '#0369A1', cat: 'news', url: 'https://thaipbs-live.cdn.byteark.com/live/playlist.m3u8' },
  { id: 'th-ch3', num: '03', name: 'ช่อง 3 HD', program: 'ข่าว 3 มิติ', badge: '3', color: '#B91C1C', cat: 'news', url: 'https://live-us1.thaimomo.com/live-as/ch3hd-3/playlist.m3u8' },
  { id: 'th-ch7', num: '07', name: 'ช่อง 7HD', program: 'ละครหลังข่าว', badge: '7', color: '#15803D', cat: 'ent', url: 'https://lb1-live-mv.v2h-cdn.com/hls/ffac/gohg/gohg.m3u8' },
  { id: 'th-tnn16', num: '16', name: 'TNN16', program: 'TNN ข่าวค่ำ', badge: 'TNN', color: '#0F766E', cat: 'news', url: 'https://lb1-live-mv.v2h-cdn.com/hls/ffdc/mugvhogvho/mugvhogvho.m3u8' },
  { id: 'th-nation', num: '22', name: 'Nation TV', program: 'เนชั่นทันข่าว', badge: 'NT', color: '#1D4ED8', cat: 'news', url: 'https://live-us1.thaimomo.com/live-as/chNation-3/playlist.m3u8' },
  { id: 'th-one31', num: '31', name: 'one31', program: 'ละครค่ำ one31', badge: 'one', color: '#4338CA', cat: 'ent', url: 'https://lb1-live-mv.v2h-cdn.com/hls/ffba/yogvfi/yogvfi.m3u8' },
  { id: 'th-thairath', num: '32', name: 'ไทยรัฐทีวี', program: 'ไทยรัฐนิวส์โชว์', badge: 'TR', color: '#15803D', cat: 'news', url: 'https://live-us1.thaimomo.com/live-as/chthairathhd-3/playlist.m3u8' },
  { id: 'th-amarin', num: '34', name: 'Amarin TV', program: 'ทุบโต๊ะข่าว', badge: 'AM', color: '#7C3AED', cat: 'news', url: 'https://live-us1.thaimomo.com/live-as/chamarin-3/playlist.m3u8' },
  { id: 'th-pptv', num: '36', name: 'PPTV HD', program: 'เข้มข่าวค่ำ', badge: 'PP', color: '#0284C7', cat: 'ent', url: '' }, // no working PPTV source yet: it used to point at the MONO 29 feed
  { id: 'th-altv', num: '04', name: 'ALTV 4', program: 'สารคดีและครอบครัว', badge: 'AL', color: '#0D9488', cat: 'ent', url: 'https://thaipbs-ujxrch.cdn.byteark.com/live/playlist_1080p/index.m3u8' },
  { id: 'th-ch5', num: '05', name: 'ททบ.5 HD', program: 'ข่าวภาคค่ำ ททบ.5', badge: '5', color: '#B45309', cat: 'news', url: 'https://639bc5877c5fe.streamlock.net/tv5hdlive/tv5hdlive/playlist.m3u8' },
  { id: 'th-mcot', num: '30', name: 'MCOT HD', program: 'สำนักข่าวไทย', badge: 'MC', color: '#1D4ED8', cat: 'news', url: 'https://live-us1.thaimomo.com/live-as/chmcothd-3/playlist.m3u8' },
  { id: 'th-mono29', num: '29', name: 'MONO 29', program: 'หนังดีซีรีส์ดัง', badge: '29', color: '#EA580C', cat: 'ent', url: 'https://live-us1.thaimomo.com/live-as/chmono29-2/playlist.m3u8' },
  { id: 'th-true4u', num: '24', name: 'True4U', program: 'บันเทิงและกีฬา', badge: '24', color: '#DC2626', cat: 'ent', url: 'https://lb1-live-mv.v2h-cdn.com/hls/ffca/mifainp/mifainp.m3u8' },
  { id: 'th-nbt', num: '02', name: 'NBT 2 HD', program: 'ข่าวค่ำ NBT', badge: 'NB', color: '#0369A1', cat: 'news', url: 'https://cdn-edge.iiptvcdn.com/live_event/smil:f180-054a-38d7-ce66-f7cf.smil/playlist.m3u8' }
];

export function makeThumbFallback(color = '#1F2229', label = 'BlipPlay') {
  const safe = String(label || 'BlipPlay').slice(0, 18).replace(/[<>&"]/g, '');
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 270"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${color}"/><stop offset="100%" stop-color="#0E0F11"/></linearGradient></defs><rect width="480" height="270" fill="url(#g)"/><text x="240" y="148" fill="rgba(255,255,255,0.22)" font-family="sans-serif" font-size="34" font-weight="700" text-anchor="middle">${safe}</text></svg>`
  )}`;
}
