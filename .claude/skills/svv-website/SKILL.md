---
name: svv-website
description: How to work on the SVV HI-TECH (Sri Vinayaga Vidyalaya) admin website in this repo — the Vite + React + TypeScript + Firebase portal under src/ and its Cloud Functions under functions/. Use when adding or changing a page, tab, menu item, Firestore data, a Cloud Function, the nightly cleanup, or when running, testing, building or deploying the website.
---

# SVV admin website

School-management portal for Sri Vinayaga Vidyalaya: admissions, students, fees,
attendance, transport, stock, faculty, academic calendar and notifications.
The parent/teacher/driver app (`schoolgate_app/`, Flutter) shares the same
Firebase project, so a data change here often needs a matching app change.

## Stack and layout

- Vite + React 18 + TypeScript, Tailwind, shadcn/ui (`src/components/ui/*`),
  lucide-react icons, `sonner` toasts, react-router.
- Firebase: Firestore, Realtime Database (live bus GPS), Auth, Cloud Functions v2,
  FCM. Project `agenticai-recuitment`. Config in `src/lib/firebase.ts` from `VITE_*` env.
- Functions region **asia-southeast1** (`cloudFunctions` in `src/lib/firebase.ts`).
  The legacy trigger `notifyParentOnNewHomework` is in us-central1.
- Images go to Cloudinary (signed via the `getCloudinarySignature` function).
- Hosting: moving from Vercel to each school's own **Firebase Hosting** (free quota per
  project). `firebase.json` → `hosting` sends every path to `index.html` and sets cache
  headers (pages no-cache, `/assets` 1 year, media 1 day). `vercel.json` stays until the
  school's domain points at Firebase.

```
src/App.tsx                 routes (all admin pages sit inside AppLayout + ProtectedRoute)
src/components/AppLayout.tsx    header + sidebar + content canvas
src/components/SchoolHeader.tsx header (date, ParentMessagesBell, ThemeToggle)
src/components/navigation.ts    sidebar menu groups and items (single source for the menu)
src/pages/*.tsx             one file per page; multi-section pages use ?tab=
src/components/<area>/*     page pieces (notifications, academic, transport, fees, …)
src/lib/*Service.ts         Firestore/Functions access for the website
src/test/*.test.ts          vitest
functions/src/*Logic.ts     pure logic + constants shared by website and functions
functions/src/*.ts          callable / scheduled / trigger functions, exported from index.ts
functions/lib/              compiled JS (committed; rebuilt by `npm run build` in functions/)
firestore.rules             locked per role (live since 2026-12-19): a NEW COLLECTION NEEDS A RULE here,
                            else the website and app are refused. Run the emulator rules test before deploying
```

Ignore the many one-off `fix_*.js`, `check_*.mjs`, `patch_*.cjs` scripts in the
repo root — they are old maintenance scripts, not part of the app.

## Conventions to follow

**Shared logic lives in `functions/src/<feature>Logic.ts`** (constants, types,
pure helpers). The website imports it through its service file, which re-exports it:

```ts
// src/lib/feedbackService.ts
import { FEEDBACK_COLLECTION } from "../../functions/src/feedbackLogic";
export * from "../../functions/src/feedbackLogic";
```

Put unit tests for that logic in `src/test/<feature>.test.ts`.

**Pages with sections use `?tab=`.** Example `src/pages/Notifications.tsx`:
add the key to `TABS`, a `TabsTrigger` and a `TabsContent`. Then add the menu
item in `src/components/navigation.ts` with url `/page?tab=key`; if the page has
a default tab, it is in `DEFAULT_TAB` there.

**Menu groups** in `navigation.ts` today: …, Academic (Calendar), Notifications
(Homework, Announcements, Parent Messages).

**UI:** use shadcn `Card`, `Button`, `Input`, `Skeleton`, `AlertDialog` (confirm
every delete), `Popover`; colour tokens (`bg-muted`, `text-muted-foreground`,
`text-primary`) so light and dark themes both work; pill filters as
`role="radiogroup"` buttons; group long lists by date (Today / Yesterday /
"Thursday, 4 Dec"); keep layouts usable at phone width.

**Cost rules (the owner cares about Firebase cost):**
- Queries: equality filters, or a single-field range/orderBy. **No new composite
  indexes.** Filter or sort the rest in code.
- Always bound lists (`limit(...)`) or a date range; never read whole collections in a listener.
- Prefer one document per year/month over many small documents where it fits.
- Time-limited data is deleted by the **nightly purge** `purgeOldHomework`
  (`functions/src/homework.ts`, 01:00 IST). Add new expiring collections to that
  same job — the project only gets 3 free Cloud Scheduler jobs. Current retention:
  homework 7 days, announcements 30, parentFeedback 30, adminAlerts 14.
- Phone-side history (app notification list) is stored on the phone only.

