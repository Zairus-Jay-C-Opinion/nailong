# Nailong (Nailoong Tracker) — App Spec

Written from a full read of this repo (`nailong/`) and the backend repo (`../nailong-api/`) as of commit `81a584a`.
Every claim cites a file. Where something can't be decided from the code, the spec says **Unclear**.

**Summary:** Nailong is a two-person period tracker ("Mom" and "Dad") built with Expo SDK 54 and expo-router. A cartoon mascot, Nailong, talks to the user. Cycle data syncs between the two phones through a single Supabase row. A shared photo album lives in Supabase Storage. A small Vercel backend (`nailong-api`) handles AI chat (Gemini), quick-message emails (Resend), and push relay (Expo Push).

> Version note: `AGENTS.md` says to follow the Expo **v56** docs, but `package.json:14` pins `"expo": "~54.0.0"` and `app/album.js:7` says "SDK 54". The code is SDK 54.

---

## 1. Screens

Routing is file-based (expo-router). The entry point is `package.json:4` → `expo-router/entry`. `App.js` and `index.js` are leftover Expo template files and are **never used**.

### Root layout — `app/_layout.js`
- Loads the Fredoka fonts (500/600/700) (`app/_layout.js:32-36`).
- Wraps the app in `SafeAreaProvider` → `CycleProvider` (global state) → `Gate`.
- `Gate` (`:20-29`) shows `<AnimatedSplash/>` until three things are true: fonts are loaded, AsyncStorage is hydrated, and a 1700 ms minimum has passed.
- Stack: `(tabs)`, plus `chat`, `album` and `photo` shown as **modals** (`:43-48`).
- Always mounted, with no visible UI of their own: `<UsernameGate/>` (onboarding modal), `<BackgroundMusic/>`, `<PushRegistrar/>` (`:49-51`).

### Tab layout — `app/(tabs)/_layout.js`
Five tabs: Home (`index`), Calendar, Log, Insights, Settings. It uses a custom `AnimatedTabBar` (`src/components/AnimatedTabBar.js`): an SVG bar with a notch and a pink bubble that springs to the active tab.

### Home — `app/(tabs)/index.js`
Shows:
- The app logo (`assets/nailong-logo.png`).
- A greeting card: a mascot picked by phase, a phase pill (label/colour from `src/theme/phases.js`), and the day's Nailong message for the phase, personalised with the username (`:29`, `:62-77`).
- A cycle card. If a period has been logged: a `PhaseRing` plus stats for "Cycle day X / Y", "Phase", and "Next period" ("N days" / "Today") or, when late, "Period expected — N days ago" (`:81-100`). If nothing is logged: the text "Log your first period" and a button.
- `<LatePeriodPrompt/>` (only when late, see Features).
- Two quick buttons: **I'm hungry** and **I'm sorry** (`:121-136`).
- An "Eat today" tip: the first food for the current phase (`:139-150`).
- A "Talk to Nailong" card and an "Our Album" card.

User actions:
| Action | Result |
|---|---|
| Tap "Log your first period" | `router.push('/log')` (`:107`) |
| Tap I'm hungry / I'm sorry | `sendQuickMessage(type, partnerEmail)` → email via `/api/notify`. Shows an Alert on success, or "Set partner email" if no email is set (`:33-47`) |
| Tap "Talk to Nailong" | Opens the `/chat` modal |
| Tap "Our Album" | Opens the `/album` modal |
| LatePeriodPrompt buttons | See §2 |

### Calendar — `app/(tabs)/calendar.js`
Shows:
- Header image `h-cycle.png`.
- A countdown card: "Days until period", or when late "Days past expected date", plus an "Expected" date (`predictions.nextPeriod`) (`:98-119`).
- `<LatePeriodPrompt/>`.
- A legend: Period / Fertile / Ovulation / Expected.
- A month grid. Each day is classified by `classifyCycleDay(cycleDayOf(lastPeriodStart, date, cycleLength))` (`:55-58`). Period days that weren't actually logged are drawn as a light "predicted" wash with an outline (`:182`). Today gets a phase-colour border. Ovulation days get a 🌟.
- Event rows for Ovulation, Fertile window ends, and Next period (or "Period was expected") (`:205-216`).

User actions: the ‹ › chevrons change the displayed month (`shiftMonth`, `:81-86`). Days in the grid **can't be tapped**. LatePeriodPrompt actions are also available here.

### Log — `app/(tabs)/log.js`
A segmented control switches between **Log** and **History** (`:151-167`).

Log tab:
| Section | Actions |
|---|---|
| Big "Log today as my period start" button (`:172-192`) | `logPeriodStart(today)`. Disabled while `periodActive`, meaning it was logged today or the phase is menstrual. Shows "Got it!" for 2.5 s |
| "Started on another day?" card (`:195-214`) | Pick a date: native Android dialog, or an iOS bottom-sheet `Modal` with an inline picker (`:390-416`). `maximumDate = today`. Tapping "Log <date>" calls `logPeriodStart(selectedDate)` |
| Today's check-in (`:225-276`) | Flow chips (Light/Medium/Heavy, single choice, toggle). Symptom chips (8, multi-select). Mood chips (6, with icons). Free-text notes. "Save check-in" calls `setDayLog(todayKey, {flow, symptoms, mood, note})` |
| Food check (`:279-320`) | Type a food → "Check with Nailong" (or press return) → `classifyFood` gives good/bad/neutral → a mascot reaction with a message. The food is appended to `dayLogs[today].foods`. "Today's meals" lists them as Healthy/Treat/Okay |

