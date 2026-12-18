// Bilingual TH / EN dictionary & reactive DOM translator for BlipPlay Phase 1.
// Matches mockup/BlipPlay-mockup.html language switcher (persisted in localStorage).

const LANG_KEY = 'blipplay_lang';
const ATTRS = ['title', 'placeholder', 'aria-label'];

export const EN_DICT = {
  // Video Render Mode (Danger Zone)
  'โหมดเรนเดอร์วิดีโอ (โซนอันตราย)': 'Video Render Mode (Danger Zone)',
  'WebGL / BitmapRenderer / 2D · มีความเสี่ยงหากเปิดดูขณะขับขี่': 'WebGL / BitmapRenderer / 2D · Safety risk if watched while driving',
  'อัตโนมัติ': 'Auto',
  'คำเตือนด้านความปลอดภัย (โหมดเรนเดอร์วิดีโอ)': 'Safety Warning (Video Render Mode)',
  'การเปิดใช้งานโหมดเรนเดอร์วิดีโอ (WebGL / BitmapRenderer / 2D) สำหรับสตรีม Live TV หรือวิดีโอที่ไม่มี DRM อาจทำให้แสดงภาพวิดีโอต่อเนื่องและเพิ่มความเสี่ยงต่อการเกิดอุบัติเหตุหากคนขับละสายตาจากถนน': 'Enabling Video Render Mode (WebGL / BitmapRenderer / 2D) for Live TV or non-DRM streams may keep video visible and increase accident risk if the driver looks away from the road.',
  'เมื่อกดยืนยัน ระบบจะจำการยอมรับนี้ไว้บนอุปกรณ์นี้และไม่ถามซ้ำอีก': 'Once confirmed, this acknowledgment is saved on this device and will not be asked again.',
  'ยกเลิก': 'Cancel',
  'ฉันเข้าใจและยืนยัน': 'I Understand & Confirm',

  // Topbar & Dock
  'ออนไลน์ · พร้อมรับชม': 'Online · Ready to watch',
  'ออฟไลน์ · ใช้ข้อมูลในเครื่อง': 'Offline · Using local data',
  'เบราว์เซอร์รถ · พร้อมใช้งาน': 'Car browser · Ready',
  'สลับภาษา ไทย / English': 'Switch language Thai / English',
  'โหมดจอ กลางวัน / กลางคืน / อัตโนมัติ': 'Display mode Day / Night / Auto',
  'ตั้งค่า': 'Settings',
  'หน้าหลัก': 'Home',
  'เพลง': 'Music',
  'ทีวีสด': 'Live TV',
  'BlipPlay หน้าหลัก': 'BlipPlay Home',
  'ปิด / เปิดเสียง': 'Mute / Unmute',
  'ระดับเสียง': 'Volume',
  'ปิดเสียง': 'Muted',
  'หยุด': 'Pause',
  'เล่น': 'Play',
  'ถัดไป': 'Next',
  'ก่อนหน้า': 'Previous',
  'เพลง · เล่นอยู่เบื้องหลัง': 'Music · Playing in background',
  'วิทยุสด · เล่นอยู่เบื้องหลัง': 'Live radio · Playing in background',
  'YouTube · เล่นอยู่เบื้องหลัง': 'YouTube · Playing in background',

  // Home
  'ค้นหาเพลง วิทยุ คลิป YouTube หรือช่องทีวี': 'Search music, radio, YouTube clips or TV channels',
  'ค้นหา': 'Search',
  'ดูค้างไว้': 'Continue watching',
  'พร้อมรับชม': 'Ready to watch',
  'เล่นต่อ': 'Resume',
  'หาคลิปอื่นใน YouTube': 'Find other clips on YouTube',
  'ค้นหาใน YouTube': 'Search on YouTube',
  'เพลงและวิทยุ': 'Music and Radio',
  'ปักหมุดของฉัน': 'My pins',
  'กดค้างเพื่อแก้ไข': 'Press and hold to edit',
  'ลากเพื่อสลับ แตะ × เพื่อเอาออก · แตะที่อื่นเพื่อเสร็จ': 'Drag to reorder, tap × to remove · Tap elsewhere when done',
  'ช่อง YouTube': 'YouTube channel',
  'เพลย์ลิสต์': 'Playlist',
  'เพลย์ลิสต์ · 42 เพลง': 'Playlist · 42 tracks',
  'วิทยุสด': 'Live radio',
  'ยังไม่มีปักหมุด กด "ปักหมุดช่อง" ในหน้าเครื่องเล่น': 'No pins yet. Tap "Pin channel" in the player',
  'เอาออกจากปักหมุด': 'Remove pin',

  // Search
  'กลับ': 'Back',
  'ทั้งหมด': 'All',
  'ข่าวและทีวี': 'News and TV',
  'ข่าวและทีวีสด': 'News and Live TV',
  'เพลงและวิทยุออนไลน์': 'Music and Online Radio',
  '· รายชื่อสถานีจาก Radio Browser': '· Station list from Radio Browser',
  'ดูทั้งหมด': 'See all',
  'ต่อคิว': 'Add to queue',
  'เลื่อนไปทางซ้าย': 'Scroll left',
  'ดูเพิ่มทางขวา': 'Scroll right for more',
  'พิมพ์คำค้นหา เช่น ข่าว เพลง หรือชื่อช่อง': 'Type a search query like news, music or channel',
  'ไม่พบผลลัพธ์ในหมวดนี้': 'No results in this category',
  'กำลังค้นหา...': 'Searching...',

  // YouTube Browse
  'หน้าแรก': 'Home',
  'ยอดนิยม': 'Trending',
  'ช่องที่ปักหมุด': 'Pinned channels',
  'ดูภายหลัง': 'Watch later',
  'รถไฟฟ้า EV': 'Electric Vehicles',
  'ข่าววันนี้': "Today's News",
  'เพลงขับรถ': 'Driving Music',
  'พอดแคสต์': 'Podcast',
  'ท่องเที่ยว': 'Travel',
  'สั้นกว่า 15 นาที': 'Under 15 min',

  // Player HUD & Queue
  'ย่อ': 'Collapse',
  'กลับหน้าแรก YouTube คลิปเล่นต่อในแถบล่าง': 'Back to YouTube home, the clip keeps playing in the bottom bar',
  'ออกจากเต็มจอ กลับหน้าเครื่องเล่น': 'Exit fullscreen, back to the player',
  'ปิด': 'Close',
  'คลิปก่อนหน้า': 'Previous clip',
  'ย้อน 10 วินาที': 'Back 10 sec',
  'เล่น / หยุด': 'Play / Pause',
  'ข้าม 10 วินาที': 'Skip 10 sec',
  'คลิปถัดไป': 'Next clip',
  'ตำแหน่งคลิป': 'Clip position',
  'ความชัด': 'Quality',
  'อัตโนมัติ': 'Auto',
  'ความเร็ว': 'Speed',
  '1x ปกติ': '1x Normal',
  '360p ประหยัดเน็ต': '360p Data saver',
  'YouTube เลือกความชัดให้เองตามความเร็วเน็ต แอปภายนอกเลือกเองไม่ได้': 'YouTube chooses quality automatically based on connection speed; external apps cannot override it',
  'ค้นหาคลิปจากช่องนี้': "Search this channel's clips",
  'ปักหมุดช่อง': 'Pin channel',
  'ปักหมุดแล้ว': 'Pinned',
  'เต็มจอ': 'Fullscreen',
  'จอกว้าง': 'Widescreen',
  'แสดงคิว': 'Show queue',
  'จอกว้าง ซ่อนคิวด้านขวา': 'Widescreen, hide the queue',
  'แสดงคิวด้านขวา': 'Show the queue on the right',
  'คิวของฉัน': 'My Queue',
  'ล้างคิว': 'Clear queue',
  'เสร็จ': 'Done',
  'เล่นต่ออัตโนมัติ': 'Auto-play next',
  'เอาออกจากคิว': 'Remove from queue',
  'ลากเพื่อสลับลำดับ': 'Drag to reorder',
  'คิวว่าง กด "ต่อคิว" จากหน้าค้นหาหรือหน้า YouTube': 'Queue is empty. Tap "Add to queue" from Search or YouTube',

  // Music & Radio
  'สลับไปหน้าอื่นได้ เพลงยังเล่นต่อในแถบล่าง': 'Switch pages and music keeps playing in the bottom bar',
  'ขับรถ / Lo-Fi': 'Driving / Lo-Fi',
  'เพลงจาก YouTube': 'YouTube Music',
  'กำลังเล่น': 'Playing',

  // Live TV
  'ฟรีทีวีไทย 15 ช่อง · ไม่ต้องใช้บัญชี': '15 free Thai TV channels · no account needed',
  'แอปเพลงยังใช้ไม่ได้ในระยะนี้': 'Music apps are not available yet',
  'ต้องเชื่อมบัญชีของแต่ละแอปก่อน ซึ่งจะเปิดในระยะถัดไป ระหว่างนี้ฟังวิทยุ FM ได้ที่แท็บข้าง ๆ': 'Each app needs its account linked first, which comes in a later phase. Until then, FM radio is in the next tab.',
  'ยังไม่ได้เชื่อมบัญชี': 'No account linked',
  'ค้นหาเพลงหรือสถานีวิทยุ': 'Search music or radio stations',
  'ไม่ผูกบัญชี YouTube · ดูแบบสาธารณะ': 'No YouTube account linked · public viewing',
  'ไม่ผูกบัญชี': 'Not linked',
  'แอปนี้ไม่มีการเข้าสู่ระบบ YouTube จึงมองไม่เห็นบัญชีที่คุณใช้ในเบราว์เซอร์ (คลิปที่ค้นและเล่นเป็นแบบสาธารณะ)': 'This app has no YouTube sign-in, so it cannot see the account you use in the browser (clips you search and play are public)',
  'เปิดเครื่องเล่น YouTube': 'Open the YouTube player',
  'เปิดทีวีสด': 'Open live TV',
  'YouTube · หยุดไว้ แตะเพื่อดูต่อ': 'YouTube · paused, tap to resume',
  'ทีวีสด · แตะเพื่อดูต่อ': 'Live TV · tap to resume',
  'เปิดหน้าเพลง': 'Open music',
  'การแจ้งเตือน': 'Notifications',
  'ล้างทั้งหมด': 'Clear all',
  'ยังไม่มีการแจ้งเตือน': 'No notifications yet',
  'เมื่อสักครู่': 'Just now',
  'ข่าว': 'News',
  'บันเทิง': 'Entertainment',
  'ของฉัน': 'Mine',
  'สัญญาณไม่ดี': 'Weak signal',
  'กำลังออกอากาศ': 'On air',
  'ช่องก่อนหน้า': 'Previous channel',
  'ช่องถัดไป': 'Next channel',
  'แจ้งช่องเสีย': 'Report broken channel',
  'ลองเซิร์ฟเวอร์สำรอง': 'Try backup server',

  'ไปที่ YouTube': 'Go to YouTube',

  // Consent & PDPA
  'ก่อนเริ่มใช้ครั้งแรก': 'Before your first use',
  'อ่านข้อตกลงและวิธีดูแลข้อมูลก่อนเริ่มใช้': 'Read the terms and how we handle your data',
  'ข้อกำหนดการใช้งาน': 'Terms of Use',
  'นโยบายความเป็นส่วนตัว': 'Privacy Policy',
  'ฉบับ 1.0': 'v1.0',
  'ห้ามคนขับดูวิดีโอขณะรถวิ่ง ให้ผู้โดยสารเป็นคนดูและเลือกคลิป': 'The driver must not watch video while the car moves. Let passengers watch and pick clips',
  'รุ่นแรก (ระยะที่ 1) ใช้งานฟรีในเครื่องนี้ ยังไม่มีระบบบัญชีหรือค่าใช้จ่าย': 'Phase 1 is free to use on this device with no account or payment required',
  'คลิป YouTube และช่องทีวีเป็นของเจ้าของช่อง การใช้แอปนี้ถือว่ายอมรับข้อกำหนดของ YouTube ด้วย': 'YouTube clips and TV channels belong to their owners. Using this app means you also agree to YouTube Terms of Service',
  'ความรับผิดของเรามีเพดาน ยกเว้นเรื่องชีวิตและร่างกาย และผู้ที่ฝ่าฝืนข้อห้ามรับผิดในส่วนของตัวเอง': 'Our liability is capped, except for death or injury, and whoever breaks these rules is responsible for their own part',
  'เก็บปักหมุด คิว ภาษา และธีมไว้ในเบราว์เซอร์เครื่องนี้ ไม่เก็บรหัสผ่าน': 'Pins, queue, language and theme are stored locally in this browser; no passwords collected',
  'ไม่ขายข้อมูล และไม่ส่งข้อมูลส่วนตัวให้ผู้ลงโฆษณา': 'We never sell data or pass personal data to advertisers',
  'ส่งบันทึกข้อผิดพลาดแบบไม่ระบุตัวตนเพื่อแก้บั๊ก ดาวน์โหลดหรือลบข้อมูลในเครื่องได้เองในตั้งค่า': 'Anonymous error diagnostics help fix bugs; download or clear local data any time in Settings',
  'สแกนเพื่ออ่านฉบับเต็มบนมือถือ หรือเปิดภายหลังที่ ตั้งค่า > ข้อมูลส่วนตัว': 'Scan to read the full text on your phone, or later in Settings > Personal data',
  'ฉันยอมรับข้อกำหนดการใช้งาน': 'I accept the Terms of Use',
  'ฉันรับทราบนโยบายความเป็นส่วนตัว': 'I have read the Privacy Policy',
  'จำเป็น': 'Required',
  'ใช้ประวัติการดูในเครื่องเพื่อแนะนำคลิป': 'Use local watch history to suggest clips',
  'ไม่บังคับ · ถอนได้ทุกเมื่อในตั้งค่า': 'Optional · withdraw any time in Settings',
  'ยอมรับและเริ่มใช้': 'Accept and start',
  'เราจะบันทึกฉบับและเวลาที่คุณยอมรับไว้ในเครื่องนี้ ดูย้อนหลังหรือถอนได้ในหน้าข้อมูลส่วนตัว': 'We record the version and time you accepted on this device. View or withdraw any time in Personal data',

  // Settings & Report
  'หน้าจอและเสียง': 'Screen and sound',
  'ข้อมูลส่วนตัว (PDPA)': 'Personal data (PDPA)',
  'แจ้งปัญหา': 'Report issue',
  'เกี่ยวกับ BlipPlay': 'About BlipPlay',
  'โหมดจอ': 'Display mode',
  'อัตโนมัติ: ตามโหมดมืดของรถเมื่อเบราว์เซอร์รถบอกมา ถ้าไม่บอกจะเป็นกลางวัน 06:00–18:00': "Auto follows the car's dark mode when its browser reports it, otherwise day is 06:00–18:00",
  'โปรไฟล์และตั้งค่า': 'Profile and settings',
  'แพ็กเกจของคุณ': 'Your plan',
  'แพ็กเกจของคุณ: Free': 'Your plan: Free',
  'ระยะนี้ใช้ได้ 1 โปรไฟล์ ไม่ต้องมีบัญชี เก็บในเบราว์เซอร์ของรถคันนี้ · แตะโปรไฟล์เพื่อเลือกรูปและชื่อ': 'One profile for now, no account needed. It stays in this car\'s browser · tap the profile to pick a picture and name',
  'คนขับ': 'Driver',
  'ใช้อยู่': 'In use',
  'หลายโปรไฟล์และหลายคัน มาในระยะถัดไป': 'More profiles and cars come in the next phase',
  'แพ็กเกจ': 'Package',
  'ตอนนี้ใช้': 'Current plan:',
  '· แพ็กเกจแบบจ่ายเงินมาในระยะถัดไป': '· Paid plans come in the next phase',
  'ดูแพ็กเกจ': 'See packages',
  'แพ็กเกจปัจจุบัน': 'Current plan',
  '0 บาท · ไม่มีวันหมดอายุ': '0 THB · never expires',
  'ใช้ได้ครบทุกอย่าง ค้นหาไม่จำกัด ไม่มีโฆษณาของ BlipPlay · แพ็กเกจแบบจ่ายเงินมาในระยะถัดไป': 'Everything included, unlimited search, no BlipPlay ads · paid plans come in the next phase',
  'แพ็กเกจที่ใช้อยู่ในรถคันนี้': 'The plan this car is on',
  'ยังไม่ได้เชื่อม': 'Not linked',
  'แอปเพลง 6 แอป': '6 music apps',
  'Spotify, YouTube Music, Apple Music และอื่น ๆ · เชื่อมได้ในระยะถัดไป': 'Spotify, YouTube Music, Apple Music and more · linking comes in a later phase',
  'บัญชี YouTube': 'YouTube account',
  'บัญชีที่เชื่อมต่อ': 'Linked accounts',
  'เชื่อมหรือยกเลิกบัญชีของแอปอื่นได้ที่หน้านี้ที่เดียว BlipPlay ไม่เห็นรหัสผ่านของคุณ': 'Link or unlink your other apps here, in one place. BlipPlay never sees your passwords.',
  'วิดีโอ': 'Video',
  'แอปเพลง · เชื่อมได้ในระยะถัดไป': 'Music apps · linking comes in a later phase',
  'ยังเชื่อมไม่ได้ในระยะนี้': 'Not available in this phase',
  'จัดการบัญชี': 'Manage accounts',
  'YouTube ยังไม่ได้เชื่อม · แอปเพลงเชื่อมได้ในระยะถัดไป': 'YouTube not linked · music apps come in a later phase',
  'เชื่อมหรือยกเลิกบัญชี YouTube ได้ที่หน้าบัญชีที่เชื่อมต่อ': 'Link or unlink YouTube on the Linked accounts page',
  'เชื่อมบัญชี YouTube': 'Link YouTube account',
  'ยกเลิกการเชื่อม': 'Unlink',
  'ถูกใจ': 'Liked',
  'ถ้าเชื่อมบัญชี YouTube แอปขอสิทธิ์อ่านอย่างเดียว เก็บสิทธิ์นั้นในแท็บนี้ไม่เกินราว 1 ชั่วโมง และจำแค่ชื่อกับรูปช่อง ไม่ส่งเข้าเซิร์ฟเวอร์ของเรา': 'If you link a YouTube account, the app asks for read-only access, keeps it in this tab for about an hour at most, and remembers only the channel name and picture. Nothing goes to our server.',
  'กำลังโหลดคลิปที่ถูกใจ...': 'Loading liked videos...',
  'เชื่อมบัญชีเพื่อดูคลิปที่คุณกดถูกใจบนจอรถ BlipPlay ขอสิทธิ์อ่านอย่างเดียว ไม่โพสต์หรือกดอะไรแทนคุณ': 'Link your account to watch the videos you liked on the car screen. BlipPlay asks for read-only access and never posts or clicks anything for you.',
  'ยังเชื่อมบัญชีไม่ได้ เพราะผู้ดูแลระบบยังไม่ได้ตั้งค่า Google Client ID บนเซิร์ฟเวอร์': 'Linking is not available yet: the server has no Google Client ID set.',
  'ตอนนี้ทุกคนในรถใช้โปรไฟล์เดียวกัน ถ้าอยากเริ่มใหม่ ล้างข้อมูลในเครื่องได้ที่หน้าข้อมูลส่วนตัว': 'Everyone in the car shares one profile. To start over, clear local data on the privacy page',
  'จัดการข้อมูลในเครื่อง': 'Manage local data',
  'แผนของคุณ': 'Your plan',
  'บาท': 'THB',
  'YouTube ทีวีสด เพลงและวิทยุ ครบทุกช่อง': 'YouTube, live TV, music and radio, every channel',
  'ค้นหาได้ไม่จำกัด': 'Unlimited search',
  'ไม่มีโฆษณาของ BlipPlay': 'No BlipPlay ads',
  'ไม่ต้องมีบัญชี ข้อมูลเก็บในรถคันนี้': 'No account, data stays in this car',
  'ระยะนี้มีแพ็กเกจเดียวและใช้ได้ทุกอย่างฟรี ถ้าจะมีแพ็กเกจจ่ายเงิน เราจะแจ้งบนจอนี้ก่อนเปิดใช้': 'There is one plan for now and everything is free. Any paid plan will be announced on this screen first',
  'เจอที่หน้าไหน': 'Which page',
  'เครื่องเล่น': 'Player',
  'หลายหน้า หรือไม่แน่ใจ': 'Several pages or not sure',
  'อีเมล LINE ID หรือเบอร์โทร กรอกแบบไหนก็ได้': 'Email, LINE ID or phone, any is fine',
  'ฟังจาก': 'Listen from',
  'วิทยุ FM': 'FM radio',
  'แอปเพลง': 'Music apps',
  'แก้ไขโปรไฟล์': 'Edit profile',
  'ชื่อที่แสดง': 'Display name',
  'เลือกรูป (วาดเอง ไม่ใช่รูปคนจริง)': 'Pick a picture (drawn, not a real person)',
  'เช่น พ่อ แม่ ลูก': 'e.g. Dad, Mom, Kid',
  'โปรไฟล์': 'Profile',
  'ผู้ชายผมสั้น': 'Man, short hair',
  'ผู้หญิงผมยาว': 'Woman, long hair',
  'เด็กใส่หมวก': 'Kid with cap',
  'ยายใส่แว่น': 'Grandma with glasses',
  'ผู้ชายมีหนวด': 'Man with beard',
  'เด็กผู้หญิงผมจุก': 'Girl with buns',
  'ผู้หญิงผมบ๊อบ': 'Woman, bob',
  'หนุ่มแว่น': 'Young man, glasses',
  'วัยรุ่นใส่หูฟัง': 'Teen with headphones',
  'ตามีหนวด': 'Grandpa',
  'ผู้หญิงคลุมฮิญาบ': 'Woman in hijab',
  'ผู้หญิงหางม้า': 'Woman, ponytail',
  'กลางวัน': 'Day',
  'กลางคืน': 'Night',
  'ภาษา': 'Language',
  'ขนาดตัวอักษร': 'Text size',
  'ปกติ': 'Normal',
  'ใหญ่': 'Large',
  'กันจอดับขณะเล่น': 'Keep screen on while playing',
  'ใช้ Wake Lock ของเบราว์เซอร์': 'Uses browser Wake Lock',
  'YouTube และการเชื่อมต่อ': 'YouTube and Connection',
  'คีย์ค้นหา YouTube ส่วนกลาง': 'Shared YouTube search key',
  'พร้อมใช้งาน': 'Ready',
  'ยังไม่ได้ตั้งค่า': 'Not configured',
  'YouTube API Key ของฉัน (สำรอง)': 'My YouTube API Key (fallback)',
  'ใส่เฉพาะเมื่อโควตาส่วนกลางเต็ม': 'Optional fallback if shared quota is full',
  'บันทึก': 'Save',
  'เปิด Proxy สำหรับทีวีสด': 'Enable Live TV proxy',
  'ช่วยเปิดช่องทีวีที่ติดข้อจำกัด CORS': 'Helps play TV streams blocked by CORS',
  'รีเซ็ตค่าเริ่มต้น': 'Reset defaults',
  'ข้อมูลที่เก็บในเครื่องนี้': 'Data stored on this device',
  'ปักหมุดและคิว': 'Pins and queue',
  'ช่อง YouTube ช่องทีวี และรายการคิวในเบราว์เซอร์นี้': 'YouTube channels, TV channels and queue saved in this browser',
  'การตั้งค่าและภาษา': 'Preferences and language',
  'ธีม ภาษา ขนาดตัวอักษร และบันทึกข้อตกลง': 'Theme, language, text size and terms record',
  'รายงานข้อผิดพลาดไม่ระบุตัวตน': 'Anonymous error telemetry',
  'ส่งรหัสเครื่องสุ่มเมื่อเกิดปัญหา ไม่ส่งชื่อ อีเมล หรือคำค้นหา': 'Sends random device ID on errors; never sends name, email or search queries',
  'จัดการข้อมูลของคุณ': 'Manage your data',
  'ดาวน์โหลดข้อมูลของฉัน': 'Download my data',
  'ล้างข้อมูลทั้งหมดในเครื่องนี้': 'Clear all local data',
  'ลบแล้วกู้คืนไม่ได้ ค่าปักหมุด คิว และข้อตกลงจะถูกลบออกจากเบราว์เซอร์นี้': 'Deletion cannot be undone. Pins, queue and consent will be removed from this browser',
  'อ่านนโยบายและเงื่อนไขที่ /legal': 'Read policies and terms at /legal',
  'การยอมรับข้อตกลงของเครื่องนี้': 'Terms acceptance record on this device',
  'ถอน': 'Withdraw',
  'ดูข้อตกลงอีกครั้ง': 'Review terms again',

  // Report Form
  'แจ้งปัญหา / เสนอฟีเจอร์': 'Report issue / Suggest feature',
  'เรื่องอะไร': 'Topic',
  'เล่นไม่ได้': "Won't play",
  'ภาพ/เสียง': 'Video / Audio',
  'เสนอฟีเจอร์': 'Suggest feature',
  'เล่าสั้น ๆ': 'Short description',
  'เช่น ช่อง 3 HD ภาพค้างหลังเปลี่ยนช่อง': 'e.g. Channel 3 HD freezes after switching',
  'ให้ติดต่อกลับ': 'Contact back',
  'ไม่บังคับ': 'Optional',
  'อีเมลหรือ LINE ID': 'Email or LINE ID',
  'ส่ง': 'Send',
  'ยกเลิก': 'Cancel',
  'ส่งให้ทีมแล้ว': 'Sent to the team',
  'เก็บเลขนี้ไว้ถ้าต้องถามเรื่องนี้อีก': 'Keep this ticket number if you need to follow up',
  'กลับไปตั้งค่า': 'Back to Settings',
  'แจ้งเรื่องใหม่': 'Report another issue',
  'แนบให้ทีมอัตโนมัติ': 'Attached automatically',
  'หน้าจอและเบราว์เซอร์': 'Display and browser',
  'รุ่นแอป': 'App version',
  'รหัสคำขอล่าสุด': 'Latest request ID',
  'ไม่แนบชื่อ อีเมล ตำแหน่ง หรือคำที่คุณค้นหา': 'Does not attach your name, email, location or search queries',
  'ล้างข้อมูลทั้งหมดในเครื่องนี้?': 'Clear all local data?',
  'ล้างข้อมูล': 'Clear data',
  'ภาพปกเพลง: "Highway interchange at night" โดย aotaro (CC BY 2.0) · "Wireless Road at Night" โดย Mark Fischer (CC BY-SA 2.0) · โลโก้ช่องและแอปเป็นของเจ้าของแต่ละราย': 'Music cover photos: "Highway interchange at night" by aotaro (CC BY 2.0) · "Wireless Road at Night" by Mark Fischer (CC BY-SA 2.0) · Channel and app logos belong to their owners',
  'พิมพ์': 'Type',
  'เพื่อยืนยัน': 'to confirm',
  'ขณะขับ ให้ผู้โดยสารเป็นคนเลือกคลิป': 'While driving, let a passenger pick clips',
  'YouTube เพลงและวิทยุออนไลน์ และฟรีทีวีไทย 15 ช่อง บนจอรถ': 'YouTube, online music and radio, and 15 free Thai TV channels on your car screen',
  'อัปเดต 16 ธ.ค. 2569': 'Updated 16 Dec 2026',
  'ใช้อย่างปลอดภัย': 'Use it safely',
  'นโยบายและข้อกำหนด': 'Policy and terms',
  'เครดิต': 'Credits'
};