**Pushes:** helpers in `functions/src/parentPush.ts` (`sectionParentTokens`,
`classesParentTokens`, `allParentTokens`, `tokensForParentIds`, `staffTokens`,
`pushToTokens`). Staff tokens are on `staff/{id}`, parent tokens on `parents/{id}`.
On Android the **channel** decides the sound, not the message: a push with its own sound needs its own
channel in the app's `notification_service.dart`, the same id on the server, and the sound file listed in
`android/app/src/main/res/raw/keep.xml` (release builds delete unlisted ones). Check: `src/test/wrongBusAlert.test.ts`.

**Never hard-code the school.** The platform is sold to other schools, one Firebase
project each. School name, logo, contact, ID prefix (SVV → SVVP0001, SVVF01, SVVSP001…),
school location and school stop come from the School Profile (`app_settings/school`,
page `/school-profile`): `useSchoolProfile()` / `getIdPrefix()` in
`src/lib/schoolProfileService.ts`, `loadSchoolProfile()` in `functions/src/schoolProfile.ts`,
`SchoolProfileService.current` in the Flutter app. Shared logic and the SVV fallback live
in `functions/src/schoolProfileLogic.ts`. Admin usernames and the fee OTP email are
functions params in `functions/.env.<projectId>`, never Firestore.

**School license (pause switch).** `license/current` (read-only for clients; only the
seller console writes it). Logic in `functions/src/licenseLogic.ts`. Every new callable
must start with `await assertServiceOn();` and every new trigger/schedule that sends
pushes with `if (!(await serviceIsOn())) return;` (`functions/src/license.ts`). The
website gates in `AppLayout` (`useLicenseStatus`), the app in `main.dart` (`LicenseService`).

**Seller console** (`seller-console/`, separate static app, see its README): the seller's
dashboard for all schools' licenses, using Google sign-in + Firestore REST as project
owner. Dev `npm run console:dev` (port 8091, `?demo` for made-up data), build
`npm run console:build` → `dist-console/`, type-check `npx tsc --noEmit -p tsconfig.console.json`.
History goes to `license/current/events`. Logic and tests: `seller-console/src/lib/consoleLogic.ts`,
`src/test/sellerConsole.test.ts`.

## Main Firestore collections

`students` (class in `classApplyingFor`, `section`, bus in `vanNumber`, `parentId`),
`parents`, `staff`, `buses` (+ `previousNumbers` after a rename), `routes`, `busStops`,
`assignments`, `homeworks`, `announcements`, `academicCalendar`, `parentFeedback`,
`adminAlerts` (wrong-bus boarding, id `wb_<student>_<bus>_<yyyymmdd>`), `pickups` (`verifiedBy` card | passcode),
`pickupCodes` + `pickupCodeGuard` (one-time pickup passcodes, server only: `functions/src/pickupCodes.ts`; pickup is for SVV only, see `hasPickup`),
`attendanceScans`, `dailyAttendance`, `feeStructure`, `feeBills` (+ numbers/counters/OTP;
edits only through the OTP Cloud Function), `stockItems`, `stockTransactions`,
`adminUsers`, `app_settings/global`.

Renaming a bus must also update students: see `src/lib/busRename.ts`.

## Commands

`node_modules/.bin` links lack execute permission here, so call the tools through node:

```bash
npm run dev                                   # or start the "web" config in .claude/launch.json (port 8080)
node node_modules/vitest/vitest.mjs run       # all website tests
node node_modules/vitest/vitest.mjs run src/test/feedback.test.ts
node node_modules/eslint/bin/eslint.js <files>
npx tsc --noEmit -p tsconfig.app.json         # has older unrelated errors; check only your files
node node_modules/vite/bin/vite.js build      # production build check
cd functions && npm run build                 # compile functions to functions/lib
```

Deploy (production — **ask the user first, every time**, and deploy only the
functions you changed):

```bash
node functions/node_modules/firebase-tools/lib/bin/firebase.js deploy --only functions:purgeOldHomework
```

The `firebase` CLI is not on PATH; use the path above from the repo root.

Website (Hosting only, never functions or rules; also **ask first**). Settings come from
`.env.<projectId>` (SVV uses `.env`); the script refuses settings that belong to another
project. Start with `--build-only`, then a `--preview` link, then live:

```bash
npm run deploy:web -- agenticai-recuitment --build-only
npm run deploy:web -- agenticai-recuitment --preview test   # temporary link, 7 days
npm run deploy:web -- agenticai-recuitment                  # live; asks to type the project id
```

Local check with the same rules: start the `hosting` config in `.claude/launch.json`
(Hosting emulator on port 5055, serves `dist/`).

## Before you finish a website change

1. Tests and eslint pass for the files you touched; `vite build` succeeds.
2. Look at it in the browser preview. The portal needs an admin login — ask the
   user to sign in in the browser pane; never type credentials yourself.
3. If the data shape changed, check whether `schoolgate_app/` reads it too.
4. Do not touch the fee files the user is working on separately
   (`src/pages/FeeStructure.tsx`, `src/components/fees/FeeConfiguration.tsx`)
   unless asked, and do not commit them with other work.
5. Commit or push only when the user asks.
