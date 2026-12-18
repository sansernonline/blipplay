// Default App Hub launcher items, Thai Free TV channels, Blip Music presets & starter config.
export const THAI_FREE_TV_M3U_URL = 'https://iptv-org.github.io/iptv/countries/th.m3u';

export const MUSIC_PRESETS = [
  {
    id: 'mus-somafm-groove',
    name: 'Groove Salad — Chill & Ambient Radio',
    group: 'วิทยุ / Audio สด',
    type: 'audio',
    musicCategory: 'radio',
    openMode: 'embed',
    url: 'https://ice1.somafm.com/groovesalad-128-mp3',
    pinned: false
  },
  {
    id: 'mus-somafm-lush',
    name: 'Lush — Chill Vocals & Lounge',
    group: 'วิทยุ / Audio สด',
    type: 'audio',
    musicCategory: 'radio',
    openMode: 'embed',
    url: 'https://ice1.somafm.com/lush-128-mp3',
    pinned: false
  },
  {
    id: 'mus-somafm-drone',
    name: 'Drone Zone — Night Drive Ambient',
    group: 'ขับรถ / Lo-Fi',
    type: 'audio',
    musicCategory: 'drive',
    openMode: 'embed',
    url: 'https://ice1.somafm.com/dronezone-128-mp3',
    pinned: false
  },
  {
    id: 'mus-somafm-indie',
    name: 'Indie Pop Rocks — Roadtrip Radio',
    group: 'วิทยุ / Audio สด',
    type: 'audio',
    musicCategory: 'radio',
    openMode: 'embed',
    url: 'https://ice1.somafm.com/indiepop-128-mp3',
    pinned: false
  },
  {
    id: 'mus-yt-lofi',
    name: 'Lofi Girl — Beats to Relax / Drive (24/7)',
    group: 'ขับรถ / Lo-Fi',
    type: 'youtube',
    musicCategory: 'drive',
    openMode: 'embed',
    url: 'https://www.youtube.com/watch?v=jfKfPfyJRdk',
    pinned: false
  },
  {
    id: 'mus-yt-synthwave',
    name: 'Lofi Girl — Synthwave Night Drive (24/7)',
    group: 'เพลง YouTube',
    type: 'youtube',
    musicCategory: 'yt',
    openMode: 'embed',
    url: 'https://www.youtube.com/watch?v=4xDzrJKXOOY',
    pinned: false
  }
];

