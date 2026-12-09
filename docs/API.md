# Chill & Connect Hub — API Contract

> **Owner:** Backend (Claude Code). **Consumers:** user-facing pages and admin console (also built by Claude Code since 2026-11-02; Antigravity tests them).
> This is the source of truth for how the frontend talks to the backend. If a response shape here
> differs from the code, the code is wrong or this file is stale — report it in [HANDOFF.md](HANDOFF.md).
>
> **Status:** prototype. Data is seed/mock data stored in JSON files; there are no real users yet.
> Last updated: 2026-10-10

## Conventions

- All endpoints are Next.js Route Handlers under `app/api/`, same origin as the app, JSON in/out (except `/api/upload`, which takes `multipart/form-data`).
- **Shared types — import them, do not redefine them:**
  - `EventItem`, `ChallengeQuest` → `@/data/mockData`
  - `LifestyleSpotItem` → `@/data/spotsData`
  - `AdminEventItem` → `@/lib/eventsStore` (type import only)
  - Query/pagination types → `@/lib/db/types`
- **Success responses** always include `success: true`.
- **Error responses** include `success: false` and a human-readable reason. Public endpoints use `message`; most admin endpoints use `error`. Read errors as `data.message ?? data.error`.
- **Pagination object** (on every paginated list):
  ```ts
  pagination: {
    totalCount: number; page: number; limit: number; totalPages: number;
    hasNextPage: boolean; hasPrevPage: boolean; nextCursor: string | null;
  }
  ```
  `limit` is capped at **100** server-side. To load everything, use `fetchAllContentPages()` from `@/lib/contentClient`, which follows every page.
- **Never send roles or permissions from the client.** The server determines admin status from its own session. Fields like `userRole` are ignored.

---

## Public endpoints

### `GET /api/events` — community meetups and fairs

Returns **approved** events only (pending/rejected are never returned).

Two modes:
- **No query params** → every approved event, *including ended ones*, in one response (legacy; pagination block reports a single page).
- **Any of the params below** → filtered and paginated. Ended events are hidden unless `includeEnded=true` or `status=ended`.
- **`ids=a,b,c`** (added 2026-10-25, BE-122) → those approved events in the order asked, ended ones included, at most 60; unknown, pending and blocked-host ids are left out. `{ success, events, total }`, no pagination. My Hub uses it for saved events.

| Param | Values | Default | Notes |
|---|---|---|---|
| `type` | `community` \| `public_venue` \| `all` | `all` | Pillar: `/community` = `community`, `/events` = `public_venue` |
| `category` | `heal` \| `move` \| `chill` \| `learn` \| `all` | — | |
| `province` | Thai province name, `online` / `ออนไลน์`, `ทั่วไทย` | — | Fuzzy; Bangkok spellings (กทม/กรุงเทพ/bangkok) are equivalent |
| `zone` | zone id, e.g. `ari`, `siam` | — | Matches `zone` or `location` text |
| `venueTag` | `qsncc` \| `bitec` \| `impact` \| `marathon` \| `park` | — | Fairs |
| `lifestyleCategory` | a `communityCategories` id, e.g. `boardgames_party` | — | Meetups in that group: their own `lifestyleCategory`, or the group their title maps to (as on the ค้นพบ tabs). Added 2026-10-23 |
| `fairCategory` | a `fairCategories` id, e.g. `pop_culture` | — | อีเวนต์ in that group: their own `fairCategory`, or the group their title maps to (`getFairEventCategory`). Added 2026-10-25 |
| `status` | `recruiting` \| `full` \| `ended` \| `all` | `all` | Capacity-based |
| `includeEnded` | `true` | `false` | |
| `q` | text | — | Searches title, description, location, host, tag, category |
| `sortBy` | `newest` \| `oldest` \| `popular` | `newest` | `popular` = participant count |
| `page` | ≥ 1 | `1` | |
| `limit` | 1–100 | `50` | |

Response `200`:
```ts
{ success: true, events: EventItem[], total: number, pagination: Pagination }
```
Cache: `private, no-store` (since 2026-11-09, BE-325). The answer depends on the session (blocked hosts are left out), and Vercel's CDN ignores cookies, so it is not CDN-cached; the server keeps the list by table version, so a call costs one small query.

**Recurring ตี้ (BE-524):** with any param of the table, a series comes with `date` = its next round ("4 ธ.ค. 2569") instead of the stored "ทุกวันศ."; `recurrence` is unchanged. `ids`, `mine`, `host` and the no-param mode return the stored text.

**Sample meetups roll forward (prototype stage):**
- Community events whose id comes from the bundled `MOCK_EVENTS` have fixed 2026 dates. When one has ended, every read (this endpoint, admin lists) returns its `date` moved forward by whole 77-day cycles, which keeps its weekday.
- Stored data is unchanged.
- Member-created, scraped, recurring and `status: 'ended'` events are never moved.

### `POST /api/events` — create an event

Body:
```ts
{ eventData: Partial<EventItem> & { title: string; location: string } }
```
- `title` and `location` are required (`400` otherwise). _2026-10-25 (BE-132):_ `time` ("14:00 - 17:00 น.") is required for a ตี้ (`400`); an อีเวนต์ without it is stored as "ดูเวลาที่หน้างาน".
- _2026-12-06 (BE-538):_ `targetGender` is `all`, `female_only` or `male_only` (anything else is stored as `all`). A member opening a ตี้ or Spot Buddy trip for one gender must have given that gender (`preferences.gender`), else `403 { message, field: 'targetGender' }`; staff are not checked. Joining is checked too (see "Member activity").
- _2026-12-07 (BE-539):_ A member's ตี้ or อีเวนต์ refused by the standard (`lib/social/teeCheck.ts`) answers `400 { message, field }`, where `field` is the create form's own field (`title`, `lifestyleCategory`, `description`, `answers`, `locationName`, `meetingPoint`, `date`, `costMode`, `maxParticipants`, `startDate`, `ticketMode`, `photos` and so on); contact details name the field they were found in, the banned-keyword check names `description`, and the nightlife age `403` names `lifestyleCategory`. The form opens that field's step and shows the reason beside it. Refusals not about one field (sign-in, rate limits) have no `field`.
- _2026-10-27 (BE-171):_ `zone` (the area, e.g. "อารีย์", "คลองเตย"; ≤ 40 characters, trimmed) is required for a ตี้ (`400` "กรุณาระบุย่านหรือเขตของตี้…"); online ตี้ send `"online"`, Spot Buddy trips send the place's district (else its province). List tiles show it next to the day.
- Content is screened against a banned-keyword list (`400`).
- **A member's ตี้ (BE-530, 2026-12-04)** must meet the standard in `lib/teeForm.ts` or is refused with the reason (`400`, Thai message); staff and Spot Buddy trips are not checked by it. It sends `eventData.teeDetails: { overview, answers: { [questionId]: option }, takeaway?, goodFor?, knowBefore? }`. Required: a title of 5 to 70 characters without emoji, an overview of at least 60 letters, an answer to both questions of its category (`teeQuestions`), one "who it suits" flag, `price`, 2 to 15 people, a date from now to 6 months ahead, and in person a place and a meeting point (8 characters or more, not the place's name). Filler text is refused. **The server writes `description`** from `teeDetails`; a `description` in the request is ignored. The place is a published `placeId` (its own pin and province are used) or `latitude`/`longitude` on land in Thailand (the province is read from the pin; `province` in the request counts only when the map service is down).
- **A member's อีเวนต์ (BE-532, 2026-12-04)** must meet `lib/fairForm.ts` or is refused with the reason (`400`); staff are not checked by it. It sends `eventData.fairDetails: { story, highlights: string[], goodFor: string[], entryInfo, ticketMode: 'free'|'register'|'paid', tickets: { name, amount }[], startDate, endDate (YYYY-MM-DD), openTime, closeTime (HH:MM), hall }`, which is read and not stored. Required: a title, an active `fairCategory`, `hostName`, an uploaded `image` (no stock or outside pictures), a story of at least 80 letters, 2 highlights, one `goodFor`, the ticket mode with a price per ticket, opening and closing time, a first day 7 days to 1 year ahead, `externalUrl` (https, the official site or page: no short links, forms or chats), `location` (the venue's name) and a pin on land in Thailand. **The server writes** `description`, `price`, `date`, `time`, `location` with the hall, `venueTag` and `province` (from the pin); those in the request are ignored.
- **Contact details (BE-530):** phone numbers, LINE ids and links in any text of a member's ตี้ or trip are refused (`400`); in an อีเวนต์, mobile numbers and LINE ids.
- **Allowance:** 10 created a day, counted only when the checks passed (BE-530), and 60 tries an hour (`429`).
- **Approval:** community events (`eventType: 'community'`) are published immediately (`approved`). Fairs (`eventType: 'public_venue'`) are `pending` until an admin approves them — unless the request carries an admin session.
- If `eventData.id` is missing or already taken, the server assigns a new id. **Always use the returned `event.id`.**
- **Group on the ค้นพบ tabs** (optional): a meetup sends `lifestyleCategory` (a `communityCategories` id from `/api/master`), a fair sends `fairCategory` (a `fairCategories` id). The server keeps it only when it is an active group of the right kind (otherwise it is dropped), and sets a meetup's `category` (mood) from the category's mood. Without a group, the lists sort the event by its title (`getCommunityEventCategory` / `getFairEventCategory` in `data/masterHub.ts`).
- **Place from our catalog** (optional, meetups, added 2026-10-25): `placeId` (a published spot id, picked from the place suggestions in the create dialog). The server keeps it only when that spot exists and is published, and sets `placeTitle` from the spot; otherwise both are dropped. It is not a Spot Buddy trip (`spotId`): no trip rules and no extra review. The detail page links it as "ที่นัดเจอ".
- **Who it suits** (optional booleans, meetups): `isSoloFriendly`, `isBeginnerFriendly`, `isPetFriendly`, and since 2026-10-25 `isIntrovertFriendly`, `canBringFriend`, `isEnglishFriendly`, `isKidFriendly`. `targetGender` (`all` | `female_only` | `male_only`) and `targetAge` (text, `ไม่จำกัดอายุ` when empty) are shown on the detail page's "เหมาะกับ" row.
- **Runs** (`public_venue` from ThaiRun, added 2026-10-25): `raceDistances?: number[]` (km, shortest first) and `registrationOpen?: boolean`; `price` is the fee range over distances and ticket types. The อีเวนต์ page shows them as the rows ระยะ / ค่าสมัคร / การรับสมัคร. `registrationOpen` on any อีเวนต์ (2026-11-24, BE-466): `true` open, `false` closed (the header then has no สมัครวิ่ง/ซื้อบัตร button and says "ปิดรับสมัครแล้ว" under the title), absent = not known (the page says nothing). Staff set it in the admin editor (ไม่ทราบ / เปิดรับอยู่ / ปิดรับแล้ว); `update_fields` takes `registrationOpen: null` to clear it. ตี้ are always `true`/`false`.
- Server-set fields: `approvalStatus`, `source`, `createdAt`; defaults: `participantsCount` (0: members who joined, the host is never counted, owner 2026-11-08), `maxParticipants` (10 community / 500 fair), `status` (`recruiting`), `createdAtTimestamp`.

Response `200`:
```ts
{ success: true, message: string, event: EventItem }   // event.approvalStatus tells you if it is live
```

### `POST /api/events` with `action: "join"` — join a meetup (capacity-safe)

Body:
```ts
{ action: 'join', eventId: string, participant: { userId: string; userName: string; userAvatar?: string; note?: string } }
```
Responses:
| HTTP | `status` | Meaning |
|---|---|---|
| 200 | `joined` | Joined; `participantsCount`, `maxParticipants`, `updatedEvent` included |
| 409 | `already_joined` | This `userId` already joined |
| 409 | `event_full` | No seats left (community events only: a fair, `public_venue`, has no seat limit and is never marked `full`) |
| 409 | `event_ended` | Event is over, or a one-day ตี้ has passed its start time (joining closes at the start, owner 2026-10-29; message "ตี้นี้เริ่มไปแล้ว ปิดรับคนเพิ่มแล้ว") |
| 409 | `not_found` | Unknown `eventId` |
| 400 | — | Missing `eventId` / `participant.userId` |

Body shape: `{ success: boolean, message: string, status, updatedEvent?, participantsCount?, maxParticipants? }`.
Participants are persisted. Note: `userId` is not verified yet (no member login on the server).

### `GET /api/spots` — lifestyle spots (77 provinces)

Returns published spots only (drafts hidden).

| Param | Values | Default |
|---|---|---|
| `province` | Thai province name or `all` | — |
| `category` | `park` `art` `cafe` `oldtown` `workspace` `viewpoint` `nature` `temple` `beach` `market` `museum` `bar` `coworking` \| `all` | — |
| `vibe` | exact vibe tag text (case-insensitive) | — |
| `q` | text; best match first (below) | — |
| `lat`, `lng` | with `q`: where the member is; near places first among equal matches (rounded to ~1 km) | — |
| `hasImageOnly` | `true` | `false` |
| `page` | ≥ 1 | `1` |
| `limit` | 1–100 | `12` |

Response `200`: `{ success: true, spots: LifestyleSpotItem[], pagination: Pagination }`. Cache: `s-maxage=60`.

**Search order** (since 2026-12-08, `lib/placeMatch.ts`): spaces, punctuation and case do not count ("T-REX’S" = "t-rex's"), and a name is also each of its parts ("หาดวอนนภา & หาดบางแสน (Wonnapha Beach)") and the part without a kind word in front ("ถนนเยาวราช" = "เยาวราช"). Order: the same name, a name starting with `q`, a name containing it, every word of `q` in the name, district or province; a place that only mentions `q` in its description or highlights comes last. Equal matches keep the popular order (or `rating` order when asked for). Before, matches came in popular order only.

**Chain branches** (since 2026-11-19, BE-424): places with `chainBrand` (Starbucks, Café Amazon…, ids `osmb-…`) come back only when `q` is given, so place pickers find them; without `q` they are left out of `spots` (`pagination` still counts them). They have no photo (`image: ""`), curation tier `hidden`, and never appear in `/api/spots/browse`, home picks, nearby dining or the sitemap. Their `/spots/[id]` page is `noindex`. Since BE-431 they are left out before paging, so pages stay full and `pagination.totalCount` does not count them (TR-032).

**OSM venues** (ids `osmb-…`, `sourceName: "OpenStreetMap"`, must show the credit): `image` may be `""`; show "no photo yet", never a stock photo. Ones without `chainBrand` stay drafts until staff add a real photo.

Province names follow `MASTER_77_PROVINCES` (Bangkok is `"กรุงเทพฯ"`).

**Optional fields on imported spots** (all optional; curated spots usually lack them):
- `contact?: { phone?, website?, facebook? }`: official contact channels.
- `entryFee?: string`: entry fee as published, e.g. `"คนไทย ผู้ใหญ่ 40 บาท · ต่างชาติ ผู้ใหญ่ 200 บาท"` or `"เข้าชมฟรี"`. `price` carries the same text for attractions.
- `popularity?: number`: page views on the source site (higher = more visited).
- Imported spots have `rating: 0` and `reviewsCount: 0` (the source has no reliable reviews). Hide ratings when they are 0.
- `sourceName` / `sourceUrl`: where the record came from. Imported spots should show a credit, e.g. "ข้อมูล: กรมการท่องเที่ยว". Spots with `sourceName: "OpenStreetMap · Wikipedia"` (ids `osm-…`) **must** show it (ODbL / CC BY-SA).
- `latitude` / `longitude` are validated for imported spots (inside Thailand), so they are safe for maps and nearby searches.

### `GET /api/this-week/friends` — the ตี้ friends go to, said on their tiles on /this-week (added 2026-11-19, BE-434)

Signed-in member only; a visitor gets `{ success: true, items: [], requiresLogin: true }`. Never cached. Response `200`: `{ success: true, items: WeekFriendItem[] }`, at most 6: `{ kind: "tee", id, title, href, when ("วันนี้ 19:00", "เสาร์ 21"), people: { id, name, avatar? }[] (up to 2), more }`: open ตี้ in the next 7 days (Bangkok, from today) that people the member follows joined or host (attendee lists are public; blocked people left out). Since BE-449 (2026-11-21) the member's own "ไปกัน" plans (`kind: "plan"`) are no longer listed; they are on My Hub. The page itself (`/this-week`) renders the week on the server from `lib/thisWeek.ts`.

### `GET /api/spots/browse` — the /spots list, worked out on the server (added 2026-10-28, BE-176)

Cache: `public, s-maxage=60, stale-while-revalidate=300` (BE-325); no session is read. `t` is rounded down to the minute, so visitors in the same minute share the CDN's copy.

What `/spots` shows: published places filtered, ranked and counted with the page's own rules (`lib/spotBrowse.ts`), so the browser no longer downloads the whole catalog (~7 MB). Hidden-tier places show only when searched for or saved.