History tab:
- **Period starts**: newest first, with a "Most recent" badge. A trash icon asks for confirmation (Alert), then `removePeriodStart` (`:112-121`, `:325-350`).
- **Check-ins**: every non-empty day log, newest first, showing flow, mood (with icon), symptoms, meals and the note (`:353-383`). Read-only: these **can't be edited or deleted**.

### Insights — `app/(tabs)/insights.js`
Read-only. Shows:
- 4 stat cards: Avg. cycle, Period length, Periods logged, and Next period (or "Period expected Nd ago").
- A cycle-history bar chart: the last 6 gaps between period starts (`:49-54`).
- Symptom frequency bars and mood frequency bars, counted across all `dayLogs` (`:57-68`).
- The full food list for the current phase.
- A static phase guide with the current phase marked "Now" (`:12-17`, `:186-210`).

No user actions.

### Settings — `app/(tabs)/settings.js`
| Control | Behaviour |
|---|---|
| Partner email `TextInput` | Saved into a local draft. It's only written to state when you tap **Save settings** or press return (`save()`, `:22-26`) |
| Period length stepper (−/+) | Range 2–10. Writes `setPeriodLength` **immediately**, so it doesn't need Save (`:76-78`) |
| "Save settings" button | Saves the partner email only |
| Reminders switch | ON: asks for notification permission → `scheduleReminders({predictions, username})` → `remindersEnabled = true`. OFF: `cancelReminders()` (`:28-41`) |
| Background music switch | `setMusicEnabled` (session only, see §3) |
| Footer card | Mascot "watching" plus a personalised line (no action) |

There is **no field to change the username** anywhere in the app.

### Chat (modal) — `app/chat.js`
Shows a header with a close (X) button, a message list, and an input bar. The first message is a canned greeting (`:37-39`).

Sending a message (`send`, `:41-76`):
1. Appends the user's message.
2. Builds context from today's log: username, phase, cycleDay, mood, symptoms.
3. Posts the **whole** conversation to `/api/chat` and appends the reply.
4. On an error, appends a canned "can't reach his brain" message.

While waiting, a "…" typing bubble shows. If `API_CONFIGURED` is false it falls back to placeholder lines; it's currently always true (`src/lib/api.js:6-9`). Messages are **not persisted**.

### Album (modal) — `app/album.js`
Shows a 2-column grid of photos from the Supabase Storage bucket `album`, newest first, limited to 200 (`:41-53`). Each tile has a badge with up to 3 unique reaction emojis and a count (`:141-146`, `:185-195`).

On open, it calls `registerForPush(username)`, which shows the notification permission prompt in context (`:70-72`).

| Action | Result |
|---|---|
| Tap a photo | `router.push('/photo', {name, url})` |
| Long-press a photo (250 ms) | Opens the emoji picker modal (❤️😆😮😢😡👍). Tapping an emoji upserts the reaction, or deletes it if it was already your reaction (`reactToImage`, `:74-84`) |
| Tap the + button | Alert: Take Photo / Choose from Library / Cancel. After permission, ImagePicker (quality 0.7) → reads the file as base64 → uploads to `album/<Date.now()>.<ext>` → reloads → `notifyOtherDevices({title:'New photo 💛', body:'<author> added a photo…', data:{screen:'album', image}})` (`:86-139`) |
| Tap X | `router.back()` |

### Photo (modal) — `app/photo.js`
Route params: `name` and `url` (`:17`).

Shows the full-width image, a reaction summary, a reaction bar, a reaction count line, a comment list (oldest first), and a comment input.

| Action | Result |
|---|---|
| Tap an emoji in the bar | Optimistic toggle, then upsert/delete in `photo_reactions`, then reload (`:60-73`) |
| Send a comment | Inserts into `photo_comments`, then reloads (`:75-81`) |
| (passive) | A realtime subscription to both tables, filtered to `image=eq.<name>`, so live updates from the other phone show up (`:45-55`) |

Comments **can't be edited or deleted**.

### Overlays (not routes)
- **UsernameGate** (`src/components/UsernameGate.js`): a full-screen modal shown whenever `username` is empty: "What should I call you?" → Continue → `setUsername(trimmed)`. This is the only onboarding.
- **AnimatedSplash** (`src/components/AnimatedSplash.js`): the splash artwork fades in, breathes and bobs, with 7 twinkling sparkles.

---

## 2. Features