export const THAI_FREE_TV_CHANNELS = [
  {
    id: 'th-thaipbs',
    icon: '/img/logos/thai-pbs.png',
    name: 'Thai PBS HD (3)',
    group: 'ฟรีทีวีไทย · ข่าว/สารคดี',
    type: 'hls',
    openMode: 'embed',
    url: 'https://thaipbs-live.cdn.byteark.com/live/playlist.m3u8',
    pinned: false
  },
  {
    id: 'th-altv',
    icon: '/img/logos/altv4.png',
    name: 'ALTV 4 (Thai PBS)',
    group: 'ฟรีทีวีไทย · การศึกษา',
    type: 'hls',
    openMode: 'embed',
    url: 'https://thaipbs-ujxrch.cdn.byteark.com/live/playlist_1080p/index.m3u8',
    pinned: false
  },
  {
    id: 'th-ch3',
    icon: '/img/logos/ch3-hd.png',
    name: 'ช่อง 3 HD (33)',
    group: 'ฟรีทีวีไทย · ทั่วไป',
    type: 'hls',
    openMode: 'embed',
    url: 'https://live-us1.thaimomo.com/live-as/ch3hd-3/playlist.m3u8',
    pinned: false
  },
  {
    id: 'th-ch5',
    icon: '/img/logos/ch5-hd.png',
    name: 'ททบ.5 HD (5)',
    group: 'ฟรีทีวีไทย · ทั่วไป',
    type: 'hls',
    openMode: 'embed',
    url: 'https://639bc5877c5fe.streamlock.net/tv5hdlive/tv5hdlive/playlist.m3u8',
    pinned: false
  },
  {
    id: 'th-ch7',
    icon: '/img/logos/ch7-hd.png',
    name: 'ช่อง 7 HD (35)',
    group: 'ฟรีทีวีไทย · ทั่วไป',
    type: 'hls',
    openMode: 'embed',
    url: 'https://lb1-live-mv.v2h-cdn.com/hls/ffac/gohg/gohg.m3u8',
    pinned: false
  },
  {
    id: 'th-one31',
    icon: '/img/logos/one31.png',
    name: 'One 31',
    group: 'ฟรีทีวีไทย · บันเทิง',
    type: 'hls',
    openMode: 'embed',
    url: 'https://lb1-live-mv.v2h-cdn.com/hls/ffba/yogvfi/yogvfi.m3u8',
    pinned: false
  },
  {
    id: 'th-thairath',
    icon: '/img/logos/thairath-tv.png',
    name: 'ไทยรัฐทีวี HD (32)',
    group: 'ฟรีทีวีไทย · ข่าว',
    type: 'hls',
    openMode: 'embed',
    url: 'https://live-us1.thaimomo.com/live-as/chthairathhd-3/playlist.m3u8',
    pinned: false
  },
  {
    id: 'th-amarin',
    icon: '/img/logos/amarin-tv.png',
    name: 'อมรินทร์ทีวี HD (34)',
    group: 'ฟรีทีวีไทย · ข่าว/บันเทิง',
    type: 'hls',
    openMode: 'embed',
    url: 'https://live-us1.thaimomo.com/live-as/chamarin-3/playlist.m3u8',
    pinned: false
  },
  {
    id: 'th-mono29',
    icon: '/img/logos/mono29.png',
    name: 'MONO 29',
    group: 'ฟรีทีวีไทย · ภาพยนตร์',
    type: 'hls',
    openMode: 'embed',
    url: 'https://live-us1.thaimomo.com/live-as/chmono29-2/playlist.m3u8',
    pinned: false
  },
  {
    id: 'th-mcot',
    icon: '/img/logos/mcot-hd.png',
    name: 'MCOT HD (30)',
    group: 'ฟรีทีวีไทย · ข่าว/ทั่วไป',
    type: 'hls',
    openMode: 'embed',
    url: 'https://live-us1.thaimomo.com/live-as/chmcothd-3/playlist.m3u8',
    pinned: false
  },
  {
    id: 'th-tnn16',
    icon: '/img/logos/tnn16.png',
    name: 'TNN 16',
    group: 'ฟรีทีวีไทย · ข่าว',
    type: 'hls',
    openMode: 'embed',
    url: 'https://lb1-live-mv.v2h-cdn.com/hls/ffdc/mugvhogvho/mugvhogvho.m3u8',
    pinned: false
  },
  {
    id: 'th-nation',
    icon: '/img/logos/nation-tv.png',
    name: 'Nation TV (22)',
    group: 'ฟรีทีวีไทย · ข่าว',
    type: 'hls',
    openMode: 'embed',
    url: 'https://live-us1.thaimomo.com/live-as/chNation-3/playlist.m3u8',
    pinned: false
  },
  {
    id: 'th-true4u',
    icon: '/img/logos/true4u.png',
    name: 'True4U (24)',
    group: 'ฟรีทีวีไทย · บันเทิง',
    type: 'hls',
    openMode: 'embed',
    url: 'https://lb1-live-mv.v2h-cdn.com/hls/ffca/mifainp/mifainp.m3u8',
    pinned: false
  },
  {
    id: 'th-gmm25',
    name: 'GMM 25',
    group: 'ฟรีทีวีไทย · บันเทิง',
    type: 'hls',
    openMode: 'embed',
    url: 'https://lb1-live-mv.v2h-cdn.com/hls/ffbf/ugvhgvh/ugvhgvh.m3u8',
    pinned: false
  },
  {
    id: 'th-nbt',
    icon: '/img/logos/nbt-2-hd.png',
    name: 'NBT 2 HD',
    group: 'ฟรีทีวีไทย · ทั่วไป',
    type: 'hls',
    openMode: 'embed',
    url: 'https://cdn-edge.iiptvcdn.com/live_event/smil:f180-054a-38d7-ce66-f7cf.smil/playlist.m3u8',
    pinned: false
  }
];