| Param | Values | Default |
|---|---|---|
| `q` | search words (same matching as the ค้นพบ search) | — |
| `province` | Thai province name (aliases like "เชียงใหม่" work as on the page) | all |
| `district` | one or more districts of the picked province, comma-separated, as listed in `districts` ("เขต"/"อำเภอ"/"อ." prefixes are ignored; in Bangkok a sub-district counts as its district, `data/bangkokDistricts.ts`); ignored without `province` (2026-11-07) | all |
| `category` | a vibe group id (`MASTER_SPOT_CATEGORIES`) or a plain spot category | all |
| `price` | `free` | — |
| `open` | `now`: only places whose opening hours say they are open at this moment, Thai time (24 hours or a matching time; hours that cannot be read are left out) (2026-11-07) | — |
| `ids` | comma-separated place ids (the member's saved places; ≤ 500) | — |
| `lat`, `lng` | a position: nearest first, each place gets `distanceKm` | ranked order |
| `t` | ms timestamp the list was opened (keeps "new" places in place across "แสดงเพิ่มเติม") | now |
| `limit` | 1–200 | `24` |

Response `200`: `{ success: true, spots: LifestyleSpotItem[], total, counts: Record<vibeId | 'all', number>, districts: { name, count }[], railIds: string[], openedAt }`. `spots` are list items: no gallery, contact or source fields, description cut to 280 characters, `curation` reduced to tier and score. Open `/spots/[id]` (or `GET /api/spots/[id]`) for the full place. `counts` are per vibe group in the picked province (for the category tabs); `railIds` are the groups with enough places to show on the rail. `districts` lists the picked province's districts with their number of shown places, most first, at most 60 (empty for the whole country); it ignores the other filters, so every district stays offered.

### `GET /api/spots/[id]` — one spot

Returns one **published** spot (`404` for drafts and unknown ids). The id is URL-encoded.

Response `200`: `{ success: true, spot: LifestyleSpotItem }`. Cache: `s-maxage=60`.

`spot.meetupAllowed` is `true` when staff opened the place for member meet-ups (Spot Buddy). Places in the `bar` category never qualify.

### `GET /api/spots/[id]/trips` — Spot Buddy on one place

Response `200`: `{ success: true, meetupAllowed: boolean, trips: EventItem[], host?: { canHost: boolean, reason?: string } }`. Never shared-cached.

- `meetupAllowed: false` → `trips` is empty and the page shows no Spot Buddy block.
- `trips`: approved, not ended community events with this `spotId`, soonest first, without events from people the viewer blocked. Each carries `spotId`, `spotTitle` and `minParticipants` (3); a trip is confirmed when `participantsCount + 1 >= minParticipants`: the minimum is people at the meet, host included (`isTripConfirmed` / `tripPeopleMissing` in `lib/spotTripRules.ts`).
- `host`: only for a signed-in viewer. `canHost: false` comes with a Thai `reason` to show next to the disabled button.

### `POST /api/events` with `action: "edit_tee"` — the host moves their own ตี้

```ts
{ action: 'edit_tee', eventId: string, edit: { date: 'YYYY-MM-DD', startTime: 'HH:MM', endTime: 'HH:MM', province, district, locationName, meetingPoint, placeId?, latitude?, longitude? } }
```

BE-530: another place needs a published `placeId` or a pin, checked as when creating, and brings its own pin and province. A ตี้ from before that has no pin keeps its place and may still change its day and time.

Returns `{ success, event, changed, notified }`. Other fields in `edit` are ignored; an online ตี้ changes date and time only. 401 signed out, 403 other site, 404 not the host, 409 started, ended, rejected, recurring or a trip, 400 bad values, 429 after 10 real changes in an hour. Notification type `tee_changed`.

### Spot Buddy trips — `POST /api/events` with `eventData.spotId`

Sending `spotId` makes the event a Spot Buddy trip, and the server applies these rules (`lib/social/spotTrips.ts`). A refusal answers `{ success: false, message }` with `400`, `403` or `404`.

- The place must exist, be published and have `meetupAllowed`.
- The member must be allowed to host: no open report or risk flag, at most 2 trips still open, and they have been to something before (checked in by the host of someone else's ตี้, or a photo moment at a ตี้ or อีเวนต์ that staff passed; since 2026-11-07 a plan or meet-up group for an อีเวนต์ that is over no longer counts). Members with an approved host application skip the last check.
- The trip standard is `spotTripProblems()` in `lib/spotTripRules.ts`, shared with the form, which shows each reason beside its field (BE-538): `title` at least 5 characters, the story in `description` at least 30 characters (tags removed, spaces folded), `maxParticipants` 3 - 15 (refused outside, no longer clamped), `date` `YYYY-MM-DD` today or later (Bangkok), `time` `HH:MM - HH:MM` inside 06:00 - 19:00, one day only. A refusal is `400` with the first reason. The saved event stores the date like every other ตี้ (`"12 ต.ค. 2569"`), not the `YYYY-MM-DD` that was sent.
- Send `meetingSpot`: one of `SPOT_TRIP_MEETING_POINTS` (`lib/spotTripRules.ts`). Anything else falls back to the first.
- The server sets these itself and ignores what was sent: `eventType: 'community'`, `location`, `province`, `meetingPoint`, `latitude`, `longitude`, `spotTitle`, `transportation` and `minParticipants: 3`.
- A member's trip always starts as `pending` and waits for staff review, approved hosts included. Without `spotId`, the fields `spotId`, `spotTitle` and `minParticipants` are dropped.
- A trip with fewer than 3 people (host included) 2 hours before it starts is called off by the hourly job (`lib/social/tripAutoCancel.ts`): the event gets `status: 'cancelled'`, `cancelledReason: 'not_enough_people'`, `registrationOpen: false`; `isEventEnded` counts it as over, and the host, everyone in it and everyone queued get a `trip_cancelled` notification (2026-11-07).

### Timed jobs — `GET /api/cron/hourly`

Needs `Authorization: Bearer <CRON_SECRET>` (401 otherwise, also when `CRON_SECRET` is not set). Called every hour at :07 by Vercel Cron (`vercel.json`, BE-471); `.github/workflows/hourly-jobs.yml` runs it by hand. Returns `{ success, results }`, one entry per job; a failed job shows `{ error: true }` and does not stop the others. Place photos (Wikimedia and TAT, cover + first 3 gallery photos, to R2 as `places/<hash>.o.webp` + `.s.webp`, one transaction a run; BE-460) are not a job here since 2026-11-24 (BE-467): they run on GitHub Actions, `scripts/place-photos.ts` via `.github/workflows/place-photos.yml`, every 3 hours. Jobs: `shortTrips`, then `endPastEvents` (`{ ended }`: past ตี้/อีเวนต์ get `status: ended`, BE-453), then `eventPosters` (`{ copied, failed }`: up to 25 posters of events not yet ended copied to our R2 as `posters/<hash>.o.webp` + `.s.webp`, a failure retried after 7 days, BE-459), then `waitlists` (`{ events }`: every ตี้ with a waiting list is moved on: lapsed offers out, free seats offered and the person told).

`GET /api/cron/weekly` (BE-455): same header, called Monday 03:17 Bangkok by Vercel Cron (`vercel.json`, BE-471; `.github/workflows/weekly-jobs.yml` runs it by hand), up to 300 s. Returns `{ success, results: { eventScrape } }`: every active อีเวนต์ source is scraped once as with the admin button (new items pending unless auto-publish), giving `{ newCount, duplicateCount, skipped, failedSources }`, or `{ skipped: 'ran this week', lastRunAt }` within 6 days of the last run (`app.app_settings` key `weekly_event_scrape`). A failure is `500` with `{ eventScrape: { error: true } }`.

`GET /api/events` also takes `spotId` as a filter.

### `GET /api/spots/[id]/nearby-dining`

| Param | Default |
|---|---|
| `limit` | `6` (1–12) |

Two sources:
- **`source: 'google'`** applies when the server has `GOOGLE_PLACES_API_KEY` and is under its monthly cap. It returns live Google Places results within 3 km, keeping only places rated **≥ 4.5 with ≥ 50 reviews**. Nothing is stored except the place id, and the response is `Cache-Control: no-store`. Items carry `reviewsSource: 'google'`.
  - **Google's terms require the UI to show the `attribution` text ("Google Maps")** next to these results. `image` is a neutral placeholder, because Google photos are a separate paid request.
  - An empty `data` means nothing nearby passed the filter.
- **`source: 'catalog'`** applies otherwise: no key, the monthly cap was reached, or Google failed. It returns nearby cafes from our published catalog (≤ 15 km), each with `spotId`. These have no ratings (`rating: 0`), so no star should be shown.

Response `200`:
```ts
{
  spotId: string; spotTitle: string; district: string; province: string;
  source: 'google' | 'catalog';
  attribution?: 'Google Maps';                       // present when source = 'google'
  filter?: { minRating: 4.5; minReviews: 50 };       // present when source = 'google'
  data: Array<{
    id: string; name: string;                        // google ids are "gplace-<place id>"
    category: 'cafe' | 'restaurant' | 'slowbar' | 'bakery' | 'local_food'; categoryLabel: string;
    image: string; rating: number; reviewsCount: number; distanceKm: number;
    openHours: string;                               // google: 'เปิดอยู่ตอนนี้' | 'ปิดอยู่ตอนนี้' | 'ไม่ระบุเวลาเปิด'
    priceRange?: string;                             // google: '฿' … '฿฿฿฿'
    specialty: string;                               // google: short address
    googleMapsUrl: string;
    isPartner?: boolean; spotId?: string;            // spotId = same place in our catalog
    reviewsSource?: 'google';
  }>;
}
```
`404 { error }` if the spot does not exist or is a draft. ⚠️ This endpoint has no `success` field (legacy shape).

### Member accounts — `/api/auth/member/*`

**Moments by place (BE-521, Home's "ไปไหนดี").** `GET /api/moments/places` → `{ tiles, fresh, near? }`. A tile: `{ key, name, sub, images (1 or 3), who ("มายด์และอีก 3 คนไปมา"), people, faces: [{ name, avatar }], friends: [name], spotId?, invite?: { type: 'spot' | 'moment', id } }`; `invite` is a target for `POST /api/invites`. Since 2026-12-08 every tile is a catalog place (`spotId` and `invite: { type: 'spot' }` always set; `key` is `spot:<id>`): a post counts when it is tied to the place or its typed name is one of the place's names (`lib/placeMatch.ts`); other typed names stay in the feed only. `fresh`: `[{ id, name, sub, image }]`, published places without a moment, only while there are fewer than 12 tiles; `near` is the member's province when they come from there. `?key=<tile key>` → `{ place: <tile>, moments: FeedItem[] }` (30 newest), 404 when nothing from there is left to see. Works signed out; posts by people the reader blocked are left out. The posts behind it are read again every 30 s. Rules: `WHERE_RULES` in `lib/moments/whereToGo.ts`.

**Moments: places and tags (BE-227).** `GET /api/places/nearby?lat=&lng=` → our places near the member; add `&general=1` for named places and the area from OpenStreetMap (signed in). `GET /api/members/friends` → people the member can tag. `?rank=1` (BE-513) → `{ friends: [{ id, name, avatar, reason?, suggested }] }`: up to 5 suggested first with why ("คุยกันล่าสุด", "เคยไปตี้ด้วยกัน N ครั้ง", "บันทึกที่นี่ไว้" with `&type=spot|fair|community&id=`), then everyone else from ก to ฮ (`lib/social/friendRank.ts`); used by ชวนไป and "แชตใหม่". `POST /api/moments` takes `questId` (BE-408: the challenge the posting form was opened for; a challenge that counts posts gives the post its `achievement` line, this one first when several count) and `taggedIds` (anyone not a mutual follow is dropped, at most 10). Feed items carry `tagged: [{ id, name }]` and `isTaggedMe`. `POST /api/moments/[id]/actions` `{ action: "untag" }` removes the member's own tag.

**@mentions (BE-298, 2026-11-07).** Typing "@" in a caption or comment picks a person; the text keeps a plain `@ชื่อ` and the ids go beside it (`lib/moments/mentions.ts`). A mention counts only while its `@name` is still in the text. **Caption:** mentioned friends go in `taggedIds` (`POST /api/moments` also takes `mentions: string[]`, merged the same way), so they are tags and hear `tagged` as before; captions render `tagged` names as profile links. **Comment:** `{ action: 'comment', text, parentId?, mentions?: string[] }`. The server keeps friends, the post's author and people already in the thread (never someone either side blocked), at most 5, and stores them as `moment_comments.mentions` (migration **0033**). Each named person gets a `tagged` notification with `commentId` (message "พูดถึงคุณในความคิดเห็น"), unless they already heard as the post's author or the person answered. Confirmed `@name` parts are left out of the new-account contact check; any other `@word` is still checked. Comments in a `FeedItem` add `authorId` and `mentions: [{ id, name }]`.

**Identity and phone check (BE-224).** `member.trust` also carries `identityConfirmed` (confirmed email, or a LINE, Google or Facebook sign-in; with the pledge this is enough to post, comment and join), `phoneVerified`, and `organizerNeeds`: `null`, or what is missing before creating a ตี้, a challenge, a trip or a group inside an อีเวนต์ (`identity`, `pledge`, `phone`, or `email` on a deployment with no SMS). `POST /api/events`, `POST /api/quests` and `action: 'create'` on `POST /api/events/{fairId}/groups` answer 403 until it is `null`. `GET /api/spots/[id]/trips` adds `host.needsPhone`.
- `POST /api/auth/member/phone` `{ phone }` sends a code; `devCode` comes back only on a local server. 400 bad number, 409 number on another account, 429 too soon or too many.
- `POST /api/auth/member/phone/confirm` `{ code }` → `{ member }`. 400 wrong or expired.
- Public profile `badges` adds `socialSignIn` and `phoneVerified`. The number itself is never public.

The server decides who is signed in through an httpOnly cookie (`cch_member_session`, 30 days). The client never sends a user id or name to identify itself. **Use `useMemberSession()` from `lib/useMemberSession.ts`.**

| Method & path | Body | Response |
|---|---|---|
| `GET /api/auth/member` | — | `{ authenticated, member: PublicMember \| null, providers: { email, google, facebook, apple, line }, available }`. `providers.x` is `false` until that provider's credentials are set on the server; show those buttons disabled ("ยังไม่เปิดใช้"). `available: false` means AUTH_SECRET is missing in production |
| `DELETE /api/auth/member` | — | Logs out this browser |
| `POST /api/auth/member/register` | `{ email, password (≥ 8), consent: true, ageConfirmed: true, displayName? (2–40) }`; without `displayName` the account is named "สมาชิกใหม่" until onboarding sets one (the sign-up form no longer asks) (both must be `true`; the server records the consent, see below) | `200 { member }` + session cookie · `400` validation (Thai `message`) · `409` email exists · `429` too many |
| `GET /api/auth/member/invite` (added 2026-10-25, BE-136) | — | `{ code, url, me: { name, avatar? } (since 2026-11-29, for the story posters), invitees: [{ id, displayName, avatarUrl?, joinedAt, wentTogether }] }`: my invite link (`/?ref=CODE`, made on first ask) for "ตั๋วเพื่อนซี้" and the friends who signed up with it; `wentTogether` = both were checked in at one ตี้ · `401`. Any page opened with `?ref=CODE` keeps the code in the cookie `cch_ref` (30 days, `components/InviteRefCapture.tsx`); sign-up by email or social login then links the new account to that member (`invitedBy`, never shown to others). `POST /register` also accepts `ref` in the body. A bad code never fails sign-up |
| `GET /api/media/card?src=<url>` (added 2026-11-29) | — | That picture from our own address, so the browser may draw it into a share poster (`components/invites/storyPoster.ts`: the ตี้ poster in ชวนไป and the ตั๋วเพื่อนซี้ poster). Only the fixed hosts in `lib/media/posterHosts.ts` (our media, LINE/Google/Facebook profile pictures), images only; else `404`. 300 an hour per IP. `public, max-age=86400` |
| `POST /api/auth/member/login` | `{ email, password }` | `200 { member }` + cookie · `401` wrong credentials · `403` suspended/banned (message says until when) · `429` |
| `GET /api/auth/member/oauth/{google\|facebook\|apple\|line}?returnTo=/path` | — | Full-page redirect to the provider. Afterwards: an existing member returns to `returnTo?auth=success`; a **new** member goes to `/onboarding?returnTo=…`; a failure goes to `/login?auth_error=<Thai message>&returnTo=…` (the login page shows it). `returnTo` must be a site path |
| `GET /api/auth/member/oauth/{provider}?returnTo=&app=<challenge>` (BE-411) | — | The store app's sign-in, opened in the system sheet. `app` = base64url sha256 of a random verifier the app keeps. Afterwards the sheet is sent to `chillwaa://auth?t=<code>` (a signed 2-minute code; no session cookie is set in the sheet) or `chillwaa://auth?error=<message>`. Same providers and rules as the web flow. |
| `POST /api/auth/member/app-session` (BE-411) | same origin, 20 per 15 min per IP | `{ t, verifier }` → `{ next }` and the member session cookie. 401 "ลิงก์เข้าสู่ระบบหมดอายุ" when the code is not ours, is older than 2 minutes, does not match the verifier, or the member's session version moved (password change, sign out everywhere). A new member's inviter is attached here from the web view's invite cookie. `lib/members/appAuth.ts`, `lib/nativeAuth.ts`. |
| `POST /api/auth/member/password-reset` | `{ email }` | Always `200 { minutes: 30 }` whether or not the email has an account. Emails a one-time link to `/reset-password?token=…`. Without a mailer (development only) the response also carries `devResetUrl` · `400` bad email · `429` (5 per 15 min) |
| `POST /api/auth/member/password-reset/confirm` | `{ token, password (≥ 8) }` | `200 { member }` + session cookie; ends other sessions; the link works once · `400` invalid or expired link |
| `GET /api/auth/member/preferences` | — | `{ preferences: MemberPreferences \| null, onboarded }` · `401` |
| `PATCH /api/auth/member/preferences` | `{ gender: female\|male\|lgbtq }` | `{ preferences, member }`. Gives a gender the member has not given yet (asked when joining a ตี้ for one gender, BE-538); does not mark onboarding done. `400` when a gender is already given or none is sent |
| `PUT /api/auth/member/preferences` | `{ intent: member\|host\|venue\|organizer, goals: string[], birthYear?, gender?: female\|male\|lgbtq, interests: { communityCategories[], spotVibes[], fairCategories[] }, province? }` | `{ preferences, member }`. Replaces the stored answers; ids not in master data are dropped; the first save sets `onboarded`. A gender already given is kept whatever is sent (BE-538). `400` if `birthYear` is under 18 or invalid |
| `GET /api/auth/member/profile` | — | My own profile: `{ member, details: MemberProfile, preferences, hostApplication, publicView }` (`details` includes hidden fields) |
| `PATCH /api/auth/member/profile` | `{ displayName?, avatarUrl?, bio?, occupation?, workplace?, education?, hometown?, livingArea?, relationshipStatus?, connectGoal?, hidden?: ProfileFieldKey[] }` | `{ member, details }` · `400` when a not-yet-trusted member puts contact details in a field. _BE-539:_ a refusal carries `field` (`displayName`, or the profile field with the contact details), and the edit dialog shows it beside that field |
| `POST /api/auth/member/pledge` | `{ accept: true }` | `{ member }`. Records acceptance of the community pledge |
| `POST /api/auth/member/verify-email` | — | Sends the verification link again. `{ sent, devVerifyUrl? }` (`devVerifyUrl` only in development without a mailer) · `429`. With `SKIP_EMAIL_VERIFICATION=true` it verifies the email at once and returns `{ alreadyVerified: true }`, for email sign-ups only (accounts with a password); an added email always needs the link (BE-468) |
| `POST /api/auth/member/email` (BE-468) | `{ email, returnTo? }` | For an account without a password (LINE, Google, Facebook, Apple; not a sub-account): puts the email on it, unconfirmed, and sends the confirmation link. The same email again sends a new link; a different one replaces it and the old link stops working. `{ member, sent, devVerifyUrl? }` · `400` bad, throwaway, already confirmed, account has a password or is a sub-account · `409` email on another account · `429` (5 an hour) · `502` mail not sent · `503` live site without a mailer. Until confirmed the email proves nothing: a Google/Apple sign-in or an email sign-up with that address takes it off this account instead of signing in to it |
| `POST /api/auth/member/verify-email/confirm` | `{ token }` | `{ member, settled: [{ eventId, title, outcome: 'joined' | 'waitlist' | 'closed' }] }` (BE-392: ตี้ signed up for before confirming, settled now when the pledge is accepted too) · `400` invalid or expired (48 hours). The link opens `/verify-email?token=…` |
| _2026-10-23 (BE-103)_ | `register` and `verify-email` also take `returnTo` (a same-site path such as `/community/<id>?join=1`). The emailed link then ends with `&next=…`, and `/verify-email` offers a button back there. Anything that is not a same-site path is dropped (`safeReturnPath`). | |
| `GET /api/auth/member/host-application` | — | `{ application: HostApplication \| null }` |
| `POST /api/auth/member/host-application` | `{ kind: host\|venue\|organizer, about (30–600), link? (https) }` | `{ application, member }` · `403` until verified · `400` when one is pending or approved |
| `GET /api/members/[id]` | — | Public profile: `{ profile: { id, displayName, avatarUrl?, memberSince, about: {visible fields}, gender?, ageBand?, province?, interests?, badges: { emailVerified, pledged, trusted, approvedHost, hostKind? }, isMe, viewer?: { hasBlocked, hasReported } } }` · `404` for suspended, banned or unknown members |
| `GET /api/members/[id]/reviews` | — | Every review of the ตี้ this member hosted (up to 200): `{ reviews: { count, average, latest: [{ id, rating, text, eventTitle, authorId, authorName, timeAgo }] } }`; the profile itself (`hostReviews`) carries the latest 4 (added 2026-10-25, BE-121) |
| `GET /api/members/[id]/actions` | — | `{ reasons: string[] }` for the report dialog |
| `POST /api/members/[id]/actions` | `{ action: 'report', reason }` (once per member) · `{ action: 'block' }` · `{ action: 'unblock' }` | `{ success }` · `403` reporter not verified · `409` already reported |
| `POST /api/auth/member/password` | `{ currentPassword?, newPassword }` | Other sessions end; this browser stays signed in |
| `GET /api/auth/member/account` | — | PDPA export of the member's own data (JSON download) |
| `DELETE /api/auth/member/account` | `{ confirm: "DELETE" }` | Deletes the account and logs out. Since 2026-10-13 (BE-061) the uploaded files of the member's moments (clips included) and avatar are deleted too (`lib/media/cleanup.ts`), except a file that remaining content still shows. Since BE-393: deleting a main account deletes its sub-accounts too; deleting a sub-account returns `{ member: PublicMember }` (its owner) and the browser stays signed in as the owner, otherwise `member: null`. Since BE-427: an account linked to Apple has its Apple token revoked first (App Review 5.1.1(v), `lib/members/appleTokens.ts`); the deletion never waits on Apple |
| `GET /api/auth/member/accounts` | — | Account switcher (BE-393): `{ accounts: [{ id, displayName, avatarUrl?, isOwner, isCurrent, available }], canCreate, max }`. `max` = accounts allowed in all, main one included (default 3; staff can change it). `canCreate` is false at the limit or while the main account is still "new" |
| `POST /api/auth/member/accounts` | `{ displayName, consent: true }` | Makes a sub-account (no email, password or social sign-in) under the main account and switches this browser to it: `{ member: PublicMember }`. `403` main account not verified · `409` limit reached · `429` more than 5 a day |
| `POST /api/auth/member/switch` | `{ memberId }` | Switches this browser to another account of the same person (main or sub-account): `{ member: PublicMember }`. `403` not one of theirs, or suspended. A sub-account session ends when the main account's sessions end (password change, "log out everywhere", suspension) |

| `GET /api/auth/member/name-check?name=…[&for=new]` | — | While typing a name (BE-394): `{ available, message? }`. The member's own current name counts as available, except with `for=new` (naming a sub-account). Signed-in only; `429` over 120 a minute |

**Names are unique (BE-394, owner 2026-11-16).** Compared without case or spaces ("มะลิ ใจดี" = "มะลิใจดี"). Saving a taken name answers `409` with "ชื่อนี้มีคนใช้แล้ว …" on `PATCH /api/auth/member/profile` (nothing else in that request is saved), `POST /api/auth/member/register` and `POST /api/auth/member/accounts`. The placeholder "สมาชิกใหม่" is exempt; a social sign-in whose name is taken gets the placeholder and onboarding asks. Older accounts that already share a name keep it until they change it.

Sub-accounts (BE-393): a sub-account uses its main account's phone and email checks to open ตี้ (BE-394: `trust.phoneVerified` true and `trust.phoneFromOwner` true); host approval is still per account. Two accounts of one person never join the same ตี้, trip, waiting list or อีเวนต์ group (`403`/`409` with the message "เข้าซ้ำไม่ได้ …"). Rewards, XP and draw entries count per account; the staff draw page marks winners that are sub-accounts or share an owner (`winners[].familyNote`).

`PublicMember = { id, displayName, email?, avatarUrl?, loginMethods: ('email'|'google'|'facebook'|'apple'|'line')[], createdAt, onboarded, province?, birthYear?, gender?, trust, isSubAccount }` (`birthYear` CE and `gender`: the member's own answers, sent only to themselves; onboarding starts from them, and a new sub-account carries its owner's birth year, gender and province, BE-394) (`province`: the member's own province id from their preferences), with `trust = { level: 'new'|'verified'|'trusted', emailVerified, hasEmail, pledged, hostStatus: 'none'|'pending'|'approved'|'rejected', accountDays }`.
Writes must be same-origin (`403` otherwise).

- **Social sign-in:** it links to an existing account with the same verified email, otherwise it creates one. Add `&consent=1` to the OAuth start URL only when the member ticked the age and terms boxes on the sign-up screen (`memberActions.loginWith(provider, returnTo, true)`).
- **Trust levels** (`lib/members/trust.ts`): `new` → `verified` (email verified and pledge accepted) → `trusted` (verified, 7 days old and no open risk flag, or an approved host).
  - Posting a moment or a comment needs `verified` (`403` with a Thai message that says what is missing).
  - Until `trusted`: 3 moments and 20 comments a day (`429`), and no links, phone numbers or LINE ids in captions, comments or profile fields (`400`).
  - Register returns `verification: { sent, devVerifyUrl? }`; social accounts arrive with a verified email.
  - **Prototype switch `SKIP_EMAIL_VERIFICATION=true`** (server env, added 2026-10-16): email sign-ups are verified at once and no link is sent, so a deployment without a mailer (Vercel) can join meetups and post. The pledge is still asked. Must be off at launch (docs/LAUNCH_CHECKLIST.md).
  - Badges on a profile come only from these facts. Do not draw a "verified" badge from anything else.
- **Risk flags** are staff-only: throwaway email, risky words in a name, post, profile or host application, attempts to post contact details, and reports from members. They never appear in any member-facing response.
- **Blocking** hides the blocked member's moments from the blocker's feed. `GET /api/moments?author=<memberId>` lists one member's public moments.
- **Community events** created through `POST /api/events` publish at once only for staff and for members whose host application is approved; everyone else's wait for review (`approvalStatus: 'pending'`).
- **Consent record (PDPA):** each account stores `consent = { termsVersion, acceptedAt, ageConfirmedAt?, source: 'signup_form' | 'social_login' }`. `social_login` means a new account was created from the log-in screen, which shows the terms notice but has no boxes, so there is no age confirmation.
- **Onboarding answers** live on the account (`preferences`), not in the browser. `intent` other than `member` is what the member said they want to do; it grants no role.
- **Display names** are cleaned on the way in and when shown (`lib/displayName.ts`): stray Thai marks, invisible characters and repeated spaces are removed.
- **Export and delete:** `GET /api/auth/member/account` now includes `consent` and `preferences` and never includes password or reset data. A self-delete writes an audit entry with the member id only.
- **Provider credentials (server env):**
  - Google: `GOOGLE_OAUTH_CLIENT_ID/SECRET`
  - Facebook: `FACEBOOK_APP_ID/SECRET`
  - Apple: `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`
- **Redirect URI to register with each provider:** `<site>/api/auth/member/oauth/<provider>/callback`. `APP_URL` overrides the site origin.
- **Password-reset email:** set `RESEND_API_KEY` and `MAIL_FROM` (e.g. `Chill & Connect <no-reply@your-domain>`). Without them production sends nothing.
- **Client helpers:** `useMemberSession()` / `memberActions` in `lib/useMemberSession.ts` (one shared store), and `useAuth()` in `lib/useAuth.ts`, which now reads the same server session. UI: `components/auth/AuthPanel.tsx`, used by `AuthModal`, `/login` and `/onboarding`.

### Moments — `/api/moments`

Member photo posts. Reads are public; writes need a signed-in member (`401` otherwise) and must be same-origin.
Posts go live at once. **3 distinct member reports hide a post** until a moderator restores it. Posts by banned members are not shown.

**Hashtag pages (2026-11-10, FEED_PLAN step 2):** a tag links to `/moments/tag/<tag>` (no #, lower case; `hashtagHref` in `lib/moments/hashtags.ts`). The page is built on the server with its own title, canonical and JSON-LD; with fewer than 3 posts it is `noindex`, from 3 it is in the sitemap. Old `/moments?tag=` links redirect there. /moments shows a row of tags: **มาแรงสัปดาห์นี้** (grew most in 7 days, counted by people so one member cannot push a tag up alone), or **แท็กยอดนิยม** while there are too few, or nothing with fewer than 3 tags used by 2 people. A tag page shows **แท็กที่เกี่ยวข้อง** (tags in the same posts). Counts come from the database once every 6 hours (`trendingHashtags`, `relatedHashtags`); no API, both are server-rendered.

| Method & path | Body / params | Response |
|---|---|---|
| `GET /api/moments` | `?tab=foryou\|mix\|all\|popular\|following\|saved\|mine&category=heal\|move\|chill\|learn&location&targetType&targetId&q&tag&media=clip&page&limit(≤30)&cursor` | `{ moments: FeedItem[], pagination }`; `media=clip` (2026-11-10): clip posts only, newest first with a cursor (the Reel's next clips). Items may carry **`achievement: { questId, title, current, total }`** (2026-11-10, needs migration 0040): the challenge the post counted toward when it was posted and how far the author was then (worked out once by `POST /api/moments`, `lib/social/achievement.ts`; dropped if staff later reject the photo). `saved`/`mine` without login → `{ moments: [], requiresLogin: true }`. Each item's `comments` holds **only the newest visible comment**; `commentsCount` is the full count, and `GET /api/moments/[id]` has them all. To continue the newest order, pass `pagination.nextCursor` as `cursor` (a new or deleted post between pages neither repeats nor skips one; a bad cursor gives an empty list). `pagination.totalCount` and `totalPages` come only without a cursor. `popular` has no cursor and pages by `page`; since 2026-11-09 it is **hot now**, not all-time: (saves×4 + comments×2 + likes) ÷ (age in hours + 2)^1.5 (`POPULAR_WEIGHTS`). Feed items carry **`live`** (2026-11-09) when what the post is tied to still invites the reader: `{ kind: 'meetup', startsAt, seatsLeft \| null }` (ตี้ still taking people), `{ kind: 'fair', startsAt, endsAt }` (อีเวนต์ not ended), `{ kind: 'challenge', xp }` (open), `{ kind: 'spot', openNow: true }`; otherwise absent. Signed in, items may carry **`likedByFriend: { id, name }`**: the newest liker the viewer follows (never blocked or banned; absent when the author hid likes). The full likers list is open to any signed-in member since 2026-11-13 (`GET /api/moments/[id]/likes`). **`foryou`** (the member home's first tab, 2026-11-09): the 300 newest posts ranked for the viewer (`lib/moments/forYou.ts`: newness; saves > comments > likes, divided by age; people followed or liked; onboarding interests; tied to a ตี้ still taking people, an open challenge, an อีเวนต์ not ended or a place in the viewer's province; posts already seen sink). Signed out it is `mix`. **`mix`**: the same ranking without anything personal, the same for everyone (/moments ทั้งหมด). With any filter both act as `all`. Continue with `nextCursor` (`fy\|…`); after the 300 it hands over a newest cursor by itself. No `totalCount` |
| `POST /api/moments/seen` | `{ ids: string[] }` (≤50 moment ids) | `204` always (a hint; signed out it does nothing). Posts a member had on screen over 1 s, sent by `lib/moments/seenTracker.ts` every 20 posts, on tab hide or close, and when the feed leaves the page. Kept 30 days in `app.moment_seen` (migration 0039); a member's first sighting of a post each Bangkok day also adds one to `app.moment_daily_views` (0053, kept for good, author excluded) |
| `POST /api/moments` | `{ caption? (0–500, optional since 2026-11-02), images: string[] (1–10, URLs returned by /api/upload), location?, category?: heal\|move\|chill\|learn, targetType?: spot\|community\|fair\|challenge\|general, targetId?, targetTitle? }` | `201 { moment: FeedItem }` · `400` (Thai `message`) · `429` (10 posts/hour) |
| `POST /api/moments` with a clip (trial, 2026-11-02) | Add `video: { url, durationS }`, with `images` holding only the cover. `durationS` is at most 30 (30.5 with rounding; 15 until 2026-11-09); `url` must come from `/api/upload/video`. Feed items and moment pages carry `video`; `images[0]` is its cover, so grids keep working. `video` may carry `previewUrl` (from `/api/upload/video`), a small silent loop posts had from 2026-11-07 to 2026-12-07; it is still accepted and returned, but since BE-540 nothing sends or plays it: feeds and grids autoplay `url` itself | `400` when a rule fails |
| Songs on clips (BE-446, 2026-11-21, needs migration 0067) | `video` also takes `musicId`: an id from `MUSIC_TRACKS` (`lib/media/musicLibrary.ts`), sent only when the phone mixed that song into the clip; an unknown id is dropped, not refused. `GET /api/moments?music=<id>` lists the public clips with that song, newest first (an unknown id is ignored; before 0067 the list is empty). `GET /api/moments/music` → `{ success, uses: { [songId]: clips } }`, public clips per song, songs no clip uses left out, counted again every 10 minutes | Feed items and moment pages carry `video.musicId`; the clip shows the song (`SongBadge`) and opens its sheet |
| `POST /api/moments` options (2026-11-02) | Add `commentsOff?`, `likesOff?`, `sharesOff?` (booleans). `video` also takes `startS`, where in the file the post starts playing; the file may run longer than `durationS`, which stays at most 30 | Feed items always carry the three booleans. A closed post answers `400` to `like` or `comment`, shows `comments: []` and `likesCount: 0` |
| `GET /api/circles/:id` (BE-400) | member | `{ detail: { id, kind, person, isMe, quest: { id, title, image?, open }, current?, total?, image?, momentId?, joined, finished, canInvite, invite: 'none'\|'asked'\|'going', cta: 'together'\|'try'\|'invite'\|'share_invite'\|'open', doing: { friends: [{ id, name, avatar? }], friendCount, total } \| null, canCheer, cheered, next?, progress?, cheers? } }` — one Circle opened. 404 when the post, person or challenge cannot be seen. Since BE-408 (2026-11-18): `quest.image`/`image` fall back to the challenge's badge cover; on the reader's own Circle of a challenge still open and not finished, `next` is the next step (`{ kind: 'post', label, withPlace }` for a challenge that counts posts: the Home feed opens its posting form tied to it; otherwise `{ kind: 'link', label, href }`: `#plan` for a plan, the first-step page, `/community?create=1` for a host challenge, `#places` for places, ตี้ or อีเวนต์) and `progress: { current, total }` (counted as on the challenge page); `canCheer` on a friend's step or finish, `cheered` when the reader already did; `cheers: { count, people: [{ id, name, avatar? }] (up to 3) }` on the reader's own step or finish. Since BE-419 (2026-11-18): `momentNote?` is one line about the post in the picture (the start of its caption in quotes, or `กดใจโมเมนต์ของ <name>`), and a finish Circle (`f:`) shows a real moment instead of the cover: the person's own public post that counted toward the challenge (newest), else for a challenge done by liking (`rule.actions.kind: 'like'`) the public post they liked last before finishing (left out when either author or reader blocks the other), else the cover; `momentId` is then that post. |
| `POST /api/circles/events` (BE-420) | member | `{ id, kind?, event: 'open' \| 'view_post' }` → always `204`: a Circle opened, or its post opened from it, counted for the admin Circles numbers (`app.circle_events`, migration 0063; once per member, day, kind and event). Bad input, signed out or over 300 an hour is dropped silently. The buttons (`POST /api/circles/:id`) are counted by that route itself. |
| `GET /api/circles/c:<questId>` (BE-410), `h:<questId>` (2026-11-18) | member | `{ detail: { id, open, joined, finished, cheered: [person Circle ids the reader already cheered] } }` for a friends-on-one-challenge or hot-challenge Circle (a hot one shows ติดตาม per person, through `POST /api/members/:id/actions`, instead of ชื่นชม); 404 when it is not in the reader's own list. Its buttons use `POST /api/circles/:id` with each person's own Circle id (`cheer`, and `try` on the first person to join). `private, no-store` |
| `POST /api/circles/:id` (BE-400) | member, same origin, 60/h | `{ action: 'together'\|'try'\|'invite'\|'cheer' }` → `{ detail, message }`. cheer (BE-408) = once per friend's step or finish, also after the challenge closed: the friend gets a `cheer` notice ("ชื่นชมที่คุณลุยชาเลนจ์นี้", leading to the post or the challenge); needs migration 0062. together = join the challenge and send the person a "ทำด้วยกัน" invitation (`sendInvites`); try = join, and a finished friend gets `follow_along`; invite = ask the person along. Joins are logged with `source_type: 'circle'`, the person credited. Needs migration 0061 for the notice and the log. |
| `GET /api/circles` (Circles; was `/api/achievements` until 2026-11-16) | — | `{ items: [{ id, person: { id, name, avatar }, isMe, kind: 'finish'\|'step', quest: { id, title }, current?, total?, momentId? (the post a step opens), href, timeAgo, at }] }` (2026-11-10): the "เพื่อนๆ กำลังออกไปใช้ชีวิต" row, finished challenges and challenge steps of the last 14 days, one per person; the reader first, then people they follow (mutual first). Also `kind: 'doing'` (2026-11-11; up to three since 2026-11-14, with `quest.image`): a reader with nothing achieved gets their own circles for the newest open challenges they joined and have not finished; the circle shows the challenge's picture and title. Since BE-408 (2026-11-18) the reader's own doing Circles stay beside their step or finish Circle (only the challenge that already has one is left out), every `quest` carries `image` (badge cover first), and a new step shows at once on the server that took the post. Group Circles (BE-401, 2026-11-16) sit after the reader's own: `{ id: 'g:<eventId>', kind: 'group', tee: { id, title, image?, href }, people: [{ id, name, avatar? }] (up to 5; the reader's own group: everyone who went, else only those who posted from it), count (everyone who went), photos: [{ url, momentId }], wasThere, next: { href, title? } (the host's next open ตี้, else `/community?category=`), timeAgo, at }` — a ตี้ ended in the last 3 days with proof of ≥2 people (host check-ins count the host; posts tied to it by people on it, plus friends on it they tagged), shown to those who went and to readers following a poster, at most 2. It comes whole: `GET /api/circles/:id` answers 404 for `g:` ids. **Circles at scale (BE-410, 2026-11-18):** read per reader (people they follow, up to 1,000, plus themselves; kept 90 s, keyed by the follow list), so friends never drop out as the site grows. Since 2026-11-18 the row never shows a stranger's own Circle (it read as someone the reader follows); instead a reader following fewer than 5 people gets, after everything else, up to 2 hot challenges `{ id: 'h:<questId>', kind: 'challenge', suggested: { total (people doing it) }, quest, people: [Circles of people they do not follow, newest first], finished, href, timeAgo, at }` (open challenges with the most people achieving something in the last 14 days, none already in the row), and the response carries `findPeople: true` (also `HomeFeedStart.findPeople`): the row ends with a "หาเพื่อน" Circle that opens `GET /api/members/suggested`. Friends are ordered by closeness (same ตี้, a ไปกัน plan, a shared chat, comments and likes both ways over 180 days, follow back; points in `lib/social/socialRules.ts`) plus freshness, no longer mutual-then-newest. 2+ friends on the same challenge come as one item `{ id: 'c:<questId>', kind: 'challenge', quest: { id, title, image? }, people: [person Circles as above, closest first], finished (how many of them finished), href, timeAgo, at }`. **Memories (BE-495, 2026-11-28):** after the group Circles, `{ id: 't:<tripId>', kind: 'trip', tripId, title, cover?, person: { id, name, avatar? }, href, timeAgo, at }` for a memory published in the last 3 days by someone the reader follows (visibility checked as on the trip page), one per person, at most 2; a tap plays it (`GET /api/trips/:id`), so `GET /api/circles/:id` is never asked for `t:` ids. Up to 60 items come back; the row shows 15 and a "ดูทั้งหมด" Circle for the rest. Signed out: empty. `private, no-store` |
| `GET /api/moments/[id]` | — | `{ moment }` (published, or the viewer's own) · `404` |
| `GET /api/moments/[id]/likes` | — | `{ people: [{ id, name, avatar, isFollowing, isMe? }] }`, newest heart first, for **any signed-in member** like IG (owner 2026-11-13; before that owner only). `403` when the author hid the likes and the viewer is not the author, `401` signed out; blocked and closed accounts are left out; the viewer is listed with `isMe: true` |
| `PATCH /api/moments/[id]` | `{ caption?, location?, images?, commentsOff?, likesOff?, sharesOff? }`. `images` is the whole new list (1..10, BE-303): keep, reorder, drop, or add URLs from `/api/upload`; a clip post must send its list unchanged (`400`). Dropped photos are deleted from storage unless another own post shows them | own posts only (`403`) |
| `DELETE /api/moments/[id]` | — | own posts only |
| `POST /api/moments/[id]/actions` | `{ action: like\|unlike\|save\|unsave }` (save on a post at a place or an อีเวนต์ also saves that place or อีเวนต์ to the member, BE-352; unsave leaves it) · `{ action: 'comment', text (1–300), parentId?, mentions? }` (mentions: see BE-298 above; a reply to a reply sits under the same comment) · `{ action: 'like_comment'\|'unlike_comment', commentId }` · `{ action: 'delete_comment', commentId }` (commenter or post author; its replies go with it) · `{ action: 'report', reason }` (once per member, not your own) · `{ action: 'share' }` (BE-369: sent after the share sheet or a copied link; each member counts once, `400` when the author closed sharing; feed items carry **`sharesCount`**, 0 when sharing is closed or before migration 0050) ("ชวนไป" moved to `/api/invites` on 2026-11-11, BE-346; the old `invite`, `invite_yes` and `invite_link` actions are gone). Joining a ตี้ sends up to 30 friends a `friend_going` notice. Each comment in a `FeedItem` has `parentId?`, `likesCount`, `isLiked`, `isMine`, `canDelete`. To report a comment: `POST /api/reports` with `targetType: 'comment'`, `targetId: 'momentId/commentId'` | `{ moment: FeedItem }`; report also returns `autoHidden` · `409` already reported |

`FeedItem` keeps the `CommunityPost` shape (`data/mockData.ts`) so the current UI fits:
`{ id, authorId, userName, userAvatar, userBadge, images, caption, location, category?, likesCount, commentsCount, timeAgo (Thai), createdAt, isLiked, isSaved, isMine, hasReported, comments: [{ id, userName, userAvatar, text, timeAgo, createdAt, isMine }], targetType, targetId?, targetTitle?, isSample }`.

- **Author details are live:** `userName` and `userAvatar` follow the author's current profile.
- **Samples:** the 24 bundled `MOCK_POSTS` are seeded as `isSample: true`, with their illustrative like counts. 20 of them are tied to a real place or event in the stores (BE-042); on start, a stored sample takes `targetType`, `targetId`, `targetTitle` and `location` from the bundled one, and nothing else.
- **Account deletion** removes the member's moments, comments, likes, saves and reports.

### `GET /api/master` — master data (admin-managed)

Active entries only, ordered for display:
`{ success, updatedAt, spotVibes, communityMoods, communityCategories, fairCategories, questCategories, venues, provinces, zones, communityClubs, venueGroups }`.
Cache: `public, s-maxage=60`.

- **Categories:** `{ id, name, nameEn, description, keywords[], image?, iconKey, colorKey, parentId? }`. `parentId` is the mood of a community category.
- **Venues:** `{ id, name, venueTag, province, location, transitHint, latitude?, longitude?, website?, image? }`.
- **Provinces:** `{ id (stored province name, e.g. "กรุงเทพฯ"), displayName, nameEn, region, tagline, description, image?, featured }`.
- **Zones:** `{ id, name, province }`.
- **Rail cards** (`communityClubs`, `venueGroups`): `{ id, name, nameEn, subtitle, image?, badgeLabel?, keywords[] }`.

Icons and colors are keys. **Use `useMasterData()` from `lib/useMasterData.ts`.** It fetches this endpoint once, falls back to the bundled defaults, and returns lists in the old constant shapes (`spotVibes` like `MASTER_SPOT_CATEGORIES`, `venues` like `MASTER_VENUE_OPTIONS`, …) plus `featuredProvinces`, `zonesFor(province)`, `communityClubs` (`TOP_COMMUNITY_CLUBS` shape) and `venueGroups` (`TOP_VENUES` shape).

### `GET /api/quests` — community challenges

Returns active/ended public quests (drafts and private quests hidden).

| Param | Default |
|---|---|
| `category` (an id of the master data `communityCategories` since 2026-10-16: `running_fitness` `wellness_mind` `cafe_social` `boardgames_party` `arts_crafts` `travel_outdoor` `tech_skills` `pets_family`, plus any staff added; older ids are mapped on read, see `LEGACY_QUEST_CATEGORIES`) | — |
| `q` | — |
| `page` | `1` |
| `limit` (1–100) | `12` |

Response `200`: `{ success: true, quests: ChallengeQuest[], pagination: Pagination }`. Cache: `s-maxage=60`.

_2026-11-29 (BE-505):_ a quest may carry `kind: 'fun'` (a กิจกรรมสนุกๆ: one outing, one post; kept in `details`, set by `db/set-fun-activities.mjs`). Absent = a challenge. The API returns both; /challenges leaves `kind: 'fun'` and first steps (`rule.actions`) out of its list, and กิจกรรม (/this-week) shows the fun ones in their own row.

**The catalog is the only source (BE-042, BE-043).** `/challenges` also shows this endpoint only; the four quests once typed into that page are seed quests now. The homepage challenge row (`components/CommunityChallengeBar.tsx`) shows what this endpoint returns and keeps no list of its own. The sample quests live in `MOCK_CHALLENGES` (`data/mockData.ts`); a store written earlier is given each new seed quest once on start, and the ids already given are kept in `questSeedIds` in `data/discovery_content.json`, so a seed quest staff deleted does not come back. The cover photo is `badgeCoverImg`.

**Quest lifecycle (computed by the server on every read, never stored):**
- `daysRemaining`: whole days left until the end of `endDate`; `0` once ended; absent when the quest has no `endDate`.
- `startsInDays`: whole days until `startDate` while the challenge has not started (added 2026-10-15); absent once it runs. Visits before `startDate` never count. Derived on every read, like `daysRemaining`.
- `status`: `'ended'` once `endDate` has passed (or an admin closed it early), otherwise `'active'`. Ended quests **are returned** so the UI can show an archive; filter them out of "active" rails on the client.
- Dates are Thai (`"31 ธ.ค. 2026"`) or ISO (`"2026-12-31"`) strings. Display them as-is or parse both formats.

**Reward type — `brandReward` (`QuestReward` from `@/data/mockData`):**
```ts
brandReward?: {
  type: 'brand_partner' | 'hub_central';
  title: string;            // the reward / exclusive privilege
  shortTitle?: string;      // card label, at most 24 characters (Thai letter + marks = 1); 400 when longer
  partnerName: string;      // brand name; always "Chill & Connect Hub" for hub_central
  voucherCodePrefix?: string; exclusiveNotice?: string;   // brand_partner only
  hubRewardNote?: string;                                 // hub_central only
  terms?: string;
}
```
`brand_partner` quests always have `partnerName` and `title`. Cards show the prize with `questPrizeLabel(quest)` from `@/lib/questDisplay`: `shortTitle`, else `title` without "(มูลค่า …)" and a trailing "+ N XP", empty for the generic "สะสม XP…" line (added 2026-10-19). Quests without `brandReward` have no declared reward type yet — treat them as `hub_central`. `image` (optional cover URL) is also available.

### `GET /api/discover/counts` — numbers on the ค้นพบ tabs (added 2026-10-17, BE-082)

Query: `q` (search word, optional), `province` (`all` or a province name; `ออนไลน์` for online meetups).
Response: `{ success: true, counts: { meetups, fairs, spots, challenges } }`.

- `meetups`, `fairs`: approved and not over; `spots`: published places; `challenges`: open challenges, counted only when `q` is given (it ignores `province`).
- Matching is `lib/discoverMatch.ts`, the same code `/community`, `/events`, `/spots` and `/challenges` filter with, so a tab's number equals the cards that page shows for the same word and province with its other filters at their defaults.
- Cached for 60 seconds (`s-maxage=60`).

### `GET /api/search` — the site's search (BE-440, BE-441, TR-012)

`lib/search/siteSearch.ts`; used by the top bar's dropdown, the phone search screen and `/search`.

- Query: `q` (up to 40 letters; spaces squeezed; `#word` looks for tags only), `type` (one of `people`, `spots`, `meetups`, `fairs`, `challenges`, `moments`, `tags`: that kind only), `limit` (rows per kind: 3 by default, 30 with `type`, at most 30), `province` (that province's matches go first among equal ones; a member's own province by default), `moments=1` (also read moments, which `type=moments` implies).
- **Empty `q`** → `200 { success, q: '', start: { people, challenges, weekend, tags } }`: up to 4 people worth following (members only, else `[]`), the 4 most-joined open challenges, up to 4 ตี้ and อีเวนต์ this weekend (the province first), the 6 most used tags.
- **With `q`** → `200 { success, q, people, spots, meetups, fairs, challenges, tags, moments?, counts, order }`.
  - `spots`, `meetups`, `fairs`, `challenges` are `SearchHit { id, title, subtitle, image?, href }`, matched as ค้นพบ matches them (`matchesQuery` with its Thai synonyms; ตี้ not closed to joining, อีเวนต์ not ended, challenges open and public), then ordered by how well the title matches (whole title, its start, inside it, the rest of the text, a synonym), the province and the list's own order breaking ties.
  - `people` is `null` for a guest (names are for members only). Active members whose shown name contains the word, never matched by email or id, without the viewer, anyone either side has blocked, or members with open risk flags; people the viewer follows or who follow them first. `SearchPerson { id, name, avatar, isFollowing, followsMe? }`.
  - `tags`: tags containing the word, those starting with it first, then the most used. Counts come from the hashtag cache: 30 minutes since BE-441 (was 6 hours), cleared on the server that handled a post, edit or delete with a `#`.
  - `moments` (only when asked): `FeedItem[]` from `listMoments` with `q`, which matches the caption, the author's name, the location and, since BE-441, the title of the place, ตี้ or อีเวนต์ the post is tied to.
  - `counts`: how many each kind found (`spots` is /spots' full total; `people` up to 30 read).
  - `order`: the kinds that found something, best match first (moments not included). Screens show the kinds in this order.
- `429` past 60 searches a minute per IP. `Cache-Control: private, no-store`.

### `/search` — all results (BE-441)

`/search?q=…&tab=…` (`tab` is a kind above; none is "ทั้งหมด"): server-rendered, `noindex, nofollow`. Enter in any search box comes here, except `#tag`, which opens the tag's page. Recent searches (up to 8) are kept in the browser only (`localStorage` `search-recent`, `components/discover/searchClient.ts`).

### `POST /api/upload` — one photo (multipart/form-data)

- Fields: `file` (JPG, PNG, WebP or AVIF, at most 5 MB, checked by its first bytes), `folder` (`moments`, `avatars`, `events`, `spots`…), and since 2026-11-20 (BE-439) an optional `small`: the phone's smaller copy, same type, at most 512 KB and smaller than `file`. Build the form with `photoUploadForm` (`lib/media/uploadPhoto.ts`), which makes the copy (800 px, 384 for `avatars`).
- Signed-in member or staff only (`401`); members 20 uploads per 10 minutes per IP (`429`).
- `200 { success, url, key, size, mimeType, originalName }`. On R2 a photo stored with its copy has a name ending `.o.<ext>` and the copy sits beside it as `.s.<ext>` (`smallCopyOf` in `lib/media/ownMedia.ts`); a `small` that fails a check, or a copy that fails to store, leaves a plain name. Other storage drivers ignore `small`.
- `optimizedImage(url, width)` returns the copy for widths up to 640, so screens need no change. Deleting the original through the storage adapter deletes the copy too.

### `/api/upload/video` — a moment's clip (trial, 2026-11-02)
- `GET` → `{ mode: "r2" | "direct" | "server" | "off" }`: `r2` = send it straight to Cloudflare R2 with a signed link (since 2026-11-07), `direct` = send it straight to Vercel Blob with a signed URL, `server` = a local server keeps it, `off` = hosted without Blob storage, so clips cannot be uploaded.
- `POST`: Same rules as posting a moment (signed in, verified, pledge), 20 files an hour per member (a clip and its preview are two). MP4, MOV or WEBM, up to 50 MB. In `r2` mode it takes JSON `{ contentType, size, preview? }` and answers `{ uploadUrl, url, cacheControl }`: the phone `PUT`s the file to `uploadUrl` within 10 minutes with headers `Content-Type` and `Cache-Control` exactly as given, and posts `url`; the size and type are signed into the link, so R2 refuses any other file (`preview: true` names it as the clip's preview). In `direct` mode it answers `uploadPresigned`'s request from `@vercel/blob/client` and the signed URL holds the type and size limits (works with the store's OIDC login, no `BLOB_READ_WRITE_TOKEN`); in `server` mode it takes `multipart/form-data` with `file` and checks the file's first bytes.
- The 30 seconds is read on the phone and the number is checked when posting. The server does not open the file to measure it, so a modified client could send a longer clip within the 50 MB.

### `POST /api/upload` — image upload

Needs a signed-in member or a staff session (`401` otherwise, since 2026-11-01); members are limited to 20 uploads per 10 minutes per IP.

`multipart/form-data`:
| Field | Notes |
|---|---|
| `file` | JPEG, PNG, WebP or AVIF, ≤ 5 MB. The bytes must match the declared type. **SVG is rejected.** |
| `folder` | Optional, e.g. `community`, `fair`, `spot` (letters, digits, `-`, `_`) |

Storage: **Cloudflare R2** when the server has the `R2_*` settings (since 2026-11-07; `url` is `https://media.chillwaa.com/<folder>/…`, `media-dev.chillwaa.com` for `npm run dev`). Otherwise **Vercel Blob** when the server has `BLOB_READ_WRITE_TOKEN`, or `BLOB_STORE_ID` with Vercel OIDC (automatic on Vercel) (persistent; `url` is an absolute `https://…public.blob.vercel-storage.com/…` address). Without it (local dev), files go to `public/uploads` and `url` is a site path such as `/uploads/spot/….webp`. Treat `url` as opaque either way.
Limit: 20 uploads per 10 minutes per IP for non-admin callers → `429 { success: false, message }`.

Compress on the client first (`compressImage()` → WebP). Response `200`:
```ts
{ success: true, url: string, key: string, size: number, mimeType: string, originalName: string }
```
`400 { success: false, message }` for type/size/content errors.

---

## Admin

All `/api/admin/*` routes require admin access:
- **Browser:** the admin session cookie set by `/api/auth/admin` (sent automatically for same-origin `fetch`; writes must be same-origin).
- **Scripts:** `Authorization: Bearer <ADMIN_API_TOKEN>` (acts as an Owner).
- **Local dev** with none of `ADMIN_PASSWORD` / `AUTH_SECRET` / `ADMIN_API_TOKEN` set and no staff accounts: access is open (acts as an Owner).

Every request is checked against the caller's **role** (matrix in `lib/permissions.ts`, read from the server session, never from the client):

`GET /api/admin/bringers` (BE-372, BE-374, BE-375; `content.view`; `days` 1..365, `offset` 0..500, 20 a page with `hasMore`). Reads small daily tables only, so it stays quick at any member count ([TRACEABILITY.md](TRACEABILITY.md)):

`GET /api/admin/circles` (BE-420; `content.view`; `days` 1..180, default 14) → `{ success, days, rows: [{ kind: 'finish'|'step'|'doing'|'challenge'|'group', events: { open?, cheer?, try?, together?, invite?, view_post? } }] }`: people per day per Circle kind and event (the "Circles ได้ผลไหม" panel on /admin). `no-store`.
- `?days=30&sort=people|views&offset=0` → `{ days, bringers: [{ memberId, name, avatar, people, visits, joins, saves, inviteYes, outbound, signups, shareOpens, views }], hasMore }` from `app.creator_daily` (migration 0054), which the hourly job rebuilds for today and yesterday (`lib/social/creatorDaily.ts`). Each count is different members per day, added over the range (person-days); `views` = post viewer-days. Up to an hour behind.
- `&member=<id>` → `{ days, posts: [{ id, caption, createdAt, status, views, people, visits }] }`: that member's posts (not removed) seen or bringing someone in the range, most people first, at most 30; `400` for a malformed id.
- `&view=outbound&offset=0` → `{ days, targets: [{ type, ref, title, total, kinds: { map?, website?, ticket?, line?, ... } }], hasMore }`: where people left the site from most (`app.link_clicks_daily`, everyone incl. signed out).

`POST /api/moments/[id]/opened` (BE-376) `{ sharer }` → `204` always (`403` cross-site): the post was opened from a link a member shared (`/moments/<id>?s=<member id>`, built by `shareUrl` in `lib/social/shareLink.ts` in the feed and on /moments/[id]; the page sends this once and drops `?s=` from the address). Counts one open per browser per sharer, post and day in `app.share_opens_daily` (migration 0055) and sets the httpOnly cookie `cw_share` for 30 days; the sharer opening their own link counts nothing. While the cookie lasts, an action credited to that post also logs a second row credited to the sharer (`source_type: 'share'`), and a new account logs two `signup` rows on the post (sharer and author).

`POST /api/track` (BE-375) `{ kind, type, ref }` → `204` always (`403` cross-site). `kind`: `map` `website` `ticket` `line` `facebook` `instagram` `tiktok` `phone` `online` `other` `sponsored_view` `sponsored_click`; `type`: `spot` `community` `fair` `challenge`. Sent with `sendBeacon` by `lib/social/trackClient.ts`: `useOutboundTracking` on the four detail pages counts taps on links that leave the site (`data-out-kind` on a link names its kind, `data-out-ignore` skips a part), and `SponsoredBadge` counts its card seen (half on screen for 1 s, once per browser per day) and tapped. Adds one to `app.link_clicks_daily` (nobody named); a signed-in member's tap (not a view) also logs `outbound` / `sponsored_click` in `app.action_log` with `meta.kind`, credited like any other action. Capped at 120 a server per address per hour.

`GET /api/moments/[id]/impact` (BE-372, the post's author only: `403` for anyone else, `401` signed out) → `{ impact: { people, join, save, challengeJoin, visit, inviteYes, outbound, signup, views: { total, week } } }`: different people who did each thing after coming from this post. Never says who. `views` (BE-373) counts viewer-days from `app.moment_daily_views`: one signed-in member once per post per Bangkok day, not the author; `week` is the last 7 days.

**Action log (BE-372):** `POST /api/auth/member/activity` (`join`, `save`), `POST /api/events` (`join`), `POST /api/quests/join` (`join`), `POST /api/visits` (`mark`), `POST /api/moments` (a post at a place, ตี้ or อีเวนต์ = a visit), `POST /api/moments/[id]/actions` (`save` on a post with a place) and `POST /api/invites/answer` ("ไปกัน") each add a row to `app.action_log` with where the member came from. The source is read from the cookie `cw_via` (JSON list of `[family, targetRef, 'moment'|'profile', sourceRef, unixSeconds]`, at most 8, 7 days, written by `markVia` in `lib/social/via.ts` when a post's place line or a profile's ตี้ tile is tapped), else carried from the member's earlier row for the same target (60 days). Responses do not change; logging never fails a request.

`GET /api/admin/retention` (BE-341, `content.view`) → `{ weeks: [{ week, signups, back1, back7, posted7, planned7, starter }], invites: { days, plans, links, linksOpened, yes, yesNewMembers, declines, dated, wentTogether, closedQuiet } | null }` (invites: "ชวนไป" over 30 days, BE-349; null without a database or before 0047): new members per sign-up week (Monday, Bangkok) for 8 weeks, and how many came back the next day / within 7 days, posted or made a "ไปกัน" plan within 7 days, and finished a starter challenge. Totals only. Comeback days come from `app.member_days` (migration 0044), one row per member per Bangkok day, written on the first signed-in request of the day (`lib/members/activeDays.ts`); counting began 2026-11-11.

| Permission | Owner (เจ้าของ) | Editor (บรรณาธิการเนื้อหา) | Moderator (ผู้ดูแลชุมชน) | Data Ops (ทีมข้อมูล) |
|---|:-:|:-:|:-:|:-:|
| `content.view` (every `GET`) | ✓ | ✓ | ✓ | ✓ |
| `community.review` (decide community meetups; safety reports, moments) | ✓ | ✓ | ✓ | – |
| `content.edit` (spots, fairs, quests, campaigns, events writes; decide fairs and spots) | ✓ | ✓ | – | – |
| `sources.run` (sources, scrape) | ✓ | ✓ | – | ✓ |
| `master.edit` (`POST /api/admin/master`: categories, provinces, zones, venues, rails) | ✓ | ✓ | – | ✓ |
| `system.manage` (media, cache, `reset_and_seed`) | ✓ | – | – | ✓ |
| `audit.view` | ✓ | ✓ | – | – |
| `members.manage` (member accounts) | ✓ | – | ✓ | – |
| `staff.manage` | ✓ | – | – | – |

Not signed in → `401 { success: false, message: 'Unauthorized' }` · signed in without the permission → `403 { success: false, error, permission }` · not configured in production → `503`.
The admin UI should treat a `401` as "session expired" and show the login screen again.
Disabling a staff account, changing its role, resetting its password or forcing logout ends its existing sessions at once.
Every admin write is recorded in the audit log (`/api/admin/audit`).

### `/api/auth/admin`

| Method | Body | Response |
|---|---|---|
| `GET` | — | `{ success, authenticated, hasSession, authRequired, loginAvailable, actor: { id, name, role, roleLabel, permissions[] } \| null }` |
| `POST` | `{ email, password }` (staff) or `{ password }` (env owner, `ADMIN_PASSWORD`) | `200 { success: true }` + sets cookie · `401` wrong credentials or disabled account · `429` too many attempts · `503` not configured |
| `DELETE` | — | Logs out (clears cookie) |

### Admin routes (summary)

All writes are `POST` with an `action` field unless noted.

| Route | Reads | Actions |
|---|---|---|
| `/api/admin/events` | `GET` → `{ events: AdminEventItem[] (all moderation states), total, autoPublish }`. **Paginated mode** when `page` is present: `?page&limit(≤100)&type=community\|public_venue&status=pending\|approved\|rejected\|all&format=recurring\|online\|physical\|all&q` → `{ events, counts: {total,pending,approved,rejected,recurring,online}, pagination }`, sorted pending-first then newest; `counts` cover the whole `type` | `create {eventData}` and `update_fields` accept `createdByMemberId` (2026-11-18, ตี้ only): the member account that hosts a staff-made ตี้ (check-ins, participant list, chat lead); it must be an active member, can be changed but not cleared, and `hostName` stays the name shown; the moderation list flags ตี้ with none. `create {eventData}` (needs `eventType`; `lifestyleCategory` / `fairCategory` checked as on `POST /api/events`; validated with the platform form rules (title ≥ 5, province, location, description ≥ 15 plain characters, date; community also needs time and 2–15 people; fairs need `hostName`) and returns `400` otherwise; `approvalStatus` is `approved` only when sent as such, otherwise `pending`), `update_status {id, status: approved\|rejected\|pending}`, `approve_all`, `update_fields {id, updatedFields}` (only content fields are applied, including `lifestyleCategory` / `fairCategory`, checked as on `POST /api/events`; `approvalStatus`, `participantsCount`, `id`, `eventType` and `source` are ignored; changed fields are validated with the same rules), `delete {id}`, `toggle_auto_publish {autoPublish}`, `reset_and_seed` — each returns the updated `events` list |
| `/api/admin/spots` | `GET ?id=<spotId>` → `{ spot }` (any publication state, `404` if missing). `GET ?province&category (stored category such as temple, or one of the 7 vibes such as sea_island)&q&status=draft\|published&image=missing|broken|problem&meetup=yes|no` (legacy\|broken\|problem` (legacy `filter=missing_image`) → `{ spots (each with imageStatus: ok\|broken\|missing\|unchecked), totalCount, filteredCount, draftCount, meetupCount, missingImagesCount, brokenImagesCount, uncheckedImagesCount, distinctProvinces }`; add `page&limit` → one page of `spots` + `pagination` (since BE-431 always paged: no `page` = page 1, `limit` default 20, at most 200; the whole list was 14 MB with imported places). `POST` actions return the changed `spot` only, no longer the full `spots` list | `create {newSpot}` (starts as draft unless `publicationStatus: published`; stores only what was sent: `rating` and `reviewsCount` are 0, there is no stock image, labels default to the Thai category label, and `googleMapsUrl` defaults to a coordinates search link). Create and `update` require coordinates inside Thailand (`400` otherwise); `update` also accepts `contact` and `entryFee`, `update {spotId, updatedFields}`, `delete {spotId}`, `set_publication {status: published\|draft, spotIds? \| scope?: tourism_directory\|osm\|tat\|imported\|curated \| filters?: { q, province, category, status, image, meetup }}` (`filters`, BE-477: the list's own filters, every place they match on every page, the admin "เผยแพร่ทั้งหมดที่กรองไว้"; one write; returns `{ updated, skippedNoPhoto, message }`), `set_meetup {spotIds (1-500), allowed}` (the "นัดเจอได้" tag; bars are skipped; returns `{ updated, skippedBars, message }`), `auto_enrich_images` — each returns `spots`. `check_images` loads every stored image URL (public HTTPS only; results cached in memory for 6h) → `{ checked, ok, broken }` |
| `/api/admin/quests` | `GET ?status&category&q&page&limit` → `{ quests, total, pagination }` | `create {quest}` (starts as draft; accepts `startDate`, `endDate`, `image`; `brandReward` and `rule` are required, `400` without either), `update {id, updatedFields}` (`brandReward` and `rule` can be changed but not removed: `null` returns `400`; `daysRemaining` is ignored), `set_status {id, status: draft\|active\|ended}` (activating a quest whose `endDate` has passed, or one that has no `rule`, returns `400`), `delete {id}` | `preview_rule {rule}` → `{ total, targets: [{ title, detail }] (up to 5) }`: how many places or events a rule being written would count (added 2026-10-15). A rule may also name `vibes` (spotVibes ids such as `mountain_mist`), matched with `getSpotVibeCategory`, the grouping /spots uses.
| `/api/admin/campaigns` (added 2026-10-25, BE-136) | `GET` → `{ campaigns: (Campaign & { live, stats: CampaignStats })[], quests: [{ id, title, status, startDate, endDate, rewardPoints }], rewards: RewardShopItem[] }` (whole catalog items except hidden ones since BE-391, so the form previews the prize; types in `lib/campaigns/types.ts`; stats are worked out on each read: sign-ups in the period, first ตี้ within 14 days, sign-ups through invite links and how many went to a ตี้ with their inviter, prize entries, and joined/finished per challenge) `GET ?lite=1` → `{ campaigns: [{ id, name, questIds, extraQuestIds, published }] }` without stats | `save {campaign}` (new when `campaign.id` is empty or unknown; `400` with a Thai `error` for a short name or headline, a headline saying "รับฟรี", bad dates, an unknown reward; unknown challenge ids are dropped), `delete {id}`. Needs `content.edit`; audited. Public pages read the running campaign on the server (`liveCampaign()`); there is no public campaign endpoint |
| `/api/admin/sponsored` (added 2026-10-31, BE-193) | `GET` → `{ slots: SponsoredSlot[], stats: { [slotId]: { views, clicks, outbound } } (BE-375: card views and taps over the slot's dates, and taps out of the item's page), options: { community, events, spots, challenges: [{ id, title, detail? }] } }` (types in `lib/sponsored/types.ts`; options are what each list page shows today: open ตี้, อีเวนต์ not ended, challenges not ended, every place) | `save {slot}` (new when `slot.id` is empty; `400` with a Thai `error` for an unknown page or item, a sponsor name under 2 characters, bad dates), `delete {id}`. Needs `content.edit`; audited. List pages read the running slot on the server (`liveSponsoredId(pillar)`); there is no public endpoint |
| `/api/admin/moments` | `GET ?filter=all\|reported\|evidence\|hidden\|published\|samples&q&page&limit(≤60)` → `{ moments (with reports, all comments, authorStatus, hiddenBy, moderationNote, countsToward, evidenceRejected), counts: {published, hidden, removed, reported, samples}, pagination }` | `hide {id, note (required)}`, `restore {id}` (also clears reports), `dismiss_reports {id}`, `remove {id}` (permanent), `hide_comment\|show_comment\|delete_comment {id, commentId}`, `reject_evidence {id, note (required)}`, `accept_evidence {id}` (see "Evidence review"). Needs `community.review`; audited |
| `/api/admin/members?queue=flagged\|hosts` | `GET` → the same list shape, limited to accounts with open risk flags or reports, or with a pending host application. Each member also carries `trust`, `hasOpenRisk`, `riskFlags`, `reportsReceived`, `hostApplication` | Actions: `clear_flags {id}` and `host_decision {id, decision: approve\|reject, note? (required to reject)}`. Needs `members.manage`; audited |
| `/api/admin/members?view=overview` | `GET` → `{ overview: { total, newThisWeek, onboarded, wantsToHost, byMethod, topInterests[{id, members}], levels: { new, verified, trusted, host, organizer, suspended, banned }, readiness: { sessionSecret, providers, mailer, durableStorage } } }` (`levels`: active members per trust step, approved hosts and organizers/venues counted on their own step; suspended and banned by status) | Needs `members.manage` |
| `/api/admin/members?family=<id>` | `GET` → `{ family: { ownerId, limit, isDefaultLimit, accounts: [{ id, displayName, isOwner, status }] } }`: the person's main account and sub-accounts (BE-393) | Action `set_account_limit {id, limit: 1–10 \| null}` (null = back to the default 3; set on the main account whichever account `id` names; lowering never deletes accounts). Needs `members.manage`; audited |
| `/api/admin/members?export=<id>` | `GET` → JSON download of everything stored about one member (for a PDPA access request); audited | Needs `members.manage` |
| `/api/admin/members` | `GET ?q&status=all\|active\|suspended\|banned&page&limit` → `{ members (no password hashes; `hasPassword`), counts, pagination }` | `set_status {id, status: active\|suspended\|banned, days (suspended, 1–365), reason (required unless active)}` (suspend/ban ends the member's sessions), `force_logout {id}`. Needs `members.manage`; audited |
| `/api/admin/master` | `GET` → all collections including inactive entries (each entry has `active`, `sortOrder`, `builtIn`) | `save {collection, item}` (create when `item.id` is absent; id from `nameEn`/`name`), `set_active {collection, id, active}`, `delete {collection, id}` (not for built-in entries), `reorder {collection, ids}`. Collections: `spotVibes`, `communityMoods`, `provinces` (fixed: edit only), `communityCategories`, `fairCategories`, `questCategories`, `venues`, `zones`, `communityClubs`, `venueGroups` (rail cards need ≥ 1 keyword). Names cannot contain emoji; icons and colors must be from `ICON_OPTIONS`/`COLOR_PRESETS`; image URLs must be `https://` or `/`. Each action writes only the rows it changes (tables `provinces`, `zones`, `categories`, `venues`, `venue_groups`, `community_clubs`, BE-302), so two staff saving at once keep both edits; two adds with the same name get `_2`, `_3`. Needs `master.edit` |
| `/api/admin/coverage` | `GET` → `{ vibes: [{id, label}], provinces: [{ province, total, drafts, vibes: {<vibeId>: count} }], totals: { published, drafts, vibes, emptyCells }, unknownProvinces }`. Published spots per province × the 7 frontend vibes; drafts are counted separately. `GET ?view=points` → `{ points: [{ id, title, province, vibe, status: published\|draft, lat, lng, validCoordinates }] }` for every spot (admin map) | — |
| `/api/admin/sources` | `GET` → `{ sources }` (each may carry `runHistory: [{ at, status: success\|partial\|failed, scanned, imported, duplicates, errors (≤ 3), context? }]`, newest first, last 20 runs; `context` is the province for spot runs) | `POST {name, url (https), targetType: events\|spots, ...}` add (`400` for blocked platforms: Meetup, Facebook, allevents.in, dev.events) · `PATCH {id, status}` toggle · `DELETE ?id=` remove |
| `/api/admin/scrape` | — | `POST {targetType: events|spots, sourceId?, province?, limit?}` → `{ newCount, duplicateCount, totalScanned, sourceResults, events | spots }`. Each event `sourceResults` item has `skipped`: items left out because they have no known province or place (they used to abort the whole run, BE-454). Imported events\|spots, sourceId?, province?, limit?}` → `{ newCount, duplicateCount, totalScanned, sourceResults, events \| spots }`. Imported events are always `public_venue`, start as `pending` unless auto-publish is on, and use Thai display dates (`"12 ต.ค. 2026"`). Province-based spot sources (Tourism Directory) require `province` (one of `MASTER_77_PROVINCES`; otherwise `400`) and import up to `limit` attractions (1–100, default 30) plus a few cafes, as drafts |
| `/api/admin/cache` | `GET` → `{ stats, activeTags, supportedTags }` | `flush_all`, `flush_tag {tag}`, `flush_tags {tags}` |
| `/api/admin/media` | `GET` → `{ files (with isOrphan), stats }` | `DELETE ?key=` · `POST {action: 'clean_orphans'}` |
| `/api/admin/review` | `GET ?pillar=community\|fairs\|spots&province&q&page&limit(≤100)&health=1` → `{ items: [{ kind: event\|spot, id, pillar, title, province, source, submittedAt, quality: { checks[{id,label,ok,severity}], score, requiredFailures }, data }], counts: {all, community, fairs, spots}, pagination, health? }`. Queue = pending events + draft spots from scrapers or members (not the retired curated drafts, not already rejected): members' own first, the longest wait on top (BE-532), then most complete first. `health` = `{ publishedSpots, spotsMissingImage, spotsBadCoordinates, thinProvinces[], fairsEndingSoon[], approvedEventsPastEnd, failedSources[] }` | `POST {action: approve\|reject, items: [{kind, id}] (1–200), reason?}` → `{ updated, skipped }`. Approve: event → `approved`, spot → `published`. Reject: event → `rejected` (+ `rejectionReason`), spot stays a hidden draft with `reviewRejectedAt` / `rejectionReason`. Moderators may decide community items only (`403` otherwise) |
| `/api/admin/staff` | `GET` → `{ staff: [{ id, email, name, role, status, createdAt, createdBy, lastLoginAt }], roles: [{ id, label, description, permissions }], permissionLabels, envOwnerEnabled }` (never password hashes) | `create {email, name, role, password (≥10)}`, `set_role {id, role}`, `set_status {id, status: active\|disabled}`, `reset_password {id, password}`, `force_logout {id}`. You cannot change your own role or disable yourself. Owner only |
| `/api/admin/audit` | `GET ?action (exact or prefix: event, spot, quest, scrape, source, staff, auth, media, cache)&actorId&q&page&limit(≤100)` → `{ entries: [{ id, at, actorId, actorName, actorRole, action, targetType?, targetId?, summary }], pagination }`, newest first, last 2,000 kept | — |
| `/api/admin/pulse` (added 2026-11-06, BE-273) | `GET` → `{ members: { total, today, week }, moments: { today, week, capped }, campaigns: [{ id, name, endDate, enrolled, drawDate }], push: { configured, devices, members } }`. Totals only, no member details. "Today" is the Bangkok day; `moments` counts published posts from the newest 500, so `capped: true` means the week is 500 or more. `campaigns` are the ones running today; `drawDate` comes from the campaign's reward. `push.configured` is false without the VAPID keys. Needs `content.view` | — |
| `/api/admin/rewards` (added 2026-11-06, BE-273; editable since BE-391) | `GET` → `{ rewards: [{ item: RewardShopItem, redeemed, members, xpSpent }], totals: { redemptions, xpSpent, members }, recent: [{ id, rewardId, memberId, memberName, cost, createdAt, code }] (newest 100) }`. `members` = people behind `redeemed` (a draw may give one member several entries); `code` is the draw-entry code, `null` for a voucher. `stockCount` is not enforced when a member redeems. Needs `members.manage` (names members) | `save {reward}` (new when `reward.id` is empty or unknown). Fields: `isDraw`, `title` (5+), `category`, `costXp` (XP per entry for a draw), `discountValue`, `description`, `image`, `validUntilDate`, `terms` (lines), `featured`, `campaignOnly`, `hidden`; a voucher adds `partner`, `partnerLocation`, `voucherCode` (required), `stockCount`; a draw adds `drawDate` (required, not before `validUntilDate`), `prizeCount`, `maxPerMember` (1 = once), `perDay` (blank = no daily limit). `400` with a Thai `error`; a reward members already redeemed cannot switch between voucher and draw. Needs `content.edit`; audited (`reward.create` / `reward.update`) |

---

## Change rules

1. Backend changes to any request/response shape must update this file **in the same commit**.
2. Breaking changes (removing/renaming a field, changing a type) must also be announced in [HANDOFF.md](HANDOFF.md) with what the frontend needs to change.
3. Frontend needing a new endpoint or field: add a request to [HANDOFF.md](HANDOFF.md) rather than adding it under `app/api/` yourself.

## Events created by a member (added 2026-10-10)
- `GET /api/events?mine=1` → `{ success, events, total }`: events the signed-in member created, any `approvalStatus` (`approved`, `pending`, `rejected`). Signed out: empty list with `requiresLogin: true`. Not cached.
- `GET /api/events?host=<memberId>` → `{ success, events, total }`: that member's `approved` events only. Public. Not cached.

## Following and suggested members (added 2026-10-11)
- `POST /api/members/{id}/actions` with `{ action: 'follow' | 'unfollow' }` → `{ success, following, followerCount }`. Signed-in members only; blocking a member also unfollows them.
- `GET /api/members/{id}` and `GET /api/auth/member/profile` (`publicView`) now include `followerCount`, `followingCount`; `viewer.isFollowing` on another member's profile.
- `GET /api/members/follows` (added 2026-11-03, BE-239) → `{ success, followers, following }`, each `[{ id, name, avatar, isFollowing, followsMe }]`: the signed-in member's own lists, active members only, nobody either side blocked. `401` signed out. Another member's lists are not available.
- `GET /api/members/suggested` → `{ success, members: [{ id, displayName, avatarUrl, momentCount, trusted, approvedHost }] }`: up to 5 verified members with published moments, without the viewer, people they follow or blocked, and accounts with open risk flags. Since 2026-11-10 people who picked the same สาย in onboarding come first, then those who post most; the answer never says why (interests are private).
- `GET /api/members/interest-count?ids=cafe_social,running_fitness` (added 2026-10-23) → `{ success, people }`: how many active members picked at least one of these `communityCategories` ids in onboarding. A number only, never names (interests are private answers). Used by the onboarding "บอกสิ่งที่ชอบ" side panel.
- `GET /api/moments?tab=following`: moments by members the viewer follows (signed out: empty list with `requiresLogin`).

## Push notifications (added 2026-11-04, BE-258)
- `POST /api/push` with a browser `PushSubscription` as JSON (`{ endpoint, keys: { p256dh, auth } }`) → `{ success }`. Needs a session and the same origin. This device now receives the member's notifications; a device already saved moves to this member. `400` when the endpoint is not a known push service (Google, Apple, Mozilla, Microsoft), so the server never posts to an address a member made up. A member keeps at most 10 devices, newest first.
- `POST /api/push` with `{ apns: "<hex device token>" }` (the iPhone store app, BE-428) → `{ success }`. Same session and origin rules; saved as the endpoint `apns:<token>` and sent through APNs (`lib/social/apns.ts`). The app removes it with `DELETE` and `{ endpoint: "apns:<token>" }`.
- `DELETE /api/push` with `{ endpoint }` → `{ success }`. Same origin, no session: a device whose session ended can still leave.
- The push payload (read by `public/sw.js`) is `{ title, body, url, tag }`. Words and `url` match the bell's; a newer push with the same `tag` replaces the older one on the device.

## Notifications (added 2026-10-11)
Stories were removed on 2026-11-02 (BE-213): `/api/stories` and `/api/admin/stories` no longer exist.
- `GET /api/notifications` → `{ success, items: [{ id, type, actorId, actorName, actorAvatar, momentId?, href?, message, preview?, timeAgo, read, followingBack?, othersCount? }], unread }`. Since 2026-11-12 (BE-356) hearts on the same moment come as one `like` item led by the newest person, with `othersCount` and the message "และอีก N คน…"; a `follow` item carries `followingBack` (false = the bell shows ติดตามกลับ). Items from Chillwaa itself (challenge, evidence, seat, approved, rejected, draw results, trip cancelled) have `actorName: 'Chillwaa'` and, since 2026-11-18, `actorAvatar: '/icons/icon-192.png'` (the app icon; it was `''`). `POST /api/notifications` marks all as read. Types: `follow`, `like`, `comment`, `challenge`, `evidence`, `match`, `seat`, `question`, `answer`, and since 2026-10-26 (BE-154) for hosts: `approved` (staff published their ตี้ or อีเวนต์; `href` is its page), `rejected` (`href` is `/myhub`), `joined` (someone joined their ตี้; the actor is that person, `href` is the ตี้). The preview of these three is the ตี้'s title. Site notices (`challenge`, `evidence`, `seat`, `approved`, `rejected`) carry `actorName: 'Chill & Connect Hub'`.
  - _2026-10-23 (BE-105):_ `type` may also be `match` (someone picked the member back after a ตี้; `href` points to that ตี้ `#meet-again`).
- Created by the server on follow, like and comment (never for one's own action; a repeated like or follow is one item). Deleted with the account.
- Feed items of sample posts (`isSample`) are returned without decorative emoji.
- `POST /api/moments` also accepts `imageRatio` (number, width / height of the post, stored between 0.3 and 3); feed items return `imageRatio` when it was saved. Photo posts send `1` (square), `0.8` (4:5, since 2026-11-07) or `1.333` (4:3, since 2026-12-04); feeds show a photo post tall up to 0.85, wide at about 1.333, and any other ratio square. Clip posts send the cover's ratio.

## Member activity: joining events, saved places (added 2026-10-11)
- `GET /api/auth/member/activity` → `{ success, joined, hosted, cancelled, joinedIds, savedSpotIds, savedEventIds }`. `joined` / `hosted` / `cancelled` are full events (`joinedAt`, `cancelledAt`, `isHost` added; `joined` also has `checkedInAt`, `hasHostCheckIn` and `missedAt`). Signed out: empty lists with `requiresLogin`.
- `POST /api/auth/member/activity`
  - `{ action: 'join', eventId }` → `{ success, status: 'joined' | 'already_joined' | 'event_full' | 'event_ended' | 'not_found' | 'not_allowed', message, event }`. HTTP 200 / 409 / 404 / 403. Community events need a verified account (email + pledge); fairs (`public_venue`) only need a signed-in member. Only `approved` events can be joined. **ตี้ for one gender (BE-538):** an event with `targetGender: 'female_only' | 'male_only'` is refused (`403 not_allowed`) to a member whose `preferences.gender` is not `female` / `male`; a member with no gender gets `needsGender: true` as well, gives it with `PATCH /api/auth/member/preferences` and joins again. The event's own host is not checked. The same holds for a sign-up still waiting for its email. Optional **`invite`** (BE-396): the ตี้ invitation token the member came through (`t.<eventId>~<inviterId>`); when it is signed, for this event and from someone else not blocked, it is kept as an already-read `invite` notice, so the inviter hears when the seat comes (also after an email confirmed later). Anything else is ignored.
  - `{ action: 'leave', eventId }` gives the seat back and records the event under `cancelled`. The creator of an event cannot leave it (409).
  - `{ action: 'forget_cancelled', eventId }` removes it from the cancelled history.
  - `{ action: 'missed', eventId, missed: boolean }` the member says they did not go (`true`) or did go (`false`). Only for an ended event they joined that has no member host (409 when a host checks people in or it has not ended, 404 when not on its list). Shows as `missedAt` on `joined`.
  - `{ action: 'save' | 'unsave', kind: 'spot' | 'event', id }` → `{ success, savedSpotIds, savedEventIds }`.
- `POST /api/events { action: 'join', eventId }` (older route) now uses the session member and the same rules; `participant` in the body is ignored.
- Creating an event adds its creator as the first participant. Deleting an account removes the member from every event and gives the seats back.
- Client: `lib/useMyActivity.ts` (`useMyActivity()`, `activityActions.join/leave/setSaved`). The Navbar mounts `useActivitySync()`, which also mirrors the lists into the older localStorage keys (`joined_event_ids`, `favorites`, `favorite_spots`) and sends hearts toggled by older pages to the account.

## Tickets, host check-in and reviews (added 2026-10-11)
- `GET /api/events/{id}/ticket` → `{ ticket: { code, joinedAt, checkedInAt, isHost, hasHostCheckIn } }` for the signed-in participant (404 otherwise). `code` is 6 characters (A–Z without I/O, 2–9), unique within the event and created when the member joins. `hasHostCheckIn` is false for official and sample events, which nobody checks in.
- `GET /api/events/{id}/participants` → `{ event, participants: [{ userId, userName, userAvatar, joinedAt, checkedInAt, isHost }] }` for the member who created the event only (403 otherwise). Ticket codes are never listed.
- `GET /api/quests/{id}/friends` (BE-400) → `{ friends: [{ id, name, avatar? }] (up to 3: mutual follows first, then people the reader follows), friendCount, total }` for the reader; a guest gets `friendCount: 0`. Only the friends are read from members, so a big challenge stays cheap.
- `GET /api/quests/{id}/members` → the same shape as attendees below, for a challenge: who joined it, in join order (added 2026-10-16). `total` is `participantsCount` (sample starting count) plus the listed joins. 404 for an unknown id.
- `GET /api/events/faces?ids=a,b,c` → `{ stacks: { [eventId]: { faces: [{ id, name, avatar }], listed } } }` for anyone (added 2026-10-27, BE-170): the first 3 people of up to 60 ตี้ in one request, for list tiles (`components/MeetupTile.tsx` batches the tiles on screen). In join order; people the viewer blocked are left out; `listed` is how many people the ตี้ lists. Unknown ids come back with no faces. Use `/attendees` below for the full list.
- `GET /api/events/{id}/attendees` → `{ total, attendees: [{ id, name, avatar, verified, isHost, isMe }] }` for anyone, signed in or not (added 2026-10-16; the owner decided the list is open and members cannot hide from it). Host first, then in join order; people the viewer blocked are left out. `verified` = email verified and pledge accepted. `total` is the event's `participantsCount` (members, not the host, who is in the list with `isHost`), which can be larger than the list for sample events. 404 for fairs (`public_venue`) and unknown ids.
- `POST /api/events/{id}/participants` `{ action: 'check_in', code }` or `{ action: 'check_in' | 'undo', userId }` → `{ participant }`. Host only; a wrong code is 404.
- `POST /api/events/{id}/review` `{ rating: 1-5, text? (≤300) }` → 201. One per participant per event. Events with a member host need the host's check-in; other events can be reviewed after they end. The host cannot review their own event. Text follows the same trust rules as a comment.
- `GET /api/events/{id}/meet-again` → `{ people: [{ id, name, avatar, picked, matched, roomId? }] }` and `POST … { userId, want?: boolean }` → `{ picked, matched, roomId? }` (added 2026-10-23, BE-105). "อยากเจออีก" after a ตี้: only the host and the participants the host checked in can see and pick each other (403 otherwise; 400 for events without a member host). Picks are private: someone else's pick is never returned unless it is mutual. A mutual pick returns `roomId` = `pair~<id>~<id>` for `GET/POST /api/chat/{roomId}` (only the two can open it, and only while the pick stands and neither blocked the other) and sends the other person a `match` notification (`href` = the ตี้ page `#meet-again`).
- _2026-10-23 (BE-107):_ `GET /api/events/{id}/dates` (public) → `{ dates: [{ date: YYYY-MM-DD, label, eventId|null, taken, max, full }] }` for a recurring ตี้; join one date with `POST /api/auth/member/activity { action: 'join', eventId: <series>, date }` (the response's `event` is that date's own event, id `<series>--YYYY-MM-DD`, `seriesId` set; such events are never listed on their own). `GET/POST /api/events/{id}/waitlist` (`{ action: 'join'|'leave' }`) → `{ inLine, position?, offeredUntil?, waiting }`; an offered seat is held 2 hours (join by others answers 409 `event_full`). `GET /api/events/{id}/questions` (public) → `{ canAnswer, hostName, questions: [{ id, authorName, text, timeAgo, isMine, answer? }] }`; `POST { action: 'ask', text } | { action: 'answer', id, text } (host) | { action: 'remove', id }`. `GET /api/events/{id}/attendees` items add `attendance: { attended, total }` (member-hosted ตี้) and `arrived` (only when the viewer is in the ตี้). `GET /api/quests/{id}/checklist` (signed in) → `{ items: [{ targetType, id, title, href, at, status: counted|pending|rejected, note?, momentId? }], current, total }`. `POST /api/visits { action: 'mark', …, review? (≤300) }` and `GET /api/visits?reviews=spot:ID|fair:ID` → `{ count, average, reviews: [{ id, authorName, rating, text, at }] }`. Notifications add types `seat`, `question`, `answer`.
- `GET /api/members/{id}` and the own-profile `publicView` include `hostReviews: { count, average, latest: [{ id, rating, text, eventTitle, authorId, authorName, timeAgo }] }`.
- Both also include `wentTo: EventItem[]` (list-item shape): the ตี้ the member went to (a host check-in or a moment from there), ended ones only, newest first, at most 24, for the profile's "ตี้ที่ไป" tab (BE-207). Upcoming ตี้ never appear, so a profile does not say where its member will be next.
- `GET /api/auth/member/activity`: joined events carry `checkedInAt` and `hasHostCheckIn`; the response adds `reviewedEventIds`.
- _2026-11-16 (BE-392):_ **ตี้ sign-up before the email is confirmed.** `POST /api/auth/member/activity { action: 'join' }` from a member whose email is not confirmed (and no social sign-in) on a ตี้ (not an อีเวนต์) answers `202 { success: true, status: 'pending', email, message, sent, devVerifyUrl? }`: the ตี้ is kept in `app.pending_joins` (at most 5), no seat is held, the host does not see it, and the verification link is sent (back to the ตี้). Refused as before when the ตี้ is full, started, not found or age-limited. `leave` on a pending ตี้ just removes it. `GET` adds `pending` (events with `pendingAt`, `pendingDate`) and `pendingIds`; a ตี้ that started drops out. Confirming the email (or any later `GET` once identity and pledge are in) joins each pending ตี้ if a seat is free, else puts the member on its waiting list. Code: `lib/social/pendingJoins.ts`.

## "ชวนไป" and group plans (added 2026-11-10, BE-337; every section and groups 2026-11-11, BE-346)
A member invites friends to a place, an อีเวนต์, a challenge, a post or a ตี้ (`lib/social/friendPlans.ts`, tables `app.friend_plans` + `app.friend_plan_members`, migration 0045). Every invitation except a ตี้ makes one group plan with the inviter as host; everyone who answers "ไปกัน" joins it and its one group chat (room `plan~<planId>`). Inviting to the same thing again adds people to the host's open plan (one whose day has not passed). **One plan per group (BE-396):** a member going on someone else's open plan there who invites friends adds them to that plan (no plan of their own); the link then carries them as sender (`p.<planId>~<inviterId>`), the banner names them, and both the host and they hear the answer.
- **ตี้ (BE-396):** friends already signed up (or hosting) and friends this member already asked are skipped (`invited` counts only the new ones). When an invited friend signs up, whoever invited them (in the app, or through the link: `invite` on the join) gets `invite_yes` carrying the ตี้ (`eventId`, `href` `/community/<id>`, "ตอบรับคำชวน ลงทะเบียนมาตี้นี้ด้วยแล้ว") instead of `friend_going`, once per friend and ตี้, and the credit (`invite_yes`, docs/TRACEABILITY.md). The host keeps `joined`.
- **Words (BE-396):** notices, the banner, My Hub, the LINE text and the `/i/` card use one verb per section: ไปกัน (place, อีเวนต์, post), ทำด้วยกัน (challenge: `invite` "ชวนคุณทำชาเลนจ์นี้ด้วยกัน ทำด้วยกันไหม?", `invite_yes` "ตอบว่าทำด้วยกัน! …" with `questId`), ลงทะเบียน (ตี้). A post with no place names no place ("ชวนคุณไปด้วยกัน"; its notices carry no `preview`).
- `POST /api/invites` `{ type: 'spot' | 'fair' | 'community' | 'quest' | 'moment', id, to?: [memberId], day?: 'YYYY-MM-DD', time?: 'HH:MM' (2026-11-18, only with `day`, set with it on a plan that has no day yet), route?: [{ id, time: 'HH:MM' }] }` (`route`, BE-385: a place's day plan, 2–4 stops, the first being `id`; when the send makes a new plan, its chat opens with "แผนเที่ยว N ที่: …" built from the published places; anything invalid is ignored) → `{ invited, link, share, planId?, roomId?, dateLabel?, momentInvites? }`. `roomId` (BE-513; BE-518): when exactly one friend is newly asked and the two may talk, a 'ชวนไป' card (`card.type: 'plan'`) goes into their pair room to talk over before "ไปด้วย" and `roomId` is that pair room; otherwise it is the plan's own room `plan~<planId>`; a ตี้ asked to one friend sends a `community` card there and answers its `roomId`. `momentInvites` (BE-384): sent from a post (`type: 'moment'`), the post's ชวนไป count after this send; each member counts once, feed items carry **`invitesCount`** (0 when sharing is closed or before migration 0056). `day` (BE-349, "เสาร์นี้" / "อาทิตย์นี้" in the sheet) sets the plan's day when it has none (not for a ตี้ or a challenge; same checks as setting a day); `dateLabel` is the plan's day when it has one. `to` are friends (follow each other, no block); a plan holds at most 15 besides the host (`409` with how many still fit). Each newly asked friend gets an `invite` notice whose `href` is `link`. `link` is the page with `?invite=<token>` (in-app notices); `share` is the short link for LINE, `/i/<code>` (BE-347), or `link` when a code could not be made. `GET /i/<code>` is a page: its Open Graph card says who asked and where (the place's picture), and it sends a person on to `link`. A post closed to sharing: `403`; something gone: `404`; an ended ตี้/อีเวนต์/challenge: `409`. 30 sends an hour.
- Tokens (`lib/social/inviteLinks.ts`, signed with `AUTH_SECRET`): `p.<planId>.<sig>` for a plan (`p.<planId>~<inviterId>.<sig>` when sent by someone other than its host, BE-396; older links keep working), `t.<eventId>~<inviterId>.<sig>` for a ตี้ (no plan: the friend signs up as usual).
- `GET /api/invites?token=` (`&open=1` on arriving through a link counts one open, BE-349) → `{ invite: { kind: 'plan' | 'tee', host: { id, name, avatar } (who asked: the link's sender while still going, else the plan's host), target: 'spot' | 'fair' | 'community' | 'quest' | 'general' (BE-396), title ('' for a post with no place), going: [{ id, name, avatar }] (≤5, host first), goingCount, isIn, planId?, image?, dateLabel? (the plan's day, while ahead) } | null }`: what the banner on the invited page says (`components/invites/InviteBanner.tsx`). Guests may read it; a forged token, a plan called off or a blocked host give `null`.
- `POST /api/invites/answer` `{ token }` (a link) or `{ planId }` (asked in the app, from My Hub) → `{ planId, waiting }`. **`waiting` (BE-518, owner 2026-12-02, migration 0076):** someone answering a link they were not asked to in the app (forwarded in LINE) does not join yet: they become `waiting`, the host gets a `plan_ask` notice ("ขอไปด้วย", links to `/myhub?plan=<id>`), and they see the plan but cannot open its room until the host lets them in (`PATCH /api/plans/{id}` `let-in`). Nobody follows anybody because of a link any more (the BE-513 two-way follow is gone). Already going or already waiting: answers the same (BE-396; a double tap or second tab no longer gets 404). Who asked (the link's sender, or the invite notice in the app) gets `invite_yes` besides the host, the credit and the `invite_no`. With `answer: 'no'` → `{ success }` (BE-349): "รอบนี้ไม่สะดวก", an invitation in the app is turned down (the member leaves the plan), and the host gets an `invite_no` notice in the bell (no push; one per friend, the newest kept); already going: nothing (use leave); a ตี้ link: nothing. Asked in the app: joins the plan as going; a challenge plan also joins the challenge; a post plan saves the post. The host gets `invite_yes` linking to the plan's chat, `/myhub?plan=<planId>&chat=1` (BE-358; `plan_soon` too; since BE-516 My Hub replaces that link with `/chat/{roomId}`), and the chat gets "ไปด้วยนะ!". `404` for one's own plan, a forged token or a blocked host; `409` when the plan is full. 20 answers an hour.
- `GET /api/invites?type=&id=` (same types as POST) → `{ plans: [{ id, title, dateLabel?, people, inPlan?, going? }], into?, elsewhere: [memberId], joined: [memberId], asked: [memberId] }` (BE-357; BE-396): `plans` are the signed-in reader's plans they are going on there, still ahead or with no day ("คุณมีนัดที่นี่แล้ว" in the ชวนไป sheet, leading to `/myhub?plan=<id>&chat=1`); `into` is the plan new invitations join (their own, else one they are going on); on that plan `inPlan` = asked or going ("ชวนแล้ว") and `going` = already in it ("อยู่ในนัดแล้ว"). `elsewhere`: friends going on another plan there ("มีนัดที่นี่แล้ว", still pickable). A ตี้: `joined` = friends signed up or hosting ("อยู่ในตี้แล้ว"), `asked` = friends this reader already asked ("ชวนแล้ว"); `plans` is empty. A post at a place finds the place's plans; guests get empty lists.
- `GET /api/plans` → `{ plans: PlanView[] }`: `{ id, kind, title, image?, placeHref?, date?, dateLabel?, dateMin?, dateMax? (an อีเวนต์'s days), isPast, isToday (BE-384), isHost, host: { id, name }, askedBy? ({ id, name } on an invitation not answered: who asked, BE-396), people: [{ id, name, avatar, went }] (going, host first), invitedCount, isInvited (asked, not answered), isWaiting (BE-518: asked to come through a forwarded link, the host has not let them in), waiting: [{ id, name, avatar }] (the host only: people waiting, "ขอไปด้วย"), roomId (always `plan~<id>` since BE-518), wentByMe, postHref, invite: { type, id } (for "ชวนเพิ่ม"), spotsLeft, freeDays: [{ day, label, people: [memberId] }] (days still ahead, most people first, BE-349), myFreeDays }`. Dated plans first, then undated, then invitations and plans the reader is waiting on. Plans called off (or closed after 30 quiet days with no day, BE-349), or with a blocked host, are left out.
- `PATCH /api/plans/{id}` `{ date: 'YYYY-MM-DD' | null, time?: 'HH:MM' | '' | null }` → `{ plan }` sets the day (today up to 1 year ahead, Bangkok; inside the event's days for an อีเวนต์, `400` otherwise) or clears it. Since 2026-11-18 (migration 0066) `time` is the meeting time on that day: left out keeps the plan's time, `''`/`null` clears it, clearing the day clears it too; the chat line and every `dateLabel` then read "ส. 22 พ.ย. 18:30 น.", and `PlanView` carries `time`; `{ freeDays: ['YYYY-MM-DD'] }` → `{ plan }` replaces the days the member is free ("วันไหนว่าง", BE-349: at most 14, from today for 30 days, inside an อีเวนต์'s days; `400` otherwise; writes nothing in the chat since BE-358: My Hub opens the chat with "เราสะดวก …" typed in for the member to send); `{ action: 'leave', reason? }` → `{ result: 'cancelled' | 'left' }`: the host calls the plan off for everyone, anyone else leaves (or turns an invitation down, or takes back a "ขอไปด้วย"). `{ action: 'let-in' | 'turn-away', memberId }` → `{ plan }` (BE-518, host only, `409` "คำขอนี้ตอบไปแล้ว" when that person is no longer waiting): `let-in` makes them going (a challenge plan joins the challenge, a post plan saves the post), writes "ไปด้วยนะ!" in the plan's room and sends them a `plan_in` notice; `turn-away` quietly takes them off the plan. `reason` (BE-384, optional) is one of `PLAN_LEAVE_REASONS` in `lib/social/socialRules.ts` and is added to the chat line ("… เพราะติดธุระกะทันหัน …"); anything else is ignored. Each change writes a line in the plan's chat; for the day (BE-358, no place name): "นัดกัน ส. 29 พ.ย. นะ ใครไม่สะดวกบอกได้เลย", "ขอเปลี่ยนเป็น … นะ ใครไม่สะดวกบอกได้เลย", "ขอเลื่อนไปก่อน ค่อยนัดวันกันใหม่นะ"; the same day again, or clearing no day, writes nothing. Only people going (`404` otherwise); 30 changes an hour.
- A moment posted at the plan's place (spot, ตี้ or อีเวนต์) after the plan was made marks its author as having been; when someone else in the plan has been too, the author gets `plan_together` (and so does the one person who had been alone). Each earns **40 XP** once per plan (`points.fromPlans` in `GET /api/rewards`) once their own post there is proven.
- The hourly job sends `plan_soon` to everyone going the day before, and `plan_after` the day after (up to 7 days, not for challenges) to whoever has not posted there, linking to `/?share=<type>:<id>&title=&location=&with=<friendId>&withName=`. These notices carry `href`.

## Group chat and fair meet-up groups (added 2026-10-11)
- `GET /api/chat/{roomId}?after=<ISO time>` → `{ room: { title, members }, messages: [{ id, authorId, authorName, authorAvatar, text, createdAt, isMine, kind? }], reads: string[] }`. `kind: 'event'` (BE-359) marks a line the site wrote for its author (a plan's day, "ไปด้วยนะ!"): the chat shows it as a grey note in the middle; it cannot be deleted (`403`) or reported (`400`). `roomId` is an event id (participants and the event's host), a fair group id `grp_…` (group members) or a plan room `plan~<planId>` (everyone going, 2026-11-11). Others get 403. Up to 100 messages per call; poll with `after`. A failure that is not the member's answers 500 "เปิดแชตไม่ได้ตอนนี้ ลองใหม่อีกครั้งนะ" (BE-361).
- **Read state (BE-299, 2026-11-07):** a GET that returns messages marks the room read up to the newest one (`chat_room_members.last_read_at`, never moves back; a poll with nothing new writes nothing), and sending marks it read up to one's own message. `reads` is one ISO time per other person who has read (people the reader blocked left out). The chat shows "อ่านแล้ว" under one's own message in a two-person room and "อ่านแล้ว N" in a group, N = reads at or after the message's `createdAt`.
- `POST /api/chat/{roomId}` `{ text }` (≤500) → 201; `{ action: 'delete', id }` removes one's own message, only while nobody else has read it (`409` after, BE-358: it cannot be unseen, and a report needs it; the chat hides ลบ then). Verified accounts only; accounts younger than 7 days cannot send links, phone numbers or LINE ids.
- **Unread and phone notifications (BE-357, 2026-11-12):** a message puts everyone who can read the room on its list (`chat_room_members`), so it counts as unread for them. Phones with push turned on get one notification per unread stretch (title = room, body = "name: text", a pair room = the person; tag `chat:<roomId>`, so newer ones replace older ones on the device). No push while the reader has read up to a message from the last 30 s (they are in the room), for a muted room, or between people who blocked each other; told and not read since → quiet for 15 min. Lines the site writes into a plan chat (day set, "ไปด้วยนะ!") count as unread but never push. Tapping opens `/myhub?plan=<id>&chat=1` (a plan) or `/myhub?chat=<roomId>` (any other room; the top bar opens it).
- `GET /api/chat` → `{ unread, rooms: [{ roomId, title, kind: 'plan' | 'pair' | 'group' | 'event', planId?, unread, muted, lastText ("name: text", "คุณ: …" for one's own), lastAt }] }`: the member's rooms with talk in the last 60 days, newest first (20 at most). Rooms they can no longer read are left out, and so is the room of a ตี้/อีเวนต์ that has ended once nobody has written for 7 days (BE-361; it still opens from its page). A plan room made from a post with no place is titled after the other people going, as the reader sees them ("ไปกับ ต้น, มิว และอีก 2 คน", BE-368; "แผนไปกัน" while nobody else is in it); the room's own `title` and its phone notification use the same name. `unread` sums rooms that are not muted. 401 for guests.
- `DELETE /api/chat/{roomId}?upTo=<lastAt of the room in GET /api/chat>` (BE-520, migration 0078) deletes the chat from the member's own list: messages up to that time are gone for them only, the others keep theirs, and the room returns with the next message. A message newer than `upTo` stays (and so does the room). 400 without a valid time, 404 when the member is not on the room's list, 60 an hour.
- `GET /api/chat/{roomId}` without `after` also returns `muted`. `PATCH /api/chat/{roomId}` `{ muted: boolean }` → `{ muted }` turns the room's phone notifications off or on (its count still shows); 409 before the room's first message; 30 an hour.
- **Friend chat (BE-513, owner 2026-12-01, docs/FRIEND_CHAT_PLAN.md; migration 0074).**
  - **Who may talk:** a two-person room `pair~a~b` (`pairRoomId`, ids sorted) opens for two members who follow each other **or** picked each other with "อยากเจออีก", both active, neither blocking the other (`canTalk` in `lib/social/chat.ts`); before, only "อยากเจออีก" opened it. Anyone else: 403 "แชตได้กับเพื่อนที่ติดตามกันทั้งสองฝ่าย หรือกดอยากเจออีกให้กัน". Two people always share one room.
  - `GET /api/chat/with/{memberId}` → `{ roomId }` when the two may talk (a friend's "ส่งข้อความ" and "แชตใหม่"), else 403 · 401 for guests.
  - `GET /api/chat/{roomId}`: `room` is now `{ title, members, kind: 'plan' | 'pair' | 'group' | 'event', otherId?, avatar? (pair), image? (group's picture), planId?, ended? }`. Messages may carry `replyTo: { id, authorName ('คุณ' for one's own), text (≤120) }` (a deleted or blocked author's line reads "ข้อความนี้ถูกลบไปแล้ว" with an empty name) and `card`: `{ type: 'plan' | 'spot' | 'fair' | 'community', planId?, id?, title, image?, href?, sub, state?: 'host' | 'going' | 'invited' | 'closed' | 'other', goingCount? }`, read fresh for the reader (`lib/social/chatCards.ts`); a card whose page is gone is left out and its text line stays.
  - `POST /api/chat/{roomId}` takes `replyTo` (an earlier message in the same room; another room's → 400).
  - `GET /api/chat` rooms add `otherId?`, `avatar?` (pair), `image?` (group) and `members`; `kind` and `planId` come from the room itself.
  - Notices and pushes about a room now open `/chat/{roomId}` (`chatHref`); old `?chat=<roomId>` links are sent there by the top bar.
  - **One room per plan (BE-518, owner 2026-12-02; replaced "plans of two talk in their pair room"):** `planChatRoom(plan)` is always `plan~<planId>`, from the host alone on, so the room never moves when someone joins. Everyone going reads it, follow or not; a room from a plan, a ตี้ or an อีเวนต์ group never needs a follow. Following stays each person's own choice, and only the two-person room needs it. A friend asked in the app gets the plan as a card in their pair room (when the two may talk) and answers there.
  - **Stickers (BE-518):** `POST /api/chat/{roomId}` `{ sticker: '<pack>/<file>', replyTo? }` sends one of the four Chillwaa packs (`lib/chat/stickers.ts`, files in `public/stickers/chillwaa-1..4/`); any other id → 400 "ไม่พบสติกเกอร์นี้". It is stored as a card `{ type: 'sticker', id }` with the text "ส่งสติกเกอร์ <word>" (the chat list and pushes show it) and read back as `card: { type: 'sticker', id, title: <word>, image: '/stickers/<id>.webp', sub: '' }`. Same rate limit as messages.
  - **Deleting an account (BE-518):** the member's two-person rooms go whole (messages, photos and the room's people), and any room left with no messages and no ตี้/อีเวนต์ goes too.
  - Pages: `/chat` (list) and `/chat/{roomId}` (room), private (`noindex`), not in the sitemap.
- **Photos in chat (BE-514, owner 2026-12-01; migration 0075).** Upload each photo with `POST /api/upload` `folder: 'chat'` (the room compresses it first, `photoUploadForm`), then `POST /api/chat/{roomId}` `{ text?, images: [url] }`: 1–4 urls from the `chat` folder (another link → 400 "รูปนี้ส่งในแชตไม่ได้…", more than 4 → 400; a photo some message already shows → 400 "รูปนี้ส่งไปแล้ว…", BE-517, so each file belongs to one message). Any account that may write in the room may send photos (BE-515, owner 2026-12-01: the first-week hold was dropped; unconfirmed accounts still cannot write at all). 20 messages with photos an hour (429). A message of photos only is stored with the text "ส่งรูป" (the chat list and pushes show it) and read back with `images` and `text: ''`. Withdrawing the message, staff removing it, the room's oldest messages being trimmed (BE-517), or the author deleting the account deletes the files (`lib/media/cleanup.ts` member folders now include `chat`). Staff see the photos in a reported room (`/api/admin/reports?room=` messages carry `images`).
- `GET /api/events/{fairId}/groups` → `{ groups: [{ id, title, meetupPoint, date?, dateLabel? (BE-386: "YYYY-MM-DD" and "ส. 22 พ.ย."; none on older groups), time, note, maxMembers, currentMembers, creator: { id, displayName, avatarUrl }, isJoined, isMine }] }` (public). Soonest day first; a group whose day has passed shows only to its people.
- `POST /api/events/{fairId}/groups` `{ action: 'create', title, meetupPoint, date?, time, note?, maxMembers? (2-15) }` (`date`, BE-386: one of the fair's days from today on, `lib/fairGroupDays.ts`; a one-day fair takes its day; otherwise missing or outside → 400 "เลือกวันที่ไปงานด้วยนะ") · `{ action: 'join' | 'leave', groupId }` → `{ groups }`. Joining needs a verified account; creating also needs `organizerNeeds` to be `null` (403), the same check as a ตี้. At most 2 groups per member per fair; a full group answers 409; leaving one's own group closes it. Creating or joining also adds the fair to the member's plan.
- `GET /api/auth/member/activity` adds `fairGroups: [{ id, fairId, fairTitle, title, time, meetupPoint, isMine }]`.
- **Check-in link (2026-10-11):** a ticket's QR encodes `/checkin?event={id}&code={ticketCode}`. The page calls `POST /api/events/{id}/participants { action: 'check_in', code }` with the visitor's session, so only the event's host can complete it.
  - _2026-10-26 (BE-153):_ `check_in` returns `409 "เช็กอินได้ตั้งแต่วันที่ตี้เริ่ม"` before the event's start date (opens 12 hours before that date's midnight, to cover the server time zone). Dates without a day number (a series) are not limited; `undo` is never limited.

---

## Member submissions and dates (added 2026-10-11, BE-028)

### Dates are in the Buddhist Era
Every event `date` / `endDate` and quest `startDate` / `endDate` returned by the API is Thai text with a B.E. year (`"14 ต.ค. 2569"`, `"21 ต.ค. 2569 - 24 ต.ค. 2569"`). Stored C.E. values are converted when read. `lib/dateUtils.ts` parsers read both eras. Use `formatThaiDateBE('2026-10-14')` to format a date input's value and `toBuddhistEra(text)` for existing text.

### `POST /api/events` — who may create
Signed-in, verified members only (email verified and pledge accepted); otherwise `401` / `403`. `eventType: 'public_venue'` (a fair) is accepted only from an approved organizer or venue (`403` otherwise). `contactChannel` from members is dropped. Community events of an approved host are `approved` at once; everything else is `pending`.

### `POST /api/spots` — a member suggests a place
Body (since BE-532, 2026-12-04): `{ title, category, district, latitude, longitude, province?, photos: string[], details }` with `details: { story, highlights: string[], goodFor: string[], knowBefore, allDay, hours: { days: ('MO'…'SU')[], open, close }[], priceMode: 'free'|'entry'|'spend', priceAmount, bestTime: string[], facilities: string[], transitInfo }`. The standard is `lib/spotForm.ts`, used by the form and the server; a place that does not meet it is refused with the reason (`400`). Required: 1 to 5 photos uploaded by the member (`POST /api/upload`, folder `spot`; no stock or outside pictures), a story of at least 80 letters, 2 highlights, one `goodFor`, the opening days and times, the cost, the district and a pin on land in Thailand. The server writes `description`, `openHours`, `price` and `province` (from the pin).
`category` is one of the stored spot categories (`lib/spotCategories.ts`). Saved as `publicationStatus: 'draft'` with `suggestedByMemberId`; it appears in the staff review queue (pillar `spots`) and not on the site. `googleMapsUrl` is built from the pin.
Errors: `401` not signed in, `403` not verified, `400` validation (_BE-539:_ a pin refused on the server answers `field: 'locationName'`), `409` same name in the same province or a like name within about 100 metres, `429` five suggestions already waiting, 10 sent today (counted only when the checks passed) or 60 tries in an hour.
Response `201`: `{ success, spot, message }`.

### `GET /api/spots?mine=1` — places the signed-in member suggested (any state)

### `POST /api/quests` — a member proposes a challenge
Body: `{ title, category (a communityCategories id), objective, steps: string[], total: 1-100, badgeLabel, startDate, endDate (YYYY-MM-DD), image, withPlace?, audience? }`. The standard is `lib/questForm.ts` (BE-532): a public one needs an objective of at least 50 letters and 2 steps, the others 15 letters and 1 step; at most 3 times a day on average; `image` is one of our challenge covers or the member's upload.
Saved as `status: 'draft'`, `isOfficial: false`, `rewardPoints: 0`, with `createdByMemberId` and, since BE-532, `rule: { targetTypes: [], count: total, posts: { tagged: true, withPlace? } }`: posts made from the challenge's own page count, so staff have nothing to set up. Staff may add XP before they publish it. Same error codes as above (`409` the same name already sent, `429` at five waiting).

_2026-11-26 (BE-482):_ optional `audience: 'me' | 'friends'` (absent = public, as above). Those start at once with no staff review: `status: 'active'`, `visibility: 'private'` (left out of lists, search, the sitemap and others' Circles; the page is `noindex`), `audience` kept, `rewardPoints: 0`, `rule: { targetTypes: [], count: total, posts: { tagged: true } }` (posts made from the challenge's page), a random id `my-…` (shared by link only) and the maker joined. Needs only `guardCreator` (confirmed email), not the organizer phone check. 429 at ten private ones not ended. `POST /api/quests/join` answers 403 to anyone but the maker on `audience: 'me'`. The answer's `message` is "สร้างชาเลนจ์แล้ว" ("ส่งให้ทีมงานตรวจแล้ว" for public). Ideas that fill the form: `data/challengeIdeas.ts`.

### `GET /api/quests?mine=1` — challenges the signed-in member proposed (any state)

---

## Safety reports and the review queue for challenges (added 2026-10-11, BE-029)

### `POST /api/reports` — a member reports an event, a fair or a place
Body: `{ targetType: 'community' | 'fair' | 'spot', targetId, reason, details? }`.
`reason` is one of `investment_mlm`, `harassment`, `unsafe_location`, `fake_or_spam`, `wrong_info`, `place_closed`, `other` (`other` needs `details` of 5+ characters). The title and the host are read from the server's own data.
`place_closed` (BE-477, "ที่นี่ปิดแล้ว?" on a place page): `spot` only (`400` otherwise). When `PLACE_CLOSED_HIDE_AT` (2) different members at least 7 days old have an open `place_closed` report on the place, it goes back to draft with `closedReportedAt`, and the stored report's `details` says so for staff.
Errors: `401` not signed in, `400` validation or reporting one's own event, `404` unknown target, `409` already reported and still open, `429` ten reports in a day. Response `201`: `{ success: true, placeHidden: boolean }` (`placeHidden` is true only when this report hid the place).
Use `components/ReportSafetyModal.tsx` (props `targetType`, `targetId`, `targetTitle`, optional `subject`).

### `GET /api/admin/reports?status=open|closed|all` and `POST { action: 'close', id, note? }` — staff
Listing needs `content.view`; closing needs `community.review`.

### `/api/admin/review` — challenges
The queue has a fourth pillar `quests` (`kind: 'quest'`): draft challenges a member proposed. `counts.quests` is returned. Approving sets `status: 'active'` (refused when the end date has passed); rejecting sets `reviewRejectedAt` and `rejectionReason` and keeps the draft hidden.

## Place pin: link reader and place search (added 2026-10-11, BE-030)

Both need a signed-in member or a staff session, and are rate limited per account. Used by `components/LocationPinPicker.tsx` and the admin spot editor.

### `POST /api/places/resolve`
Body: `{ url }` (a Google Maps link, `https://` only). Answer: `{ success, coordinates: { latitude, longitude } | null }`.
Reads the coordinates in the link's address. A short link (`maps.app.goo.gl`) is followed on Google hosts only. `null` means the link carries no pin inside Thailand, which is common for links shared from the phone app; ask for a pin on the map instead. No Google API is called.

### `GET /api/places/area?lat=&lng=` (BE-530)
Members only. `{ success, area: { province, district } | null }`: the Thai province (as the site writes it) and district of a pin, `null` for the sea or another country. From OpenStreetMap (`lib/placeArea.ts`).

### `GET /api/places/search?q=[&lat=&lng=][&used=1]`
Answer: `{ success, places: [{ name, detail, latitude, longitude, province?, district? }], used?: [{ name, posts }] }`. Thailand only.
- `places` (at most 8): OpenStreetMap through Photon, which finds a name from its first letters, so it may be called while typing after a pause (the moment picker waits 450 ms). The same name within about 1 km is listed once. Nominatim answers when Photon is down. The server keeps each answer for 10 minutes.
- `lat`/`lng` (optional) put places near that point first. They are rounded to about 1 km and not kept.
- `used=1` (members only) adds `used` (at most 5): names members already put on published moments that contain the words, most used first. A place missing from the map is found once someone has posted it.
- Rate limit: 120 per 10 minutes per account. `502` only when the map search fails and there are no `used` names.

### `/api/admin/review` — places need a pin
`POST { action: 'approve' }` answers `400` when a place in the request has no coordinates inside Thailand. Nothing in the request is approved; staff set the pin in the spot editor first.

### `POST /api/events` — participant count (BE-031)
For a signed-in member the server ignores `participantsCount` in the body: the event starts at 0 and the creator is added as a participant who is not counted and takes no seat, so the answer's `event.participantsCount` stays 0 (owner 2026-11-08).

## Reports for reviews and chat messages; blocking in event lists (added 2026-10-11, BE-032)

### `POST /api/reports` — two more targets
`targetType` may also be `review` (`targetId` = review id, as returned in a profile's `hostReviews.latest[].id`), `chat_message` (`targetId` = message id from `GET /api/chat/{roomId}`, group or pair room) or `question` (`targetId` = `"{eventId}/{questionId}"`, a question on a ตี้ page; staff "remove" hides it, 2026-11-07). The server reads the words and their author from its own data; `targetTitle` in the body is ignored for these two. A chat message can be reported only by someone who can read that room (`403` otherwise). Reporting one's own review or message answers `400`.
- **Memories (BE-519, migration 0077):** `trip` (`targetId` = trip id) and `trip_comment` (`targetId` = `"{tripId}/{commentId}"`). Only a published memory the reporter can see (`404` otherwise), not one's own (`400`). Reason `bad_image` (รูปหรือคลิปไม่เหมาะสม) is offered for `trip` and `chat_message`.

### `/api/admin/reports`
- Each report may carry `excerpt` (the reported words when the report was sent). `hostMemberId` / `hostName` is the author for these two target types.
- `POST { action: 'remove_content', id, note? }` (permission `community.review`): deletes the reported review or chat message and closes every open report about it. `404` when the report is closed or is about an event, a fair or a place.
- `GET ?room=<reportId>` (permission `community.review`) → `{ reportedMessageId, messages: [{ id, authorId, authorName, text, createdAt }] }`: the whole chat room of a reported message. Works only for a report about a chat message (`404` otherwise) and writes `report.read_chat` to the audit log. Chat reports carry `roomId`.
- For a `trip` report, `remove_content` hides the memory (status `hidden`: only its author sees it and cannot publish it). `GET ?trip=<reportId>` → `{ trip: { id, title, intro, status, items: [{ id, kind, mediaUrl, picture, caption }] } }` (audit `report.read_trip`; `404` when the report is about something else or the memory is gone). `POST { action: 'unhide_trip', id: reportId }` gives a hidden memory back to its author as a draft.
- `POST { action: 'remove_chat_message', id: reportId, messageId }` (permission `community.review`): deletes another message of that room. The report stays open.

### `GET /api/events` — blocked members
When the signed-in viewer has blocked someone, events that person created are left out of every list and search answer, Every answer is `Cache-Control: private, no-store` (see above). `total` and `pagination` are not recounted after the filter, so a page can be a few items short.

### Moments feed — blocked members
`comments` and `commentsCount` of each moment leave out comments from people the viewer blocked.


## Visits: who has been, challenge progress and points (added 2026-10-13, BE-039)

A **visit** is one member having been to one place or event, with evidence. It is the link between the parts of the product: "who has been" on a place or event, challenge progress and points are all worked out from visits on each read. Nothing is stored as a balance. Code: `lib/social/visits.ts`, `lib/social/questProgress.ts`.

| Evidence | Where it comes from | Applies to | Points |
| :--- | :--- | :--- | :--- |
| `checkin` | The host checked the member in (`POST /api/events/[id]/participants`) | community events | 50 |
| `moment` | The member posted a moment with `targetType` and `targetId` set (`POST /api/moments`) | places, community events, fairs | 30 |
| | _2026-10-23 (BE-106)_: a moment at a place or fair records `evidence: { status: auto|pending|approved, at, distanceM?, reason? }`. `POST /api/moments` takes `capture: { lat, lng, accuracy, at }` (`at` in epoch milliseconds) from the browser at posting time; within 300 m of the place (fix ≤ 10 min old, accuracy ≤ 200 m) it is `auto`, otherwise `pending` until staff `accept_evidence`. A pending moment still shows the member has been (`GET /api/visits?mine=1` visits carry `pending: true`) but does **not** count toward challenges. Moments without `evidence` (older posts) count as before. | | |
| `marked` | The member pressed "I have been here" (`POST /api/visits`) | places, fairs | 10 |

One visit per member per target; the strongest evidence wins. Target types are `spot`, `community` and `fair` (an event is `fair` when its `eventType` is `public_venue`).

### `GET /api/visits?targets=spot:ID,community:ID,fair:ID` — public
Up to 40 targets in one call, so a row of cards needs one request. Shared-cached for 30 seconds.
```
{ success, pointsPerVisit: { checkin, moment, marked },
  targets: { "spot:ID": {
    beenCount,                         // distinct people with any evidence
    people: [{ name, avatar? }],       // up to 3, from public moments only
    photos: [{ url, momentId }],       // up to 3, newest first (a preview)
    momentsCount,                      // all published moments tied to the target; the full list is the feed below
    rating?: { average, count },       // from the ratings given with a mark
    quests: [{ questId, title, badgeLabel, image?, rewardPoints, rewardTitle?, count, minEvidence }]  // running challenges a visit here counts toward; for a ตี้ or fair, only those whose period overlaps the event's date
  } } }
```
A mark or a check-in adds to `beenCount` but never publishes the member's name; names and photos come only from moments the member posted publicly. Do not show `beenCount` on fair cards or fair pages (the fair pillar shows no head count); photos and faces are fine.

The full list of a target's moments is the paged moments feed: `GET /api/moments?targetType=spot&targetId=ID` (page link: `/moments?targetType=spot&targetId=ID&location=NAME`, where `location` is only the text of the filter chip). The server reads the 60 newest moments of a target for faces and photos; when a target has more, each older moment adds one to `beenCount`.

### `GET /api/visits?mine=1` — the signed-in member
`{ success, visits: [{ targetType, targetId, evidence, at }], marks: [{ targetType, targetId, rating?, createdAt }], quests: [{ questId, title, current, total, completed, rewardPoints }], points: { total, fromVisits, fromQuests } }`. Signed out: `requiresLogin: true` with empty lists. `quests` lists every non-draft challenge that has a rule, joined or not.

With `&month=1` the answer adds `month: { month: "2026-10", chill: MonthItem[], connect: MonthItem[] }` (Bangkok month). `MonthItem` = `{ targetType, targetId, title, image?, place?, at, hasMoment, people?: [{ name, avatar? }], peopleCount? }`. **Chill** = places and fairs with a visit this month (marked, a moment or a check-in). **Connect** = meetups the member joined that took place this month, checked in or not; `people` are up to three others who joined. Used by the home greeting (counts) and My Hub "เดือนนี้ของฉัน" (lists).

### `POST /api/visits` — the signed-in member
- `{ action: 'mark', targetType: 'spot' | 'fair', targetId, rating? }`: "I have been here". `rating` is a whole number 1 to 5 and is optional; sending the action again updates the rating. A fair can be marked from its start date. `community` is refused: the host's check-in is its evidence.
- `{ action: 'mark_many', targetIds: [spotId] }` → `{ marked }` (BE-340, onboarding's "เคยไปที่ไหนมาแล้วบ้าง?"): marks up to 40 published places at once, without ratings; 5 calls an hour. Marked visits fill the passport and earn no XP.
- `{ action: 'unmark', targetType, targetId }`.
- Answer: `{ success, mark | null, proof, points, quests }` (`proof` has the fields of one target above, without `quests`). Errors: 401 signed out, 403 inactive account, 404 unknown target, 429 more than 30 marks an hour.

### Challenges done by plan (`plan` on a quest, added 2026-11-07, BE-281)
A challenge counts visits (`rule`) **or** follows a plan the member stamps (`plan`), never both. `GET /api/quests` and the detail return it:
```
plan?: { weeks: number,                                   // 1..104, from the day the member joins
         days?: { weekday: 1..7, task: string }[],        // fixed days (1 = Monday); days not listed are rest
         perWeek?: 1..7, task?: string,                   // or any days, this many times a week
         allowMisses?: number }                           // default floor(total / 7)
```
Needed stamps = total − allowMisses (`lib/social/questPlan.ts`). The detail's `tracked` is true and `mine.current/total` count stamps; a finish works like any other (XP, badge, notification).
- `GET /api/quests/[id]/stamps` → `{ state: { start, stamps: [{ day, momentId? }], status } | null }` (null when not joined). `status`: `start, end, total, needed, done, finished, week, ended, today, todayTask, todayStamped, todayProblem, yesterdayOpen, missed`. Days are Thai dates `YYYY-MM-DD`.
- `POST /api/quests/[id]/stamps` `{ day?: 'today' | 'yesterday' }` → `{ state, finished }`; 409 with a Thai `message` when not joined or the day cannot be stamped (rest day, week full, before the start, after the end, already stamped).
- `DELETE /api/quests/[id]/stamps` `{ day }` → takes back a stamp; refused once the challenge is finished.
- `PATCH /api/quests/[id]/stamps` `{ day, momentId }` → links the member's own moment to that day's stamp.
- `GET /api/quests/plans` → `{ plans: [{ questId, title, image, status }] }`: the member's unfinished plans, for My Hub.
- Admin `POST /api/admin/quests` create/update accept `plan`; setting a plan clears the rule and the other way round.

### Challenge rules (`rule` on a quest)
`GET /api/quests` now returns `rule` when a challenge counts visits:
```
rule?: { targetTypes: ('spot' | 'community' | 'fair')[], count,
         categories?, provinces?, keywords?, targetIds?, minEvidence?: 'marked' | 'moment' | 'checkin' }
**2026-10-23 (BE-106):** `minEvidence: 'marked'` is treated as `'moment'`: pressing "มาที่นี่แล้ว" never counts toward a challenge (owner rule). Rules with no `minEvidence` also need at least a passed photo moment or a host check-in.
```
Every filter given must match. `categories` is a place's `category` (`cafe`, `park`, ...) or an event's (`heal`, `move`, `chill`, `learn`); `keywords` match the title. Only visits made between the challenge's `startDate` and `endDate` count. Staff set it with `/api/admin/quests` (`action: 'update'`, `updatedFields.rule`; `null` removes it); an invalid rule is refused. Three seed challenges have rules: Cafe Hunter 5 (five cafes, a photo each), Digital Detox and HYROX (one community event, host check-in).

**2026-10-25 (BE-135, BE-136): more rule fields**, all optional; `parseQuestRule` checks them, and the admin challenge form sets them:
- `newMemberDays` (1–90): only visits within this many days of the member's sign-up count (welcome challenge).
- `asHost` (1–15, `community` only): counts ตี้ the member **hosted** where at least this many guests were checked in, instead of ones they went to. Such a challenge has no list of places (`targets` empty) and is not in `GET /api/visits?targets=` answers.
- `withFriends` (1–15, `community` only) and `friendsVia: 'invite' | 'any'`: a ตี้ counts only when at least this many friends were checked in there too. Friends = the member who invited them and those they invited (`invite`), plus members who follow each other (`any`, the default).
- `perWeekend: true`: counts weekends instead of places; only visits on a Saturday or Sunday (Bangkok) count, and each weekend counts once; `count` is the number of weekends.
- `actions: { kind: 'like' | 'follow' | 'save' | 'join', targetType?: 'community' | 'fair' | 'spot' }` (BE-377, 2026-11-14, the first steps on the onboarding summary): counts what the member has **now** instead of visits: moments of others liked, members followed, things saved (`targetType` picks ตี้, อีเวนต์ or places), or ตี้ signed up for (not hosted). Taking it back before the challenge is finished takes the step back; a finish is kept. With `newMemberDays` only members within that many days of sign-up make progress. `targetTypes` is empty; no list of places (`checklistOf` returns null); `GET /api/quests/[id]` `mine` carries the progress. `newMemberDays` now also works with `posts`. `GET /api/moments` is unchanged; the moment store's `query` gained `likedBy` for this.
- `posts: { withPlace?: true }` (BE-340, 2026-11-11, the starter challenges): counts the member's own **published moments** posted since they joined the challenge, instead of visits; `withPlace` needs a place or a location on the post. `targetTypes` is empty and `count` is 1–20. No location proof, so such a challenge is easy and finishes once (`db/seed-starter-quests.mjs` makes the two starters through the admin API). New members are joined to them at the end of onboarding. `posts.tagged: true` (BE-438, 2026-11-20): only posts made from the challenge count, i.e. the posting form opened from its page or Circle (`questId` on `POST /api/moments`); such a post keeps the challenge on its line (`achievement.questId`), which is what later counts read. Used by the ATMBKK running challenges, where a food post with a place had finished "ซ้อม 3 ครั้ง".

`progressPercent`, `current`, `total` and `completedCountInfo` on a quest are still the old display text; real progress for the signed-in member is in `GET /api/visits?mine=1`.

### Moments composer link
`/moments?createForEvent=ID&createForType=spot|fair|community&eventTitle=...&location=...` opens the composer tied to that target (`createForType` is new; without it the target is a community event, as before).

### Account deletion and export
Deleting an account removes the member's marks. `GET /api/auth/member/account` (export) includes them as `visits`.

## Campaigns for members (added 2026-11-04, BE-247)

### `GET /api/campaigns/mine`
`{ success, campaigns: MyCampaign[] }`, newest first; a guest gets an empty list. `MyCampaign` = `{ campaign: CampaignView, enrolledAt }` (`lib/campaigns/types.ts`); `CampaignView` is a `Campaign` plus `steps: [{ id, title, image?, total, rewardPoints }]`. Lists what the member joined while it runs. Redeeming a campaign's reward counts as joining.

### `POST /api/campaigns/mine` — `{ campaignId, action?: 'leave' }`
Signed-in, active member, same origin; 30 per hour. Joining also joins its step challenges (one that has ended is skipped) and twice changes nothing; 404 unknown, 409 not running. Leaving keeps the challenges; 409 once its prize is redeemed. Answers with the same list.

_2026-11-26 (BE-480):_ prize draws are gone (owner 2026-11-23: guaranteed rewards only, Gambling Act). Removed: `claim`, `MyCampaign.resultsOut`/`win`, `/api/admin/campaigns/draws`, the page `/campaigns/results` (404) and `RewardShopItem.drawEntry`. Saving a campaign or reward whose words say ลุ้น, จับรางวัล, ชิงรางวัล or ผู้โชคดี answers 400. `app.campaign_winners` rows stay for data export and account deletion only (`lib/campaigns/winners.ts`).

Any page opens the popup with `?campaign=ID`. Home and `/challenges` read `homeCampaigns()` on the server: live, `showOnHome`, latest start first, at most 10.

## Points and rewards (added 2026-10-13, BE-040)

A member's points are no longer kept in the browser. The balance is what the member earned from visits and finished challenges (see "Visits") minus what they spent on rewards. Only the spending is stored (`data/redemptions.json`, gitignored). Code: `lib/social/rewardsLedger.ts`. Client hook: `useMyRewards(isLoggedIn)` in `lib/useMyRewards.ts`.

### `GET /api/rewards/catalog` — the catalog (added 2026-11-16, BE-391)
`{ success, rewards: RewardShopItem[] }`, the same for everyone, CDN-cached 60 s. Staff edit it in the admin console (`lib/rewards/catalog.ts`, `app.rewards`); `data/rewardsData.ts` is only the no-database catalog: on Postgres an empty table means no rewards (since BE-462, 2026-11-24). Hidden rewards are in the list with `hidden: true` so a member's redeemed one still reads; shop lists leave them out. Client hook: `useRewardCatalog(initial?)`. `CampaignView.prize` carries a campaign's reward, so campaign UI needs no catalog.

### `GET /api/rewards` — the signed-in member
`{ success, points: { earned, fromVisits, fromQuests, spent, balance }, quests: [{ questId, title, current, total, completed, joined, rewardPoints }], joinedQuestIds, redeemedRewardIds, redemptions: [{ rewardId, cost, createdAt }] }`. Signed out: `requiresLogin: true`, zeros and empty lists. A new member starts at 0.

### `POST /api/rewards` — `{ rewardId }`
Refused before the balance check when the reward belongs to a campaign: 409 no campaign with it is running; 403 without a confirmed identity (email or social sign-in); 409 while its running campaign still has unfinished steps; 404 a `campaignOnly` reward with no campaign. Rewards outside a campaign are unchanged.

Redeems a reward of the catalog (`lib/rewards/catalog.ts`). Each reward once per member (draws with several entries and their own codes were removed 2026-11-26, BE-480); the code to show is the catalog `voucherCode`. A hidden reward answers 404. `/rewards?reward=ID` opens a reward. The answer has the same fields as the GET. Errors: 400 not enough points (the message says how many more), 404 unknown reward, 409 already redeemed, 401 signed out, 429 more than 20 an hour.

### Joining a challenge — `POST /api/quests/join` (added 2026-10-13, BE-043)
XP from visits: a host check-in 50, a moment that passed 30; "มาที่นี่แล้ว" and a moment still waiting for staff earn 0 (BE-249).
Leaving a finished challenge keeps its XP, and `joined` stays true for it in `quests` (BE-247).
Body `{ questId, action: 'join' | 'leave', reason? }`; signed-in, active member, same origin. `reason` (leave only, up to 200 characters, optional) is why the member stops; it is written to the audit log as `quest.leave` without the member's name (BE-064). The answer has the same fields as `GET /api/rewards`. Joins are stored in `data/quest_joins.json` (gitignored); code in `lib/social/questJoins.ts`. Errors: 404 unknown or draft challenge, 409 the challenge has ended, 401 signed out, 429 more than 60 an hour. Joining twice changes nothing.
- **What joining does:** the challenge appears in My Hub, the member counts among its participants, and its reward points are theirs when they finish. Progress is counted from visits whether or not the member joined, so visits made before joining still count; the reward points are added only while the member is joined (`quests[].joined`).
- **`participantsCount` in `GET /api/quests`** is the number the quest was written with (sample data for seed quests, 0 for new ones) plus the members who joined.
- **Client:** `useMyRewards` gives `joinedQuestIds`, `joinQuest(questId)` and `leaveQuest(questId)`. `syncMyChallenges(joinedQuestIds, catalog)` rebuilds the browser list `cch_my_challenges` from the account; that list now only keeps progress noted by hand on challenges without a rule. A new member starts with no joined challenge (the browser used to start with four).
- **Account deletion** removes the member's joins; the account export lists them as `joinedChallenges`.

### `GET /api/quests/[id]` — one challenge for its detail window (added 2026-10-13, BE-044)
Public; `404` for an unknown or draft challenge. Answer:
```
{ success, quest,                 // with participantsCount as in the list
  tracked,                        // false: the server cannot count it (no rule); the member only notes progress for themselves
  minEvidence,                    // 'marked' | 'moment' | 'checkin' | null
  targets: [{ targetType, id, title, image?, detail?, href, visited }],   // up to 6: published places, and events not ended that match the rule and fall inside the challenge period (2026-10-16)
  targetsTotal, browseHref,       // how many match in all, and the list page to see the rest
  mine: null | { joined, current, total, completed, voucherCode,        // the signed-in member
                 finishedAt, memories },                                // finished challenges only (BE-058)
  next: null | { id, title, image, rewardPoints, rewardTitle },          // finished challenges only (BE-058)
  related: (ChallengeQuest & { period })[] }  // up to 6 open challenges not joined, same category first (2026-10-16); since 2026-10-27 (BE-173) each is the whole challenge (participantsCount includes joins) so the page draws the /challenges tile; id, title, image, rewardPoints, period, startsInDays still there
```
- `visited` marks a place the member already has a counting visit at; those come first. A rule with `targetIds` keeps its order.
- **Near the member first (BE-058):** after the counted places, places in the province the member gave at sign-up (`preferences.province`) come before the rest.
- **A finished challenge (BE-058):** `mine.finishedAt` is when it was recorded. `mine.memories` is `[{ targetType, id, title, image?, ownPhoto, href, at }]`, the visits that counted, oldest first, at most the number the rule asks for; `image` is the member's own photo from a moment there (`ownPhoto: true`) or the place's photo. `next` is one running challenge with a rule that the member has neither joined nor finished, the same category first. All three are empty or `null` until the challenge is finished.
- **Own profile (BE-058):** `GET /api/auth/member/profile` now returns `publicView.challengeBadges`, the same list as `GET /api/members/[id]`.
- `mine.completed` is true only when the member joined **and** the server counted every visit. Progress (`current`) is shown either way.
- `mine.voucherCode`: for a `brand_partner` challenge, the member's own code (the reward's `voucherCodePrefix` plus 8 random characters), issued the first time the finished challenge is read and the same afterwards. Stored in `data/quest_vouchers.json` (gitignored); code in `lib/social/questVouchers.ts`. A platform challenge gives no code. Staff look a code up and mark it used in the admin challenge manager: `POST /api/admin/quests` with `{ action: 'check_voucher' | 'use_voucher', code }` answers `{ voucher: { code, issuedAt, usedAt, questTitle, rewardTitle, partnerName, memberName } }` (`404` unknown code). `mine.voucherUsedAt` tells the member (BE-046).
- **Evidence floor (BE-052):** `minEvidence` in this answer is what really counts. For a `brand_partner` challenge it is never below `'moment'`, whatever the stored rule says.
- **Finishing (BE-052):** the first read that sees the challenge finished records it, issues the partner code and notifies the member (notification type `'challenge'` with `href`). `GET /api/rewards` lists `finished` challenges (badge, code).
- **Reward type comes from the data only.** Every seed quest now carries `brandReward`; `getQuestBrandReward` no longer guesses a brand from words in the title. A quest without `brandReward` is a platform challenge.
- Account deletion removes the member's codes; the account export lists them as `challengeRewardCodes`.

### What the pages do
- `/rewards`, `/myhub`, `/challenges` read the balance and the redeemed rewards from `useMyRewards`. The old browser keys `cch_user_xp` and `cch_redeemed_reward_ids` are not read any more (the helpers stay in `data/rewardsData.ts`, unused).
- `withRealProgress(quests, progress)` puts the server's count on challenges that have a rule. A challenge without a rule keeps the progress the member notes by hand in the browser (`cch_my_challenges`); that progress earns no points.
- Joining a challenge is kept with the account (BE-043); see "Joining a challenge" below.

## Live activity, "ตอนนี้ในชิลล์" (added 2026-10-16, BE-076)

### `GET /api/activity`
Two URLs, because Vercel's CDN ignores cookies (2026-11-09, BE-325): one URL that answered by session served the cached visitor answer to members.

- **`?mine=1`, signed in:** `{ success, mode: 'member', items: LiveItem[] }`, the 12 newest lines, newest first, at most 2 per shown name. Never the viewer's own actions, people the viewer blocked, people who blocked the viewer, or banned members. `Cache-Control: private, no-store`.
- **Plain URL (everyone, also `?mine=1` signed out):** `{ success, mode: 'public', counts: { since, meetupJoins, questJoins, moments } }`, the last 7 days, no names. Cached 60 seconds.

`LiveItem` (`lib/social/liveActivity.ts`): `{ id, kind, at, timeAgo, person: { name, avatar? }, target: { type, id?, title } }`.
- `kind`: `meetup_join` | `meetup_host` | `quest_join` | `quest_finish` | `moment`
- `target.type`: `community` | `challenge` | `spot` | `fair` | `general` (a moment tied to nothing; `id` is then the moment id). Links: `/community/ID`, `/challenges/ID`, `/spots/ID`, `/events/ID`, `/moments?momentId=ID` (`liveHref` in `components/home/LiveActivity.tsx`).

Only actions already public elsewhere are named: meetup attendees, "ใครทำอยู่บ้าง" on challenges, posted moments. Meetup lines cover open, approved community events only. Check-ins and "I have been here" marks are never named, the same rule as `SocialProof` in `/api/visits`.

## Evidence review and story moderation (added 2026-10-13, BE-060)

A moment tied to a place or event is a visit, and a visit counts toward challenges (see "Visits"). Staff can now decide that a photo is not evidence of a visit.

- `GET /api/admin/moments?filter=evidence` lists members' published moments whose place or event counts toward at least one running challenge. Every admin moment carries `countsToward: [{ questId, title, needsPhoto }]` (`needsPhoto` is true for a challenge with a partner reward, where a photo moment is the minimum evidence) and `evidenceRejected?: { at, note }`.
- `POST /api/admin/moments` `{ action: 'reject_evidence', id, note }`: the moment stays published, but it is no longer a visit, so the member's challenge progress and visit XP drop. The author gets a notification of type `evidence` (opens the moment; `preview` is the reason). `{ action: 'accept_evidence', id }` undoes it. A reward code already issued for a finished challenge is not withdrawn.
- **Feed item:** `evidenceRejected?: { note }` is present only on the author's own moment.
- **Notifications:** `type` can now be `evidence` (`actorName` is "Chill & Connect Hub", `momentId` set, no `href`).
- **Composer:** the share form no longer offers a challenge as what a moment is about. `POST /api/moments` still accepts `targetType: 'challenge'`, but such a moment was never a visit and counts toward nothing.
- **Places by id:** `GET /api/spots?ids=a,b,c` (at most 30) → `{ success, spots }`: those published places in the order asked; unknown and draft ids are left out. The share form uses it for the member's saved places.
- **Places for the member home** (added 2026-10-26, BE-154): `GET /api/spots?home=1` → `{ success, spots }`, not cached by the browser: the 30 best-ranked places, the best two of each vibe that are open for meet-ups and two that are not, and, signed in, the member's saved and visited places (≤ 200). ~50 places in one request instead of the whole catalog. The member home and My Hub use it (`useHomeSpots`, `useSpotCatalog('home')` in `lib/usePublishedSpots.ts`).

## Trips (added 2026-11-26, BE-484)

Trip stories: a member's trip told as chapters by day and city ([TRIPS_PLAN.md](TRIPS_PLAN.md)). Postgres only (migrations 0069–0071); without a database every call answers 503 or an empty list. Shapes: `TripView`, `TripItemView` in `lib/trips/story.ts`, `TripSummary` in `lib/trips/service.ts`.

- `GET /api/trips` → `{ trips: TripSummary[] }` newest published trips the viewer may see (60 days, 10). `?friends=1` (BE-498) the main feed's memory posts: the newest memory of each person the viewer follows from the last 7 days, two at most, each with `timeAgo`, and since BE-508 `likeCount`, `liked` and `commentCount` for the post's buttons (empty signed out). `?feed=1` (BE-496) the Home ความทรงจำ tab: up to 24 from the last year, people the viewer follows first, then everyone. `?author=<memberId>` that member's trips (all of one's own, drafts too; others' published ones the viewer may see). `?mine=1` one's own (401 signed out). `?active=YYYY-MM-DD` (the phone's date) → `{ trip: { id, title } | null }` the signed-in member's trip going on that day.
- `POST /api/trips` `{ title (2–80), startsOn, endsOn (YYYY-MM-DD, at most 61 days), intro? (≤300), visibility?: 'public' | 'followers' | 'private' (default public), taggedIds? }` → `{ id }` (201). Same posting rules as a moment (`guardPosting`); 10 an hour; 100 trips a member.
- `GET /api/trips/[id]` → `{ trip: TripView }` or 404. The author sees drafts and hidden items (`hidden: true`); others see published trips their visibility allows (followers = viewer follows the author), never a banned author's or between blocked members.
- `PATCH /api/trips/[id]` `{ title?, intro?, startsOn?, endsOn?, visibility?, coverItemId? (null = first photo), legs?: [{ id?, city, from, to, fromTime?, note? }], followersUntilBack? (boolean), musicId? (a song id from lib/media/musicLibrary.ts, null = none), pace?: 'fast' | 'normal' | 'slow' (player speed, BE-494, migration 0072; anything else = normal), theme?: 'classic' | 'film' | 'magazine' (visual storytelling theme, migration 0079; anything else = classic), hideTimes? (boolean, BE-496, migration 0073), taggedIds?, status?: 'published' | 'draft' }` → `{ trip }`. `legs` are the sub-trips by city (owner 2026-11-26): at most 20, inside the trip's days, not overlapping, except that one may start on the day the one before ends when it gives `fromTime` ("HH:MM", the time it starts that day; BE-542, kept only on such a shared day). Photos on that day before `fromTime` belong to the earlier one; a reader of a trip with hidden times gets those photos at `fromTime` instead of 00:00, so they stay in their city (400 with a Thai message otherwise); ids are kept when sent back, new ones get one. `note` (≤80) is the author's one line about that city, shown on its opening frame (BE-487). Changing the trip's days re-checks the legs. Publishing needs one visible photo; a trip staff hid cannot be published. The author only.
- `POST /api/trips/[id]/follow` `{ startsOn, legId? }` → `{ id, existing }` "ไปตามรอยทริปนี้" (BE-485): a draft trip for the member, same length, sub-trips moved to their days, `follows_trip_id` set; `legId` follows one sub-trip only (title "ตามรอย ฮ่องกง 2 วัน"). Only a published trip the member may see, not their own; planning the same one again returns it (`existing: true`). Same posting rules and allowance as creating a trip.
- `TripView` carries `pace` (always set, `normal` before migration 0072), `theme` (`classic` before migration 0079), `likeCount`, `liked`, `commentCount` and `musicId?` (BE-487, migration 0070), `followedCount` (members who planned a trip after it, each once) and `follows?: { id, title, authorName }` (the trip it came from, while the viewer may see it).
- `DELETE /api/trips/[id]` → `{ success }` removes the trip and the files of photos picked for it (photos of posts stay with the posts).
- `POST /api/trips/[id]/items` `{ items: [{ mediaUrl, takenLocal: 'YYYY-MM-DDTHH:MM', lat?, lng?, ratio?, caption?, kind?, posterUrl? }] }` → `{ ids }` (201). At most 60 a call, 300 a trip. `mediaUrl` must be our own upload in `trips` or `moments`. Coordinates are rounded to 2 decimals on the server. The editor sends clips from the phone since BE-494: `kind: 'video'`, the clip uploaded through `/api/upload/video` (folder `moments`, kept by the orphan clean-up while a trip item uses it) and a still as `posterUrl`; `takenLocal` comes from the clip header's recording time.
- `PATCH /api/trips/[id]/items/[itemId]` `{ caption?, hidden?, takenLocal? }` (fixed in BE-494: every caption or hide save failed before); the editor moves a photo by swapping `takenLocal` with its neighbour; `DELETE` removes it (a picked photo's file too).
- `GET /api/trips/[id]/moments` → `{ moments: [{ id, cover, isClip, caption, place, local }] }`: the author's own published moments posted on the trip's days (Bangkok) and in no trip yet, at most 60. `POST` `{ ids }` → `{ added }` (201) puts the picked ones in, as items linked to their moment (city = the place's province); only those still on offer count, 300 items a trip. Author only (BE-499).
- `POST /api/trips/[id]/places` → `{ waiting }` names the cities of items that have coordinates, a few Nominatim lookups a call; call again while `waiting > 0`. The author only.
- `followersUntilBack` (BE-488, migration 0071, also on `POST /api/trips`): the author's choice for a trip for everyone; until the day after `endsOn` (Bangkok) only followers see it, and it stays out of search. `TripView.followersUntilBack` is the setting, `heldUntilBack: true` while it is holding.
- `hideTimes` (BE-496, migration 0073, owner 2026-11-29): the author hides the time of day. `TripView.hideTimes` is always set (false before the migration); for everyone but the author each item's `takenLocal` comes as the day at `T00:00` (cut on the server, items still in real time order), and the page and player show no times. The author still gets real times (the editor needs them).
- `GET /api/trips/suggest` → `{ suggestion: { from, to, places, momentCount, covers } | null }` (BE-488): the member posted at 3 or more places on one Bangkok day or one weekend in the last 7 days, none of those moments is in a trip, and no trip of theirs covers those days. `POST` `{ from, to }` → `{ id }` (201) a draft trip from those moments (409 when the offer is gone); same allowance as creating a trip. The editor opens its story at once with `/trips/[id]/edit?play=1`.
- `POST /api/trips/[id]/like` `{ liked: boolean }` → `{ liked, likeCount }` a heart on a published trip the member may see; the author gets a `trip_like` notice (one per person and trip). 120 an hour.
- `GET /api/trips/[id]/comments` → `{ comments: [{ id, author: { id, name, avatar? }, text, timeAgo, createdAt, isMine, canDelete }] }` oldest first, without people the reader or the author blocked. `POST` `{ text (≤500) }` → `{ comment }` (201), checked like a moment comment (`guardPosting('comment')`), 30 an hour; the author gets a `trip_comment` notice. `DELETE /api/trips/[id]/comments/[commentId]` by the writer or the trip's author.
- `GET /api/trips/[id]/cover[?item=<itemId>][&small=1]` → the cover picture (or a specific visible item's picture) from our own address (our media hosts only), so the browser can draw the 9:16 story card (`components/trips/storyCard.ts`) and 9:16 highlight video (`components/trips/storyVideo.ts`). `small=1` gives the 800 px small copy where the photo has one (else the full picture): the video reads it to judge blur, light and near copies before choosing photos (BE-544).
- **Notices:** `trip_like`, `trip_comment` (from a person, `href` = the trip page) and `trip_day`, `trip_ended` (from Chillwaa, `lib/trips/reminders.ts`, hourly job: a nudge to keep the day's moments during a trip, and to tell the story the day after it ends while it is a draft).
- **Page:** `/trips/[id]?leg=<legId>` shows and plays one sub-trip on its own (canonical stays the whole trip); `?play=1` opens the player; `?published=1` (from the editor) opens the share dialog once and is removed from the address.
- **Uploads:** `POST /api/upload` with `folder: 'trips'` has its own allowance, 320 an hour per member (other folders keep 20 per 10 minutes per IP).
- **Moments:** `POST /api/moments` accepts `trip?: { id, takenLocal, lat?, lng? }`; when the trip is the author's, each photo (or the clip with its cover) joins it as an item linked to the moment (`momentId` on the item; deleting the moment removes the item).
