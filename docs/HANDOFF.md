# Handoff Board

The change log for the Claude Code clones working on this repo (see "Who Works Where" in [AGENTS.md](../AGENTS.md)). Test reports from Antigravity go in [TEST_REPORTS.md](TEST_REPORTS.md).

- **Read this file at the start of every session.**
- **Add an item** when you changed something another session must know: behaviour, a rule, a migration, a shared utility.
- **Keep it short.** What is left to do goes in [LAUNCH_CHECKLIST.md](LAUNCH_CHECKLIST.md), API shapes in [API.md](API.md), not here.
- **IDs:** `BE-###`, increasing. Check the highest number on `origin/claude` first, so the clones do not reuse one.
- **When this file passes about 300 lines,** move the older items to `docs/archive/`.

Older items are archived: BE-420 to BE-459 in [archive/handoff-2026-11-18-to-2026-11-23.md](archive/handoff-2026-11-18-to-2026-11-23.md); BE-235 to BE-419 in [archive/handoff-2026-11-03-to-2026-11-18.md](archive/handoff-2026-11-03-to-2026-11-18.md); up to BE-234, including every `FE-###`, in [archive/handoff-until-2026-11-03.md](archive/handoff-until-2026-11-03.md). Code comments that cite `docs/HANDOFF.md BE-###` with a lower number mean those files.

Item template:

```md
### BE-000 · Short title (owner 2026-10-03)
- **What changed:** ...
- **What to do about it:** ... (leave out if nothing)
```

---

### BE-551 · The ＋ says what it makes in words, not colours (owner 2026-12-09)

- **What changed:** BE-536's colours are gone; the owner did not like them. The round ＋ in the phone bottom bar is dark again on every page, slightly smaller (32 px), with a word under it like the other bar items: "โพสต์" (Home, detail pages), "สร้างกิจกรรม" (กิจกรรม tabs), "สร้างชาเลนจ์" (ชาเลนจ์), "แชร์โมเมนต์" (My Hub). This is option ก in `docs/NAV_REDESIGN.md`; the redesign stays parked. `MobileNav`'s `compose` prop now needs a short `word` next to the full `label` (the screen-reader name). DESIGN_SYSTEM.md no longer has the colour exception.
- **What to do about it:** check on a 360 px phone that "สร้างกิจกรรม" fits on one line next to the other four items.

---

### BE-550 · Notifications: our card first, at a moment with a reason (owner 2026-12-08)

- **What changed:** The store app showed iOS's notification question the moment a member signed in, with no word from us, sometimes in the middle of onboarding. iOS asks only once, and a "no" can only be undone in the phone's settings. Browsers were never asked unless the member found the switch in ตั้งค่า.
  - `syncPushDevice` (`lib/appClient.ts`) no longer asks. It only registers a device that already allows Chillwaa.
  - The install moments in `lib/installOffer.ts` (after sign-up, after joining a ตี้, after "ไปกัน") now offer notifications too. This applies where Chillwaa is already an app: the store app, opened from the home screen, or a computer. `InstallSheet` shows a card first ("ไม่พลาดตอนเพื่อนชวนไป"). "เปิดแจ้งเตือน" then shows the phone's question in the same tap; "ไว้ก่อน" keeps it quiet for 7 days (`PUSH_QUIET_DAYS`). The card shows only when the phone or browser has not been asked yet (`canAskForPush`) and the member did not switch notifications off. A phone browser that can still install gets the install sheet as before: an iPhone needs the home screen for notifications.
- Location is unchanged: it is still asked only when a feature needs it (ใกล้คุณ, places near me, a post at a challenge place).

---

### BE-549 · Place search by name, and ไปไหนดี shows catalog places only (owner 2026-12-08)

- **What changed:** Friends typed place names by hand because the moment place picker did not find the place. On the live site, 39 of the 53 ไปไหนดี tiles were such names: offices, whole towns, a place abroad, and doubles of catalog places ("เยาวราช" beside ถนนเยาวราช).
  - **Search:** `lib/placeMatch.ts` scores how well a place's name answers the words. Spaces, punctuation and case do not count. A name is also each of its parts, and the part without a kind word in front ("ถนนเยาวราช" = "เยาวราช"). `filterSpots` (`lib/db/queryEngine.ts`) uses it, so every `GET /api/spots?q=` comes in best-match order: same name, starts with, contains, all words, then description only. Before, it was popular order, so a place that only mentioned the words could push the right one out of the picker's four.
  - `GET /api/spots` takes `lat`/`lng` with `q`: near places come first among equal matches. `PlacePicker` sends them once the member allowed location, and shows six places, not four.
  - **ไปไหนดี** (`lib/moments/whereToGo.ts`): only catalog places become tiles. A post counts when it is tied to the place or its typed name is one of the place's names. Other typed names stay in the feed. Docs: API.md (`/api/spots` search order, moments by place).
- **What to do about it:** On 2026-12-08, 14 tiles were catalog places, plus those the new name join adds. Step 2, places members add with a pin, waits for a migration on the main computer: docs/LAUNCH_CHECKLIST.md section 7.

---

### BE-548 · Feed: the slim line under a post only when it says something new (owner 2026-12-08)

- **What changed:** `HomeMomentFeed` showed "เปิดอยู่ · ไปที่นี่บ้าง →" or "ดูงานนี้ →" under every post with a place, repeating the place link in the header. The line now shows only with live news: a ตี้'s day and seats, an อีเวนต์ still on, a challenge's XP. Never for a place, or a ตี้/อีเวนต์ that is over. The header link still credits the post (`markVia`).

---

### BE-547 · Trip editor: undo for the automatic hiding (owner 2026-12-08)

- **What changed:** "เลือกรูปเด่น 30 รูปให้" and "ซ่อนรูปถ่ายรัวซ้ำ" hide photos for the member. The only way back was "แสดงทุกรูป", which also showed the photos hidden by hand, so a try could not be undone. After either button, `TripEditor.tsx` now shows "ยกเลิก… (แสดง N รูปกลับ)". It shows again exactly the photos that button hid. It lasts until the page is left or reloaded.

---

### BE-546 · Feed clips hold still while the post form is open; app froze after picking photos (owner 2026-12-08)