export const DEFAULT_APPS = [
  {
    id: 'app-youtube',
    name: 'YouTube Embed',
    type: 'youtube',
    openMode: 'embed',
    defaultChannelId: 'yt-bbb-60',
    pinned: false
  },
  {
    id: 'app-iptv',
    name: 'ทีวีสดไทย',
    type: 'hls',
    openMode: 'embed',
    defaultChannelId: 'th-thaipbs',
    pinned: true
  },
  {
    id: 'app-direct-video',
    name: 'Direct Video',
    type: 'video',
    openMode: 'embed',
    defaultChannelId: 'vid-bbb',
    pinned: false
  },
  {
    id: 'app-windy',
    name: 'Windy Radar',
    type: 'web',
    openMode: 'embed',
    url: 'https://embed.windy.com/embed2.html?lat=13.756&lon=100.502&detailLat=13.756&detailLon=100.502&zoom=7&level=surface&overlay=rain&product=ecmwf&menu=&message=true&marker=&calendar=now&pressure=&type=map&location=coordinates&detail=&metricWind=km%2Fh&metricTemp=%C2%B0C&radarRange=-1',
    pinned: true
  },
  {
    id: 'app-twitch',
    name: 'Twitch Live',
    type: 'twitch',
    openMode: 'embed',
    defaultChannelId: 'tw-lofi',
    pinned: false
  },
  {
    id: 'app-osm',
    name: 'OpenStreetMap',
    type: 'web',
    openMode: 'embed',
    url: 'https://www.openstreetmap.org/export/embed.html?bbox=100.38%2C13.62%2C100.68%2C13.88&layer=mapnik',
    pinned: false
  },
  {
    id: 'app-youtube-tab',
    name: 'YouTube',
    type: 'ythome',
    openMode: 'embed',
    url: 'https://www.youtube.com',
    pinned: true
  },
  {
    id: 'app-netflix-tab',
    name: 'Netflix',
    type: 'web',
    openMode: 'newtab',
    url: 'https://www.netflix.com',
    pinned: true
  },
  {
    id: 'app-disney-tab',
    name: 'Disney+',
    type: 'web',
    openMode: 'newtab',
    url: 'https://www.disneyplus.com',
    pinned: true
  },
  {
    id: 'app-prime-tab',
    name: 'Prime Video',
    type: 'web',
    openMode: 'newtab',
    url: 'https://www.primevideo.com',
    pinned: false
  },
  {
    id: 'app-plugshare',
    name: 'PlugShare',
    type: 'web',
    openMode: 'embed',
    url: 'https://www.plugshare.com',
    pinned: false
  },
  {
    id: 'app-spotify-tab',
    name: 'Spotify',
    type: 'web',
    openMode: 'newtab',
    url: 'https://open.spotify.com',
    pinned: false
  }
];

export const DEFAULT_ITEMS = [
  ...MUSIC_PRESETS,
  ...THAI_FREE_TV_CHANNELS,
  {
    id: 'yt-bbb-60',
    name: 'Big Buck Bunny 4K 60fps (YouTube)',
    group: 'YouTube',
    type: 'youtube',
    openMode: 'embed',
    url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    pinned: false
  },
  {
    id: 'yt-dev-demo',
    name: 'YouTube Official Embed Test',
    group: 'YouTube',
    type: 'youtube',
    openMode: 'embed',
    url: 'https://www.youtube.com/watch?v=M7lc1UVf-VE',
    pinned: false
  },
  {
    id: 'hls-mux-demo',
    name: 'Mux 4K HLS Test Stream',
    group: 'ทดสอบสตรีม',
    type: 'hls',
    openMode: 'embed',
    url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    pinned: false
  },
  {
    id: 'vid-bbb',
    name: 'Big Buck Bunny (MP4 Sample)',
    group: 'Direct Video',
    type: 'video',
    openMode: 'embed',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
    pinned: false
  },
  {
    id: 'tw-lofi',
    name: 'Twitch: NASA / Space',
    group: 'Twitch',
    type: 'twitch',
    openMode: 'embed',
    url: 'https://www.twitch.tv/nasa',
    pinned: false
  },
  {
    id: 'web-windy',
    name: 'Windy Rain Radar (Bangkok)',
    group: 'Web Apps',
    type: 'web',
    openMode: 'embed',
    url: 'https://embed.windy.com/embed2.html?lat=13.756&lon=100.502&detailLat=13.756&detailLon=100.502&zoom=7&level=surface&overlay=rain&product=ecmwf&menu=&message=true&marker=&calendar=now&pressure=&type=map&location=coordinates&detail=&metricWind=km%2Fh&metricTemp=%C2%B0C&radarRange=-1',
    pinned: false
  }
];

export const DEFAULT_SETTINGS = {
  renderMode: 'auto',
  theme: 'dark',
  accent: 'red',
  fontSize: 'normal',
  useNoCookie: false,
  useCorsProxy: false,
  proxyTemplate: '/api/proxy?url={url}',
  autoplay: true,
  playerWide: false,
  keepScreenAwake: true,
  ytApiKey: '',
  ytEndpoint: '/api/youtube',
  videoEndpoint: '/api/video-search',
  ytRegion: 'TH',
  googleClientId: ''
};

export const PIN_ON_UPGRADE = ['app-netflix-tab', 'app-disney-tab'];
export const REMOVE_ON_UPGRADE = ['yt-scenic'];
export const REPLACE_ON_UPGRADE = ['app-youtube-tab', 'app-iptv'];
export const SCHEMA_VERSION = 6;