let currentLang = 'th';
const swapped = new Map();
let observer = null;
let rootEl = null;

export function getLang() {
  return currentLang;
}

export function t(th, en) {
  return currentLang === 'en' ? (en ?? EN_DICT[th] ?? th) : th;
}

function translateNode(node) {
  if (!node) return;
  if (node.nodeType === 3) {
    const raw = node.nodeValue || '';
    const trimmed = raw.trim();
    const en = EN_DICT[trimmed];
    if (en) {
      let next = raw.replace(trimmed, en);
      const wordChar = /[A-Za-z0-9\u0E00-\u0E7F]/;
      if (node.nextSibling && !/\s$/.test(next) && wordChar.test((node.nextSibling.textContent || '').trimStart()[0] || '')) {
        next += ' ';
      }
      if (node.previousSibling && !/^\s/.test(next) && wordChar.test((node.previousSibling.textContent || '').trimEnd().slice(-1))) {
        next = ' ' + next;
      }
      swapped.set(node, [raw, next]);
      node.nodeValue = next;
    }
    return;
  }
  if (node.nodeType !== 1) return;
  for (const attr of ATTRS) {
    const v = node.getAttribute(attr);
    const en = v && EN_DICT[v.trim()];
    if (en) {
      node.dataset['th' + attr.replace('-', '')] = v;
      node.setAttribute(attr, en);
    }
  }
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let cur;
  while ((cur = walker.nextNode())) {
    if (cur.nodeType === 3) {
      translateNode(cur);
    } else {
      for (const attr of ATTRS) {
        const v = cur.getAttribute(attr);
        const en = v && EN_DICT[v.trim()];
        if (en) {
          cur.dataset['th' + attr.replace('-', '')] = v;
          cur.setAttribute(attr, en);
        }
      }
    }
  }
}