| Feature | How it works |
|---|---|
| **Period logging** | `logPeriodStart(date)` stores `new Date(date).toISOString()` in `periodStarts`. Duplicates are skipped by comparing the **UTC** date (`src/store/CycleContext.js:172-180`). `removePeriodStart(iso)` removes entries with the same UTC date (`:183-186`). |
| **Cycle status / phase** | `getCycleStatus` (`src/lib/cycle.js:87-113`): cycleDay = days since last start + 1. Menstrual if ≤ periodLength. Ovulation phase = ov-1..ov+1, where ov = cycleLength-13. Follicular before that, luteal after. |
| **Cycle length** | `averageCycleLength` = rounded mean gap between consecutive starts. Falls back to 28 if there are fewer than 2 starts (`cycle.js:35-43`). Period length is set by hand in Settings (default 5). |
| **Predictions** | `getPredictions` (`cycle.js:138-173`): `expectedPeriod = last + cycleLength`; `daysUntilNextPeriod` (negative = overdue); `daysLate`. After a 21-day grace window (`LATE_GRACE_DAYS`), it re-anchors by whole missed cycles. Ovulation always rolls forward to the next one on or after today. The fertile window runs from ovulation −5 to +1. |
| **Calendar projection** | Every date is classified by its position in a repeating cycle anchored on the last logged start, both forwards and backwards (`cycleDayOf`, `cycle.js:77-80`). Period days come out as logged or predicted. |
| **Late-period prompt** | `LatePeriodPrompt` shows when `predictions.isLate` is true: "That was N days ago — did it start?" **Yes** opens a date picker → `logPeriodStart`. **Not yet** stores `latePromptDismissed = expectedPeriod.toDateString()`, which quiets the prompt until the next expected date (`src/components/LatePeriodPrompt.js:22-27`, `:76`). |
| **Daily check-ins** | `setDayLog(dateKey, partial)` shallow-merges into `dayLogs[YYYY-MM-DD]` using the local-date key (`CycleContext.js:188-190`, `log.js:27-30`). |
| **Food check** | Keyword matching against GOOD (Filipino staples) and BAD (junk) lists. GOOD is checked first (`src/lib/foodReaction.js:25-30`). The result picks a mascot face and a message. |
| **Phase food tips** | A static table per phase (`src/data/foods.js`), shown on Home (first item) and Insights (full list). |
| **Nailong messages** | 5 lines per phase. One is picked by `dayOfMonth % 5` (`src/data/nailongMessages.js:48-51`). |
| **Personalisation** | `personalize()` replaces the whole word "Mom" with "Mommy <username>" (`src/lib/voice.js:9-12`). |
| **AI chat** | `/api/chat` → Gemini `gemini-2.5-flash` with a Nailong persona system prompt plus live context (`nailong-api/api/chat.js`). |
| **Quick messages** | Hungry/Sorry send a fixed Tagalog subject and body to `partnerEmail` via `/api/notify` → Resend (`src/lib/quickMessage.js`). |
| **Shared album** | Upload to Supabase Storage bucket `album`. The grid uses public URLs. |
| **Photo reactions** | One reaction per (image, author). Tapping the same emoji again removes it. Messenger-style set of 6 emojis. |
| **Photo comments** | Append-only, with realtime updates on the Photo screen. |
| **Local reminders** | `scheduleReminders` (`src/lib/notifications.js:31-70`): cancels all scheduled notifications, then schedules (a) 9:00 two days before `nextPeriod`, (b) 9:00 on `nextPeriod`, and (c) a daily nudge at 20:00. Only scheduled when the Settings switch is turned on. |
| **Push (album)** | Each install registers an Expo push token in `push_tokens`, keyed by a per-install `deviceId` (`src/lib/push.js:44-78`). After an upload, the app reads all tokens except its own and POSTs them to `/api/push` → Expo Push (`push.js:84-102`). |
| **Push tap → album** | `PushRegistrar` opens `/album` when `data.screen === 'album'`, on both cold start and warm start (`src/components/PushRegistrar.js:21-38`). |
| **Two-phone sync** | The whole shared blob is upserted to `cycle_state` on every change. Changes are pulled at startup and whenever the app returns to the foreground, and a realtime subscription applies the other phone's changes live (`CycleContext.js:57-145`). |
| **Offline cache** | All state is mirrored to AsyncStorage on every change and loaded first at startup (`CycleContext.js:68-109`). |
| **Background music** | `expo-audio` loops `assets/music.mp3`. Plays in silent mode. Toggled in Settings (`src/components/BackgroundMusic.js`). |
| **Onboarding** | Only the UsernameGate modal. |
| **Phase theming** | Each phase has a colour/tint/label in `src/theme/phases.js`, applied by `PhaseBackground`, `GlassCard` (shadow), `NailongAvatar` and `PhaseRing`. |
| **OTA updates** | `app.json:10-15`: `runtimeVersion.policy = appVersion`, plus `updates.url`. EAS channels are `preview` and `production` (`eas.json`). No runtime code calls `expo-updates`. |

---

## 3. Data storage

