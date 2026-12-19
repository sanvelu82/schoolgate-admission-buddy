# Danube Console (seller console)

Your private dashboard for every school: start trials, start or extend paid
plans, record payments, and pause or resume a school. It is a static page with
no server and no secret. You sign in with the Google account that **owns** the
schools' Firebase projects, and the page talks to each project's Firestore
directly with your sign-in. Nobody else can change a license, because the
Firestore rules don't let any app or website write it.

- Try it without signing in: open the console with `?demo` at the end of the
  address (for example `http://localhost:8091/?demo`). The schools are made up,
  and changes disappear when you reload.

## What it reads and writes in each school's project

| Path | What |
| --- | --- |
| `license/current` | plan (`trial` / `paid`), `validUntil`, `graceDays`, `paused`, `pauseReason`, `support` contact, `updatedAt`, `updatedBy` |
| `license/current/events` | history: trial started, plan extended, payment (amount, reference, paid on), paused, resumed |
| `app_settings/school` | read only: the school's name |
| `students`, `staff`, `buses`, `adminDevices` | read only: counts and the admin's last activity |

A project shows up as a school once it has a School Profile or a license.
Your other Firebase projects are listed under "Other Firebase projects", each
with a **Start trial** button.

SVV's own project (`agenticai-recuitment`) has no license and never pauses. The
console shows it as "Own school" without any buttons.

## One-time setup: Google sign-in

Do this once in Google Cloud, signed in as the account that owns the schools'
Firebase projects.

1. Open <https://console.cloud.google.com/> and choose (or create) a project
   for the console, for example `danube-console`.
2. **APIs & Services → Library**: enable **Cloud Firestore API** and
   **Firebase Management API**.
3. **APIs & Services → OAuth consent screen**: choose **External**, app name
   "Danube Console", and your email as support and developer contact. Leave it
   in **Testing**, and under **Test users** add your own Google account.
   (Testing mode is enough, because you are the only user.)
4. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**, name "Danube Console".
   - **Authorized JavaScript origins**: `http://localhost:8091` and
     `https://console.svvhitech.in` (or the address you will use).
   - No redirect URIs are needed.
5. Copy the **Client ID** (it ends in `.apps.googleusercontent.com`). It is not
   a secret. Put it in `seller-console/.env.local`:

   ```
   VITE_CONSOLE_GOOGLE_CLIENT_ID=1234567890-abc.apps.googleusercontent.com
   ```

Sign-in lasts one hour, and the token is gone when you close the tab.

## Run it locally

```bash
npm run console:dev        # http://localhost:8091  (add ?demo for the demo)
```

## Put it online (Vercel)

1. In Vercel, **Add New → Project** and import this same repository a second time.
2. Settings:
   - **Root Directory**: leave as the repository root (the console uses shared code in `functions/src` and `src`).
   - **Build Command**: `npm run console:build`
   - **Output Directory**: `dist-console`
   - **Environment Variable**: `VITE_CONSOLE_GOOGLE_CLIENT_ID` = your client ID.
3. **Domains**: add `console.svvhitech.in`, and at your DNS provider add a
   CNAME record `console` → `cname.vercel-dns.com`.
4. Make sure that address is in the OAuth client's **Authorized JavaScript origins** (step 4 above).

The page asks search engines not to index it. Even if someone finds the
address, they can only sign in to their own Google account, which doesn't own
your projects.

## Setting up a new school (where the console fits)

1. Create the school's Firebase project with the same Google account.
2. Deploy the rules and functions, and put the website and app online for it.
3. Open the console. The project appears under "Other Firebase projects" (or as
   "Not activated" once the school has saved its School Profile). Press
   **Start trial**.
4. When the school pays: **Start paid** (or **Extend plan**), with the payment
   details.
5. If you need to stop everything at once, press **Pause now** and write the reason.
   The school's portal, app and notifications stop within about a minute.
   **Resume** starts them again.

## Files

- `src/lib/consoleLogic.ts`: plan dates in India time, dashboard counts, and
  what each button changes (`planLicenseChange`). Tested in `src/test/sellerConsole.test.ts`.
- `src/lib/firestoreRest.ts`: a small Firestore REST client.
- `src/lib/backend.ts`: real (Google) and demo data.
- `src/lib/googleAuth.ts`: Google sign-in.
- `src/components/*`: the screens.
- The license rules themselves (when a school counts as paused) are in
  `functions/src/licenseLogic.ts`, the same code the schools' portal, app and
  functions use.
