# BlipPlay — In-Car Web App Hub & Video Player *(ตระกูล Stax OS เดิมชื่อ Blip OS · เดิมชื่อ Drive Cast)*

หน้าตา (UI Mockup): [../mockup/BlipPlay-mockup.html](../mockup/BlipPlay-mockup.html) · โลโก้และแนวทางแบรนด์: [../assets/BlipPlay-logo-v2-red.html](../assets/BlipPlay-logo-v2-red.html) · เอกสารระบบทั้งหมด: [../docs/README.md](../docs/README.md) · บันทึกการเปลี่ยนแปลง: [CHANGELOG.md](CHANGELOG.md)

เว็บแอปหน้าเดียวสำหรับเบราว์เซอร์ Chromium ในรถ (เช่น Tesla ที่ต่อ Wi-Fi หรือ Hotspot และเปิด `Remain Connected in Drive`) ใช้ค้นหาและเล่นคลิป YouTube ในจอเดียว ดูทีวีสดจากลิงก์ HLS (`.m3u8`) และเปิดแอปที่ปักหมุดไว้ ส่วนเว็บที่มี DRM อย่าง Netflix หรือ Disney+ จะเปิดในแท็บใหม่ให้เอง

## ใช้งาน

หน้าหลักมีแค่ 2 ส่วน คือช่องค้นหากับ "แอปของฉัน" ส่วนที่ใช้ไม่บ่อยย้ายไปอยู่ใน "จัดการ" และ "ตั้งค่า"

- **YouTube ในแอป**: แตะแอป "YouTube" ที่หน้าหลักเพื่อดูคลิปมาแรงในประเทศไทย ทุกอย่างเปิดในจอ BlipPlay ไม่ต้องออกไปเว็บ YouTube
  - แตะชื่อช่องใต้คลิป หรือวางลิงก์ช่อง เช่น `youtube.com/@ThaiPBS` จะได้หน้าช่องที่มีรูปช่อง จำนวนผู้ติดตาม และคลิปล่าสุด กด "ปักหมุดช่องไว้หน้าหลัก" แล้วช่องนั้นจะอยู่ใน "แอปของฉัน"
  - เล่นคลิปจากรายการไหน รายการนั้นจะกลายเป็น "ถัดไป" ทางขวาของจอเล่น พอคลิปจบแอปจะเล่นคลิปถัดไปเอง และปุ่มก่อนหน้า/ถัดไปก็เดินตามรายการนี้
  - ถ้าเจ้าของคลิปไม่อนุญาตให้เล่นนอก YouTube แอปจะขึ้นหน้าบอกพร้อมปุ่มเปิดในแท็บใหม่
- **บัญชี YouTube** (ไอคอนรูปคนที่แถบบน) มี 2 วิธี ใช้คู่กันได้:
  1. **เข้าสู่ระบบ YouTube ในเบราว์เซอร์รถ**: แอปเปิดหน้าเข้าสู่ระบบของ YouTube ในแท็บใหม่ และปิดโหมด youtube-nocookie ให้ เพื่อให้คลิปที่เล่นในแอปใช้บัญชีของคุณ (เช่น Premium) ได้ผลหรือไม่ขึ้นกับว่าเบราว์เซอร์ยอมส่งคุกกี้ของ YouTube ให้คลิปที่ฝังหรือเปล่า แอปตรวจเรื่องนี้เองไม่ได้
  2. **เชื่อม Google กับ BlipPlay**: Google เปิดหน้าต่างเข้าสู่ระบบของ Google เอง พอเข้าแล้ว แอป YouTube จะมีแท็บ "ช่องที่ติดตาม", "เพลย์ลิสต์" และ "ถูกใจ" แอปขอสิทธิ์อ่านอย่างเดียว (`youtube.readonly`) ไม่เห็นรหัสผ่าน และเก็บ token ไว้ในหน่วยความจำเท่านั้น (ปิดหน้าแล้วต้องเข้าใหม่)
  - ประวัติการดู, รายการ "ดูภายหลัง" และหน้าแนะนำเฉพาะบัญชี YouTube ไม่เปิดให้แอปภายนอกดึง จึงไม่มีในแอป