| Data | Where | Key / table | Notes |
|---|---|---|---|
| `periodStarts` (ISO strings) | AsyncStorage **and** Supabase | `nailong:state:v1`; `cycle_state.data.periodStarts` (row `id='shared'`) | `CycleContext.js:20-21`, `:105-108`, `:119-122` |
| `periodLength` | AsyncStorage **and** Supabase | `nailong:state:v1`; `cycle_state.data.periodLength` | Shared between both phones |
| `dayLogs` (flow, symptoms, mood, note, foods) | AsyncStorage **and** Supabase | `nailong:state:v1`; `cycle_state.data.dayLogs` | Keyed by local `YYYY-MM-DD` |
| `partnerEmail` | AsyncStorage **and** Supabase | `nailong:state:v1`; `cycle_state.data.partnerEmail` | Shared: one email for both phones |
| `username` | **AsyncStorage only** ⚠️ | `nailong:state:v1` | `CycleContext.js:16`. Also copied into `push_tokens.owner`, `photo_reactions.author` and `photo_comments.author` as plain text, but it's never read back from there |
| `remindersEnabled` | **AsyncStorage only** ⚠️ | `nailong:state:v1` | Per-device |
| `latePromptDismissed` | **AsyncStorage only** ⚠️ | `nailong:state:v1` | Per-device. Dismissing on one phone doesn't dismiss it on the other |
| Device ID | **AsyncStorage only** ⚠️ | `nailong:deviceId:v1` | `src/lib/push.js:19`. Also written to `push_tokens.device_id` |
| `musicEnabled` | **Not stored anywhere** (React state only) | — | Deliberately not saved. It's ON at every launch (`CycleContext.js:41`, `:81-82`) |
| Chat messages | **Not stored anywhere** (React state only) | — | Lost when the modal closes (`app/chat.js:37`). Sent to nailong-api / Gemini every turn, but nothing is saved |
| Scheduled reminders | **Device OS scheduler only** ⚠️ | — | `expo-notifications` local schedule |
| Photos | Supabase Storage | bucket `album` (`src/lib/supabase.js:10`), path `<Date.now()>.<ext>` at the bucket root | Read through `getPublicUrl`, so the bucket must be public |
| Photo reactions | Supabase | table `photo_reactions` | — |
| Photo comments | Supabase | table `photo_comments` | — |
| Push tokens | Supabase | table `push_tokens` | — |
| Quick-message emails | Sent via nailong-api → Resend | — | nailong-api stores nothing |
| Draft UI state (Log form, food input, Settings email draft, picker dates) | React state only | — | — |

The AsyncStorage blob `nailong:state:v1` contains `{ periodStarts, periodLength, partnerEmail, dayLogs, username, remindersEnabled, latePromptDismissed }` (`CycleContext.js:107`).

**Device-only data (lost on uninstall or a new phone):** username, remindersEnabled, latePromptDismissed, deviceId, scheduled reminders. Chat history and the music toggle aren't saved even on the device.

---

## 4. Supabase

Client: `src/lib/supabase.js`. The URL and **anon key are hard-coded** (`:7-9`). `persistSession: false`, and there's **no auth**: every query runs as `anon`.

| Table | Columns used by the code | Operations | Where |
|---|---|---|---|
| `cycle_state` | `id` (text, always `'shared'`), `data` (JSON: `{periodStarts, periodLength, dayLogs, partnerEmail}`), `updated_at` | select `data` where id='shared'; upsert; realtime `postgres_changes` filter `id=eq.shared` | `CycleContext.js:60`, `:119-122`, `:128-141` |
| `photo_reactions` | `image` (storage file name), `author` (username), `emoji` | select `*` (all rows, or filtered by image); upsert with `onConflict: 'image,author'`; delete where image & author; realtime filter `image=eq.<name>` | `app/album.js:54`, `:79-81`; `app/photo.js:32`, `:49`, `:68-70` |
| `photo_comments` | `image`, `author`, `text`, `created_at` (order), `id` (used as list key, falls back to author+created_at) | select where image ordered by created_at; insert; realtime | `app/photo.js:33`, `:50`, `:79`, `:97` |
| `push_tokens` | `device_id` (PK), `token`, `owner`, `updated_at` | upsert with `onConflict: 'device_id'`; select `token, device_id` | `src/lib/push.js:69-72`, `:89` |

Storage bucket: **`album`** (`supabase.js:10`). The code uses `list('', {limit: 200, sortBy: created_at desc})`, `upload(path, ArrayBuffer, {contentType})` and `getPublicUrl`.

Schema/SQL in the repo: only `push_tokens` is defined (`PUSH_SETUP.md:13-36`, which gives anon full access). **Unclear:** the DDL, RLS policies, realtime publication and column types for `cycle_state`, `photo_reactions` and `photo_comments` aren't in either repo or in git history. The code requires:
- a unique constraint on `photo_reactions(image, author)`, because of `onConflict`;
- realtime enabled on `cycle_state`, `photo_reactions` and `photo_comments`;
- a public `album` bucket that anon can insert into.

---

## 5. Backend — `../nailong-api`

Vercel serverless functions with zero dependencies (they use Node 18 global `fetch`). The base URL is `https://nailong-api.vercel.app` (`src/lib/api.js:6`). Every route sets `Access-Control-Allow-Origin: *`, accepts only POST (plus OPTIONS), and has **no authentication**.