- **What changed:** On the iPhone app, picking photos for a new post and tapping ตกลง froze the app, which then had to be closed. This started the day after BE-540, which made feed clips play the whole file. A feed clip kept playing under the composer while the phone read in the picked photos. The likely cause is the web view running out of memory; this was not confirmed on a device. `holdClips()` in `components/moments/ClipPlayer.tsx` now pauses every clip while it is held. `MomentComposer` holds clips while it is open. A hidden page (the phone's picker over it, another app) also stops clips.
- **What to do about it:** Try posting photos from Home on the iPhone app. If it still freezes, the cause is elsewhere: the next suspect is `uploadEarly` (BE-541), which shrinks three full-size photos at once on the details step.

---

### BE-545 · Clip covers: no more black stills from iPhone and iPad (owner 2026-12-08)

- **What changed:** Three clips (30 Nov, and two on 7 Dec) show a black tile in the Reel grid and on every page. The still saved with them is pure black (all three files are byte for byte the same). `clipFrame()` in `lib/media/clip.ts` drew the picture as soon as `seeked` fired. Safari can fire it before it has painted a frame, which leaves the canvas empty, and an empty canvas saves as a black JPEG. Now `clipFrame()`:
  - puts the hidden player in the page while it reads the clip;
  - checks the drawn frame, and if it is blank, plays the clip a moment and draws again (`requestVideoFrameCallback` or `timeupdate`);
  - if it is still blank, tries 1.5 s later, for clips that open on black.
  - This applies to moments and trip clips alike.
- **What to do about it:** Tested in Chrome with a recorded clip that opens on 2 s of black: the still is now the coloured picture after it. **Not yet tried on an iPhone or iPad,** where the bug happens. The three posted clips are repaired by `node db/fix-black-clip-covers.mjs` (lists them) and `--apply` (owner agreed 2026-12-08). It must run in the clone with `.env.local` (live database and R2). For each clip it:
  - finds clips whose cover is black;
  - makes a still from the clip with ffmpeg;
  - stores it under a new name, since covers are cached as immutable for a year;
  - points the post and any trip item at it;
  - deletes the black files.

  The stills from the three clips were made and checked by eye on the notebook (`--try`). The notebook has no settings to apply them.

---

### BE-544 · Memories: the highlight video tells the trip like the player, with photos picked (owner 2026-12-08)

- **What changed:** The 9:16 video (`components/trips/storyVideo.ts`) used 8 photos spread evenly through the trip, with frames of its own. It is now split in three:
  - `videoPlan.ts` (pure) chooses the photos and times the frames.
  - `videoDraw.ts` draws any moment of the video.
  - `storyVideo.ts` loads the pictures and records.
- **Frames:** the player's own frames (`storyFrames.ts buildFrames`):
  - the cover;
  - a map frame drawing each move to a new city;
  - the first photo of each city and day carrying its name;
  - two- and three-photo frames for one moment;
  - an end frame with up to 8 of the photos, the numbers and the route.
  - 3:4 portrait photos now fill the screen (wider ones sit on a blurred copy, as before).
  - About 20–30 s: the number of photos is fitted so the video stays within 30 s.
- **Choosing photos:**
  - What the author chose leads: a caption, a photo posted as a moment, a clip.
  - Each sub-trip and day gets its share, preferring moments not yet in.
  - The browser looks at each candidate's small copy (`?small=1`, see API.md) and keeps out:
    - blurred photos: detail at 256 px over detail at 64 px, under 0.10;
    - photos too dark or too bright;
    - near copies (a 64-bit look, within 30 min).
  - Up to 2 picked photos bring 1–2 good photos from their moment, to make a group frame.
  - Nothing judges which photo "means" more; that stays the author's choice.
- **Checked by looking:** a test page rendered every frame of a test trip in headless Chrome, using the real modules and a China → Hong Kong trip with planted bad photos:
  - all three themes, and with times hidden;
  - the blurred, dark and near-copy photos were all left out;
  - a sharp beach photo was kept (an edge measure at one size alone had taken it for blurred);
  - a real recording came out as MP4, 720×1280, 28.3 s, 3.2 MB.
  - Not yet seen on a phone.

---

### BE-543 · Memories: put a trip together day by day, move photos between days (owner 2026-12-08)

- **What changed:** A trip could only take photos through one button, and each photo went to the day written in its file. Photos with no date in the file (sent through a chat app, saved from the web, screenshots) went to the day they were saved, outside the trip, and nothing could move them back. Changes in `components/trips/TripEditor.tsx`:
  - **Every day of the trip shows,** empty ones included, each with its city from the sub-trips and a **เพิ่มรูปวันนี้** button.
  - **Files added from a day go on that day,** whatever their file says (owner's choice). A photo or clip with its own time keeps its time of day. One with no time goes after the day's last photo, in the order picked (`dayPlacer`).
  - **Moving photos:** the photo sheet has a day and time field ("วันและเวลาในเรื่อง"), select mode has **ย้ายไปวัน…**, and a day outside the trip is labelled and has **ย้ายทั้งหมดไปวัน…**. Each move keeps the photo's time of day. "N รูปอยู่นอกวันทริป" links to the first such day.
  - **No API change:** the editor uses the existing `PATCH /api/trips/[id]/items/[itemId]` with `takenLocal`.
- **What to do about it:** Type check and lint pass. Not yet seen in a browser; checks are in [TRIPS_GUIDE.md](TRIPS_GUIDE.md).

---

### BE-542 · Memories: quicker and more varied player, two cities on one day (owner 2026-12-07)

- **What changed:** The owner rated the memory player 3/10: slow, the same all the way through, and no way to tell a day spent half in China and half in Hong Kong. Phases 1 and 2 of the plan given that day:
  1. **Two cities on one day** (`lib/trips/story.ts`): a sub-trip may start on the day the one before ends when it has `fromTime` ("HH:MM"). `legOfTime()` replaces `legOfDay()`: photos before that time stay in the earlier city. `TripChapter` has a unique `key` (two chapters can share a day). `suggestedLegs()` now follows runs of photos by city in time order, so the first upload and "ตั้งตามเมืองในรูป" split a travel day by itself; a city seen in fewer than 2 photos in a row is treated as a stray position. `cleanLegs()` asks for the arrival time on a shared day. With hidden times, readers get such photos at `fromTime` instead of 00:00 (`lib/trips/service.ts`), so they stay in their city. The editor shows a time field when two rows share a day and waits for it before saving. No migration (legs are JSON).
  2. **New `components/trips/storyFrames.ts`** cuts the story into frames, testable without a browser:
     - No title frames for cities and days. The first photo of each one carries its name (`opener`). A 2.6 s map frame (`move`) marks each move to a new city, in place of the 5 s route frame at the start; the cover lists the route.
     - Photos from one moment share a frame: shots within 90 s play as a flip book (`burst`, 3–6 photos), photos within 20 min become `trio` (one large, two small) or `stack` (two square or wide ones). Never two shared frames in a row, except after a flip book.
     - Clips play their first 8 s, with a "ดูทั้งคลิป" button for the rest. A story longer than 90 s speeds its photo frames up, at most to 60% of their time.
     - Example: 120 photos over 3 days took about 250 s before and now take 97 s.
  3. **Player loading:** a photo frame's time starts only when its small copies have loaded, with a spinner after 0.4 s and a timeout after 8 s. The sharp picture fades in over the small copy. The next 3 frames' pictures load ahead (was 1).
  4. **Transitions:** groups slide in, every third photo zooms in as it fades, and a flip book cuts in with no fade.
- **What to do about it:** Type check passes and lint has no errors. The pure functions were tested in Node with a China → Hong Kong trip; the player has not been seen in a browser. The owner's current trip keeps its sub-trips as they are; to split the travel day, tap "ตั้งตามเมืองในรูป" or set it in the editor. `components/trips/storyVideo.ts` (the 9:16 highlight video) still uses its own frames.

---

### BE-541 · Photo posts upload while the caption is written, three at a time (owner 2026-12-07)

- **What changed:** The owner found posting photos more than twice as slow as Facebook. In `components/moments/publishMoment.ts`:
  1. `uploadEarly()` starts each photo's upload when the composer reaches the caption step (`MomentComposer`). An upload belongs to the edited photo object and the post's shape, so a photo edited afterwards uploads again. Files of a post never sent are deleted by `lib/media/orphanCleanup.ts` after 3 days, as before.
  2. Photos upload three at a time, at posting too (they went one after another).
  3. `warmPosition()` gets the GPS fix while the caption is written, for a post at a place, an อีเวนต์ or during a trip, so posting does not wait up to 8 s. It runs only when location is already allowed; a member never asked is still asked at posting.
  4. `R2StorageAdapter.upload` writes the small copy and the original at the same time (they went one after the other). If only the copy fails, the original is stored again under a plain name, as before.
  5. `/api/upload` allows 40 uploads per IP in 10 minutes (was 20), since an edited photo uploads twice.
- **What to do about it:** Type check passes, lint has no errors. Not tried on a phone yet: post 5 photos while writing a caption, edit one photo after reaching the caption step, post during a trip with location allowed.

---

### BE-540 · Feeds play the clip itself, sharp and whole; no second small clip (owner 2026-12-07)

- **What changed:** Feed and grid clips played a 6 s, 360 px, low-quality loop (`previewUrl`, from 2026-11-07), which looked broken on a phone. It was made only to save Vercel Blob transfer; clips are on Cloudflare R2 now, which charges nothing per download and serves them without our servers. `ClipPlayer` lost its `preview` prop: feeds (`MomentPhotos`) and grid tiles (`MomentShowcase`) autoplay `video.url`, the 720 px clip, still one at a time, silent and loaded only once on screen. Older clips without a loop now autoplay too. `compressClip` no longer makes the loop, so posting a clip encodes and uploads one file instead of two.
- **What to do about it:** `video.previewUrl` stays in the data and the API for posts that have one, and nothing reads it (API.md). Adaptive streaming (smaller files on slow networks) is in LAUNCH_CHECKLIST for when members report stuttering.

---

### BE-539 · Flow review: what was tapped before signing in is finished, server reasons beside the field, 40 px buttons, one word for "saved" (owner 2026-12-07)

- **What changed:** The four problems [FLOW_REVIEW.md](FLOW_REVIEW.md) found on several pages:
  1. **Finished after signing in** (5.3, 6.11, 7.3): new `lib/useAfterLogin.ts`. The page names the action when it asks for an account (`ask`); after an in-page login, or back from sign-up that left the page (LINE, onboarding, the email link carry `?after=<action>` in `returnTo`), the action runs once the page has rendered signed in. Used on the challenge page (join), the place page (save) and the อีเวนต์ page (save, join a group, open a group; its old `onLoginSuccess` code still saw the signed-out page). The ตี้ page keeps its own `?join=1`.
  2. **Server reasons beside the field** (9.2, 10.4): `MemberAuthError` takes an optional `field`. `POST /api/events` and `POST /api/spots` answer `{ field }` with a refusal from the standard (`lib/social/teeCheck.ts` names the create form's field for each reason, contact details included) and for the nightlife age; the create form opens that field's step and shows the reason there. `PATCH /api/auth/member/profile` answers `field` for the name and for contact details in a field; the edit dialog opens that field's tab. `memberActions` throw `MemberActionError` with `field`.
  3. **40 px to tap, 16 px to type** (4.6, 5.5, 6.5, 7.4, 8.2, 8.3, 10.5, 10.7, 10.8): Circle close buttons, comment send, follow, liked-สาย chips (32 px); the challenge page's mobile bar uses the page's blue button and "ตั้งตี้ของฉัน" opens the form; Spot Buddy fields 16 px and the dialogs' own buttons; "ขอแจมกลุ่ม" says "กำลังขอแจม…" and a full group offers "ตั้งกลุ่มใหม่"; check-in in มายฮับ shows it is working and undo is its own button; calendar days work by keyboard with a spoken label; profile edit is the blue button. Inputs at 14 px went to 16 px (sign-in, onboarding, account switcher, profile, moment comments, ตี้ questions), so iPhone does not zoom in.
  4. **One word for saving** (6.10, 7.6): บันทึก, in มายฮับ, on the place page, the อีเวนต์ page and its group pass ("MyHub", "คลัง", "สมุดท่องเที่ยว" are gone).
- **What to do about it:** Type check passes, lint has no errors. Not tried in a browser yet: save a place and join a challenge while signed out (in-page login and LINE), a ตี้ refused by the server for contact details, a profile with a phone number in the intro on a new account.

---

### BE-538 · Flow review fixes: the screen says only what is true, ตี้ for one gender are kept by the server (owner 2026-12-06)

- **What changed:** The "ต้องแก้" items of [FLOW_REVIEW.md](FLOW_REVIEW.md), with the owner's answers to its questions:
  1. **Share** (1.6, 6.4, 7.2): new `lib/sharePage.ts` `shareLink()` for the ตี้, place, อีเวนต์ and challenge pages. Closing the share sheet does nothing more; only a failing sheet falls back to copying, and a failed copy shows the link instead of "คัดลอกแล้ว".
  2. **Unknown price or hours are not guessed** (6.1). **Shared utility:** `isPriceFree()` (`lib/priceUtils.ts`) now returns false for an empty price; it used to treat a missing price as free, so tiles said "เข้าชมฟรี". New `hasSpotPrice()` beside `formatSpotBadgePrice()` (`components/SpotCard.tsx`); the place tiles and the place page show no price or hours rather than "เข้าฟรี" or "เปิดทุกวัน".
  3. **Spot Buddy** (6.2, 6.3): closing the safety guidelines no longer ticks consent (`SafetyGuidelinesModal` has `onAccept` for its button). The trip standard is `spotTripProblems()` in `lib/spotTripRules.ts`, used by the form (reason beside each field, consent included) and by `prepareSpotTrip` (same words). Title at least 5 characters, story at least 30; the story no longer starts with filler text. A people count outside 3–15 is now refused, not clamped.
  4. **Women-only and men-only ตี้ are kept** (9.1, owner chose (ก)): `lib/members/genderRule.ts`. Joining (`joinEvent`, also a sign-up waiting for its email) is refused when the member's gender does not match; a member who never gave a gender gets `needsGender: true` and is asked once (`GenderAskDialog`, `PATCH /api/auth/member/preferences`), then the join runs again. The host of such a ตี้ or trip must be that gender (create form and `POST /api/events`). A gender once given is no longer changed by `PUT /api/auth/member/preferences`. The member's own ตี้ is not checked.
  5. **Honest wording:** the อีเวนต์ save line promised a reminder that no job sends (7.1), it now points to มายฮับ; the review toast promised +50 XP and a tip (8.1); the home invite card said the host invited you (4.1), it now says "ตี้ที่คุณน่าจะชอบ · จัดโดย …" with "ดูตี้นี้"; challenge hints promised "นับทันที" for photos that wait for review, and the checklist line now states this challenge's own rule (5.1); self-noted progress says it is kept on this device only (5.2).
  6. **Profile** (10.1, 10.2): a failure shows as one (red), not in the green success box; blocking asks first; follow shows that it is busy.
  7. **Home** (4.2): `prefetch={false}` on the feed's links to ISR detail pages, with BE-537.
  8. **Circles:** "ชื่นชม" no longer moves on to the next Circle by itself (owner 2026-12-06); the member moves on.
- **Owner decisions kept as they are:** 9.3 the "1-3 วัน" review promise stays; 5.9 "stamp" stays; 4.5 the pink ชื่นชม button, 4.7 the "ดูเพิ่มเติม" and Circle cover gradients, 4.8 the Circle ring gradient are allowed exceptions (DESIGN_SYSTEM.md).
- **What to do about it:** Type check and lint pass; the gender rule and trip standard were checked with a script. Not tried in a browser yet: the gender ask on a women-only ตี้, a trip with a short story, and share on a phone.

---

### BE-537 · Full database pooler after a deploy: retry, and list cards no longer load detail pages ahead (owner 2026-12-06)

- **What changed:** On 2026-12-06 right after a deploy the live site gave 500s on `/challenges/[id]` with `EMAXCONNSESSION max clients reached in session mode - pool_size: 29`, and recovered by itself within minutes. A deploy empties the page cache; every list card in view then prefetched its detail page (static ISR routes are prefetched in full), each a fresh render, and the burst of Vercel servers (one connection each) filled the pooler. Two changes:
  1. `lib/db/postgres/client.ts`: `sql()` now tries again when the pooler is full (waits 0.25, 0.75, 1.5, 3 s; other errors are not retried). The pooler refuses before any query runs, so this is safe for writes. It covers tagged queries, `sql.unsafe` and `sql.begin`; queries inside a transaction (`tx`) and helper fragments are unchanged. Each retry logs `[db] pooler full, trying again`, so Vercel logs show when it happens.
  2. `prefetch={false}` on the list cards that link to the four ISR detail pages: `ChallengeTile`, `ChallengeList`, `FairTile`, `MeetupTile`, `SpotTile`, `SpotCard`, `SpotListItem`, `EventGrid`. A tap now loads the page (from the CDN once cached); `app/challenges/[id]/loading.tsx` added so the challenge page shows the same loading view as the others.
- **What to do about it:** Checked by a script against postgres.js's real `Query` class with a fake connection (pool full then free, other errors, giving up after 5 tries, `.values()`, `Promise.all`, `unsafe`, `begin`), type check and lint. Not run against a database from the office notebook (no `.env` here). After the next deploy, look in Vercel logs for `pooler full` and for any 500. Single links elsewhere still prefetch; turn them off only if the logs show more bursts.

---

### BE-536 · The ＋ takes the colour of what it makes (owner 2026-12-06, temporary)

The round ＋ in the phone bottom bar was dark on every page, though it makes something different on each. Until the navigation redesign (`docs/NAV_REDESIGN.md`, parked) removes it, its colour now says what it makes: rose `#E11D48` posts a moment (Home, detail pages, My Hub), blue `#2563EB` creates an activity (the กิจกรรม tabs), violet `#7C3AED` creates a challenge (ชาเลนจ์). The colour changes with a short fade when the page changes. Only `components/MobileNav.tsx` changed; DESIGN_SYSTEM.md records the exception to the "no pillar colour on buttons" rule. Checked by type check and lint only; needs a look on a phone.

---

### BE-535 · Swipe: back from every secondary page, two kinds of slide, no pill (owner 2026-12-05)
- **What changed:**
  - **Profiles** (everyone's, mine too): a swipe to the right slides the page away, back to whatever opened it (a post, a chat, a ตี้, the menu, another profile); opened from outside, หน้าหลัก. The tabs lower down slide beside each other as on กิจกรรม; from the first tab the swipe goes back.
  - **แลกของรางวัล:** back to what opened it (My Hub, home, a profile, a campaign), ชาเลนจ์ when nothing did. On "คูปองของฉัน" it first goes back to all rewards, as the link at the top does.
  - **Also swipe back:** a trip, account settings (falls back to my profile), search, a tag's or a place's moments. Not on `/chat` (a row's swipe deletes it) or the trip editors.
  - **A back button** at the top of profiles, search and a tag's or place's moments, on phones and tablets: a swipe is a shortcut, never the only way out (the iPhone app has no back button of its own).
  - **Two kinds of slide, no pill (owner's pick):** going back slides the page off what is under it (`slide="under"`); main pages, tabs and ชาเลนจ์ → แลกของรางวัล slide beside each other (`"beside"`). ชาเลนจ์, มายฮับ and the first กิจกรรม tab used to show a pill on the way to หน้าหลัก.
  - **What comes into sight is the page in grey** (`components/PageSkeletons.tsx`, `skeletonFor(path)`): หน้าหลัก, a profile, มายฮับ, ชาเลนจ์, แลกของรางวัล, the กิจกรรม lists and moments. Before, only the กิจกรรม lists had one; the rest was plain grey.
  - **Reduced motion** (the phone's setting): the page fades instead of sliding, in `PageSwipe` and the chat room (`SwipeBack`). Home's own swipes (`SwipeLook`, `SwipeToChat`) still slide.
- **What to do about it:**
  - Another page swipes back with `<BackSwipe fallback label />`, or `useBackSwipe` + `BackButton` when it needs the button or mixes with tabs (`components/BackSwipe.tsx`, used by `DetailBackLink` too).
  - A `SwipeTo` can carry its own `slide`, an `href` target can have a `panel`, and `stay: true` is for a `go` that changes this page (a tab, a view) instead of leaving it.
  - The opened-from notes (`lib/backFromHome.ts`) are keyed by `pageKey`: the path, plus `?id=` on `/profile`. A swipe that goes to a page notes it too (`noteOpening`), so ชาเลนจ์ → แลกของรางวัล → back is a real back.
  - Tested by type check and page loads only; no finger tests in a browser. Try it on a real iPhone and Android phone before `main`.
- No migration.

### BE-534 · กิจกรรม: the page follows the finger, swipe back from a detail page, ＋ asks first (owner 2026-12-05)
- **What changed:**
  - **The four tabs:** what lies under the tab row moves with the finger and the next tab's grey layout comes in beside it; the ring passes from tab to tab. Scrolled down, the pill still names the tab. Slanted swipes catch, as on Home.
  - **A tab opens where it was left** (`comeByTab`, `lib/useShownBatches.ts`), by a swipe or a tap. From the menu it opens at the top. The place is kept per address, so another province or search starts at the top.
  - **Detail pages** (ตี้, อีเวนต์, places, challenges): a swipe to the right slides the page away and goes back to whatever opened it; a shared link goes to the section's list. It works on the loading screen too. The back link returns to the same place in the list, and says "กลับสัปดาห์นี้" when opened from there.
  - **Full-screen photos** there use Home's viewer (now `components/PhotoViewer.tsx`): swipe, zoom, down to close. The row of small pictures under the photo is gone.
  - **＋ on the four tabs** asks "อยากสร้างอะไร" first: ตี้, อีเวนต์ or a place. Challenges are made on ชาเลนจ์. The "ตั้งตี้" button on the page still opens its form at once.
- **What to do about it:**
  - Another page can slide the same way: give a `PageSwipe` target a `panel` and set `slide` ("beside" for tabs, "under" for back). ชาเลนจ์, มายฮับ and profiles still have the pill only.
  - `useExitNotes` (in `Navbar`) replaces `useHomeExitNote`; `openedFrom(path)` replaces `cameFromHome`.
  - The owner tried it on a real iPhone on the live site (2026-12-05): tabs, swipe back and the swipe to `/rewards` work.
- No migration.
### BE-533 · The challenge page starts from what you do next; heart counts per page (owner 2026-12-04)
- **Status (owner 2026-12-05): the new challenge page is undone.** `/challenges`, its cards, `ChallengeList`, the admin preview and the category counts are back as before BE-533; `components/ChallengeRows.tsx`, `questTodo` and `questClosing` are gone. **Kept:** the swipe to `/rewards` and the heart counts. The list below says what was tried; get it from commit 9da0e37 if the owner wants a part back.
- **What changed (tried, then undone except the swipe and the heart count):**
  - **`/challenges`:** on top, what the member is doing (the 3 soonest to close, the rest in place), or three steps and one easy challenge for someone who has not started any (`components/ChallengeRows.tsx`). Then one list: ทำได้เลยตอนนี้ (soonest to close first), เริ่มเร็วๆ นี้ (4, then all), ทำครบแล้ว.
  - **Cards** say what to do and the time left (`questTodo`, `questClosing` in `lib/questDisplay.ts`), no medal or reason lines. The corner sticker reads "+250 XP" everywhere `ChallengeTile` is used. Categories there have no counts.
  - On phones search, filters and cards/list sit behind two icons; the bottom ＋ and a link at the end open the form.
  - **Swipe:** left on `/challenges` opens `/rewards`, right comes back.
  - **Heart count:** `/community` and `/events` counted each other's saves; each counts its own now.
- No migration.

### BE-532 · The forms for places, อีเวนต์ and challenges hold the standard too (owner 2026-12-04)
- **What changed:**
  - **The rules** are in `lib/spotForm.ts`, `lib/fairForm.ts` and `lib/questForm.ts` (shared helpers in `lib/formText.ts`, which `lib/teeForm.ts` uses too), checked in the form and again on the server. The server writes the description, hours, price and dates from the answers and reads the province from the pin. See API.md.
  - **Places:** the member's own photos only, opening days and times tapped (the code can read them), highlights, who it suits. Names we already have are shown to open, not to send again.
  - **อีเวนต์:** an uploaded poster, tickets per kind, the official link, the big halls in one tap. The map on the page opens at the pin.
  - **Challenges:** one step and a preview; an idea fills all of it. A public one now arrives counting posts from its own page; before it had nothing to count and staff had to finish it.
  - **Challenge page:** "ทำแบบนี้" (the steps) where posts count, the maker's name as organizer, and the medal instead of "+0 XP" here, on the tiles and in My Hub.
  - **Review queue:** members' own come first, the longest wait on top (a member's place used to lie among thousands of imported drafts), with the photos and words of a place and what a challenge counts.
  - **CodeQL:** stripping tags from member text runs in linear time (`<[^<>]+>`). Use that form on any text people type.
- **What to do about it:** a form opened before the deploy is told to reload when it sends. Staff's forms have the same steps. Tested in Chrome as a phone, not on a real iPhone.
- No migration.

### BE-531 · Review of the tester's memory themes and highlight clip (owner 2026-12-04)
- **Merged from `origin/tester`** (fe81a24, 27cf41f, written there at the owner's request): three looks for a memory (`theme`), a jump list of days, the distance on the route, hiding burst shots, and a 9:16 highlight clip made in the browser (`components/trips/storyVideo.ts`).
- **Fixed in review:**
  - iPhone: the clip waited for a sound output opened after the tap, which iPhone never starts; it is opened in the tap now and the clip goes on without a song. Blurred backdrops are drawn small and stretched, since Safari's canvas has no `filter`.
  - The clip stops when the page is left or hidden (it used to open the share sheet on the next page, or record a frozen picture).
  - Only the author gets the "คลิปสั้น" button: it carries up to 8 photos out of the app, and a memory may be for followers only.
  - `GET /api/trips/[id]/cover` sends pictures only, never a whole clip.
  - Player: the dot runs with the line and stops when held; a quick hold no longer turns the song off; "PART 01 / 02" is Thai again; reduced motion works on wide photos; bigger touch areas.
- **What to do about it:** **migration 0079** is on dev and live (owner, 2026-12-05). Try the clip on a real iPhone.

### BE-530 · The ตี้ form holds the standard; five form bugs (owner 2026-12-04)
- **What changed:**
  - **The form** (`components/create/`): a place is searched and picked (ours first, then the map, then an own pin), so every ตี้ in person has a pin, a province and a working map. Days, times, length, cost and who it suits are tapped; two questions follow the category; the host writes only what nobody else knows. The last step is the page others will see, with what would make it better. Nothing is ticked or written for the host except from an idea they picked.
  - **The standard** (`lib/teeForm.ts`, `lib/social/teeCheck.ts`): checked in the form and again on the server. See API.md.
  - **`EditTeeDialog`** picks the place the same way. The map on a ตี้ page opens at the pin.
  - **Price:** "ต่างคนต่างจ่าย ประมาณ 80-150 บาท" shows ฿80 - ฿150 on the card (`lib/priceUtils.ts`).
  - **Bugs:** a challenge with our own cover was refused; ตี้ and อีเวนต์ had no contact check; "9:00" became 90:0 and a two-digit year was refused; opening hours the code could not read counted as open (`lib/openHours.ts`, now "ไม่ระบุ"); the last button said staff review when it publishes at once.
  - **Shared fields** `DateInput`, `TimeInput`, `Field`, `Chip`, `Segmented` moved from `CreateEventModal` to `components/create/fields.tsx`. Covers under 600 px on the short side are refused for every type.
- **What to do about it:** a form opened before the deploy is told to reload when it sends. The other three forms followed in BE-532.
- No migration.

### BE-529 · The Reel: one member's clips to the left; the swipe to the grid on Home catches (owner 2026-12-04)
- **What changed:**
  - **To the left in the Reel** (or a tap on the face) is `AuthorClips`: that member's clips on a page of their own, with ติดตาม and the way to the profile. One picked there plays, and up and down stays with them. To the right, the arrow, Escape and the phone's back undo one step each: clip, their page, the clip that was playing (`ReelHost`, `history.state.reelStep`).
  - **`/moments/:id?full=1&by=1`**: the Reel stays with the author's clips, newer above and older below. A clip on a profile opens this way; before, the next clip was anybody's.
  - **`ClipPlayer isCovered`**: the clip waits under a page that lies over it and goes on from there.
  - **Home, to the right** (`SwipeLook`): also works on a post with several photos while the first one shows (a full swipe, not a flick), from the screen's edge in the iPhone app, and with a slanted start.
- **What to do about it:** tested in Chrome as a phone only, the clips page with copies of one dev clip. Try both on a real iPhone before `main`.
- No migration.

### BE-528 · สัปดาห์นี้ is two parts, and the กิจกรรม tabs keep the province (owner 2026-12-04)
- **What changed:**
  - **/this-week:** one grid of ตี้ and อีเวนต์ with a chip per day that has something and "กำลังจัด", then กิจกรรมสนุกๆ. The same in every province; there is no thin layout any more. 8 tiles on a phone (12 wider), then "ดูทั้งหมด". ตี้ that friends go to come first and say so on the tile. A running อีเวนต์ sits on its last day. Under 6 things, "ถัดจากสัปดาห์นี้" follows.
  - **Gone from it:** the day rows, ที่น่าไปวันว่าง, ชาเลนจ์ยอดนิยม, the line about the member's challenges, ใกล้ๆ, the create box (only when there is nothing). `provinceRegion` was used only there and is removed.
  - **Province:** `useKeptProvince` (was `useOwnProvinceDefault`, `lib/useOwnProvince.ts`): a province picked on any of the four tabs holds on the others. Order: the link, the last pick, the member's own.
  - **The tabs** (`PillarTabs`) are four tinted buttons with an icon and what is inside ("หาเพื่อนไปด้วย"), so a newcomer sees there is more to open. The count shows only while searching, when it says where the results are.
  - **Phones:** the page titles are for screen readers and search only, since the tab says the same; on the other three tabs the create button has words, and saved and card/list stay beside the filters.
- No migration.

### BE-527 · Wide photo posts, no more white bars (owner 2026-12-04)
- **What changed:**
  - **Shape:** a photo post can be wide (4:3, `imageRatio` 1.333) besides tall and square. A new post takes its first photo's shape (`shapeOf`) until the member picks one; it used to start tall always.
  - **Mixed posts:** one frame for the whole post, so nothing below it moves on a swipe. A photo that would lose over 30% to the frame starts whole (`startIn`); "ทั้งรูป" / "เต็มกรอบ" still changes it.
  - **Around a whole photo** is a blurred copy of it, not white (`drawBackdrop`, `lib/media/photoEdit.ts`). It is part of the uploaded file, as the white was.
- **What to do about it:** posts made before this have the white in their files; nothing was done to them.
- No migration.

### BE-526 · Feed photos no longer show half arrived; ไปไหนดี tiles the size of ความทรงจำ (owner 2026-12-03)
- **What changed:**
  - **Feed photos** (`MomentPhotos`): every first photo in the feed was asked for at once and drawn as it arrived, so a quick scroll on a slow phone showed a pale band over part of it. Now a photo is asked for about three posts ahead, shows once it is whole, and has a preview under it meanwhile: its small copy, or a blurred 64 px one for older photos on Vercel Blob. The next photos in a post load as the post nears the screen. `first` marks the top post, which still shows at once. The next page of posts is asked for 3000 px ahead (was 1800).
  - Photos put on R2 before 2026-11-20 have no small copy and keep the grey frame until whole.
  - **ไปไหนดี** (`HomeWhereGrid`): 3:4 tiles in the same grid as โมเมนต์ and ความทรงจำ; the first place no longer takes a whole row. One line on top says what the tab is. The tab names stay `สำหรับคุณ | ไปไหนดี | ความทรงจำ` (owner 2026-12-04).
- No migration.

### BE-525 · Touch on phones: the Reel follows the finger, flicks count, pull to refresh on every tab (owner 2026-12-03)
- **What changed:**
  - **One rule for swipes** (`lib/swipe.ts`, was `lib/useSwipeRight.ts`): more than 80 px, or a short quick flick; moving back before letting go cancels. Use `fingerSpeed` and `swipeDone` for any new swipe.
  - **Reel** (`components/moments/useReelSwipe.ts`): the clip moves with the finger and the next cover comes in behind it, it bounces at the first and last clip, quick swipes in a row all count, and to the right closes it. The 650 ms wait is for the wheel and keys only.
  - **Home:** the swipe to the right still turns the feed into the grid; a pill now says so first (`SwipeLook`), with a short fade.
  - **Chat:** to the right leaves a room (`SwipeBack`, in the panel over home and on /chat); home darkens behind the panel.
  - **Pull to refresh** on กิจกรรม (4 pages), ชาเลนจ์ and มายฮับ (`PagePull`: server data again, then the page is drawn anew), and on profiles.
  - **PageSwipe:** a row of cards at its end passes a full swipe on to the page; the next tab slides in.
  - **Circles and full-screen photos** follow the finger sideways, Circles also down. Save buttons on tiles and the "ดูทั้งหมด" links have a 44 px touch area; they look the same.
- **What to do about it:** tested in Chrome as a phone only. Before merging to `main`: try it on a real iPhone (above all the Reel's sound after a swipe) and wait for Apple's answer on 1.0 (18), since the app shows the live site.
- No migration.

### BE-524 · Recurring ตี้ never showed in the lists; a typed พ.ศ. year became 3112 (owner 2026-12-03)
- **What changed:**
  - **Recurring ตี้:** `isEventEnded` (`lib/dateUtils.ts`) read "ทุกวันศ." as 1 September, so every series counted as ended: hidden on /community, home, search and สัปดาห์นี้, "สิ้นสุด" in admin. A series now runs until its own last day, if it has one. Lists show its next round as the date (`withNextDate`, `lib/social/recurring.ts`), so it sorts and sits on its day; the detail page still lists every round. Single rounds (`seriesId`) no longer show beside their series on home.
  - **Date box** (`DateInput`): a year typed in B.E. (2569) is turned into C.E.; `formatThaiDateBE` leaves a B.E. year alone. Live has "29 พ.ย. 3112" and "8 พ.ย. 3072" from before; both days have passed.
  - Checked: 9 date cases, and the series on /community and home on a local copy with the sample data. The date box itself was not clicked through (needs sign-in).
- No migration.

### BE-523 · App Store: screenshots ready, live checked before submitting (owner 2026-12-03)
- **What changed:** `app-store/screenshots/` has the first set for iPhone and iPad with Thai text (from live, signed out; not sent to Vercel). [APP_STORE_LISTING.md](APP_STORE_LISTING.md): what was checked on live, and build 1.0 (18) is the one to submit. No code change.
- **What to do about it:** owner, before Submit: 0077 and 0078 on live, 2 or 3 real ตี้ (live has 0), the demo account's content, then "Order of work in App Store Connect".

### BE-522 · Swipe between tabs on the main pages, TAT photo packs can be imported (owner 2026-12-03)
- **What changed:**
  - **Swipe** (`components/PageSwipe.tsx`, phones and tablets): sideways goes to the tab beside this one. กิจกรรม: สัปดาห์นี้ ↔ ตี้ ↔ อีเวนต์ ↔ ที่เที่ยว, with the search word and province (inside `PillarTabs`); a profile: its tabs, when the swipe starts in that part. To the right on the first tab, and on ชาเลนจ์ and มายฮับ, goes to หน้าหลัก (not on someone else's profile). A pill at the edge says where it goes and turns dark when letting go will go there. Rows that scroll sideways, open dialogs and the phone's own edges are left alone. Home keeps its own swipes (left: chats, right: grid).
  - **Tester's 12 TAT packs** (`db/content/tat-trip-packs`, 64 real photos, none repeated) are merged, and `db/import-trip-packs.mjs --tat` reads them with their own credit line, shapes and cities. Dev has all 12 (`--tat --apply`), live none. The tester replaced the เขาคอหงส์ photo (08) and the two เขาเขียว photos (11, 12) and took out 13 (6654eae). Photos are cached for good by address, so a photo changed after import needs a new file name in R2, as the two on dev have (`-2.jpg`).
- No migration.

### BE-521 · Home: "ไปไหนดี" tab, สำหรับคุณ as a grid by a swipe to the right (owner 2026-12-03)
- **What changed:**
  - **Tabs:** สำหรับคุณ · **ไปไหนดี** · ความทรงจำ · ⋯. The โมเมนต์ grid showed the feed's own posts, so it is now สำหรับคุณ in another form: swipe right on the feed to see it as a grid and again to go back (`lib/useSwipeRight.ts`); ⋯ has "ดูแบบตาราง" for computers. It opens with what the feed has loaded. A swipe to the left still opens the chats. `/moments` is unchanged.
  - **ไปไหนดี** (`HomeWhereGrid`, `lib/moments/whereToGo.ts`, `GET /api/moments/places`): moments gathered by place, one tile a place with who went, places of people the reader follows first. A ตี้ or อีเวนต์ counts for the place it was at; a name typed by hand joins the catalog place of the same name. A tile opens the moments from there with ชวนไป and ดูข้อมูลสถานที่. With fewer than 12 tiles, six published places nobody has posted from follow ("ใกล้คุณ ยังไม่มีใครไป เป็นคนแรกไหม"; the member's province). No search or filter there on purpose: that is กิจกรรม's job.
  - **Coming back to the feed:** Next can draw the page gone back to before later `popstate` listeners run, so the feed did not always come back where it was left. `lib/cameBack.ts` listens first, loaded by the new `instrumentation-client.ts`.
  - `MomentPhotos`: a single photo is no longer a sideways scroller, so it does not take a swipe.
- No migration.

### BE-520 · Chat: swipe back to the feed, delete a chat from one's own list, sticker tabs (owner 2026-12-02)
- **What changed:**
  - **Swipe back:** with the chat list open over home, a finger to the right slides it away to the feed (`SwipeToChat`); the arrow and the phone's back still work. Not inside a room.
  - **Delete a chat** (migration **0078**: `chat_room_members.cleared_at`): drag a row to the left for "ลบ" (phones), or the bin on hover (mouse), then confirm. Own side only, as in LINE: the others keep theirs, the member stays in the plan or ตี้, and the next message brings the room back without the old ones.
  - **"ทักเพื่อน":** the pen icon at the top right of the chat list is now a button with words (`NewChatButton`), and the friend picker it opens has the same title (was "แชตใหม่").
  - **Sticker tabs:** the picked tab's frame was cut off at the edges; it now sits inside, with space under the row.
- **What to do about it:** run **0078** on live before the merge: without it the chat list and every room fail. (0077 is the office notebook's, BE-519.)

### BE-519 · App Store review: memories can be reported, terms and policy final, listing ready (BE-504, owner 2026-12-02)
- **What changed:**
  - **Reports on memories** (migration **0077**: `content_reports.target_type` adds `trip`, `trip_comment`): "รายงาน" beside a memory's buttons and a flag on each comment someone else wrote. New reason `bad_image` (รูปหรือคลิปไม่เหมาะสม) for memories and chat messages. Staff open the photos from the report (a memory may be for followers only; each look is in the audit log), hide the memory, or give it back as a draft.
  - **Fixed on the way:** reports on ตี้ questions were saved but never reached the staff list on Postgres (`question` was missing from the query in `lib/social/stores.ts`). Old ones show up now.
  - **Account deletion** also deletes the photos and clips picked for memories (`tripFilesOf`); before, files in the `trips` folder stayed.
  - **Terms and policy** (`TermsPrivacyModal`): no more "ฉบับร่าง", `TERMS_VERSION` = `2026-12-02`; chat, memories, rounded photo locations, push and OpenStreetMap added; Apple and Google are not sponsors. Existing members are not asked to accept again. A lawyer has still not read it.
  - **Listing:** [APP_STORE_LISTING.md](APP_STORE_LISTING.md) has all texts, age answers, privacy label, demo account steps and review notes; the Data safety table in [PLAY_STORE_LISTING.md](PLAY_STORE_LISTING.md) has the same new rows.
  - Checked: 41 API checks on a throwaway local Postgres with all migrations (report rules, staff view, hide, give back, file gone after deletion), screenshots at 390 and 1280.
- **What to do about it:** run **0077** on live with or before the merge (LAUNCH_CHECKLIST 5.4). If Data safety was already sent to Play, add the new rows there.

### BE-518 · One room per plan, "ขอไปด้วย", stickers, UX walk fixes, notifications on by default (owner 2026-12-02)
- **What changed:**
  - **One room per plan** (owner 2026-12-02): `planChatRoom` is always `plan~<id>`; no more pair room for a plan of two, no room move, no "คุยต่อในห้องแผน" note. Rooms from plans, ตี้ and อีเวนต์ groups need no follow; only the two-person room does. A friend asked in the app still gets the plan as a card in the pair chat.
  - **"ขอไปด้วย"** (migration **0076**: `friend_plan_members.state` adds `'waiting'`, notices add `plan_ask`, `plan_in`): someone who answers a forwarded link waits until the host taps รับ (My Hub plan sheet) or ไม่รับ; they see the plan, not the room, and can ยกเลิกคำขอ. The BE-513 two-way follow for link joiners is gone (this answers the BE-517 owner question). API: `answer` → `{ waiting }`, `PATCH /api/plans/{id}` `let-in` / `turn-away`, `PlanView.isWaiting` / `waiting`, `InviteInfo.isWaiting`.
  - **Stickers:** merged the tester's 4 packs (`origin/tester` 203b4bb, 68 WebP, checked: 512×512 with transparency, 96×96 tabs, 17–35 KB, own characters). `lib/chat/stickers.ts` lists them with their Thai words; the chat room has a smile button with a LINE-style panel (tab per pack, 4-column grid, tap sends); a sticker shows 120 px with no bubble and opens the message menu on tap. Server accepts only listed ids.
  - **UX walk fixes (all 12):** กิจกรรม: the day strip stops at the last day, and chips and day headings count in the same words. ชาเลนจ์: "ทำได้เลยตอนนี้" comes before "เริ่มเร็วๆ นี้", the "Chillwaa" line on every row is gone (partners still named), phones show ตัวกรอง beside the search box (the chip row only while a filter is on, "ทำได้เลยตอนนี้" chip dropped), a keyword the kind already says is no longer shown as a rule (ตลาดที่ชื่อมีคำว่า "ตลาด" → ตลาด), the join bar and the bottom menu join into one panel. My Hub: no unread badge on the plan row (the chat icon has it), a challenge under way shows only in "กำลังทำอยู่", members with plans see one line instead of the "เริ่มที่ไหนดี" cards. Chat: deleting an account removes its pair rooms and empty rooms.
  - **Notifications on by default:** unless the member switched them off in ตั้งค่า (remembered on the device), the store app asks once and registers, and a browser that already allows Chillwaa subscribes by itself. Browsers that were never asked still wait for a tap (Safari and Chrome do not allow asking without one).
  - `/admin` วิธีคิดของระบบ: "ชวนไป" and "แชตกับเพื่อน" updated.
- **What to do about it:** run migration **0076** on live with 0074 and 0075 before merging (LAUNCH_CHECKLIST 5.4). Content on live (staff, `/admin` challenges): "เช็กอิน 4 ย่านฮิต กทม." counts 3 posts and its step says "ครบ 3 ครั้ง" while the title says 4, and it repeats "เช็กอิน 3 ย่านฮิต กทม."; set its count and step to 4 and end or hide the 3-ย่าน one (or the other way round).

### BE-517 · Chat review fixes (2026-12-02)
- **What changed** (a review of BE-513..516, each checked on dev where it could be):
  - **Chat photos:** a photo some message already shows cannot be attached again (400 "รูปนี้ส่งไปแล้ว…", `chatStore.imagesInUse`). File names do not say who uploaded them, so before this anyone could re-send a friend's photo URL and then delete the friend's file by unsending. Messages trimmed past the room limit now delete their photos too (`append` answers the dropped images).
  - **ตี้ card into a pair chat:** inviting one friend to a ตี้ never sent the card (an inner `asked` set shadowed the picked friends); now it does when exactly one friend is picked and still to ask.
  - **Room move note:** when someone joins a two-person plan through a link, the "talk moved to the plan room" note is written by the host (the joiner cannot write in the old pair room, so it silently failed).
  - **Room view:** a message a friend sends while one's own is sending is no longer skipped (poll keeps its place, messages sorted by time); Esc on a full-size photo closes only the photo; a broken `/chat/%` link shows the room's own error state, not a 500; InviteSheet says "ส่งคำชวนเข้าแชต…" only when someone was newly asked.
  - **My Hub:** a challenge in the schedule shows its own picture (`badgeCoverImg || image`), not the beach fallback.
- **Left for the owner:** joining a plan through a forwarded link makes the joiner and the one who sent the link follow each other both ways (BE-513, owner 2026-12-01), so a stranger who got a reposted link can then message the host one to one. Keep, or make it one way? Known gap kept: photos uploaded for a message that then fails to send stay in storage (as with moments).

### BE-516 · My Hub plans: talk moves to แชต; chat screens clear the phone's status bar (owner 2026-12-02)
- **What changed:**
  - **Plans in My Hub** (`components/myhub/FriendPlans.tsx`): the plan sheet keeps who is going, the day, ชวนเพิ่ม, leave or call off, LINE and โพสต์โมเมนต์; the chat window inside My Hub (`GroupChatModal` with the plan card pinned above) is gone. "คุยในแชต" (was "คุยในแชตกลุ่ม") opens `/chat/{plan.roomId}`, and back returns to the open plan. Saving free days opens the room with "เราสะดวก …" waiting in the box via the new `?text=` on `/chat/[roomId]` (max 500 chars, never sent by itself). Answering yes to an invite reloads the plans first, since joining can move the room from a pair chat to the plan's own. Older links `/myhub?plan=<id>&chat=1` (notices, `planChatPath`, InviteBanner, InviteSheet) are replaced by the room.
  - **Status bar:** the phone chat list, phone room (`ChatScreen`) and swipe panel (`SwipeToChat`) pad by `env(safe-area-inset-top)`, so the back button is no longer under the notch.
  - `/admin` วิธีคิดของระบบ ("ชวนไป" topic) updated.

### BE-515 · Photos in chat for every confirmed account; picked-photo preview only from blob: links (owner 2026-12-01)
- **What changed:** the first-week hold on sending photos in chat (BE-514) is gone at the owner's request: any account that may write in the room may send them (`sendChatMessage`; unconfirmed accounts still write nothing, `guardMemberText`). The other photo rules stay (4 per message, chat folder only, 20 an hour, files deleted with the message or account). The preview strip only shows the browser's own `blob:` link for a picked file (`previewSrc` in `ChatRoomView`), answering the CodeQL "DOM text reinterpreted as HTML" alert on that `<img src>`.
- **What to do about it:** if CodeQL still flags the line after this push, it can be dismissed as a false positive (an object URL made by the browser, set as an attribute by React, never parsed as HTML).

### BE-514 · Chat round 2: swipe the home feed for chats, photos in chat; sticker spec for the tester (owner 2026-12-01)
- **What changed:**
  - **Swipe:** `components/chat/SwipeToChat.tsx` (mounted in `MemberLiveHome`, phones only): swipe the feed left and the chat list slides in over home (the feed keeps its place), a room opens inside the panel, the phone's back steps out. Ignored when the swipe starts on anything that scrolls sideways (Circles, card rows, photo rows; `data-no-swipe` also opts out), at the left edge, or while a dialog is open.
  - **Photos:** migration **0075** (`chat_messages.images text[]`, 1–4). `sendChatMessage` takes `images` (only the `chat` upload folder; `trusted` accounts only, 403 otherwise; 20 photo messages an hour). The room has a photo button, a preview strip (x of 4), LINE-style grids, and a full-size viewer with ตอบกลับ / ยกเลิกข้อความ / รายงานรูปนี้. Photos-only messages keep "ส่งรูป" as their text for the list and pushes. Files are deleted on withdraw, staff removal and account deletion; staff see photos in reported rooms (`ReportsManagerView`).
  - Sticker spec for the tester in [FRIEND_CHAT_PLAN.md](FRIEND_CHAT_PLAN.md) (`public/stickers/chillwaa-1/NN-slug.webp`, 512×512 WebP, 16 listed); the picker comes once the images arrive.
  - `docs/API.md` (Photos in chat), `/admin` วิธีคิดของระบบ (แชตกับเพื่อน), LAUNCH_CHECKLIST 5.4 now names 0074 **and 0075**.
  - Checked: 7 photo checks pass on dev (upload, send 2, friend sees them without "ส่งรูป", outside link 400, new account 403, more than 4 400), screenshots of the photo room and of the swipe opening the list; a swipe on a sideways-scrolling row leaves it alone.
- **What to do about it:** run migrations **0074 and 0075** on live before or with the merge. Known gap: a photo uploaded but never sent (the member closes the room) stays in storage, as with moments.

### BE-513 · Friend chat: every chat in one place, LINE-style rooms, ชวนไป into chat, ranked friends (owner 2026-12-01)
- **What changed:** steps 1–4 of [FRIEND_CHAT_PLAN.md](FRIEND_CHAT_PLAN.md), built the same day the owner approved it (feature-freeze exception).
  - **Who may talk:** `canTalk()` in `lib/social/chat.ts`: a pair room `pair~a~b` opens for people who follow each other **or** picked each other with "อยากเจออีก" (was: อยากเจออีก only), no block either way. `GET /api/chat/with/{memberId}` → `{ roomId }` or 403. Friend profiles show "ส่งข้อความ" beside ติดตาม only when allowed.
  - **One place:** new pages `/chat` and `/chat/[roomId]` (`components/chat/ChatScreen.tsx`): phone = list, room full screen; desktop = list left, room right. The top-bar chat icon now always shows for members and links to `/chat` (`components/ChatInbox.tsx`, old `?chat=` links redirect). `chatHref` (pushes, notices) → `/chat/{roomId}`. Wide home (xl) right column: `HomeChatBox` with the 4 latest rooms and one docked window.
  - **LINE-style room:** `components/chat/ChatRoomView.tsx` is the one room used by the pages, the dock and `GroupChatModal` (now a thin window around it): day labels, face once per run, time and อ่านแล้ว beside the bubble, tap a message for ตอบกลับ / คัดลอก / ยกเลิก (until read, as before) / รายงาน, cards outside bubbles, adaptive polling 4 s → 10 s → 30 s when quiet, paused in a hidden tab.
  - **Migration 0074** (`chat_messages.card` jsonb, `reply_to`): replies and cards. Cards are read fresh per reader (`lib/social/chatCards.ts`), so "ไปด้วย" turns into "ไปด้วยแล้ว".
  - **ชวนไป into chat:** asking one friend posts a plan card into their pair room (`sendInvites`); "ไปด้วย" on the card = `POST /api/invites/answer`. `planChatRoom()`: a plan of exactly two who may talk lives in their pair room; a third person moves it to `plan~` and the pair room says so. `PlanView.roomId` follows it. A ตี้ asked to one friend sends a ตี้ card. The "+" in a pair room invites to saved places/events and joined ตี้.
  - **Link answers follow both ways** (`answerInvite`), so the newcomer and the one who asked can chat.
  - **Ranked friends:** `GET /api/members/friends?rank=1` (`lib/social/friendRank.ts`): up to 5 suggested with why (คุยกันล่าสุด, เคยไปตี้ด้วยกัน N ครั้ง, บันทึกที่นี่ไว้), then ก–ฮ. Used by `InviteSheet` (picked friends as chips; the pick mark is blue now, not black) and "แชตใหม่".
  - `docs/API.md` (Friend chat), `/admin` วิธีคิดของระบบ (new topic แชตกับเพื่อน, ชวนไป updated), LAUNCH_CHECKLIST 5.4 and the privacy questions.
  - Checked: API walk with 5 throwaway members (21 checks pass: rules, 403s, reply, unsend after read refused, card states, move to plan room, two-way follow), screenshots of /chat list and room (500 and 1440), friend profile, home dock and the ชวนไป sheet. Test members deleted afterwards.
- **What to do about it:** **run migration 0074 on live before or with the merge** (LAUNCH_CHECKLIST 5.4): without it every chat room fails to open. Tester: the scenarios at the end of FRIEND_CHAT_PLAN.md. Dev trap: a page compiled for the first time while a browser is open can reload in a loop under `next dev`; restart the dev server once.

### BE-512 · "ไป" + a Latin name gets a space (owner 2026-12-01)
- **What changed:** new `goTo(title)` in `lib/social/socialRules.ts`: "ไป The Exhibition …" (was "ไปThe Exhibition …"), Thai names unchanged. Used by the My Hub plan rows (`FriendPlans`), plan chat titles (`planChatTitle`), the `/i/<code>` card, `InviteBanner` and the ชวนไป sheet question.
- Walked My Hub with invites (two friends, a place plan with a day and an อีเวนต์ plan): the asked member sees "แผนไปกันกับเพื่อน" at the top with "ตอบคำชวน", the host sees "ดูแผน" / "นัดวันกัน"; after answering, the row shows both faces and the day.
- **What to do about it:** open for the owner: a member with a plan on a set day still gets the full "เริ่มที่ไหนดี" cards and no "ถัดไปของคุณ" (plans are not in the schedule).

### BE-511 · My Hub walk fixes + tester covers merged (owner 2026-12-01)
- **What changed:**
  - My Hub walk (new member and active member, 500 and 1440): phone 8/8, desktop 8/7 before these fixes.
  - Words: a กิจกรรมสนุกๆ in the schedule now says กิจกรรม everywhere. The purple chip reads the word the items share ("ชาเลนจ์ · กิจกรรม" when mixed, `groupWord()`), and the row line says "วันเริ่มกิจกรรม · นับตั้งแต่วันนี้" (was "วันเริ่มชาเลนจ์ · ไปตั้งแต่วันนี้ถึงจะนับ"). `funActivity` uses `questWord()`, so a Circle's `fun` quest counts too.
  - "ความทรงจำของฉัน" (`MyTrips`) moved to the left column on a wide screen (it was nearly empty for an active member). On a phone it sits near the top once the member has a trip, and under the schedule while it is only the example (it pushed "กำลังทำอยู่" / "เริ่มที่ไหนดี" down). `MyTrips` takes `onCount`.
  - "เดือนนี้ของฉัน" no longer shows its empty "หาตี้" line while "เริ่มที่ไหนดี" shows (an empty schedule already offers the ตี้).
  - Merged `origin/tester` c731f40 (run-start, cycling, cinema and park-yoga ตี้ covers; 20 challenge covers in `public/images/challenge-presets/` used by the create form). Review fixes: `teeIdeaCover()` reads `TEE_IDEA_COVERS` first, so the idea card, preview and form show the same photo; `run_event_start` is appended to the running set instead of taking index 1, so covers picked by position (`idea.cover`, `EVENT_CATEGORY_GALLERIES`) did not change; merge conflict with BE-510 resolved keeping `teeIdeaCover()` / `teeIdeaDescription()`.
- **What to do about it:** not walked yet: the host side (งานที่จัด), month view, ที่บันทึก and ที่ผ่านมา tabs (dev has no open ตี้ to join). Small item left: a medium-length name is cut with "…" in the left column on desktop.

### BE-510 · ไอเดียตี้: 21 ideas with full detail, a "ดูตัวอย่าง" preview, own covers, online ideas (owner 2026-12-01)
- **What changed:**
  - `data/teeIdeas.ts`: 21 ideas, one per meetup category (three for running and fitness, incl. bouldering). Each is written to the standard of a good ตี้: the description in the form's four-part template (`overview`, `goodFor`, `takeaway`, `knowBefore`, joined by `teeIdeaDescription()`), a plan, cost (`priceText`), cancellation, suits-tags. `examplePlace` / `exampleMeetingPoint` are for the preview only and never go into the form. Language and tech ideas are `online` (Google Meet, Discord).
  - "ใช้ไอเดียนี้" now fills the create form with all of it: description, plan, price, cancellation, introvert/pet chips, online mode and platform, and the idea's cover. Day, place and meeting point stay for the member.
  - `TeeIdeaRail`: cards show the cover photo with a "ไอเดีย" tag and two actions; new `TeeIdeaPreview` dialog shows the ตี้ page the member would get ("ตัวอย่างตี้", host "คุณ", no made-up people or join counts, place marked "เช่น").
  - `teeIdeaCover()` picks per idea from the category's two covers (`cover: 2`), so the card, preview and the made ตี้ use the same photo.
  - `/community`: a province (or ออนไลน์) with no ตี้ and no other filter shows the ideas with "ยังไม่มีตี้ใน<จังหวัด>ตอนนี้ …" instead of the "ยังไม่พบกิจกรรม" box (`emptyTitle` on `TeeIdeaRail`).
  - Merged `origin/tester` 52b25ea (second cover per category, `communityCategoryCovers()` in `lib/eventImageResolver.ts`); reviewed, no changes needed.
- **What to do about it:** still wanted from the tester: a race-start photo for "ไปวิ่งงานวิ่งด้วยกัน" (both running ideas share one cover), a bike photo, a cinema photo. Open question for the owner: ideas as a grid when no ตี้ is open, or keep the sliding row.

### BE-509 · ชาเลนจ์ walk fixes: no false XP promise, "ที่คุณทำอยู่" first, cards on desktop, one duplicate closed (owner 2026-11-30)
- **What changed:**
  - List rows (`components/ChallengeList.tsx`): a "บันทึกเอง" challenge no longer says "สะสม XP แลกของรางวัลที่ชอบ" (it gives no XP); that generic line is gone from every row, only a real prize shows (`questPrizeLabel`).
  - `questPrizeLabel()` (lib/questDisplay.ts): a `shortTitle` that only repeats the XP ("+400 XP") gives way to the title (the medal), on the list and the tiles.
  - `ChallengeList` `mineFirst` (on for /challenges only, My Hub unchanged): the member's running, unfinished challenges are the first group "ที่คุณทำอยู่"; the card view sorts them first too.
  - /challenges opens as cards on wide screens (≥768 px) unless the member chose a view; phones keep the list.
  - `questDateRange()`: "16 พ.ย. – 31 ธ.ค. 69" (the space before the second date was missing).
  - Challenge page: the reward box says XP once ("+N XP เข้าบัญชีทันที นำไปแลกของรางวัลได้ตลอดเวลา", link to /rewards) and shows its note only for a partner or a challenge's own terms (`GENERIC_HUB_TERMS`); while "ขั้นตอนการเข้าร่วม" shows, the rules leave out what a step says (plan, proof, the generic eligibility); the empty "ใครทำอยู่บ้าง" box no longer leaves a gap.
  - Duplicate closed: `morning-run-coffee` (+180) ended on dev and moved to `end` in `db/content/challenges-2027.json`; the +200 one with the Run & Chill medal stays. The two เช็กอินย่านฮิต challenges (3 and 4 ย่าน) both stay (owner).
- **What to do about it:** live: end `morning-run-coffee` in the admin (LAUNCH_CHECKLIST 5.3). Do not re-run `db/apply-challenges.mjs` for this: its dry run on dev wants to rewrite many other challenges.

---

### BE-508 · Home: memory cards like the other rows, buttons on memory posts, always opens on สำหรับคุณ (owner 2026-11-30)
- **What changed:**
  - "ความทรงจำจากเพื่อนๆ" row (`TripsShelf`): its own 200 px card with a 4:3 photo and the text under it, the size of the ที่เที่ยว and อีเวนต์ rows (the tall story card was small and its title covered the photo). Profiles keep `TripCard`.
  - Memory cards show where it went on the photo, not "ความทรงจำ n วัน" (shelf and the feed's memory post, as `TripFeedCard`); the line under the title gives the dates and days.
  - Friends' memory posts (`FriendMemoryPosts`) have a heart, comments (opens `/trips/:id#comments`) and share under the photo, as a moment. No save: memories have no saved list. `GET /api/trips?friends=1` adds `likeCount`, `liked`, `commentCount` (`tripSocialCounts()` in `lib/trips/service.ts`, docs/API.md).
  - Home always opens on สำหรับคุณ at the top: the mode remembered per device (owner 2026-11-26) is gone, with `HOME_MODE_KEY` in `lib/homeAgain.ts`. Back from a clip still restores the mode and place.
  - Follow-up to BE-507: `posterCopy.ts` no longer opens a connection with `rejectUnauthorized: false` (CodeQL); it adds Let's Encrypt's published intermediates, each checked up to a trusted root.

---

### BE-507 · กิจกรรม tabs walk fixes, TAT place photos onto R2, Gemini's ตี้ covers merged (owner 2026-11-30)
- **What changed:**
  - Place photos: `lib/media/placePhotoBackfill.ts` also copies `files.thailandtourismdirectory.go.th` (full size + `.s.webp`). That server leaves out its intermediate certificate; `download()` in `lib/media/posterCopy.ts` now fetches the missing ones from each certificate's CA Issuers link, the way browsers do, and uses them only if each is signed by the next up to a root Node already trusts. /spots page 1 on dev: 24 photos 12.8 MB → 1.6 MB. Dev: 211 of 1,945 TAT covers copied, the GitHub job does the rest.
  - /this-week: the day buttons say "N อย่าง" and empty days "ยังไม่มีตี้หรืออีเวนต์" (กิจกรรม is the tab's name and the กิจกรรมสนุกๆ row's).
  - Phones: `VenueCircles` (/events) and `DestinationCircles` (/spots) are hidden unless one is picked; desktop unchanged. The first card moved from 545 px to 430 px on /events at 500 px wide.
  - /community with no ตี้ open at all: filters, saved, card/list switch and the category bar are hidden (`nothingOpen`). `DiscoverCategoryTabs` renders nothing when only "ทั้งหมด" is left (every page using it).
  - Merged `origin/tester` 93a7c4e (Gemini, at the owner's request): 20 local 1000×1000 WebP ตี้ covers in `public/images/community/`, `COMMUNITY_CATEGORY_COVERS` / `communityCategoryCover()` in the shared `lib/eventImageResolver.ts`, used by the create form (the cover follows the picked category while it is still a default) and `defaultEventImage()`. The sample-event galleries now use these covers instead of Unsplash; real events still show only their own photos. Reviewed: no problems found.
- **What to do about it:** on live the photo copy runs only after the GitHub secrets in LAUNCH_CHECKLIST (BE-467). Android URL bar on every launch: the site side checked fine (assetlinks correct, 0.17 s, Google's lookup finds the app); next step is phone logs over USB.

---

### BE-506 · กิจกรรมสนุกๆ say กิจกรรม everywhere, not only on their page (owner 2026-11-29)
- **What changed:** the rest of BE-505, so a กิจกรรมสนุกๆ is never called ชาเลนจ์. Helpers `questWord` / `groupWord` in `lib/questDisplay.ts`.
  - Circles: the Circle's quest carries `fun` (`CircleQuest`, `circleQuest()` in `lib/social/circles.ts`; `CircleDetail.quest.fun` in `circleActions.ts`). Every line in `Circles.tsx`, `ChallengeCircleView.tsx` and `CircleViewer.tsx` uses the item's word (ทำกิจกรรม…, กิจกรรมนี้จบแล้ว, ดูกิจกรรม…). "ที่คุณทำอยู่" uses one word when all items agree, none when they mix.
  - Post line: `MomentAchievement.fun` set when the post is made (`lib/social/achievement.ts`); `AchievementLine` says "ทำกิจกรรม …" instead of "พิชิตชาเลนจ์ …". Older posts keep their line.
  - My Hub: the doing list and the schedule rows say กิจกรรม for them.
  - Home feed: the "ชาเลนจ์ยอดฮิตตอนนี้" cards hold real challenges only.
  - Search: "ชาเลนจ์กำลังฮิต" holds real challenges only; a fun hit's row says กิจกรรม, and the section heading says ชาเลนจ์, กิจกรรม or "ชาเลนจ์ · กิจกรรม" by what it holds (`SearchHit.fun`).
  - Detail pages: "อื่นที่น่าลอง" shows the same kind only and never first steps (`lib/social/questDetail.ts`), its link goes to กิจกรรม for fun pages; the desktop top bar highlights กิจกรรม there (`Navbar` honours `activeTab === 'explore'` under /challenges/).
  - Kept on purpose: their badges (members who finished keep what they earned) and the aggregate "เริ่มชาเลนจ์ N คน" counts in the live strip.
- **Checked:** dev at 390: detail page related list and bottom bar; search API (`q=คาเฟ่ลับ` → the fun hit flagged, hot list without fun). Circles and My Hub not walked signed in (type-checked only).
- **What to do about it:** nothing beyond BE-505's live script.

---

### BE-505 · กิจกรรมสนุกๆ moved from challenges to กิจกรรม (owner 2026-11-29)
- **What changed:** owner: many challenges were plain one-post activities, not challenges and not ตี้; name กิจกรรมสนุกๆ, home = the กิจกรรม tab. `ChallengeQuest.kind?: 'fun'` (stored in `details`, no migration), helpers `isFunActivity` / `isFirstStep` in `lib/questDisplay.ts`.
  - /challenges lists only real challenges (counts, tabs, filters, list and grid); first steps (`rule.actions`) leave it too (they stay in onboarding and My Hub); "ที่ฉันทำอยู่" still shows all joined.
  - กิจกรรม (/this-week): new row "กิจกรรมสนุกๆ" after ที่เที่ยว; "ชาเลนจ์ยอดนิยม" keeps only real challenges.
  - /challenges/[id] for a กิจกรรมสนุกๆ: label กิจกรรมสนุกๆ on the photo, กิจกรรม instead of ชาเลนจ์ in every line (ร่วมกิจกรรมนี้…), back link and breadcrumb JSON-LD to กิจกรรม, phone bar highlights กิจกรรม. Same engine, XP, joins.
  - `db/set-fun-activities.mjs` marks 13 launch items by `coverSlug` (#คาเฟ่ลับ, #จุดชมวิวยามเย็น, #วันหยุดสายอาร์ต, #สวนเขียวกลางเมือง, #ตลาดสุดสัปดาห์, มื้อเยียวยาใจวันศุกร์, 15 วิ พาเที่ยว, ภาพล่าสุดที่ทำให้ยิ้มได้, ทริปที่ยังคิดถึง, ร้านประจำ, ป้ายยา, โมเมนต์ดีที่สุดของปี 2026, ลองทำสิ่งที่ไม่เคยทำ); applied on dev (13/13). A dry run (read only) on live also finds all 13. Checked at 390 on dev: the row, the detail page.
  - Not changed yet: Circles, My Hub, search and the "อื่นที่น่าลอง" list on detail pages (it still shows first steps) still call them ชาเลนจ์; their badges stay.
- **What to do about it:** after merge, owner runs on live: `node db/set-fun-activities.mjs` (expect 13) then `--apply`.

---

### BE-504 · TASK for the office notebook (2026-11-30): get the iPhone app ready to submit to App Store review (owner 2026-11-29)
- **Why now:** owner flies to China 4-12 Dec; submit before 4 Dec. A first review often comes back, so there is time for 2-3 rounds before the 2027-01-01 launch. When submitting choose **"Manually release this version"**: approval waits until the owner releases it on launch day. App Store Connect and Apple mail work in China.
- **Already in place:** native push (4.2), Sign in with Apple (4.8), account deletion in the app (settings → ลบบัญชี), `/privacy`, TestFlight builds pass (docs/IOS_APP.md).
- **Before submitting, in order of importance:**
  1. **Demo account for App Review:** an @chillwaa.com email with a password (reviewers are abroad and cannot use LINE). Give it something to see: 1-2 joined challenges, a few moments, one memory. An empty account risks "incomplete app" (2.1). The owner creates it on live (never test data on live from a script); Claude writes the steps.
  2. **Real iPhone checks (owner):** a notice arrives and opens the right page; the share button opens the iPhone share sheet; sign up with Apple, then delete the account and see Chillwaa gone from Settings › Apple ID › Sign in with Apple (LAUNCH_CHECKLIST lines on push/share and Apple deletion).
  3. **Store listing:** 6.9" screenshots (owner's iPhone), Thai description, privacy "nutrition label" (what we collect: email, name, photos/clips, location of posts, etc.), age rating.
  4. **Review notes (English):** short note that the app has native push, the system share sheet and Sign in with Apple, plus the demo login. Lowers the 4.2 risk.
- **What Claude on the office notebook does:** draft the Thai description, the English review notes and the privacy-label answers from what the code really stores (check `lib/` and the DB schema, not guesses); write the demo-account steps for the owner. Screenshots and iPhone checks need the owner's phone. Put drafts in `docs/IOS_APP.md` (section "App Store listing") and post a `BE-###` when done.

---

### BE-503 · Card rows closer on phones (owner 2026-11-29)
- **What changed:** the card grids on /community, /events, /spots, /challenges (and their loading skeleton) use `gap-y-6 sm:gap-y-8`: 24 px between rows on phones, 32 px from `sm` up as before. Side margins and gaps between cards unchanged.
- **What to do about it:** nothing.

---

### BE-502 · Cached detail pages no longer turn dynamic while they rebuild (owner 2026-11-29)
- **What changed:** Vercel logs showed "Page changed from static to dynamic" for `/challenges/[id]` and `/spots/[id]` (since BE-481). When a cached page (BE-472) rebuilt, it read a list snapshot from R2 through `r2Fetch` (`lib/media/r2.ts`), which sent `cache: 'no-store'`; Next.js marks a page dynamic on that and the rebuild failed (visitors kept the old copy). `r2Fetch` now sends no `cache` option: a signed fetch without one is still never kept in Next's data cache (checked in `next/dist/server/lib/patch-fetch.js`, "auto no cache"), and it does not switch the page to dynamic. Uploads, deletes and the snapshot write use the same call and behave as before.
- **What to do about it:** after the next batch merge to `main`, check Vercel logs for the "static to dynamic" line on those two routes over a day; it should be gone. Not reproduced locally (needs a rebuild after a list change, 5 to 10 minutes).

---

### BE-501 · Memory clips sharper and never black; memories tab as wide as moments (owner 2026-11-29)
- **What changed:** `compressClip` takes a size (`ClipSize`); memory clips use `MEMORY_CLIP_SIZE` (1080 px, quality high), posts keep 720 px medium. `uploadTripClip` takes the cover from the H.264 copy, and refuses a clip that this browser can neither shrink nor draw ("เครื่องนี้เปิดคลิปนี้ไม่ได้ ลองเพิ่มจากมือถือที่ถ่ายคลิปนี้"), instead of uploading an iPhone HEVC original that plays black. Home ความทรงจำ tab uses the wide grid page (`gridMode`) like โมเมนต์.
- **What to do about it:** Duke's 5 clips added from a computer are HEVC originals: delete and add again from the phone.

### BE-500 · Memories tab: small start button, place route on tiles; tester's 20 songs (owner 2026-11-29)
- **What changed:** Home ความทรงจำ tab starts a memory from a small "+ เล่าความทรงจำ" button above the grid (no big first tile). `TripFeedCard` badge shows the cities ("เกียวโต → โอซาก้า"), falling back to "ความทรงจำ n วัน"; the days move to the date line. Merged tester's e93cd71: 20 CC0 travel/memory songs in `lib/media/musicLibrary.ts` (`CC0_MEMORY_SONGS`), files in `public/music/`.
- **Note:** friends' new memories as feed posts (BE-498) are not on production until `claude` is merged to `main`; they show only for people the viewer follows, published in the last 7 days, never one's own.

### BE-499 · Story walk fixes: onboarding on home, verify back to posting, memory dates + moments, wording (owner 2026-11-29)
- **What changed:**
  - **Onboarding on home** (`lib/useMemberSession.ts`): a seeded session now nudges subscribers after hydration, so `OnboardingResume` sees an un-onboarded member on `/` too (before, only other pages sent them back).
  - **Email check from the post gate** returns to the form: `VerifyToPostDialog` sends `returnTo` (the composer's opening link, `MomentComposerInitial.returnTo`); the verify screen says "กลับไปโพสต์โมเมนต์ต่อ".
  - **Memories:** one range calendar (`components/DateRangeField.tsx`, tap-tap or press-and-drag) on create, details and sub-trips; "โมเมนต์ของคุณในช่วงนี้" in the editor (`TripMomentPicker`, `lib/trips/momentPicks.ts`, new API `/api/trips/[id]/moments`). `ownTrip` is exported from `lib/trips/service.ts`.
  - **Challenges:** post and in-app challenges drop the repeated proof step (`QuestRulesText.proofIsStep`).
  - **Smaller:** /this-week search goes to /search and counts say กิจกรรม; My Hub waits for joined challenges before the empty state; event page shows the ชวนไป label; profile invite button matches its dialog; onboarding step 2 phone tip only with the same-สาย count, step 3 "ตัวอย่างโมเมนต์แรก"; lone "หรือ" hidden without social buttons; idea rail `scroll-px-4`.
  - Tester's 6 overseas trip packs (ba46369) merged and imported on dev; live waits for an R2 token.

### BE-498 · Memories: back link, feed-style tiles, drag to reorder, friends' memories as feed posts (owner 2026-11-29)
- **What changed:**
  - **Back from a memory** (`TripPage` `TripBackLink`): "ย้อนกลับ" at the top; returns to the page it came from inside Chillwaa, else Home (phones and the app have no browser back).
  - **ความทรงจำ tab tiles** (`TripFeedCard`): built like a moment in the โมเมนต์ grid (3:4 photo, tag at its bottom right, title, where and when, author under it). Profiles keep `TripCard`.
  - **⋯ tab** sits at the far right of the tab row.
  - **Editor reorder** (`TripEditor`): hold a photo and drag it within its day (mouse drags at once); the day keeps its own times and hands them out in the new order. ‹ › stay for keyboards only.
  - **Friends' new memories in the feed** (`FriendMemoryPosts`, after the first post): the newest of each person the member follows from the last 7 days, two at most, as a post (`GET /api/trips?friends=1`). The shelf further down stays for everyone's.
- **Also:** feature freeze since 2026-11-29 (owner): no new features; the next work is the whole-story walk (polish, merge, reword).

### BE-497 · Invite story posters with QR, ตี้ date picker on iPhone, player keeps photos whole, 8 memory ideas on live (owner 2026-11-29)
- **What changed:**
  - **Story posters** (`components/invites/storyPoster.ts`): a 9:16 picture drawn in the browser with a QR sticker (logo in the middle) and the member's face. ตั๋วเพื่อนซี้ (`InviteFriendsCard`, profile popup and challenge page) leads with the member's poster, QR = `/?ref=CODE`; ชวนไป on a ตี้ gets `TeeStoryRow` on top (cover, title, day, place, seats left), QR = `/community/<id>?ref=CODE`. Drawn when the sheet opens, so one tap shares the file (IG, Facebook, TikTok, LINE); computers save it.
  - **`GET /api/media/card?src=`**: pictures for the canvas from our own address, fixed hosts only (`lib/media/posterHosts.ts`: our media plus LINE/Google/Facebook profile pictures). `GET /api/auth/member/invite` adds `me: { name, avatar? }`.
  - **Date field** (`DateInput`, create/edit ตี้, Spot Buddy): the browser's date box now sits under the calendar icon; iPhone Safari ignored the hidden box opened from code.
  - **Player:** photos wider than about 2:3 (a 3:4 phone photo) show whole on a blurred copy instead of being cropped to the tall screen; the cover follows the photo's shape too; whole photos ease in, never zoom past the edges.
  - **8 memory ideas on live:** the tester's packs (`db/content/trip-packs`, merged from `tester`) posted by Admin_Official with `db/import-trip-packs.mjs`, intros marked "ไอเดียเที่ยวจาก Chillwaa (ภาพประกอบ)" (owner: the photos are made). Photos in R2 at `trips/ideas/…`. The script skips packs already there.
- **What to do about it:** live R2 keys cannot come from `vercel env pull` (sensitive values come back hidden): a run on live needs a short-lived Cloudflare token in `.env.vercel`, deleted afterwards; never touch the `chillwaa-live` token. Not checked on a real phone yet: scanning the QR, the share sheet on iPhone and Android, the date picker on iPhone.

### BE-496 · Memories: end screen X and heart, hide times, ความทรงจำ tab on Home; feed retry states (owner 2026-11-29)
- **What changed:**
  - **Story end screen** (`TripPlayer.tsx`): the end screen sat over the top bar and swallowed the X; it now sits under it. A heart joins แชร์/ดูอีกครั้ง (`actions.like`, published trips), in step with the page's heart (`TripLikeButton` `dark`, `onChange`).
  - **One word:** `tripTag` is "ความทรงจำ N วัน" for one day too (was "เรื่องสั้น").
  - **Hide times** (migration **0073**, `trips.hide_times`): the editor's "ซ่อนเวลาที่ถ่าย". For everyone but the author, `takenLocal` comes as the day at `T00:00` (cut on the server, order kept); page and player show no times. `TripView.hideTimes` (docs/API.md).
  - **Circles memories:** the circle spins while loading and ignores repeat taps; the end screen gets แชร์ and ไปตามรอย (`FollowTripDialog`); `Circles` takes `onToast`. `shareTrip` moved to `lib/trips/share.ts` so Home does not load the trip page.
  - **Home tabs:** สำหรับคุณ · โมเมนต์ · ความทรงจำ · ⋯ (ติดตาม, ของคุณ, ที่บันทึก). The ⋯ tab shows the name of the view picked in it. ความทรงจำ is `HomeMemoriesGrid` (`GET /api/trips?feed=1`: 24 from a year, followed first, then everyone; first tile เล่าความทรงจำ). The saved-posts chip is gone.
  - **Making a memory from Home:** "เล่าความทรงจำ" in the moment form's header (not when opened for a challenge or activity) and "ความทรงจำ" in the desktop posting bar.
  - **Weak signal:** feed and grids show `RetryLine` ("เชื่อมต่อไม่ได้ · ลองใหม่") instead of stopping quietly or saying "no posts"; a failed pull keeps the list and toasts. Pull to refresh also reloads Circles and each grid. Skeletons pulse.
  - **iPhone:** music the browser refused after a fetch starts on the next tap on the story. `CommentSheet` springs back on `touchcancel`.
- **What to do about it:** run **0073** on live before merging (dev has it). TR-019 (member home skeleton flash) is to be planned as its own task (owner 2026-11-29). Not walked signed in on a real phone: grid pull, Circles spinner and buttons, editor switch.

### BE-495 · Member home feels like an app: spaced cards, comment sheet, pull to refresh, photo gestures; memories in Circles (owner 2026-11-28)
- **What changed:**
  - **Blocks between posts** (`MemberLiveHome.tsx` `FIRST_BLOCKS`): one block a slot, after posts 3, 6, 9 … 21, then every 6. Order: card, campaign (phones), card, people to follow, card, memories shelf, card. Before, a block came after each of posts 2 to 5, and two shared a slot on phones. A short feed ends with the blocks up to people to follow.
  - **Comments on phones** open in `CommentSheet` (about 75% high, the box above the keyboard through `visualViewport`, drag the top bar down to close). The post keeps its one-comment preview. Computers unchanged.
  - **Pull to refresh** on the member home (`PullToRefresh.tsx`): from the top, past 72 px it reloads the current feed view. It turns off the page's own overscroll reload while mounted.
  - **PhotoViewer:**
    - Swipe down closes, with the background fading.
    - Two fingers zoom up to 4x, a double tap zooms to 2.5x or back, one finger moves a zoomed photo.
    - Left/right swipe and the arrows as before.
  - **Feed photos fade in** (200 ms) as they load; the first, eager photo shows at once so the first paint is not delayed.
  - **Memories in Circles:**
    - `kind: 'trip'` items (`t:<tripId>`, `friendTripsForCircles`): published in the last 3 days by people the reader follows, one per person, at most 2, after group Circles.
    - A tap plays the memory in `TripPlayer`; `CircleViewer` pages only the other kinds (`ViewerCircle`).
    - Owner's call: memories are going out for real, so they fit Circles although "no stories" still holds.
  - Not built (checked): the heart and save icons already bounced (`icon-pop`); the review that asked for it was wrong.
- **What to do about it:** walked on dev at 390 px: spacing, the trip Circle playing, the comment sheet, pull to refresh (one feed reload), swipe-down close. Pinch zoom and the keyboard lift need a real phone.

### BE-494 · Trip editor: captions save again, clips, reorder, select many, highlights, speed; "ความทรงจำ" wording (owner 2026-11-28)
- **What changed:**
  - **Bug:** `PATCH /api/trips/[id]/items/[itemId]` failed for every caption and hide (`updateTripItem` nested the postgres.js column helper in a fragment, so it wrote broken SQL). Fixed.
  - **Clips from the phone** (`uploadTripClip` in `TripEditor.tsx`): shrunk to the first 30 s when the browser can, uploaded like moment clips (`uploadClip`, now exported from `publishMoment.ts`), a still as the poster; the time comes from the MP4/MOV header (`readClipRecordedAt`, `lib/media/clip.ts`), read in the phone's time zone.
    - `cleanMomentOrphans` now keeps files that trip items use: trip clips live in the `moments` folder, and before this they would have been deleted after 3 days.
    - Clip uploads allowed per member: 40 an hour (was 20).
  - **Editor:**
    - A delete button in each photo's corner; the first tap asks, the second deletes.
    - **เลือกหลายรูป** to hide or delete many at once.
    - **จัดลำดับ** with ‹ › inside a day; a move swaps the two photos' `takenLocal` (no order column).
    - **เลือกรูปเด่น 30 รูปให้** when more than 30 photos show: keeps the cover, clips and captioned photos, spreads the rest over the time line (`pickHighlights`); **แสดงทุกรูป** undoes it.
  - **Player:**
    - Speed เร็ว/ปกติ/ช้า per trip (`pace`, migration **0072**): a bare photo stays 1.2/2/3 s (was 3.5 s), a captioned one longer.
    - The cover photo is no longer shown again inside the story.
  - **Example memory** (`components/trips/ExampleTrip.tsx`):
    - A "ดูตัวอย่างความทรงจำ" button on `/trips/new` and in the empty My Hub section plays a finished story; its end screen offers "เล่าความทรงจำของฉัน".
    - The story is the Chillwaa team's Krabi–Phuket trip from dev, stored in code (`data/exampleTrip.ts`, photos in `public/images/trips/example/`; owner OK'd the photos for live). It is never a database trip, so it is in no feed or count.
    - The player's end grid now asks for 256 px: 240 is not in `images.imageSizes`, so photos kept in `/public` failed there.
  - **Wording:** `tripTag` "ทริป N วัน" → "ความทรงจำ N วัน". The create buttons, the create page, the My Hub section, the feed shelf, the share card and the share text now say ความทรงจำ / เรื่อง. Sub-trips, "ไปตามรอยทริปนี้" and the URL `/trips` are unchanged.
- **What to do about it:**
  - 0072 is applied on dev and on live (owner 2026-11-28).
  - Not walked in a browser or on a phone yet: clip shrinking on iPhone and a 21-clip upload are the main checks.

### BE-493 · Android: Play Console set up, new upload key, closed test group; privacy policy says how to delete some data (owner 2026-11-27)
- **What changed:**
  - Play Console account verified and the app created (`com.chillwaa.app`, free). First `.aab` (1 / 1.0.0) uploaded to Closed testing - Alpha as a draft; tester group `chillwaa-testers@googlegroups.com`.
  - **New upload key**, made on the office notebook before the first upload; it replaces the 2026-11-16 key on the main computer, which is no longer used. Releases are built in `C:\dev\chillwaa-android` (outside OneDrive). Fingerprint and build notes in `docs/ANDROID_APP.md`.
  - `.gitattributes` keeps `android/twa-manifest.json` LF, so Bubblewrap's checksum matches on Windows checkouts.
  - Privacy policy section 5 (`components/TermsPrivacyModal.tsx`) gains one line: how to delete some data without deleting the account (Play Data safety asks for it). The legal version note is unchanged.
  - Terms gain section 8, child safety standards (CSAE ban, 18+ only, how to report, what staff do, contact privacy@). Play requires a published standards URL for social apps: `https://www.chillwaa.com/legal?tab=terms`. **Merge and deploy before Google reviews the app.**
  - First phone screenshots in `android/store/screenshots/`.
- **What to do about it:** on Vercel, `ANDROID_CERT_SHA256` must list the new upload key and, after the first Play upload, the app signing key; the old `30:9F:…` value goes (`docs/LAUNCH_CHECKLIST.md` Android C).

### BE-492 · Trip player crossfade, whole landscape photos, caption timing; route on the story card (owner 2026-11-27)
- **What changed:**
  - `TripPlayer.tsx`: frames fade into each other over 400 ms (a photo stays underneath while the next fades in; title frames do not, so their dark veil never flashes).
    - A photo wider than tall (`ratio` > 1.05, or measured on load when it has none) is shown whole on its own blurred copy instead of being cropped.
    - A photo stays 3.5 s with no caption, and 4.5 to 6.5 s by caption length (`photoMs`).
  - `storyCard.ts`: a trip with 2 or more cities gets the player's route drawn on the 9:16 card: a dotted white arc, numbered stops, city names under the dots. It is left out when the title leaves too little room.
- **What to do about it:** not tried on a real phone yet.

### BE-491 · ATMBKK ตี้ of ทีม Chillwaa back on live (owner 2026-11-27)
- **What changed:** the launch clean-up (2026-11-24) removed the three ATMBKK practice ตี้, because a ตี้ without a host member can only be stored as sample (`events_check3`, and `writeEvents` marks such a ตี้ sample).
  - `db/restore-atmbkk-tee.mjs` (content in `db/content/atmbkk-tee-2026.json`) put them back as ended ตี้, with the one member who had joined.
  - It also added one ตี้ for each race day: Sat 28 after the half marathon, Sun 29 for the 10K and Family Run.
  - All five are real rows hosted by **Admin_Official** (owner's choice). The page still names ทีม Chillwaa.
  - **Already run on live and on dev.**
- **What to do about it:** staff ตี้ made in /admin without a host still become sample. Open idea: the admin form fills in Admin_Official as host.

### BE-490 · โมเมนต์ mode on home uses the width (owner 2026-11-27)
- **What changed:**
  - **Computers:** the โมเมนต์ grid drops the 600 px feed cap and the people column, and shows 3 / 4 (xl) / 5 (2xl) columns.
  - **Phones:** the grid sits 4 px from the screen edge, with 4 px between tiles.
  - สำหรับคุณ and ติดตาม are unchanged.

### BE-489 · "ปิดการแชร์" hides share for the author too (owner 2026-11-27)
- **What changed:** with sharing off, the แชร์ and ชวนไป buttons are gone for everyone, the author included. The author still has คัดลอกลิงก์ in the ··· menu. Covers the feed and the moment page.

### BE-488 · Trips from everyday life, and "followers only during the trip" (owner 2026-11-27)
- **What changed:**
  - **"วันนี้ไป 3 ที่ เล่าเป็นเรื่องไหม"** (`lib/trips/suggest.ts`, `SuggestedTripCard`): a card above the home feed and in My Hub "ทริปของฉัน". It appears when a member posted moments at 3 or more places (place, event or typed location; one place counts once) on one Bangkok day, or over one Saturday and Sunday, within the last 7 days. None of those moments may already be in a trip, and no trip of theirs may cover those days.
    - One tap makes a draft from them, titled "{first place} และอีก N ที่". Cities come from the places' provinces. It then opens `/trips/[id]/edit?play=1`, whose end screen has "เผยแพร่เลย".
    - "ไว้ก่อน" hides that offer on the device.
  - **"ระหว่างทริป ให้เห็นเฉพาะผู้ติดตาม"** (owner: the author decides, we only offer it; off by default): a switch under "ทุกคน" on the create screen and in the editor's details. Until the day after the last day (Bangkok), only followers see the trip and it stays out of search (`isHeld` in `mayView`, migration 0071). The owner's banner says when everyone can see it.
  - Both rules are on /admin วิธีคิดของระบบ under "เรื่องเล่าทริป".
- **What to do about it:**
  - Live needs **0069, 0070 and 0071**. 0071 is on dev.
  - Walked on dev at 390 px with 3 throwaway moments: the card shows on home and in My Hub → tap → the story opens → เผยแพร่เลย → turning the switch on gives the other account 404. Moments split across two weekdays get no card (as meant). Test moments and trips removed.

### BE-487 · Trip stories round 2: photos first, live uploads, music, story card, hearts and comments, reminders (owner 2026-11-27)
- **What changed:**
  - **Editor** (`TripEditor.tsx`):
    - Photos come first. The details entered on the create screen fold into one line ("4–7 ธ.ค. 2569 · ทุกคนเห็น · ร่าง · แก้รายละเอียด").
    - Each picked photo shows at once with a spinner. Photos join the trip in batches of 4, so they appear while the rest upload.
    - Leaving mid-upload asks first. Failed photos stay with "ลองอีกครั้ง".
    - The first upload sets sub-trips from the photos' cities when there are 2 or more and the author set none. Sub-trip rows save themselves: a city or a line when its box is left, dates and removals at once. "บันทึกทริปย่อย" is gone.
    - Each sub-trip has an optional one-line `note` (≤80), shown on its opening frame and on the trip page.
    - "เล่าทีละรูป" writes captions one photo at a time.
    - "ใส่เพลงประกอบเรื่อง" reuses the clip `MusicPicker`. The player plays the song in a loop, quieter under a clip with sound, and shows the song on the cover.
  - **Publishing:**
    - The draft preview's end screen has "เผยแพร่เลย".
    - After publishing, `/trips/[id]?published=1` opens `TripPublishedDialog` with: รูปลงสตอรี่ IG, ส่งทาง LINE, แชร์ผ่านแอปอื่น and คัดลอกลิงก์.
  - **Story card** (`components/trips/storyCard.ts`): a 9:16 JPEG drawn in the browser, with cover, title, days, route, numbers and the Chillwaa name. The cover comes through `GET /api/trips/[id]/cover` because a canvas cannot read another address. When Safari refuses to share after drawing, the next tap shares.
  - **Readers:**
    - A heart and comments on published trips (`lib/trips/social.ts`, `trip_like` / `trip_comment` notices).
    - "อยากไปแบบนี้บ้าง" after the story: ไปตามรอย; for cities in Thailand also ที่เที่ยวใน{city} (`/spots?q=`) and ชวนเพื่อนตั้งตี้ (`/community?create=1`).
  - **Followed trips:** while a draft, the editor shows the source trip's plan city by city with photos, plus "ชวนเพื่อนไปด้วยทาง LINE".
  - **Reminders** (`lib/trips/reminders.ts`, hourly job):
    - During a trip: once a day after 18:00 Bangkok time when nothing joined it that day (`trip_day`).
    - After a trip: the day after it ends, after 10:00, when it is still a draft and ended within 7 days (`trip_ended`).
    - Both are on /admin วิธีคิดของระบบ (new topic "เรื่องเล่าทริป").
  - **Feed:** the trip row moved from after the 6th post to after the 4th (`TRIPS_SLOT = 3`). Trips by people the viewer follows come first.
  - **Copy:** the create screen and My Hub say a Saturday out is a trip too, after Gemini's point about trips being rare.
  - **Notifications:** `NotificationMatch` has `path`, so a trip notice is matched by its page.
- **What to do about it:**
  - Live needs **0069 and 0070** before merging. Without 0070 the trip page fails, because `getTrip` reads the new tables. 0070 is already on dev.
  - Not built: a full "ไปกัน" group plan for a trip. A trip is not an invite target, and its page has no invite answer. Followed trips invite through LINE with the source link for now.
  - Walked on dev at 390 px (screenshots checked): create → upload → auto sub-trips → note → song → เล่าทีละรูป → preview → เผยแพร่เลย → dialog → story card → reader heart + comment → owner notices. Reminders were run against dev with throwaway trips: each sent once, nothing repeated on a second run, test data removed.

### BE-486 · Owner's round: challenge chooser, bigger reel buttons, friend plans tidy-up, My Hub spacing (owner 2026-11-26)
- **What changed:**
  - **Challenge ＋:** a member's challenge first asks who it is for: ส่วนตัว, ทำกับเพื่อน or สาธารณะ (`audiencePicked` in `CreateEventModal`). The form then starts with that choice, which can still be changed there. This applies to the phone bar ＋ and the /challenges button alike; admin skips it.
  - **Reels rail** (`MomentDetailView`): 36 px icons, 12 px between buttons, and a count or word under every button (แชร์, ชวน, บันทึก when there is no number), like TikTok. Checked at 390×844 and 860×416.
  - **Friend plans in My Hub** (`FriendPlans.tsx`):
    - The whole row opens the plan, past ones too, so the chat and "ออกจากแผน" / "ปิดแผนนี้" are always reachable. Before, a past plan showed only โพสต์โมเมนต์.
    - Order: answers waiting, then coming up, then no day, then past. Five show before "ดูทั้งหมด".
  - **New rule:** a plan whose day passed 14 days ago closes by itself (`PLAN_PAST_KEEP_DAYS`, in `runPlanReminders`). Who went stays recorded. Added to /admin วิธีคิดของระบบ.
  - **My Hub:** "กำลังทำอยู่" and "ถัดไปของคุณ" keep their top line and spacing under "ทริปของฉัน".
- **Posts with comments, likes or sharing turned off:** these were already working. Checked on dev with two members: the server refuses comments and shares, and other members do not see the buttons. The author still sees their own share button by design, so the setting looked as if it had not taken. The owner chose option ก: the author now sees "ปิด… · เห็นเฉพาะคุณ" under their own post (`ClosedOptionsLine`, in the feed and on the moment page).
- **Not walked in a browser:** the new friend plans list (the dev account has no plans).

### BE-485 · "ไปตามรอยทริปนี้" (owner 2026-11-26)
- **What changed:**
  - On a published trip that is not the viewer's own, there is a **ไปตามรอย** button on the page and **ไปตามรอยทริปนี้** at the end of the story. Both open `FollowTripDialog`.
  - In the dialog the member picks a start day and sees the sub-trips moved to their own days. They get a draft trip of their own: same length, the sub-trips shifted, `follows_trip_id` set (a column added to 0069, which is still not on live).
  - From a sub-trip link or after playing one sub-trip, the new trip covers only that sub-trip.
  - The source trip shows "N คนไปตามรอยทริปนี้แล้ว". The new trip shows "ตามรอยทริป … ของ …".
  - API: `POST /api/trips/[id]/follow`. `TripView.followedCount` and `follows` are new.
- **Checked:** On dev with two members: a draft cannot be followed (404), nor one's own trip. A repeat returns the same trip, the shifted legs are right, a one-sub-trip follow worked, and the count is 1. Screenshots taken at 390 px. Test trips deleted.

### BE-484 · Trip stories: trips told as full-screen chapters, during the trip and after (owner 2026-11-26)
- **What changed:** New feature, plan in [TRIPS_PLAN.md](TRIPS_PLAN.md), API in [API.md](API.md) "Trips". Migration `0069_trips.sql` (`app.trips`, `app.trip_items`, `app.geo_places`).
  - Pages: `/trips/new`, `/trips/[id]/edit`, `/trips/[id]` (server HTML + `TouristTrip` JSON-LD, noindex unless published and public). Player `components/trips/TripPlayer.tsx`: cover, route, day chapters, photos and clips, and an end screen of every moment as small pictures (owner).
  - Photos picked in the editor: time and GPS read from EXIF in the browser (`lib/media/exif.ts`) before the photo is made small. City names come from Nominatim, rounded to about 1 km (`lib/trips/geo.ts`).
  - During a trip the moment composer shows "เพิ่มเข้าทริป" (on by default). The post sends `trip: { id, takenLocal, lat?, lng? }`.
  - Sub-trips by city (owner 2026-11-26): `legs` on the trip (city, from, to). Photos join a sub-trip by the day they were taken, with or without GPS. Each sub-trip opens with its own frame in the player and has its own link, `?leg=`.
  - Entry points: My Hub "ทริปของฉัน" starts trips and lists the one going on, the next one and drafts (owner). The profile tab "ทริป" shows told trips only, and the feed row "เรื่องเล่าทริปจากเพื่อนๆ" comes after the sixth post (`TRIPS_SLOT`). The ＋ menu is unchanged.
  - Shared files: `/api/upload` folder `trips` gets 320 an hour per member, and `lib/media/cleanup.ts` counts `trips` as a member folder.
- **Checked:** On dev with a sample member: create, upload 6 EXIF photos, Guangzhou → Shenzhen → Hong Kong named in Thai, three sub-trips set (overlap refused), cover, publish, read signed out, a moment posted into the trip. Screenshots taken at 390 px of the page, the player (route, sub-trip and day frames), the editor and My Hub. Test trip and moment deleted afterwards.
- **What to do about it:** Owner travels 4–13 Dec, so merge and run 0069 on live before then (see LAUNCH_CHECKLIST). Do not change the trip day logic without reading `lib/trips/story.ts`.

### BE-483 · Home modes keep their place, ＋ creates what the page lists, มายฮับ in the top bar (owner 2026-11-26)
- **What changed:**
  - Home's modes are สำหรับคุณ · โมเมนต์ · ติดตาม (ค้นพบ renamed; the view id stays `discover`). Each mode keeps its list and its place while switching: back on a mode, the post that was at the top of the screen is there again at the same height, with no new fetch (`pickMode` in `HomeMomentFeed`; หน้าหลัก tapped again still refreshes). The โมเมนต์ grid stays mounted, hidden, once opened.
  - The phone bar's ＋ creates what the list page shows (`CREATE_ON` in `components/MobileNav.tsx`): `/this-week` the chooser, `/community` ตี้, `/events` อีเวนต์ (the chooser for members who may not add one), `/spots` แนะนำสถานที่, `/challenges` ชาเลนจ์. On `/myhub` it lists the activities that ended (gone to or run, newest first, 8) to post a moment from, or another moment (`compose` prop, `MomentFromEndedDialog`). Detail pages and the rest still post a moment.
  - The computer top bar has มายฮับ for members, in โมเมนต์'s place (it stays in the profile menu too).
- **Checked in a browser** (headless Edge, phone and 1440 px, no-database mode, a new test member): back on สำหรับคุณ the same post sat at the same height, the grid at the same scroll; ＋ opened the right form on each list page, the picker on My Hub, the moment form on a place page; the top bar shows มายฮับ. Not tried: the picker with real ended activities, and posting itself (the test member had no confirmed email).

### BE-482 · Challenge ideas, and challenges for me, a friend group or everyone (owner 2026-11-26)
- **What changed:** the challenge form opens with a row of ideas (`data/challengeIdeas.ts`, 8 ideas, like the ตี้ ideas) that fill title, category, goal, steps, count, badge and dates. Step 3 asks who sees it: ส่วนตัว (only me), กลุ่มเพื่อน (anyone with the link), สาธารณะ (everyone, staff review as before). Only me and a friend group start at once: `visibility: 'private'` + `audience` in `details` (no migration), random id `my-…`, no XP, counted by posts made from the challenge page, maker joined, out of lists, search, sitemap and others' Circles, page `noindex`. Only the maker may join a `me` one. Ten private ones at a time. Details in `docs/API.md` (`POST /api/quests`).
- **Not walked in a browser yet** (the form needs a signed-in member); the server path was tested on dev for all three choices.

### BE-481 · Big lists shared through R2 instead of the database (owner 2026-11-26, egress)
- **What changed:** the full place list (`select * from app.places`, the biggest egress), the public place list, events and challenges are read from the database once per change and kept as one gzip file per list on R2 (`lib/db/postgres/sharedSnapshot.ts`). Other servers read that file (R2 downloads are free). The file name is a keyed hash of `AUTH_SECRET`, as the bucket is public and the full list holds drafts. Measured on dev: place list 3.1 MB JSON → 0.71 MB gzip; a fresh server read it in 1.3 s instead of 3.5 s. Without R2 the old Next data cache is used. `r2Fetch` now passes the timeout signal on.
- **What to do about it:** after deploy, compare Supabase > Usage > Egress over a few days. A local `npm run dev` keeps its database adapter across reloads (`globalThis`), so restart it to use this.

### BE-480 · Prize draws removed, launch campaign rewritten, 35 challenge covers (owner 2026-11-26)
- **What changed:** owner chose to remove every "ลุ้น" text (guaranteed rewards only since 2026-11-23). Gone: the staff draw page and API, `/campaigns/results`, claim, draw rewards (`drawEntry`, multi-entry), the iPhone and flight samples and their pictures, the winner email and notices (old notices read "ข่าวจากแคมเปญ"). Campaign and reward saves refuse ลุ้น, จับรางวัล, ชิงรางวัล, ผู้โชคดี. Campaign screens say แลกรางวัล. A campaign reward now always needs a confirmed identity and finished steps. On Postgres an empty campaign table no longer shows the seed.
- **Launch campaign:** `launch-2569` no longer points at ended challenges: steps ลงชื่อเข้าร่วมตี้แรก, แชร์โมเมนต์ 3 ที่เที่ยว, ไปงานอีเวนต์ 2 งานในเดือนธันวาคม (found by `coverSlug`), no reward linked, ends 2026-12-31. Its published switch is kept (off on live).
- **Covers:** Gemini's 35 WebP covers (`public/images/challenges/`, merged from `origin/tester`, reviewed) are set by `db/apply-challenge-covers.mjs`.
- **Done on dev.** **Live (owner, in this order):** `node db/apply-challenge-covers.mjs --apply`, `node db/apply-launch-campaign.mjs --apply`, `node db/remove-prize-draws.mjs --apply` (each lists first without `--apply`; the last writes a backup to `data/.backups/`).

---

### BE-479 · Source run history and auto-publish kept in the database (owner 2026-11-26)
- **What changed:** the admin source list (on/off, last run, run history) is stored in `app.app_settings` key `data_sources` instead of `chill_database.json` (`lib/sourcesStore.ts`). Writes use a locked transaction, so parallel scrape results never drop each other. The first read starts from the bundled JSON copy.
- **Why:** on Vercel the JSON store is per server, so after a scan on live every card still said "ยังไม่เคยสแกน" and ประวัติ was empty (owner pressed สแกน on BACC and River City). The imported events themselves already went to Postgres.
- **Auto-publish too:** the อีเวนต์ "เผยแพร่อัตโนมัติ" switch is stored in `app.app_settings` key `events_auto_publish` (`{enabled}`, `lib/eventsStore.ts`); until staff first set it, the bundled JSON value counts (`false`).

---

### BE-478 · Art events from BACC and River City; Gen Z/Y tags on places (owner 2026-11-26)
- **What changed:**
  - Two new event sources, built in (`DEFAULT_DATA_SOURCES`, active, so live picks them up on its own after deploy and the weekly cron reads them): `lib/scrapers/bacc.ts` (BACC: newest pages from `event-sitemap*.xml`, dates in the "เมื่อไร" box, kind such as "Main Exhibition" put first in the description for staff, 30 s wait as the site is slow) and `lib/scrapers/riverCity.ts` (River City Bangkok: "Current Listings" on `/category/exhibitions/`, English date lines). robots.txt of both allows these pages (checked 2026-11-26). New items wait in the review queue. On dev: BACC 17, River City 4 pending; some are not for visitors (an open call), reject them in the queue.
  - Eventpop stays off: its terms forbid copying or commercial use of the content without permission (2026-11-26), so it needs their OK first; the source text in admin says so.
  - `lib/spotAudienceTags.ts`: เที่ยวกลางคืน (bar, or open to 23:00 or later, or night-market words), ถ่ายรูปสวย, ไปกันเป็นแก๊ง, ไม่เสียค่าเข้า, worked out from category, hours, fee and text, not stored. A place card's `#tag` shows staff's tag, else the first of these (import markers such as "นำเข้าจากเว็บไซต์" no longer show); search (`spotSearchText`) reads them. On dev's 2,915 published places, 277 get none. Ranking was already tilted to young people's vibes (`spotCuration` VIBE_FIT), unchanged.
- **What to do about it:** after deploy, admin > การดึงข้อมูล shows the two sources; run them once or wait for Monday's cron, then review. Ask Eventpop for a feed if wanted.

---

### BE-477 · TAT restaurants open on dev, members hide closed places, "publish all filtered" in admin (owner 2026-11-26)
- **What changed:**
  - Owner: staff cannot check 452 TAT restaurants one by one; open the ones that look alive and let members report closures. On dev, 135 TAT restaurants/cafés/bars with real opening hours (not "ไม่ระบุ"), a picture and a description were published (backup `data/.tat-cache/food-publish-before-2026-11-26.json`), and `recomputeCuration` ran (33 of them came out `hidden` by score).
  - "ที่นี่ปิดแล้ว?" on a place page (contact box): two taps send `POST /api/reports` with reason `place_closed`. When `PLACE_CLOSED_HIDE_AT` (2) different members, each at least `NEW_ACCOUNT_DAYS` (7) old, have an open report, the place goes back to draft with `closedReportedAt` and the report tells staff (`lib/social/placeClosedReports.ts`). The answer carries `placeHidden`. CDN pages drop it within 10 minutes (revalidate).
  - Admin พิกัดเที่ยว: with the status filter on แบบร่าง, "เผยแพร่ทั้งหมดที่กรองไว้ (N แห่ง)" publishes every draft the filters match on every page (`set_publication` with `filters`; one `filterSpots` for the list and the bulk change).
  - The promote step to live already existed: `node db/copy-places-to-live.mjs` (dry run, then `--apply`), and the photo job (GitHub Actions, every 3 hours) copies `dmc.tatdataapi.io` pictures to R2.
  - HANDOFF BE-420..459 moved to `docs/archive/handoff-2026-11-18-to-2026-11-23.md`.
- **What to do about it:** owner looks at the 135 on dev, then runs the copy script (it reads ~8 MB of live egress). Not built: XP for a confirmed closure, a staff "still open" button in the report (staff publish the place again by hand).

---

### BE-476 · Home feed redesign for phones: full-width photos, ＋ in the bottom bar, three modes (owner 2026-11-26)
- **What changed:** compared with Instagram on an iPhone, the owner asked for a cleaner feed.
  - Photos run the full screen width on phones (`MomentPhotos` `bleed`); the reaction icons are 28 px with a firmer line (`ActionIcons` stroke 3.5, also on `/moments/[id]`); post text is 15 px; "… ดูเพิ่มเติม" sits at the end of the second caption line.
  - Members' phone/iPad bar (below xl) is `หน้าหลัก | กิจกรรม | ＋ | ชาเลนจ์ | มายฮับ`. ＋ opens the posting form on Home (`COMPOSE_EVENT` in `lib/homeAgain.ts`) and opens the same form over any other page (`QuickCompose`, owner option C like IG): closing it stays on that page; "โพสต์" goes to Home in สำหรับคุณ, and the post joins the top of the feed when the upload is done (`announcePosted`/`takePosted` in `lib/homeAgain.ts`, `onSubmitted` on `MomentComposer`). Visitors keep `หน้าหลัก · กิจกรรม · โมเมนต์ · ชาเลนจ์` until the landing is decided (BE-475 left open by the owner).
  - The "วันนี้ไปไหนมา?" row shows only from xl (no bottom bar there). On a member's Home below xl the top bar slides up while scrolling down and comes back on the first move up (`Navbar`); a strip of its glass stays behind the phone status bar, and the mode tabs stick at the top (in the bar's place while it is away, `html[data-header-tucked]`). Picking a mode far down scrolls back to the tabs. The bottom bar is about 12% smaller (＋ 40 px).
  - Home has three modes: สำหรับคุณ · ค้นพบ · ติดตาม. ค้นพบ is the `/moments` grid (`HomeDiscoverGrid`, `GET /api/moments?tab=mix`); ล่าสุด is gone; ของฉัน is the profile's โมเมนต์ tab; saved posts are a new "บันทึกไว้" tab on one's own profile. The last mode is remembered on the device (`localStorage` `chillwaa:home-mode`).
  - The computer top bar has no โมเมนต์ for members. `/moments` stays public for visitors and search.
  - Fix: the empty band with two lines after the first post (the "ตี้แรกของคุณ" card with no open ตี้, seen live) no longer shows.
  - The Reel (a clip opened full screen) starts with the sound on; leaving it puts the sound back as it was, so feed clips stay silent (`enterReel`/`leaveReel` in `ClipPlayer`). If the browser refuses sound, the clip plays silent as before.
- **What to do about it:** no API or migration change. Check on a real iPhone: the top bar sliding under the status bar in the app, and whether Safari lets the Reel start with sound.

---

### BE-475 · Storytelling landing designed; Supabase was restricted on 25 Nov (owner 2026-11-25)
- **What changed:** the guest first-visit page is designed and agreed: mockup [mockups/story-landing.html](mockups/story-landing.html), decisions and copy rules at the top of [STORY_LANDING_PLAN.md](STORY_LANDING_PLAN.md). Owner wants it **before launch**, with the phone bottom bar hidden for every guest. Not built yet.
- **Supabase:** the grace period ended 22 Nov; on 25 Nov live was restricted (402) for a while, then lifted by the new billing cycle (egress back to ~0 of 5 GB). Owner chose to **stay on Free** and upgrade when egress passes 2.5 GB; [LAUNCH_CHECKLIST.md](LAUNCH_CHECKLIST.md) section 2 rewritten (the "3 Dec" date there was wrong).
- **What to do about it:** next session builds the page from the plan (answer the open points in the plan first). Owner checks Supabase > Usage daily after launch.

---

### BE-474 · Admin knowledge: services and settings (owner 2026-11-25)
- **What changed:** /admin "วิธีคิดของระบบ" has a new topic "บริการภายนอกและการตั้งค่า" (`services-config` in `components/admin/SystemLogicView.tsx`): Vercel Pro (budget $200 with pause, firewall rule order and log-only week, bot settings, cron times, analytics, CDN revalidate times, env var names), email (Cloudflare Email Routing, Resend, DNS names, `SKIP_EMAIL_VERIFICATION`), Supabase, R2 and GitHub secrets. Names only, never a secret value.
- **Rule from now on:** when a service setting changes (dashboard or code), update that topic in the same change.
- **Firewall 2026-11-25:** `Detail page guard` (detail pages, 120/min/IP, enforced) set by the owner, second in order after `Allow system paths`. `SKIP_EMAIL_VERIFICATION` was not found on Production (the code skips only when it equals `true`, `lib/members/safety.ts`), so email confirmation should already be on.
- **Open at end of 2026-11-25 (owner):** test sign-up on live with a mailbox you own (confirm email must arrive), then delete the test account; run 0068 on live, try the `claude` preview signed in, then merge (BE-466..474 not on main); Supabase Pro before 3 Dec; review firewall logs ~2 Dec. Note: the topic "สิทธิ์ลุ้นและการจับรางวัล" still describes prize draws, which the owner dropped on 2026-11-23; rewrite when the draw code is decided (checklist section 7).

---

### BE-473 · Vercel Web Analytics + Speed Insights (owner 2026-11-25)
- **What changed:** `@vercel/analytics` 2.0.1 and `@vercel/speed-insights` 2.1.0; `components/SiteAnalytics.tsx` in the root layout. `beforeSend` drops the query and hash (reset/confirm tokens, `?s=` share and profile ids), turns `/i/<code>` into `/i/[code]` and skips `/admin`. Both are cookieless; scripts and beacons are same-origin (`/_vercel/...`), so the CSP needs no change. Privacy text: `TermsPrivacyModal` sections 2 and 4, `docs/LEGAL_DRAFT.md` section 6 (question for the lawyer added). The detail pages stay `●` (checked with `next build`).
- **What to do about it:** owner turns both on in Vercel (project → Analytics → Enable; Speed Insights → Enable); until then the scripts get 404 and nothing is counted, which is harmless. Data starts after the merge into `main`. Check the event quota on the Pro plan.

---

### BE-472 · Public detail pages served from the CDN (owner 2026-11-25)
- **What changed:** `/spots/[id]`, `/events/[id]`, `/community/[id]` and `/challenges/[id]` were rendered on every request (`Cache-Control: private, no-store` on live), so every guest or bot visit read the database. A dynamic route without `generateStaticParams` is always dynamic in Next 16 (previous caching model; `cacheComponents` is off). Each page now exports `generateStaticParams() { return [] }` and `revalidate` (places 600 s, อีเวนต์ and challenges 300 s, ตี้ 60 s): built on the first visit, then served from the CDN. `lib/pageCache.ts` `refreshEventPage(id)` calls `revalidatePath` for the ตี้/อีเวนต์ page after a join and a host edit (`app/api/events/route.ts`), so seats show at once. `/moments/[id]` is unchanged (a deleted or hidden post must vanish at once).
- **Rule from now on:** these server pages render public data only. Never read cookies or the session in them or in what they call; anything about the viewer (joined, saved, own progress) loads in the browser, as today. A cookie read would turn the page dynamic again (build shows `ƒ` instead of `●`) or, worse, cache one person's data for everyone.
- **Checked:** `next build` on the dev database shows the four routes as `●`; `next start`: first request `x-nextjs-cache: MISS`, second `HIT`, `Cache-Control: s-maxage=<revalidate>, stale-while-revalidate`; one h1; unknown id 404. Not walked signed in (page code passes no member data, unchanged views).
- **What to do about it:** after merge, check live with `curl -sI https://www.chillwaa.com/spots/<id>` twice: the second shows `X-Vercel-Cache: HIT`. Watch Supabase egress the following days. Edits by staff appear after the revalidate time, not at once.

---

### BE-471 · Timed jobs on Vercel Cron, not GitHub Actions (owner 2026-11-25)
- **What changed:** the team is on Vercel Pro, which allows crons at any interval. `vercel.json` now calls `/api/cron/hourly` every hour at :07 and `/api/cron/weekly` Sunday 20:17 UTC (Monday 03:17 Bangkok), the same times as before. The schedules in `.github/workflows/hourly-jobs.yml` and `weekly-jobs.yml` are removed (GitHub ran them late or skipped them); both workflows stay for a run by hand. Vercel Cron sends `Authorization: Bearer <CRON_SECRET>` from the Production env, which the routes already check. The firewall rule "Allow system paths" (set 2026-11-25, log-only rate limits for week 1) bypasses `/api/cron` and `/.well-known/`.
- **What to do about it:** Vercel Cron runs only on the Production deployment, so it starts when `claude` is merged into `main` (the old schedules stop at the same merge). Afterwards check Vercel > Settings > Cron Jobs shows two jobs and Logs show `/api/cron/hourly` 200 each hour.

---

### BE-470 · Popular TAT restaurants and cafés in the dev database; storytelling first-visit plan (owner 2026-11-25)
- **What changed:**
  - `db/import-tat-attractions.ts --food [--top=N]` + `tatFoodCategory` in `lib/scrapers/tatDataApi.ts`: TAT category 8, the 800 most viewed plus those with text and a picture in the list. On dev: 453 new drafts (436 restaurants, 14 cafés, 2 bars, 1 market), 712 calls. Food matches are left alone (both fills in the first run were wrong and were put back from the backup). Details and numbers in [TAT_IMPORT.md](TAT_IMPORT.md) "Restaurants and cafés run".
  - [STORY_LANDING_PLAN.md](STORY_LANDING_PLAN.md): the owner's storytelling first-visit idea merged with Gemini's spec and Claude's notes; [PRODUCT_DIRECTION.md](PRODUCT_DIRECTION.md) "Our own core: going out for real".
- **What to do about it:** staff approve the food drafts on dev (check the place still runs); nothing reaches live. The landing plan waits for the owner's answers at the end of the file. `npm run smoke` on dev: 26 passed, 1 failed ("five starter challenges exist": 2 found). After BE-377 and the 2027 challenge set, the check no longer matches the data; decide whether starters should be re-seeded or the check changed.

---

### BE-469 · BE-468 walked end to end; the email link brings a ตี้ host back to the form (owner 2026-11-24)
- **What changed:** walked BE-468 on dev at 390 and 1440 px with a LINE account without an email: creation gate → add email → link → verified → ตี้ form opens. API answers checked (401, 400 bad/throwaway, 409 taken, 429 after 5 an hour), and an unproven email is released when its real owner signs up (the old link then fails). Two fixes: `OrganizerGateDialog` takes `returnTo`, and `CreateEventModal` passes `/community?create=1` for a ตี้, so the verified page's button "กลับไปตั้งตี้ต่อ" reopens the form; the verified page says "ตอนนี้คุณตั้งตี้ เข้าร่วมตี้ และโพสต์โมเมนต์ได้แล้ว" only when `organizerNeeds` is empty after confirming.
- **What to do about it:** nothing in code. The real email still needs Resend on live (EMAIL.md). Testing note: a local server asks for a phone, not an email (`phoneCheckIsOn` is on without `VERCEL`), and `VERCEL=1 next dev` reloads every page about every 2 s, so the walk used a temporary local edit of `phoneCheckIsOn` (not committed).

---

### BE-468 · LINE members add an email to open ตี้; no SMS for launch (owner 2026-11-24)
- **What changed:** the owner chose email instead of SMS for launch (SMS costs money; launch moved to Thu 26 Nov). The live site already asked for a confirmed email to open ตี้, challenges, trips and groups (`organizerNeeds`), but a LINE account has no email and had no way to add one. Now `POST /api/auth/member/email` (`addEmail` in `lib/members/accounts.ts`) puts an email on an account without a password and mails the link; `AddEmailForm` shows in the creation gate (`OrganizerGateDialog`), under "ชวนเพื่อนไปที่นี่" (`needsEmail` from `/api/spots/[id]/trips`) and on the settings trust card. Safety: an added, unconfirmed email is an "unproven claim". A Google/Apple sign-in or an email sign-up with that address takes it off the account (`releaseEmail`) instead of signing in to it, so nobody can catch someone else's login by typing their address. `SKIP_EMAIL_VERIFICATION` no longer confirms an added email, a first password needs a confirmed email, and a confirmation link on an account with no email left fails.
- **What to do about it:** this needs the mailer on live (Resend, `RESEND_API_KEY` + `MAIL_FROM`); without it the endpoint answers 503. Owner steps: [EMAIL.md](EMAIL.md) steps 1–4. Not yet tested end to end on dev.

---

### BE-467 · Place photo copying moved off Vercel to GitHub Actions (owner 2026-11-24)
- **What changed:** Vercel's free Fluid Active CPU (4 h a month) reached 75%; the owner upgraded to Pro. Turning place photos into webp is CPU work, so `placePhotos` left the hourly cron and runs as `.github/workflows/place-photos.yml` (every 3 hours + Run workflow): `scripts/place-photos.ts` calls `copyPlacePhotos({ places: 300, photos: 600, timeBudgetMs: 8 min })`, still one transaction a run. Tested on dev (3 places, 3 copied).
- **What to do about it:** owner adds repository secrets (GitHub > Settings > Secrets and variables > Actions): `PLACES_DATABASE_URL` (= Vercel Production `DATABASE_URL`), `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_URL` (= Vercel Production values). Without them the job skips. After merge to `main`, press Run workflow on "Place photos" once.

---

### BE-466 · อีเวนต์ sign-ups: open, closed or not known (owner 2026-11-24)
- **What changed:** a closed อีเวนต์ (`registrationOpen: false`) has no สมัครวิ่ง/ซื้อบัตร button in its header and says "ปิดรับสมัครแล้ว" under the title (the official site stays in the organiser box). The admin event editor has "การรับสมัคร / ขายบัตร" (ไม่ทราบ / เปิดรับอยู่ / ปิดรับแล้ว) for อีเวนต์. Migration 0068 lets `app.events.registration_open` be null (= not known) and clears the default `true` on อีเวนต์ not from ThaiRun: before, every อีเวนต์ page said "เปิดรับสมัครอยู่" though nobody knew. ตี้ keep true/false. Dates never guess it (each งาน closes differently). Checked on dev: 0068 applied, ATMBKK page at 390.
- **What to do about it:** owner runs `! npm run db:migrate` on live BEFORE merging (new code writes null, which the old column refuses; old code keeps working after 0068). Then merge.

---

### BE-465 · ATMBKK อีเวนต์ fixed to the official facts (owner 2026-11-24)
- **What changed:** `db/fix-atmbkk.mjs` (dry run by default, `--apply` writes) puts amazingthailandmarathon.com's facts on `live-agg-30`: two days (Sat 28 Nov 04:00 half marathon from MBK, Sun 29 Nov marathon 02:00, 10K 06:00, Family Run 4.5K 07:00 at Sanam Luang, ends 09:30), all four distances in the description, organiser ATMBOC (Sports Authority of Thailand) instead of ThaiRun, price ฿600 - 1,800, official site as link and source, category งานวิ่ง, registration closed (window ended 31 Oct). Drops the seed's made-up stars, reviews, "ยอดนิยม" badge and 500-person cap. Applied on dev and checked on the page.
- **What to do about it:** owner runs on live: `node db/fix-atmbkk.mjs` then `--apply`. Pages show it within about a minute (server cache).

---

### BE-464 · Sample ตี้ stop coming back; idea row arrows; no ตี้ open = ideas, not "nothing matches" (owner 2026-11-24)
- **What changed:** after BE-462 ran on live, 62 sample ตี้/อีเวนต์ came back a minute later: every server start put the missing `MOCK_EVENTS` back (`normalizeStoredEvents` in `lib/eventNormalization.ts`). It now takes `{ addCore }`; the Postgres adapter passes `false`, and admin "reset and seed" (`resetAndSeedAllEvents`) adds no sample ตี้ on Postgres. The JSON store still starts with them. The idea row (`TeeIdeaRail`) uses the shared `ScrollRow` arrows from iPad up. On /community, when no ตี้ is open and nothing narrows the list (any province), the ideas take the list's place under the heading "ยังไม่มีตี้เปิดอยู่ตอนนี้…" instead of the "ไม่พบ… รีเซ็ตตัวกรอง" box. Dev: removal re-run, server restarted, 0 came back.
- **What to do about it:** merge to `main`, wait for the deploy, then owner runs on live again: `node db/remove-sample-data.mjs` (expect 62 ตี้/อีเวนต์, nothing else) then `--apply`. BE-463 needs no re-run (already applied).

---

### BE-463 · Launch set of 35 real challenges (owner 2026-11-24)
- **What changed:** Antigravity's blueprint (`docs/CHALLENGE_BLUEPRINT_2027.md`, on `origin/tester`, not merged: the same commit rewrote LEGAL_DRAFT clause 7 back to licensed draws, against BE-458) is now data: `db/content/challenges-2027.json` + `db/apply-challenges.mjs` (dry run by default). 27 items take over an existing challenge (same id, joins, moments; new title, rule, dates, XP; stale steps, totals and made-up partner rewards dropped; cover kept), 8 are new with borrowed covers, 6 close. Rules checked against `QuestRule`; the plan challenge has no `rule` (plan counting needs `!rule`). Starter slugs differ between dev and live, so the script falls back to the title. Applied on dev.
- **What to do about it:** owner runs on live after BE-462's removal: `node db/apply-challenges.mjs db/content/challenges-2027.json` then `--apply`. Covers: when Antigravity's 35 images arrive, put them on R2 (or `public/images/challenges/<cover>.webp`) and set each item's `image`; `cover` in the file is the image name.

### BE-462 · Sample data removed (owner 2026-11-24, launch checklist step 6)
- **What changed:** new `db/remove-sample-data.mjs` (dry run by default; backup of every row to `data/.backups/`, git-ignored; one transaction): removes the 24 sample accounts and 205 made-up guests (their moments, joins, likes, follows cascade), 142 seed ตี้/อีเวนต์ (seed อีเวนต์ that link a real organiser page and ATMBKK `live-agg-30` stay, with the seed source name and our-own-site link cleared), sample moments and `sample_likes`, sample challenges nobody joined (joined or campaign ones end), the `quest_seeds` setting; switches off the 12 made-up rewards (`active = false`, so redeemed ones still read) and unpublishes the 4 draw campaigns. Code: `ensureSampleMembers` and `data/sampleMembers.ts` gone; Postgres no longer copies or rewrites challenges from `MOCK_CHALLENGES` (the JSON store still seeds); `SAMPLE_COUNTS` gone (home strip items show at 10+ real); `contentOrigin` calls anything without a member `source` (no made-up transit, parking, photos); the reward catalog does not fall back to sample shops on Postgres (docs/API.md); the landing's "เพื่อน & โมเมนต์" shows real public moments (`lib/landingMoments.ts`, one per person, hidden under 4; live has 6 people) and the landing's ตี้ row shows ไอเดียตี้ when no ตี้ is open. Done on dev; walked visitor + member at 360 and 1440, no overflow, no errors.
- **What to do about it:** merge to `main` and let it deploy FIRST (the old code re-adds the sample challenges on a server start once `quest_seeds` is gone), then owner runs on live: `node db/remove-sample-data.mjs` (check the counts) then `--apply`, then BE-463. Left in code, inert once the rows are gone: `lib/sampleEventDates.ts`, `MOCK_*` for the JSON store, `isSample` display helpers. ATMBKK's date, place and official link were never checked: look before the ตี้ goes up.

### BE-461 · ไอเดียตี้ instead of sample ตี้ (owner 2026-11-24)
- **What changed:** `data/teeIdeas.ts` (10 ideas) and `components/community/TeeIdeaRail.tsx` after the list on /community (replaces the visitor line "ไม่เจอที่ชอบ?"). Tapping an idea opens `CreateEventModal` with `initialIdea`: name, category, mood cover, description, times, group size, things to bring; the member picks day and place. A saved draft comes back only when it started from the same idea (`ideaId`). Visitors get the sign-up prompt first and the idea is kept.
- **What to do about it:** nothing.

### BE-460 · Places dev → live, famous TAT places publish themselves, place photos onto R2 (owner 2026-11-23)
- **What changed:** owner wants no hand-picking ("อยากให้ระบบ auto ไม่ manual คั่น"). New `db/rank-tat-by-wikipedia.mjs` (dev only): one Wikidata query lists every Thai Wikipedia article with coordinates in Thailand (asking per place hit 429), each TAT draft is matched by name within 1.5 km (a longer name with extra words in front, or a province/district/university article, does not count), monthly views (last 3 months) are stored as `wikiMonthlyViews` + `wikiTitle`, and drafts with ≥ 300 views a month (royal temples ≥ 150) publish themselves unless a similar name within 1 km is already published. Dev: 483 matched, 45 published (22 temples), 4 skipped as duplicates; their "ทำไมต้องไป" texts are `db/content/tat-famous-2026-11-23-vibes.json`; curation recomputed on dev (2,740 published). New `db/copy-places-to-live.mjs`: published dev places to live in one transaction (adds 661: 100 OSM, 516 hidden chain branches, 45 TAT; updates 2,079 with TAT details, vibe texts and curation). Live keeps its row ids, published/draft, `meetupAllowed`, review rejections, staff tiers and photos already on R2; drafts stay on dev (the full catalog read includes drafts, so they would cost egress). New hourly job `placePhotos` (`lib/media/placePhotoBackfill.ts`, docs/API.md): Wikimedia and TAT photos of published places (cover + first 3 gallery) copied to R2 `places/`, ≤ 150 photos / 60 s a run, written in ONE transaction because every places write makes servers reread the catalog. Thailand Tourism Directory photos are left alone (Node rejects their certificate chain). `copyPosterToOwnMedia` takes a folder. Hourly route `maxDuration` 120. Admin "วิธีคิดของระบบ" topic `spot-imports` updated. Tried on dev: 60 places' photos in 11 s, then put back.
- **What to do about it:** owner runs `node db/copy-places-to-live.mjs` (dry run) then `--apply` on the main computer; photos move by themselves after this reaches `main` (~1,200 photos ≈ 0.2 GB of R2, about 9 runs). Supabase egress is already at the free limit: upgrade before 3 Dec (LAUNCH_CHECKLIST).