- **ช่องค้นหา**: พิมพ์แล้วจะมีรายการแนะนำเด้งลงมาแบบ Google ได้แก่ คำที่พิมพ์, คำที่เคยค้น และแอปหรือช่องที่ชื่อตรงกัน ใช้ลูกศรขึ้นลงแล้วกด Enter หรือแตะเลือกก็ได้ รายการแนะนำไม่เรียก API จึงไม่เสียโควตา
- **ผลค้นหาแบบ Google Video**: กด "ค้นหา" แล้วจะได้รายการคลิปจาก YouTube ก่อน แต่ละแถวมีรูปตัวอย่าง ความยาว ช่อง และวันที่ แตะแถวไหนก็เล่นในจอแอป ถ้าเว็บนี้ยังไม่ได้ตั้งคีย์ YouTube แต่ตั้งคีย์ Brave ไว้ จะได้วิดีโอจากทุกเว็บแทน
  - YouTube เล่นผ่านเครื่องเล่นแบบฝัง ส่วน Vimeo กับ Dailymotion แอปแปลงเป็นลิงก์เครื่องเล่นแบบฝังของเว็บนั้นให้
  - Facebook, TikTok, Instagram และ X บล็อกการฝัง แอปจึงเปิดในแท็บใหม่
  - ถ้าเป็นผลจาก YouTube แตะชื่อช่องเพื่อดูคลิปล่าสุดของช่องนั้นได้ และมีปุ่ม "เปิดใน Google Video" ให้เปิดคำค้นเดียวกันในแท็บใหม่
- **ไอคอนแอป**: แต่ละแอปแสดงไอคอนของเว็บนั้นเอง ดึงจากบริการ favicon ของ Google คลิป YouTube ที่ปักหมุดไว้จะใช้รูปตัวอย่างของคลิป ช่องทีวีที่นำเข้าจาก `.m3u` ใช้โลโก้จาก `tvg-logo` และใส่ลิงก์รูปเองได้ในหน้าเพิ่ม/แก้ไข ถ้ารูปโหลดไม่ขึ้น แอปจะกลับไปใช้ไอคอนเส้นสีเทาแทน
- **หน้าเว็บในแอป**: เว็บที่ยอมให้ฝังจะเปิดในจอแอป และมีปุ่มโหลดใหม่กับปุ่มเปิดแท็บใหม่ที่แถบบน แต่แอปนี้เป็นหน้าเว็บ จึงฝังเว็บที่บล็อก iframe ไม่ได้
- **ทีวีสด / IPTV**: วางลิงก์ `.m3u8` แอปจะเล่นใน `<video>` ผ่าน hls.js โดยไม่ใช้ iframe ช่องสดจะขึ้นป้าย LIVE ถ้าวางลิงก์เพลย์ลิสต์ `.m3u` แอปจะนำเข้าทุกช่องให้
- **Netflix / Disney+ / Prime Video**: Netflix กับ Disney+ อยู่หน้าหลักตั้งแต่แรก แตะแล้วเปิดแท็บใหม่ (รายชื่อเว็บที่ต้องเปิดแท็บใหม่อยู่ใน `NEW_TAB_HOSTS` ของ `public/js/url-parser.js`)
- **จัดการ**: แตะหมุดหน้าแต่ละรายการเพื่อเลือกว่าจะแสดงที่หน้าหลักหรือไม่ ในหน้านี้ยังเพิ่ม แก้ไข และลบได้ รวมถึงนำเข้า IPTV และสำรองข้อมูล
- **กันหน้าจอดับ**: เปิดเองอัตโนมัติขณะเล่น (ต้องเป็น HTTPS) และปิดได้ในหน้าตั้งค่า

## ตั้งค่าการค้นหา