| Endpoint | Called from | Request body | Does | Response | Env vars |
|---|---|---|---|---|---|
| `POST /api/chat` | `chatWithNailong` (`src/lib/api.js:12-21`) ← `app/chat.js:61` | `{messages:[{role:'user'\|'nailong', text}], context:{username, phase, cycleDay, mood, symptoms}}` | Builds the Nailong persona system prompt plus a live-context block (`nailong-api/api/chat.js:47-56`). Maps roles (nailong → model). Calls Gemini `gemini-2.5-flash` `generateContent` with temperature 0.9 and maxOutputTokens 200 | `{reply}`; 502 if Gemini fails; 500 otherwise | `GEMINI_API_KEY` |
| `POST /api/notify` | `sendNotify` (`api.js:40-48`) ← `src/lib/quickMessage.js:33` | `{to, subject, body}` | Sends an HTML email through Resend `POST https://api.resend.com/emails`, with the body inserted into a `<div>` | `{ok:true}`; 400 if a field is missing; 502/500 | `RESEND_API_KEY`, `RESEND_FROM` (default `Nailong <onboarding@resend.dev>`) |
| `POST /api/push` | `pushToDevices` (`api.js:29-37`) ← `notifyOtherDevices` (`src/lib/push.js:97`) ← `app/album.js:129` | `{tokens[], title, body, data?}` | Keeps only `ExponentPushToken[...]` tokens (max 100). POSTs them to `https://exp.host/--/api/v2/push/send` with `channelId:'album'`, `priority:'high'` and `sound:'default'` | `{ok, sent, errors[]}` | `EXPO_ACCESS_TOKEN` (optional) |

`nailong-api/README.md` only documents chat and notify; it's missing `/api/push`.

---

## 6. Pure logic (no React Native / Expo imports)

These files can go into a plain React (Vite) web app as-is:

| File | Contents | Imports |
|---|---|---|
| `src/lib/cycle.js` | All cycle math: `daysBetween`, `addDays`, `averageCycleLength`, `ovulationCycleDay`, `classifyCycleDay`, `cycleDayOf`, `getCycleStatus`, `getPredictions` | none |
| `src/lib/foodReaction.js` | `classifyFood`, `FOOD_REACTION` | none |
| `src/lib/voice.js` | `momLabel`, `personalize` | none |
| `src/lib/api.js` | `fetch` clients for chat/push/notify | none (the backend already allows CORS `*`) |
| `src/lib/quickMessage.js` | Hungry/sorry payloads plus `sendQuickMessage` | `./api` only |
| `src/data/foods.js` | Phase food table | none |
| `src/data/nailongMessages.js` | Phase greeting lines | none |
| `src/theme/phases.js` | Phase colours/labels | none |
| `src/theme/colors.js` | Palette (currently **unused** in the app) | none |

Nearly portable, each with one change:
- `src/lib/supabase.js`: delete `import 'react-native-url-polyfill/auto'` (`:1`); the rest works on web.
- `src/data/icons.js`, `src/data/nailongImages.js`: plain data, but they use CommonJS `require('…png')`. Vite needs `import x from '…png'` or `new URL(…, import.meta.url)`.
- `src/store/CycleContext.js`: the logic is plain React plus Supabase. Swap `AsyncStorage` for `localStorage` and `AppState` for `document.visibilitychange`.

---

## 7. Native-only pieces and web equivalents

| Package / API | Used in | Web equivalent |
|---|---|---|
| `expo-router` (Stack, Tabs, `useRouter`, `useLocalSearchParams`) | `app/**` | React Router (routes plus modal routes), `useNavigate`, `useSearchParams` |
| `@react-navigation/native` `useIsFocused` | index/calendar/log/settings (imported but **unused**). It's not listed in `package.json` and comes in through expo-router | Remove it |
| `react-native` primitives (`View`, `Text`, `Pressable`, `ScrollView`, `FlatList`, `Image`, `ImageBackground`, `TextInput`, `Switch`, `Modal`, `KeyboardAvoidingView`, `ActivityIndicator`) | everywhere | `div`/`p`/`button`/overflow `div`/`map()` + CSS grid/`img`/CSS `background-image`/`input`/`textarea`/checkbox toggle/`<dialog>` or portal/not needed/CSS spinner |
| `Alert.alert` | Home, Log, Settings, Album | A custom modal, or `window.confirm`/`alert` |
| `AppState` | `CycleContext.js:96` | `document.addEventListener('visibilitychange')` |
| `Dimensions`, `Platform` | Album, Photo, tab bar, Splash, Log | CSS sizing / `window.innerWidth`; not needed |
| `@react-native-async-storage/async-storage` | `CycleContext.js`, `push.js` | `localStorage` |
| `@react-native-community/datetimepicker` | `log.js`, `LatePeriodPrompt.js` | `<input type="date" max={today}>` |
| `expo-image-picker` | `album.js:94-113` | `<input type="file" accept="image/*" capture="environment">` |
| `expo-file-system/legacy` + `base64-arraybuffer` | `album.js:118-122` | Not needed: pass the `File` or `Blob` straight to `supabase.storage.upload` |
| `expo-notifications` (local, scheduled) | `src/lib/notifications.js` | Web Notifications API. **There's no reliable web API for scheduled notifications**, so reminders would need server-side cron + Web Push |
| `expo-notifications` (push token, tap listeners) + Expo Push | `push.js`, `PushRegistrar.js`, `/api/push` | Web Push (VAPID) + service worker. Expo push tokens don't work on web. iOS needs an installed PWA (16.4+) |
| `expo-constants` | `push.js:61-62` | `import.meta.env` |
| `expo-audio` | `BackgroundMusic.js` | `HTMLAudioElement` (`loop = true`). Autoplay is blocked until the user interacts with the page |
| `expo-blur` `BlurView` | `GlassCard.js` | CSS `backdrop-filter: blur()` |
| `expo-linear-gradient` | `GlassCard.js`, `AnimatedTabBar.js`, `GlassIcon.js` | CSS `linear-gradient` |
| `react-native-svg` | `PhaseRing.js`, `AnimatedTabBar.js` | Inline `<svg>` |
| `react-native-reanimated` | Splash, tab bar, GlassCard entrance, NailongAvatar bob | Framer Motion, or CSS keyframes |
| `react-native-safe-area-context` | all screens | CSS `env(safe-area-inset-*)` |
| `expo-status-bar` | `_layout.js` | `<meta name="theme-color">` |
| `@expo-google-fonts/fredoka` + `expo-font` | `_layout.js` | Google Fonts `<link>` or `@fontsource/fredoka` |
| `@expo/vector-icons` (Ionicons) | many | `react-icons/io5` or the `ionicons` web package |
| `nativewind` | all `className`s | Tailwind CSS directly. Most classes carry over; RN-only patterns like `text-[10px]` work as-is |
| `react-native-url-polyfill` | `supabase.js:1` | Not needed |
| `expo-updates` (config only) | `app.json` | Vercel redeploys |
| `react-native-curved-bottom-bar` | **not imported anywhere** | Remove it |
| `expo-linking`, `expo-splash-screen`, `expo-asset` | config/plugins only, never imported | Not needed |