export function initI18n(container, onLangChange) {
  rootEl = container || document.body;
  observer = new MutationObserver((mutations) => {
    if (currentLang !== 'en') return;
    for (const m of mutations) {
      if (m.type === 'characterData') translateNode(m.target);
      else m.addedNodes.forEach(translateNode);
    }
  });

  const saved = (() => {
    try {
      const urlLang = new URLSearchParams(window.location.search).get('lang');
      if (urlLang === 'en' || urlLang === 'th') return urlLang;
      return localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'th';
    } catch {
      return 'th';
    }
  })();

  setLang(saved, onLangChange);
}

export function setLang(lang, onLangChange) {
  const next = lang === 'en' ? 'en' : 'th';
  currentLang = next;
  document.documentElement.lang = next;
  observer?.disconnect();

  if (rootEl) {
    if (next === 'en') {
      translateNode(rootEl);
      observer?.observe(rootEl, { subtree: true, childList: true, characterData: true });
    } else {
      swapped.forEach(([th, en], node) => {
        if (node.nodeValue === en) node.nodeValue = th;
      });
      swapped.clear();
      rootEl.querySelectorAll('[data-thtitle],[data-thplaceholder],[data-tharialabel]').forEach((el) => {
        for (const attr of ATTRS) {
          const k = 'th' + attr.replace('-', '');
          if (el.dataset[k]) {
            el.setAttribute(attr, el.dataset[k]);
            delete el.dataset[k];
          }
        }
      });
    }
  }

  document.querySelectorAll('#lang-seg button').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.l === next));
  });

  try {
    localStorage.setItem(LANG_KEY, next);
  } catch { /* ignore */ }

  onLangChange?.(next);
}