แอปใช้ YouTube เป็นหลัก ส่วน Brave ใช้เมื่อยังไม่ได้ตั้งคีย์ YouTube:

| แบบ | ใช้กับ | ตั้งค่าอย่างไร |
|---|---|---|
| YouTube (หลัก) | คลิปมาแรง, ค้นหา (เฉพาะคลิปที่ฝังได้ `videoEmbeddable=true`), หน้าช่อง | ใส่ YouTube API Key ในหน้าตั้งค่า หรือตั้ง `YOUTUBE_API_KEY` บนเซิร์ฟเวอร์ ซึ่งแอปจะเรียกผ่าน `/api/youtube` (เปลี่ยนได้ใน ตั้งค่า > ขั้นสูง) |
| วิดีโอจากทุกเว็บ (Brave Search) | ค้นหา เมื่อไม่มีคีย์ YouTube | ตั้ง `BRAVE_SEARCH_API_KEY` บนเซิร์ฟเวอร์ (Render หรือ Vercel) แอปจะเรียก `/api/video-search` เอง |

**เชื่อม Google กับ BlipPlay** ต้องมี OAuth Client ID ซึ่งสร้างเองฟรีใน Google Cloud (ตรวจขั้นตอนเมื่อ 2026-12-12 จาก https://support.google.com/cloud/answer/15549257):
1. เปิด Google Cloud Console แล้วเลือกโปรเจกต์เดียวกับ YouTube API Key ไปที่ Google Auth Platform ถ้ายังไม่เคยใช้ ระบบจะให้ลงทะเบียนแอปก่อน (ชื่อแอป, อีเมลติดต่อ, ผู้ใช้แบบ External)
2. ที่หน้า Audience ปล่อยสถานะเป็น Testing แล้วเพิ่มอีเมล Google ของคุณใน Test users (ใช้เองไม่กี่คนไม่ต้องส่งให้ Google ตรวจ)
3. ที่หน้า Clients กด Create client เลือก Web application แล้วใส่โดเมน BlipPlay ใน Authorized JavaScript origins เช่น `https://blipplay.onrender.com` (ต้องเป็น https ยกเว้น localhost และใส่แค่โดเมน ไม่ใส่ path)
4. คัดลอก Client ID (ลงท้ายด้วย `.apps.googleusercontent.com`) ไปตั้งเป็น `GOOGLE_CLIENT_ID` บน Render/Vercel หรือใส่ในหน้าตั้งค่าของแอป Client ID ไม่ใช่ความลับ และแอปนี้ไม่ใช้ Client secret

โควตา YouTube ต่อวันมี 10,000 หน่วย: การค้นหา 1 ครั้งใช้ 100 หน่วย ส่วนเปิดคลิปมาแรงหรือหน้าช่องใช้ครั้งละ 1–2 หน่วย (หน้าช่องดึงคลิปจากรายการอัปโหลดของช่อง ซึ่งถูกกว่าการค้นหา)

เหตุที่ไม่ใช้ Google: Custom Search JSON API ของ Google ปิดรับผู้ใช้ใหม่แล้ว และจะปิดบริการวันที่ 1 มกราคม 2027 (ตรวจเมื่อ 2026-12-12) ส่วน Brave Search API มีเครดิตฟรีเดือนละ $5 แต่ต้องผูกบัตรเครดิต (ตรวจเมื่อ 2026-12-12 ราคาอาจเปลี่ยน ให้ดูหน้า pricing ของ Brave อีกครั้ง) สมัครได้ที่ https://brave.com/search/api

YouTube API: สร้างคีย์ได้ใน Google Cloud Console โดยเปิดใช้ YouTube Data API v3 ก่อน ถ้าใส่คีย์ในแอป ควรจำกัด HTTP referrers ให้เป็นโดเมนเว็บของคุณ เซิร์ฟเวอร์จะเก็บผลค้นหาซ้ำไว้ 10 นาทีเพื่อประหยัดโควตาและเครดิต

## โครงสร้างโปรเจกต์

| ไฟล์ | หน้าที่ |
|---|---|
| `public/index.html` | หน้าแอปทั้งหมด (ช่องค้นหา, แอปของฉัน, จอเล่น, หน้าต่างจัดการและตั้งค่า) และชุดไอคอน |
| `public/css/tokens.css` · `styles.css` | สี ขนาด ระยะห่าง (ธีมกลางคืน/กลางวัน) และ layout แนวนอน |
| `public/js/app.js` | ตัวควบคุมหลัก: ช่องค้นหา, แอปของฉัน, จอเล่น, จัดการแอปและช่อง |
| `public/js/search-view.js` | YouTube ในแอป: คลิปมาแรง, ผลค้นหาแบบ Google Video, หน้าช่อง, โหลดเพิ่ม และส่งรายการไปเป็น "ถัดไป" |
| `public/js/suggest.js` | รายการแนะนำใต้ช่องค้นหา (คำที่เคยค้น, แอปที่ชื่อตรงกัน) |
| `public/js/app-icon.js` | เลือกไอคอนของแอป: รูปที่ตั้งเอง, รูปตัวอย่าง YouTube, favicon ของเว็บ หรือไอคอนเส้น |
| `public/js/video-search-api.js` | สร้างคำขอและแปลงคำตอบของ Brave Video Search |
| `public/js/search-client.js` | เรียก YouTube Data API (คีย์ในแอป หรือผ่าน `/api/youtube`) และค้นวิดีโอทุกเว็บผ่าน `/api/video-search` |
| `public/js/youtube-api.js` | สร้างคำขอ ตรวจคำขอ และแปลงคำตอบของ YouTube API (ใช้ร่วมกันทั้งเบราว์เซอร์และเซิร์ฟเวอร์) |
| `public/js/player.js` | เครื่องเล่น: YouTube iframe + IFrame API (รู้ว่าคลิปจบเพื่อเล่นคลิปถัดไป), HLS (hls.js), วิดีโอ MP4, เว็บแอป iframe |
| `public/js/url-parser.js` | แยกประเภทลิงก์, เว็บที่ต้องเปิดแท็บใหม่, อ่านไฟล์ `#EXTM3U` |
| `public/js/storage.js` · `default-config.js` | บันทึกข้อมูลลง `localStorage` และรายการเริ่มต้น |
| `public/js/ui.js` | ตัวช่วย DOM (ไอคอน, toast, modal) |
| `public/js/google-auth.js` | เข้าสู่ระบบด้วย Google (Google Identity Services, สิทธิ์อ่าน YouTube อย่างเดียว, token อยู่ในหน่วยความจำ) |
| `api/config.js` | ส่งค่าสาธารณะให้เบราว์เซอร์ (`GOOGLE_CLIENT_ID`) |
| `api/youtube.js` | Serverless Endpoint ส่งต่อคำขอ YouTube Data API (search, videos, channels, playlistItems เท่านั้น) โดยคีย์อยู่ฝั่งเซิร์ฟเวอร์ |
| `api/video-search.js` | Serverless Endpoint ค้นวิดีโอทุกเว็บผ่าน Brave Search (คีย์อยู่ฝั่งเซิร์ฟเวอร์) |
| `api/proxy.js` | CORS Proxy สำหรับสตรีม `.m3u8` ที่ต้นทางไม่เปิด CORS |
| `server.js` | เซิร์ฟเวอร์ Node ไม่มี dependency: เสิร์ฟ `public/` และ 4 route ใน `api/` และอ่านคีย์จาก `.env` ตอนรันในเครื่อง |
| `.env.example` | รายชื่อคีย์ที่ใช้ คัดลอกเป็น `.env` แล้วใส่ค่า |
| `public/js/settings-view.js` | หน้าต่างตั้งค่า (คีย์ YouTube, ทดสอบการค้นหา, ตัวเลือกขั้นสูง, สถานะเบราว์เซอร์) |
| `public/js/account.js` | หน้าต่างบัญชี: เข้าสู่ระบบ YouTube ในเบราว์เซอร์ และเชื่อม Google กับ BlipPlay |
| `public/pair.html` · `admin.html` · `legal.html` | หน้าจับคู่ QR บนมือถือ (`/pair` ปิดในระยะที่ 1), แดชบอร์ดผู้ดูแล (`/admin`) และนโยบาย PDPA/ข้อกำหนด (`/legal`) |
| `src/lib/phase.js` | สวิตช์ระยะงาน `BLIPPLAY_PHASE` (ไม่ตั้ง = 1) ระยะที่ 1 ปิดระบบมือถือทั้งชุด คือจับคู่ QR · session · ซิงก์ · `/pair` ตอบ 404 ตั้งเป็น `2` เพื่อเปิดกลับ โค้ดยังอยู่ครบ |
| `public/js/screen-fit.js` | ปรับขนาดหน้าจอตามจอจริง: จอนอนย่อขยายจากแบบ 1360×826 (0.85–2.5 เท่า) จอตั้งและมือถือเรียงเป็นคอลัมน์เดียว แล้วติดป้าย `data-fit-*` บน `<html>` ให้ CSS ใช้ |
| `src/lib/` (`b2-s3.js`, `logger.js`, `store.js`, `http.js`, `notify.js`) | Backblaze B2 S3 client (SigV4), Structured logger, JSON store + B2 sync, Cookie Session/Rate limit และแจ้งเตือน Webhook |
| `src/db/migrations/001_init.sql` | สคีมา PostgreSQL สำหรับย้ายขึ้นฐานข้อมูลจริงเมื่อพร้อมตั้ง `DATABASE_URL` |
| `tests/` | ทดสอบตัวแยกลิงก์, การค้นหา YouTube, การค้นวิดีโอทุกเว็บ และค่าหน้าจอที่ต้องตรง mockup (`ui-parity.test.mjs`) |
| `scripts/check-streams.mjs` | ตรวจว่าสตรีมวิทยุและทีวีสดทุกช่องยังตอบอยู่ และโหลดทันเล่นไหม (`npm run check:streams` ต้องต่อเน็ต) |
| `scripts/avatars/draw_anime.py` | วาดรูปโปรไฟล์ทั้ง 12 แบบ (อนิเมะแบบ chibi) ลง `public/img/avatars/` (`python scripts/avatars/draw_anime.py`) · รูปทรงพื้นฐานอยู่ใน `scripts/avatars/avatar_shapes.py` |
| `tests/e2e/test_car_ui.py` | ทดสอบในเบราว์เซอร์จริงที่ 1360×826: หน้ายอมรับ โลโก้ ไม่มีหน้าไหนเลื่อน ปุ่มเครื่องเล่น การล้างข้อมูล ภาษาอังกฤษ ตำแหน่งกล่องเทียบ mockup แตะจอแล้วปุ่มหาย ป้าย Auto และกดปุ่มได้ทุกปุ่มบนจอ 8 ขนาด |
| `tests/e2e/visual_diff.py` | ถ่ายภาพ mockup กับแอปทีละหน้าแล้วเทียบทีละพิกเซล ได้สัดส่วนที่ต่างและภาพจุดต่างสีแดงใน `_to_delete/visual-diff/` ตกเมื่อหน้าไหนต่างเกินเพดานใน `visual-limits.json` (`npm run test:visual`) |

## รันในเครื่อง

```powershell
cd "C:\_DATA\Personal\Work\_KK\Blip Play - In-car web app hub and video player\blipplay"
copy .env.example .env    # ครั้งแรกครั้งเดียว แล้วใส่คีย์ใน .env
npm test
npm run test:e2e        # ต้องมี Python, pip install playwright และ Google Chrome
npm run test:visual     # เทียบภาพกับ mockup ต้องมี pillow ด้วย
npm run dev
```

เปิด `http://localhost:3000` · `server.js` อ่านคีย์จากไฟล์ `.env` เอง (ต้องใช้ Node 20.12 ขึ้นไป) ไฟล์ `.env` ถูกกันไว้ใน `.gitignore` จึงไม่หลุดขึ้น GitHub ส่วนบน Render ไม่มีไฟล์นี้ ให้ใส่คีย์ชื่อเดียวกันในหน้า Environment ของ service แทน

## Deploy บน HTTPS

**Render (แนะนำ เพราะมี API ฝั่งเซิร์ฟเวอร์ครบ)**: ใช้ไฟล์ `render.yaml` ในโฟลเดอร์นี้ (Blueprint)
1. merge งานเข้า `main` แล้ว push ขึ้น GitHub เพราะ Blueprint ผูกกับ branch `main` และ deploy เองทุก commit ที่เข้า `main`
2. ใน Render Dashboard เลือก New → Blueprint แล้วเลือก repo นี้ Render จะสร้าง web service ชื่อ `blipplay` แผน Free ที่ภูมิภาค Singapore
3. ตอนสร้าง Render จะถามค่าที่เป็นความลับ ให้พิมพ์ในหน้านั้นเอง: `YOUTUBE_API_KEY` (ต้องมี) · `BRAVE_SEARCH_API_KEY` · `GOOGLE_CLIENT_ID` · `ALERT_WEBHOOK_URL` · ค่า `B2_*` (ไม่บังคับ แต่ถ้าไม่ใส่ ข้อมูลที่บันทึกบนเซิร์ฟเวอร์จะหายทุกครั้งที่ deploy) · `ADMIN_TOKEN` Render สุ่มให้เอง ดูค่าได้ในหน้า Environment
4. deploy เสร็จแล้วเปิด `https://<ชื่อ service>.onrender.com/api/health` ต้องได้ `"ok":true` และ `commit` ตรงกับ commit ล่าสุดของ `main`
5. ถ้าใช้ปุ่มเชื่อม Google ให้เพิ่มโดเมน onrender.com ใน Authorized JavaScript origins ของ Client ID

แผน Free หลับเมื่อไม่มีคนใช้ 15 นาที เปิดครั้งแรกหลังหลับรอราว 1 นาที ถ้าจะใช้กับลูกค้าจริงให้เปลี่ยน `plan` ใน `render.yaml` เป็นแผนจ่ายเงินหลังตั้งงบรายเดือนแล้ว

**Vercel**: import repo (Framework Preset: Other, Output Directory: `public`) แล้วตั้ง `YOUTUBE_API_KEY`, `BRAVE_SEARCH_API_KEY` และ `GOOGLE_CLIENT_ID` ใน Environment Variables ไฟล์ใน `api/` จะกลายเป็น route `/api/...` เอง

**Cloudflare Pages / Render Static Site**: Build command เว้นว่าง, Output directory `public` ไม่มี Endpoint จึงค้นได้เฉพาะ YouTube โดยใส่ API Key ในหน้าตั้งค่าของแอป

## ข้อควรรู้เรื่องเบราว์เซอร์ในรถ

- **YouTube Error 101 / 150**: เจ้าของคลิปปิดการฝัง แอปมีปุ่มเปิดในแท็บใหม่ให้ ผลค้นหาในแอปกรองคลิปพวกนี้ออกแล้ว
- **YouTube Error 153**: เกิดเมื่อหน้าเว็บส่ง `Referrer-Policy: no-referrer` โปรเจกต์นี้ตั้ง `strict-origin-when-cross-origin` ไว้ทั้งใน `<meta>`, `server.js`, `vercel.json` และ `public/_headers`
- **ลิงก์ `http://` บนหน้า `https://`**: เบราว์เซอร์บล็อก (Mixed Content) ให้ใช้ลิงก์ `https://` หรือเปิด CORS Proxy ในตั้งค่า
- ใช้ภาพและเสียงที่ไม่รบกวนการขับ และทำตามกฎจราจรในพื้นที่


## โหมดขับขี่ (JSMpeg Driving Mode บน Render Docker)

เพื่อหลีกเลี่ยงการบล็อกแท็ก `<video>` ของเบราว์เซอร์ในรถยนต์ขณะรถวิ่ง ระบบรองรับโหมด **`jsmpeg`** ที่วาดภาพลง `<canvas>` โดยไม่ใช้ `<video>`:

* **ตัวดึงสตรีม YouTube (`youtubei.js`):** ดึงลิงก์ DASH โดยตรงผ่าน Innertube API ใน Node.js (~0.3–1 วินาที) โดยบังคับเลือกโคเดก **H.264 (`avc1`)** + **AAC (`mp4a`)** เพื่อลดภาระ CPU (ไม่ใช้โปรแกรมภายนอกแยกต่างหาก)
* **Progressive Temp File Buffer (`/tmp/blipplay-stream-cache`):** โหลดไฟล์ผ่าน Node `fetch()` ลงบัฟเฟอร์ชั่วคราวแล้วป้อนเข้า `ffmpeg` ไปพร้อมกัน ช่วยตัดปัญหา `HTTP 403` และทำให้การลาก Seeker, Pause/Resume หรือเปลี่ยนความเร็วทำได้ใน ~0.2–0.5 วินาที
* **Queue Pre-warming (`/api/stream/prewarm`):** แอบเตรียมและแคชคลิปถัดไปในคิวไว้ล่วงหน้าหลังคลิปปัจจุบันเริ่มเล่น ช่วยให้กดข้ามคลิปถัดไปได้เร็วขึ้นมาก
* **Prepare & Real Errors (`/api/stream/prepare`):** ตรวจสอบความพร้อม, คืนค่า `durationSec`, และส่งข้อความ error จริงจากเซิร์ฟเวอร์กลับไปแสดงบนหน้าจอทันที
* **ภาพ (`/ws/video`) & เสียง (`/api/stream/audio`):** `ffmpeg` แปลงภาพเป็น `mpeg1video` (`mpegts`) คุมจังหวะด้วย `realtime=speed=1` และแยกเสียงเป็น MP3 โดยฝั่ง Client เริ่มเสียงตอนถอดรหัสภาพ 2 เฟรมแรกพร้อมแสดงปก/Freeze Frame ใต้ตัวหมุนโหลด (`.bp-loader`)

### ปุ่มปรับความชัด (`360p / 480p / 720p`), ความเร็ว (`0.75x–2x`) และแถบ Seeker
* **ความชัด:** กดปุ่ม **ความชัด** บนหน้าเล่นเพื่อเลือก `360p` (ประหยัดเน็ต), `480p` (แนะนำ), หรือ `720p` (คมชัด)
* **ความเร็ว & Seeker:** รองรับ `0.75x`, `1x`, `1.25x`, `1.5x`, `2x` (`setpts`/`atempo`) และลากแถบเวลา (`-ss`) โดยค้างภาพเฟรมล่าสุด (Freeze Frame) ไว้ขณะสลับ
* **Live TV:** เป็นการออกอากาศสด จึงคงความเร็วที่ `1x`

### การ Deploy บน Render และการรันในเครื่อง
* **บน Render:** ใช้ `Dockerfile` และ `render.yaml` (`runtime: docker`) ซึ่งติดตั้ง `ffmpeg` และแพ็กเกจ `youtubei.js` ให้อัตโนมัติ (ตั้งค่า `YT_COOKIE` เพิ่มเติมได้หาก IP คลาวด์ติด Bot check และปรับ `STREAM_CACHE_MAX_MB` ได้ตามขนาดดิสก์)
* **บนเครื่อง Windows (localhost):** ติดตั้งเพียง **`ffmpeg`** (`winget install Gyan.FFmpeg`) แล้วรัน `npm install` และ `npm run dev`