---

## 8. Assets

| Asset | Used in |
|---|---|
| `assets/icon.png` | App icon (`app.json:8`) |
| `assets/adaptive-foreground.png` | Android adaptive icon (`app.json:30`) |
| `assets/favicon.png` | Web favicon (`app.json:38`) |
| `assets/splash.png` | Native splash (`app.json:17`) and `AnimatedSplash.js:91` |
| `assets/nailong-bg.png` | Background on every screen (`PhaseBackground.js:8`) |
| `assets/nailong-logo.png` | Home header (`app/(tabs)/index.js:56`) |
| `assets/headers/h-cycle.png`, `h-log.png`, `h-insights.png`, `h-settings.png` | Header images for Calendar (`:93`), Log (`:148`), Insights (`:75`) and Settings (`:52`) |
| `assets/icons/cal, drop, folder, flower, plant, star, moon.png` | `ICON` map (`src/data/icons.js`) → Insights stat cards and phase guide; Calendar event rows; Log history (drop) |
| `assets/icons/mood-*.png` (6) | Log mood chips and check-in history (`log.js:37-45`) |
| `assets/music.mp3` | `BackgroundMusic.js:10` |

Mascot art (`src/data/nailongImages.js`):

| Pool / key | Files | Where shown |
|---|---|---|
| `BY_PHASE.menstrual` | `110b25dd…` (sleeping), `ee126541…` (sad), `2e98b6f2…` (facepalm) | `NailongAvatar` default, rotated by day (`pickMascot`) |
| `BY_PHASE.follicular` | `e7ea3d50…`, `219c3875…`, `0f0565e7…` | same |
| `BY_PHASE.ovulation` | `ovulation1.png`, `6873bd4c…`, `05ec0096…` | same |
| `BY_PHASE.luteal` | `42ddc4c2…`, `21803bcf…`, `angry.png` | same |
| `BY_PHASE.unknown` | `94c82323…`, `e4e4b942…`, `92cd6c6e…` | same |
| `MASCOT.hungry` | `ovulation.png` | Home "I'm hungry" button |
| `MASCOT.sorry` | `1cb6ab26…` | Home "I'm sorry" button |
| `MASCOT.chat` | `n3.png` | Home "Talk to Nailong" card, UsernameGate |
| `MASCOT.settings` | `n1.png` | Settings header |
| `MASCOT.watching` | `n2.png` | Settings footer |
| `MASCOT.log` / `logged` | `n4.png` / `05ec0096…` | Log big button (not logged / logged) |
| `MASCOT.happy` / `angry` / `neutral` | `ovulation1.png` / `angry.png` / `0f0565e7…` | Food-check reaction |

The Chat header and bubbles use `NailongAvatar` without a `source`, so they show the phase pose.

Fonts: Fredoka 500/600/700 are loaded in `_layout.js:32-36`.
- `Fredoka_700Bold` is used through the Tailwind class `font-displayBold` (chat/album/photo headers, UsernameGate).
- `Fredoka_500Medium` is used for the tab bar labels (`AnimatedTabBar.js:81`).
- `Fredoka_600SemiBold` maps to `font-display`, which **no file uses**.
- Every other text uses the system font with a `font-bold`/`font-semibold` weight.

Icons: Ionicons from `@expo/vector-icons`: tab glyphs, chevrons, close, add, images, trash, calendar-outline, arrow-up.

