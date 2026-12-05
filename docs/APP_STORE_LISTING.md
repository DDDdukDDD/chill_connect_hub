# App Store listing (iPhone + iPad)

For App Store Connect → Chillwaa → the 1.0 version page. First draft 2026-11-19, checked again against the code
2026-12-02 (chat, memories, analytics, Apple's current age questions). Character limits are Apple's; the counts were
checked with a script (Thai vowel and tone marks count as characters). Only features that exist are named.

**Version 1.0, build 18, was submitted for review on 2026-12-03** (Thailand only, free, 18+, manual release)
and **approved** (owner, 2026-12-05). It reaches the store when the owner presses Release This Version. Later versions are
reviewed too: keep the demo account, its password and some open ตี้ for them.

## Must be live before submitting

Found on 2026-12-02 while checking the answers below against the code, and fixed the same day (BE-519): a report button on
memories and their comments (1.2), the "ฉบับร่าง" label off the terms (2.1(a)), the privacy policy covering chat, memories
and photo locations, memory photos deleted with the account (5.1.1(v)), and "Apple is not a sponsor" in the terms (5.3.2).
They are website changes, so no new app build is needed, but the reviewer sees the live site:

- [x] Migrations **0077** and **0078** on live: the owner sent a report on a memory and used chat, both work (2026-12-03).
- [x] BE-519 merged to `main` and deployed (checked 2026-12-03).
- [x] On live a memory shows **รายงาน**, and `/legal` says "ปรับปรุงล่าสุด 2 ธันวาคม 2569" (checked 2026-12-03, signed out).
- [x] Real ตี้ open on live: 3 on 2026-12-03 (4, 20 and 26 December). An empty ตี้ page can come back as incomplete (2.1),
  so keep some open, dated after the review, for every later submission too.

A lawyer has not reviewed the terms and policy yet (LAUNCH_CHECKLIST).

## Text

**Name** (30): `Chillwaa`

**Subtitle** (30): `โซเชียลคนชอบออกไปใช้ชีวิต`

**Promotional text** (170, can change any time without review):
```
วันหยุดนี้ไปไหนดี? หาที่เที่ยว อีเวนต์ และชาเลนจ์ที่ใช่ ชวนเพื่อนไปด้วยกัน แล้วเก็บไว้เป็นความทรงจำ ให้ทุกการออกไปใช้ชีวิตมีความหมาย
```

**Description** (4,000):
```
Chillwaa คือโซเชียลสำหรับคนชอบออกไปใช้ชีวิต ที่ทำให้ทุกการออกไปข้างนอกมีความหมาย ไม่ว่าจะไปคนเดียว ไปกับแก๊ง หรืออยากเจอเพื่อนใหม่ที่ชอบอะไรเหมือนกัน

ตี้
หาตี้เล็กๆ ที่ชอบแบบเดียวกัน วิ่ง เดินป่า บอร์ดเกม คาเฟ่ ดนตรี และอีกเยอะ หรือตั้งตี้เองแล้วชวนเพื่อนมาด้วย มีที่นั่งจำกัด จุดนัดชัดเจน และแชตกลุ่มไว้คุยกันก่อนวันจริง

อีเวนต์
เทศกาล งานแฟร์ คอนเสิร์ต งานวิ่ง และกีฬา รวมไว้ในที่เดียว บันทึกงานที่สนใจ แล้วชวนเพื่อนไปด้วยกัน

ที่เที่ยว
ที่เที่ยว คาเฟ่ และร้านทั่วไทย แยกตามสาย ทะเล ภูเขา คาเฟ่ ศิลปะ สายมู และอื่นๆ พร้อมเวลาเปิดและเรื่องเล่าของแต่ละที่

ชวนไป และแชต
เจอที่ที่อยากไป กดชวนเพื่อนได้เลย แต่ละแผนมีห้องแชตของตัวเอง เลือกวันที่ว่างตรงกัน ส่งรูปและสติกเกอร์ หรือคุยกับเพื่อนสองคนก็ได้ คนแปลกหน้าทักมาไม่ได้

ชาเลนจ์
ทำชาเลนจ์ทีละขั้น เก็บ XP และป้าย แล้วแลกของรางวัล ทุกการออกไปจริงนับเป็นความคืบหน้า

โมเมนต์
โพสต์รูปหรือคลิปสั้นจากที่ที่ไปมา แท็กสถานที่และเพื่อน แล้วดูว่าเพื่อนๆ กำลังออกไปใช้ชีวิตที่ไหนกันบ้าง

ความทรงจำ
รวมรูปและคลิปจากทริปเป็นเรื่องเล่าเต็มจอ เรียงตามวันและเมือง ใส่เพลงได้ เลือกได้ว่าจะให้ทุกคนดู เฉพาะผู้ติดตาม หรือเก็บไว้ดูคนเดียว

Circles
แถววงกลมบนหน้าหลักที่บอกว่าเพื่อนทำชาเลนจ์อะไรสำเร็จ หรือเพิ่งไปตี้ไหนด้วยกัน กดชื่นชม หรือกดทำด้วยกันได้ในแตะเดียว

ปลอดภัยไว้ก่อน
สมาชิกต้องอายุ 18 ปีขึ้นไป ต้องยืนยันบัญชีก่อนโพสต์ แชต หรือตั้งตี้ รายงานหรือบล็อกคนที่ไม่เหมาะสมได้ทุกเมื่อ และทีมงานตรวจทุกรายงาน

แจ้งเตือนเมื่อมีคนติดตาม คอมเมนต์ ทักแชต หรือมีความเคลื่อนไหวในตี้ที่คุณเข้าร่วม เข้าสู่ระบบได้ด้วย Apple, Google, Facebook, LINE หรืออีเมล

ข้อตกลงการใช้งานและนโยบายความเป็นส่วนตัว: https://www.chillwaa.com/legal
```
"คนตั้งตี้ต้องยืนยันตัวตน" was changed on 2026-12-02: until an SMS provider is connected, live checks only a confirmed
email (`organizerNeeds`, `lib/members/trust.ts`), so the store text must not promise an identity check.

**Keywords** (100, comma separated, no spaces after commas; words in the name or subtitle are not repeated):
```
ตี้,หาเพื่อน,เพื่อนใหม่,เที่ยว,คาเฟ่,อีเวนต์,งานวิ่ง,ชาเลนจ์,ที่เที่ยว,กิจกรรม,เดินป่า,บอร์ดเกม
```

**What's New:** not asked for version 1.0.

**URLs**
- Support URL: `https://www.chillwaa.com/about` (its "ติดต่อเรา" part lists hello@ and privacy@chillwaa.com, BE-433).
- Marketing URL (optional): `https://www.chillwaa.com`
- Privacy Policy URL: `https://www.chillwaa.com/legal?tab=privacy`

**Copyright**: `2026 [ชื่อเจ้าของหรือบริษัท]`

**Category**: primary **Social Networking**, secondary **Lifestyle**.

**Version release:** **Manually release this version** (owner 2026-11-29: approval waits until launch day).

## Age rating

App Information → Age Ratings → Set Up Age Ratings. Questions are Apple's as read on 2026-12-02. The answers below should
work out to **13+**. Our terms require 18, so in the last step ("Age Categories and Override") choose **Override to Higher
Age Rating → 18+**. Apple requires the override when an app's own terms set a higher minimum age.

| Question | Answer | Why |
| :--- | :--- | :--- |
| Parental Controls | No | None |
| Age Assurance | No | Members tick that they are 18; nothing checks it |
| Unrestricted Web Access | No | The app opens only www.chillwaa.com; outside links open the system browser |
| User-Generated Content | **Yes** | Posts, clips, comments, memories, profiles |
| Social Media | **Yes** | Feed, following, likes |
| Messaging and Chat | **Yes** | Group chat and one-to-one chat with friends |
| Shared Location | No | A member's live position is never shown to others |
| Advertising | **No, only while no paid slot is running** | Staff can place a sponsored card on list pages (`app.sponsored_slots`). If a paid one is live or planned for launch, answer Yes (no effect on the rating) |
| Alcohol, Tobacco, or Drug Use or References | **Infrequent** | The bar and nightlife category (bar ตี้ are 20+) |
| Dating and Relationships | No | Friends and group outings, no matching. Yes would force 18+ and invite dating-app questions |
| Contests | **Frequent** | Challenges with XP, badges and prizes are a main feature |
| Gambling, Simulated Gambling, Loot Boxes | No | Campaign prizes are a fixed exchange for XP, first come first served, no draw (terms, section 7) |
| Health or Wellness Topics, Medical | No | Runs and hikes are outings; no health advice |
| Profanity, horror, sexual content, violence, weapons | None | |

## App Privacy ("nutrition label")

Tracking: **No**. Chillwaa does not link data with other companies' data for advertising and has no ad or tracking SDK.
Apple counts data collected through the app's web pages the same as data collected by native code.

**Linked to the user** (none is used for tracking):

| Data type (Apple's name) | What it is here | Purposes |
| :--- | :--- | :--- |
| Contact Info → Name | Display name | App Functionality |
| Contact Info → Email Address | Account email | App Functionality |
| Contact Info → Phone Number | Only when a host verifies a phone | App Functionality |
| Location → **Coarse Location** | Where a memory's photos were taken, rounded to 2 decimals (about 1 km) before it is saved (`app.trip_items`) | App Functionality |
| **Sensitive Info** | The optional gender question offers "LGBTQ+", which can tell a person's sexual orientation | App Functionality |
| User Content → **Emails or Text Messages** | Group and one-to-one chat | App Functionality |
| User Content → Photos or Videos | Moments, clips, memories, chat photos, avatars | App Functionality |
| User Content → Customer Support | Reports to staff | App Functionality |
| User Content → Other User Content | Captions, comments, reviews, ตี้ questions, bio, job, area | App Functionality |
| Identifiers → User ID | Member id; LINE, Google, Apple or Facebook id when used | App Functionality |
| Identifiers → **Device ID** | The push notification address, when notifications are on | App Functionality |
| Usage Data → Product Interaction | What is joined, saved, followed, seen in the feed; Circle opens; where a join came from | Analytics, Product Personalization, App Functionality |
| Other Data → Other Data Types | Year of birth, gender, interests, province, relationship status | Product Personalization, App Functionality |

**Not linked to the user:**

| Data type | What it is here | Purposes |
| :--- | :--- | :--- |
| Diagnostics → **Performance Data** | Page speed through Vercel Speed Insights, without cookies or account (`components/SiteAnalytics.tsx`) | Analytics |

**Not collected:** Precise Location, Audio Data (a clip's own sound is part of the video), Health & Fitness, Financial Info,
Purchases, Contacts, Browsing History, Search History, Physical Address, Advertising Data, Crash Data.

Precise Location is "No" because the exact position is used only while answering the request: checking how far the member is
from a place (only the metres are kept) and listing nearby places. Apple counts data as collected only when it is kept
longer than that.

Bold types are new since the 19 November draft. If a crash, analytics or ad tool is added later, update this table and
the one in [PLAY_STORE_LISTING.md](PLAY_STORE_LISTING.md).

## App Review information

**Sign-in required:** Yes.

### Demo account (owner, about 15 minutes, on live by hand)

Use the account made for Play on 2026-11-27: `chillwaa.official+playreview@gmail.com`, name "Play Reviewer" (password with
the owner, never in git). It is confirmed, onboarded and in one challenge. An account that looks empty can be sent back
as incomplete, so add:

1. Sign in as the reviewer in a browser. Change the display name to `App Reviewer` so it suits both stores, and add a photo.
2. Post 2 or 3 moments with your own photos, each tagged with a place.
3. Make one ความทรงจำ from 5 or more photos and publish it.
4. Join one more challenge, so มายฮับ shows progress.
5. From your own account follow the reviewer, and follow back as the reviewer. Open the reviewer's profile → **ส่งข้อความ**
   and send a message, so แชต has a room. Then ชวนไป the reviewer to a place, and answer "ไปด้วย" as the reviewer.
6. Keep it out of real ตี้ (a seat would be lost) and out of campaigns.
7. Sign out, then sign in with the email and password on another device. No code should be asked for.

The reviewer may test account deletion. If the account disappears during review, make it again and send the new login in
App Store Connect. After each review, remove what the reviewer posted.

### Notes for the reviewer (English, 4,000)

Send this only once the list at the top of this file is done: the reviewer will look for รายงาน on a memory.
```
Chillwaa is a Thai social app for going out with friends: small group meetups ("ตี้"), events, places, challenges, photo posts, travel memories and chat. The interface is in Thai. It is not a dating app.

DEMO ACCOUNT
Use the login above. From the home screen tap เข้าสู่ระบบ (top right) and enter the email and password. No code or second step is needed. Guests can browse; posting, joining and chat need an account.

NATIVE FEATURES
- Push notifications through APNs: follows, comments, chat messages and meetup changes. Turn on: profile menu > ตั้งค่าบัญชี > แจ้งเตือนบนเครื่องนี้.
- The iOS share sheet on posts, places and events.
- Camera, microphone and photo library for posts and clips of up to 30 seconds.
- Location, only when allowed: places near you, and checking that a post was made at the place.
- Sign-in through the system authentication sheet: Sign in with Apple, Google, Facebook and LINE. Email and password also work.

USER-GENERATED CONTENT (1.2)
- Report: every post, memory, comment (also on memories), review, profile and chat message has รายงาน. Reports go to our staff review queue. A post reported by 3 members is hidden until staff check it.
- Block: open a member's profile > บล็อก. Their posts disappear and a one-to-one chat closes.
- Strangers cannot message each other. One-to-one chat opens only between members who follow each other, or who both chose to meet again after a meetup.
- Members must confirm their account and accept the community rules before they post or chat. For the first 7 days an account cannot send links, phone numbers or LINE IDs. Messages with common scam words are flagged to staff.
- Staff can remove content and suspend or close accounts.
- Contact: hello@chillwaa.com and privacy@chillwaa.com, also in the app at /about.

ACCOUNT DELETION (5.1.1(v))
Profile menu > ตั้งค่าบัญชี > ลบบัญชี > ลบบัญชีของฉัน > ลบบัญชีถาวร. This deletes the account and its content, and revokes the Sign in with Apple token. Please do this last, or with an account you create yourself, because the demo account cannot be restored.

PRIZES
XP and badges are free and have no cash value. They cannot be bought. Prizes are a fixed exchange for XP, with no draw or chance. Apple is not a sponsor. There are no in-app purchases.

Members must be 18 or older.
```
Contact: owner's name, phone and email (App Store Connect asks; not shown publicly). Give a phone number that works in China
4 to 12 December.

## Screenshots

Required: **iPhone 6.9"** (1320 × 2868, 1290 × 2796 or 1260 × 2736) and, because the app also runs on iPad
(`TARGETED_DEVICE_FAMILY = "1,2"`), **iPad 13"** (2064 × 2752 or 2048 × 2732). PNG or JPEG without transparency, 1 to 10
each; the first 3 are what most people see. Use real content on live (no "[ตัวอย่าง]" sample data) and a member with a full
profile. The Play set in `android/store/screenshots/` is 1080 × 1920 and does not fit.

**First set, ready to upload (2026-12-03):** `app-store/screenshots/`, taken signed out from live, with Thai text on top.
- `iphone-6.3/` (1206 × 2622, 5 pictures): the slot App Store Connect shows first, "iPhone with Dynamic Island (medium display)".
- `ipad-13/` (2064 × 2752, 4 pictures).
- `iphone-duo/` (2007 × 2853, 5 pictures): the "iPhone Duo" slot.
- `iphone-6.9/` (1320 × 2868, the same five): only for the large display, under "View All Sizes in Media Manager".

They show a Chillwaa memory, a place and challenges. Left out on purpose: members' posts and faces (no permission asked) and
the อีเวนต์ list (other people's concert posters). Not in `ios-app/`, because a change there uploads a new TestFlight build.

**Later set,** once live has ตี้ and chats to show, signed in, one line of Thai text on top of each:
1. Home with Circles and the feed: "ดูว่าเพื่อนๆ ออกไปใช้ชีวิตที่ไหน"
2. A ตี้ page: "หาตี้ที่ชอบแบบเดียวกัน"
3. A plan's chat room: "ชวนเพื่อน แล้วนัดกันในแชต"
4. A memory playing: "เล่าทั้งทริปเป็นเรื่องเดียว"
5. A challenge with steps and XP: "ทำชาเลนจ์ เก็บ XP แลกรางวัล"
6. อีเวนต์ list: "อีเวนต์ทั่วไทยในที่เดียว"
7. A place page: "ที่เที่ยวแยกตามสาย"

Friends' names, faces and messages in a screenshot are public: use only people who agreed, or the owner's own accounts.

## Order of work in App Store Connect

1. The list at the top ("Must be live before submitting").
2. Demo account, then the iPhone checks in [IOS_APP.md](IOS_APP.md) ("Try on an iPhone").
3. App Information: subtitle, categories, age rating. App Privacy: the two tables, then **Publish**.
4. Pricing and Availability: Free. Choose the countries (Thailand alone is enough for launch; EU countries ask for a
   trader declaration first).
5. Version 1.0: texts, screenshots, the newest TestFlight build (1.0 (18) of 19 November; `ios-app/` has not changed since), review information, **Manually release this version**.
6. Add for Review → Submit.
