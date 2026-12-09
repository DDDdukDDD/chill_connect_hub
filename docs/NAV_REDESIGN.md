# Navigation redesign: no ＋ in the bottom bar (proposal)

**Status: proposal, not approved. Parked 2026-12-06** while the owner thinks it over. Nothing here is built. Ask the owner before starting, and check the open decisions at the end.

Design canvas (before and after, every page): https://claude.ai/artifact/8og7N6kSdWCfx5EuUQJVGv
Earlier comparison of the ＋ options (ก ข ค): https://claude.ai/artifact/9HhpXLTwsqAEzofRrGi9NQ

## Why

- **The mission (owner 2026-12-06):** a social app that turns screen time around. It takes people out to live, and makes every outing count. The first two bottom-bar buttons must serve that. On other platforms they are a feed and short clips.
- **The problem:** the ＋ in the middle of the bottom bar means something different on every page: post a moment on Home, ask "ตี้ / อีเวนต์ / ที่เที่ยว" on กิจกรรม, make a challenge on ชาเลนจ์, share a moment from a past activity on มายฮับ. It has no label, so nobody can tell what it does before tapping. It is also an action in a row of places to go.

## Agreed so far

1. **No ＋ in the bottom bar.** Every page has its own create button, with words, at the top of its own content.
2. **Bottom bar (members, phones and iPad):** หน้าหลัก | โมเมนต์ | กิจกรรม | ชาเลนจ์ | โปรไฟล์ (profile last, the member's picture as the icon).
   - The owner keeps โมเมนต์ second. Putting กิจกรรม second was proposed and turned down.
   - Visitors keep หน้าหลัก · กิจกรรม · โมเมนต์ · ชาเลนจ์.
3. **Top bar on phones and iPad:**
   - Main pages: the name **Chill···Waa without the C icon** on the left. Right: ค้นหา · แชท · กระดิ่ง. The profile picture moves to the bottom bar.
   - Secondary pages (a ตี้, อีเวนต์ or place, someone else's profile, search): **←** on the left instead of the name.
   - Computers keep the C icon.
4. **หน้าหลัก:**
   - The modes row (สำหรับคุณ · ไปไหนดี · ความทรงจำ · ⋯) goes.
   - The "วันนี้ไปไหนมา? รูป คลิป" row comes back on phones and sits where the modes row was. It hides on scrolling down and comes back on the first move up.
   - The "สวัสดี Duke · XP" row under the top bar goes on phones. Circles come first.
   - One set of posts, สำหรับคุณ (everyone's posts, not only people followed), so a new member's Home is never empty.
   - The swipe right still switches between feed and grid. It is only a way to look.
5. **โมเมนต์ page** (the existing `/moments`):
   - Tabs **ไปไหนดี | เพื่อนไปมา | ความทรงจำ**. ไปไหนดี first, because it has content from day one.
   - Home answers "what is happening now". โมเมนต์ answers "where should I go": it is sorted by place, tag and memory, never the same stream as Home.
   - **เพื่อนไปมา** replaces Home's "ติดตาม" view. It shows place cards ("มิ้นท์ กับอีก 2 คนไปที่นี่"), not a stream of posts. With nobody followed yet, it shows people to follow instead of an empty page.
   - The "เล่าความทรงจำ" button lives in the ความทรงจำ tab.
6. **โปรไฟล์ button = two tabs: โปรไฟล์ | มายฮับ.**
   - The โปรไฟล์ tab looks exactly as others see it. The มายฮับ tab keeps everything My Hub has today (ของฉัน / งานที่จัด, ถัดไปของคุณ, challenges in progress, XP, กำลังจะมาถึง / ที่บันทึก / ที่ผ่านมา, share a moment from a past activity) and is marked as seen only by you.
   - Swiping left and right switches the two tabs. The tabs inside the profile (โมเมนต์ ทริป บันทึกไว้ ตี้ที่ไป ตี้ที่จัด) become tap only, so the screen has one swipe.
   - A swipe right on โปรไฟล์ goes to ชาเลนจ์, like the first กิจกรรม tab.
   - Someone else's profile has no มายฮับ tab. `/myhub` links open the มายฮับ tab.
   - Merging My Hub into the profile page was considered and dropped: it mixed private things into the public page and made it very long.
7. **Computers:**
   - Top links follow the bottom bar: หน้าหลัก · โมเมนต์ · กิจกรรม · ชาเลนจ์. มายฮับ leaves the links and the profile menu.
   - The profile stays as the picture at the right.
   - Home keeps its left and right columns.

## How the first two buttons serve the mission (proposed, not yet agreed)

- **หน้าหลัก:**
  - The feed ends: "ดูครบแล้ว เสาร์นี้ออกไปไหนดี?" with two or three ตี้ or อีเวนต์ nearby, instead of loading forever.
  - Each post has "อยากไปบ้าง", which opens the place or a ตี้ there.
  - The ถัดไป circle always comes first in Circles.
- **โมเมนต์:** every card ends at a real place, not at the next card.
  - ไปไหนดี → "ไปที่นี่" (place page, map, open ตี้ there).
  - เพื่อนไปมา → "ชวนไปด้วยกัน" (chat the friend or open a ตี้).
  - ความทรงจำ → "ไปตามทริปนี้" (follow the trip, which exists already).

## Open decisions

1. The two tabs under โปรไฟล์ with the swipe, and tap-only tabs inside the profile: OK?
2. Does the "สัปดาห์นี้" tab of กิจกรรม get a create button ("สร้าง", asking ตี้ / อีเวนต์ / ที่เที่ยว)?
3. Search stays in the top bar (as drawn), or moves into กิจกรรม?
4. "สร้างกิจกรรม" in the profile menu on computers: keep or cut (recommended: cut)?
5. The proposals in the section above.

## Rejected along the way

- **＋ as an AI assistant:** a cost for every question, and hard to keep accurate.
- **＋ as an assistant without AI** (a sheet of shortcuts, a "ตอนนี้" row and an FAQ): the owner chose the simplest path first.
- **＋ that changes colour per page:** looks unstable and needs an exception to DESIGN_SYSTEM.md's pillar-colour rule. Colour alone does not say what the button does. Used as a stopgap from 2026-12-06 (BE-536), replaced on 2026-12-09 by option ก (BE-551): the owner did not like the colours.
- **Option ก (＋ stays in the bar with a word under it):** in use since 2026-12-09 (BE-551) while the redesign stays parked.
- **Option ข (a floating button on each page), option ค (＋ in the top bar or in place of the logo):** see the earlier comparison canvas.

## Work when approved

- **Bottom bar:** `components/MobileNav.tsx` (items, the ＋ and `CREATE_ON` go).
- **Top bar:** `components/Navbar.tsx` (top links, the C icon off below xl, ← on secondary pages, profile menu).
- **Home:** `components/home/HomeMomentFeed.tsx` (`TABS`, `MORE`, the "วันนี้ไปไหนมา?" row on phones) and `components/home/MemberLiveHome.tsx` (the greeting row on phones).
- **โมเมนต์:** `components/moments/MomentShowcase.tsx` (the three tabs, เพื่อนไปมา needs a new query: places visited by people followed).
- **Profile:** `app/profile/ProfileScreen.tsx` and `app/myhub/page.tsx` under one profile screen with two tabs. The inside profile tabs lose their swipe (BE-535).
- **Swipes:** neighbours follow the new bar order (`PageSwipe` targets on each main page).
- **Create buttons:** a visible one on every list page on phones (อีเวนต์ and ที่เที่ยว need one).
- **Store:** new App Store and Play screenshots with the next version.