**Unreferenced assets** (nothing in code or `app.json` points to them): `android-icon-background.png`, `android-icon-foreground.png`, `android-icon-monochrome.png`, `splash-icon.png`, `nl-follicular.png`, `nl-luteal.png`, `nl-menstrual.png`, `nl-ovulation.png`, `nl-unknown.png`.

**Unused code:** `App.js`, `index.js`, `src/components/GlassIcon.js`, `src/theme/colors.js`, and the `glow`/`gradient` fields in `phases.js`.

---

## 9. Known bugs, edge cases and suspicious code

I traced these by reading the code. I didn't run them, except where noted.

### Cycle math (`src/lib/cycle.js`)
1. **`nextPeriod` can be in the past after the re-anchor** (`:151-154`). `cyclesMissed = floor(daysLate / cycleLength)` rounds down. Example: cycle 28, today = last + 58 (`daysLate` 30) → `cyclesMissed = 1` → `nextPeriod = last + 56`, which is 2 days ago. The Calendar then shows a past "Expected" date, and reminders for it are silently skipped.
2. **The grace window doesn't take effect until a full cycle late** (`:151`). Between 22 and `cycleLength - 1` days late, `daysLate > 21` but `floor(daysLate/cycleLength) = 0`, so nothing rolls forward.
3. **`isLate` / `daysLate` never stop growing** (`:147`, `:169-170`). They're always measured against the original `expectedPeriod`, even after re-anchoring. So Home shows "Period expected 90 days ago" and LatePeriodPrompt keeps asking forever. The `LATE_GRACE_DAYS` comment (`:9-11`) says asking should stop.
4. **Possible infinite loop (app freeze)** in `nextOccurrence` (`:120-124`) if `cycleLength` is 0, because `addDays(d, 0)` never moves forward. `cycleLength` comes from `averageCycleLength`, which can round to 0 if the only two starts land on the same local day. That can happen through bug 10. `cycleDayOf` would also do `% 0` → NaN (`:79`). Nothing validates the minimum.
5. **Home phase and the calendar grid disagree when late.** `getCycleStatus` keeps counting (`cycleDay` 45 of 28, phase stuck on `luteal`, `:97`, `:107-109`). The grid wraps with `cycleDayOf`, so it can show today as a (predicted) period day while Home says "Before Period". `PhaseRing` clamps at 100% (`PhaseRing.js:11`).
6. **The "Fertile Window" label vs the fertile days.** The `ovulation` phase (label "Fertile Window", `phases.js:35`) covers only ov-1..ov+1 (`cycle.js:104`). The grid and predictions use ov-5..ov+1 (`cycle.js:69`, `:159-160`). So 4 days are drawn as fertile on the calendar while Home says "Follicular".
7. **No outlier handling in `averageCycleLength`** (`:35-43`). One forgotten month (a 56-day gap) or an accidental near-duplicate entry skews every prediction.
8. **Past months are projected, not historical** (`calendar.js:55-58`). Fertile, ovulation and period shading for earlier months is extrapolated backwards from the latest start using today's average. It also shades predicted periods for dates **before the first ever logged period**. `isLoggedPeriodDay` uses the *current* `periodLength` for old periods (`:63-68`).
9. Single cycle lengths ≤ 14 days give `ovulationCycleDay ≤ 1`, and with `periodLength` up to 10 the phases overlap. That's an edge case, but nothing clamps it.

### Dates and time zones
10. **Duplicate checks and deletes use the UTC date** (`CycleContext.js:173-177`, `:184-185`). The rest of the app uses local dates. In the Philippines (UTC+8), any time before 08:00 local maps to the previous UTC day. Two consequences:
    - Logging Dec 7 at 07:30 and then Dec 6 is treated as a duplicate and **silently ignored**.
    - Logging the same local day at 07:30 and again at 09:00 (for example through the "Log today" card, whose `selectedDate` keeps the time the screen mounted, `log.js:71`) creates **two entries for the same day**. That gives a 0-day gap → a wrong average, and possibly bug 4.
11. **Log check-in form state is copied only once** (`log.js:77-81`). `flow`, `symptoms`, `mood` and `note` come from `dayLogs[todayKey]` at mount and never update. Tab screens stay mounted, so:
    - a check-in the other phone saved doesn't appear, and pressing Save overwrites it;
    - after midnight, the form still shows yesterday's values but `saveCheckin` writes them under **today's** key (`todayKey` is recomputed every render, `:76`).
12. The Settings email draft has the same once-only copy (`settings.js:18`): a remote change to `partnerEmail` isn't shown, and Save writes the stale draft back.

### Sync (`src/store/CycleContext.js`)
13. **The whole shared blob is last-write-wins** (`:119-122`). Each phone upserts *all* of `{periodStarts, periodLength, dayLogs, partnerEmail}`. If both phones edit while one is offline, or before realtime arrives, the later write wipes the other's changes.
14. **A failed startup pull still allows pushes** (`:88-89`). `pullShared` swallows errors, then `canPush = true`. Open the app offline, make any change, and once you're back online the stale local blob overwrites newer cloud data.
15. **Realtime echoes your own writes back.** Supabase sends your own upsert back to you, and `applyShared` re-applies it (`:133-138`). With rapid edits, such as logging two foods quickly, an older echo can briefly revert newer local state. The `applyingRemote` flag then skips one push. It looks eventually consistent, but it's racy. **Unclear** whether this ever loses data in practice.
16. It's likely that the state applied by the initial pull is pushed straight back to Supabase (the `canPush` ref flips before the re-render effect runs). That's harmless but makes an extra write. **Unclear**: it depends on React batching timing.

### Notifications
17. **Reminders are never rescheduled** (`settings.js:35` is the only caller of `scheduleReminders`). Logging a new period, changing `periodLength`, or a sync from the other phone leaves stale reminders scheduled for the old date. The username used in the text is also frozen.
18. The Android channel `'reminders'` is created (`notifications.js:35-38`), but the triggers don't pass `channelId`, so it appears unused. Notifications probably go to the default channel. **Unclear** how expo-notifications 0.32 handles this.
19. `remindersEnabled` can say ON when nothing is scheduled, for example after the OS clears schedules or after restoring a backup. Nothing re-checks it at launch.
20. **Stale push tokens accumulate.** A reinstall creates a new `deviceId` (`push.js:25-32`), but the old row stays in `push_tokens`. The uploader's own phone can then get its own "New photo" push, and dead tokens are never pruned.
21. `PushRegistrar` cold start: both `getLastNotificationResponseAsync` and the response listener can fire for the same tap and push `/album` twice. `responded` only guards the cold-start path (`PushRegistrar.js:23-36`). **Unclear** whether it happens on device.

### Album / Photo
22. **Identity is the free-text username** (`album.js:27`, `photo.js:19`). If both partners use the same name, they share one reaction slot. The username can't be changed in the UI, but reinstalling and choosing a different name orphans that person's reactions and comments. If the name is empty, `'Someone'` is used.
23. **No error handling in `load()`** (`album.js:35-62`, `photo.js:26-38`). If the network throws, `setLoading(false)` is never reached and the spinner runs forever. A storage `error` is silently ignored, leaving an empty grid.
24. The album only shows the newest 200 photos (`album.js:43`); there's no pagination.
25. iOS library picks can be `.heic` (allowed by the filter at `album.js:47`). Android's `<Image>` can't display HEIC, so the other phone may show blank tiles.
26. `reactToImage` / `react` / `addComment` ignore Supabase errors. An optimistic reaction stays shown even if the write failed, until the next load. A comment's text is cleared before the insert, so a failed insert loses it (`photo.js:78-79`).
27. The album grid has no realtime subscription. New photos and reactions from the other phone only appear when the album is reopened.

### UI / copy
28. The comment in `CycleContext.js:39-40` says the saved `musicEnabled` "takes over", but `:81-82` says it's intentionally not loaded. The second is what happens: music restarts ON at every launch.
29. "Save settings" only saves the email. The period-length stepper already saved on tap, which is misleading (`settings.js:22-26`, `:76-78`).
30. The Insights phase guide hard-codes "Days 1–5 / 6–13 / 14–16 / 17–28" (`insights.js:12-17`), whatever the user's actual `cycleLength` and `periodLength`.
31. Singular/plural: "1 days" on Home (`index.js:96`) and Insights (`insights.js:42`).
32. The UsernameGate and the "Mommy <name>" wording apply to **both** phones, so Dad is also called "Mommy <his name>" on his phone.
33. `useIsFocused` is imported and called but unused in `index.js:23`, `calendar.js:42`, `log.js:66` and `settings.js:16`.
34. Chat history is unbounded and the whole history is re-sent every turn (`chat.js:60`). The first entry is Nailong's greeting, so the Gemini `contents` start with a `model` turn. **Unclear** whether Gemini always accepts that. `maxOutputTokens: 200` (`nailong-api/api/chat.js:83`) can cut replies off mid-sentence.

### Security
35. **All health data is publicly readable and writable.** The anon key ships in the app (`src/lib/supabase.js:7-9`), there's no auth, and `push_tokens` is explicitly anon-full-access (`PUSH_SETUP.md:28-35`). The other tables must be similar for the app to work. Anyone who pulls the key out of the APK can read or overwrite `cycle_state` (period dates, symptoms, moods, notes, partner email), photos and comments.
36. **`/api/notify` is an open email relay** (`nailong-api/api/notify.js`). There's no auth, CORS is `*`, `to` is unrestricted, and `body` is inserted unescaped into HTML (`:32`). Anyone can send arbitrary HTML email from your Resend sender.
37. `/api/chat` and `/api/push` are also unauthenticated. Anyone can spend your Gemini quota or push to any Expo token.

### Config
38. `app.json:32-35` requests `RECORD_AUDIO` / `MODIFY_AUDIO_SETTINGS`, but the app never records. They probably come from the `expo-audio` plugin defaults.
39. `app.json` has no `ios.bundleIdentifier`. Only Android is configured for EAS builds.
40. `AGENTS.md` points at the Expo v56 docs, but the project is SDK 54 (see the top of this spec).

---

## 10. Bugs I know about

<!-- Fill in. -->

