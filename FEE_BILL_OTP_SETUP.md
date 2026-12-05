# Fee bills: edit / delete with email OTP, and no duplicate bills on Pay

## What changed

| Area | Files |
|---|---|
| OTP + edit/delete on the server | `functions/src/feeBills.ts`, `functions/src/feeLogic.ts`, export in `functions/src/index.ts`, `nodemailer` added to `functions/package.json` |
| Website edit/delete buttons + OTP dialog | `src/components/fees/FeeBillChangeDialog.tsx`, `src/pages/FeeStructure.tsx` |
| Duplicate-safe Pay, automatic bill numbers, bill-number search | `src/lib/feeService.ts` (`saveFeeBill`, `getSuggestedBillNumber`), `src/lib/feeBillLogic.ts`, `src/pages/FeeStructure.tsx` |
| Database rules | `firestore.rules` |
| Deploy always builds functions first | `firebase.json` (`predeploy`) |
| Tests | `src/test/feeBills.test.ts`, `src/test/feeBillChangeDialog.test.tsx` |

### How edit / delete works
1. Staff click ✏️ (edit) or 🗑 (delete) on a bill in **Collect Fee → Previous Receipts** or **History & Export**.
2. **Send OTP**: the Cloud Function `requestFeeBillOtp` makes a 6-digit code, saves only a salted SHA-256 hash in `feeBillOtps`, and emails the code to **Svvhitech2014@gmail.com**. The email says which bill, which student, the amount and who asked.
3. Staff type the code within **60 seconds** (the 60 seconds include the time the email takes to arrive). `confirmFeeBillChange` checks the code and makes the change **in the same database transaction**, so the change can't happen without a valid code.
4. Limits: 5 wrong tries per code; a new code replaces the old one; 30 s between sends; at most 5 codes per 15 minutes (shared across all staff, because every code goes to one mailbox).

### Balances after an edit or delete
- The website's Bal (₹) columns, the Collect Fee balances and the mobile app's Fees tab are all worked out live as *fee − sum of bills*. An edit or delete changes `feeBills` directly, so they update straight away.
- Each bill also stores the "due before payment" and "balance after" figures that appear on the printed receipt and in the CSV. After an edit or delete, the server recalculates those figures for that bill and every later bill of the same student. Earlier bills don't change.
- **Delete** removes the bill from `feeBills`, so older app versions also stop counting it. A full copy of the old values is kept in **`feeBillAudit`**. Edits are also recorded there with old values, new values, who did it, when, and the reason entered. There's no screen for the audit log yet; view it in Firebase Console → Firestore → `feeBillAudit`.

### Duplicate bills on Pay
Cause: the bill-number check ran *before* the button was disabled, so two quick clicks both passed it and both saved.
Fix:
- The button disables on the first click (checked synchronously), shows a spinner and "Saving payment…", and ignores further clicks.
- Each Pay attempt gets a random key that becomes the bill's document id. If the same attempt is sent again (double click, network retry, or pressing Pay again after a timeout), the save finds the existing bill and doesn't add a second one.
- Each bill number is reserved in `feeBillNumbers` in the same transaction as the bill. Two different saves can't both use number 5001 (`5001`, `05001` and `BL-5001` count as the same number).

### Automatic bill numbers and bill-number search
- **Collect Fee**: the Bill Number box is pre-filled with the next automatic number, starting at **10015**. Staff can type a different number, for example an old paper bill's number. A number another bill already uses is shown in red, and Pay stays off until it's changed.
- If the pre-filled number is left as it is, the bill takes the next free number when it's saved, so two people paying at the same time never get the same one. If someone else just took it, the message says which number was used.
- Typed numbers never move the automatic counter, so entering an old, lower number can't send later numbers backwards. Automatic numbering also skips any number already in use, typed ones included.
- The counter is a new document, `feeBillCounters/autoBillNumber` (`nextNumber`). It's created by the first automatic bill. Existing bills aren't renumbered or changed.
- **History & Export → Search by bill number** finds bills on any date. `10015`, `BL-10015` and part of a number (`1001`) all work. The usual print, edit and delete buttons appear on the results.

### Pending fee report (CSV)
**Pending Fees tab**: choose a class and a section (or all), then click **Download CSV**. You get one row per student with fee, paid and balance, worked out the same way as the Collect Fee screen.
- **Fee columns**: *Split up* gives academic, bus and total columns. *Total only* gives total fee, paid and balance.
- **Subtotal per class & section, and grand total**: on by default.
- **Bill-wise paid details**: puts every bill on the student's row, oldest first (Bill 1 No, Date, Academic Paid, Bus Paid, Total, Mode; then Bill 2 …).
- **Only students with a balance**: off by default, so everyone is listed.
- The file opens in Excel with names intact (it has a UTF-8 BOM and every cell is quoted). It's made in the browser from data the page has already loaded, so it adds no database reads and stores nothing.

### Edit Student Fee and old balance
**Edit Student Fee tab**: search a student to see their fee, what they've paid and their balance. You can then change the academic fee, bus fee, additional fees, scholarship or RTE amount, or enter an **old balance** (unpaid fee from earlier years) with an optional note.
- Old balance is stored on the student as `oldBalance` (with `oldBalanceNote`). It's added to the academic fee, so staff collect it in the Academic box on Collect Fee. Collect Fee, the receipt, the Pending Fees report and the mobile app's Fees tab all include it.
- Changing only the old balance leaves the rest of the fee as it is. Changing a fee part recalculates `totalFee` and `finalFee` with the admission form's formula.
- No OTP for now (planned later). Every save is logged in **`studentFeeAudit`** with old values, new values, who saved it and the reason.
- To make everything match, publish the website, deploy `confirmFeeBillChange` (its bill-balance recalculation now includes old balance), and release a new app build (the Fees tab change is in `schoolgate_app/lib/screens/student_detail_screen.dart`).

## Is it free?
- Your project **already runs deployed Cloud Functions** (admission, bus alerts, scheduled cleanup), and Firebase only allows that on the **Blaze (pay-as-you-go) plan**. So nothing new needs upgrading.
- The new functions fit easily in Blaze's free monthly allowance (2 million function calls; Firestore reads and writes are tiny here).
- Secret Manager: the 2 new secrets fit in the free allowance (6 secret versions per month). If you already store many other secrets, each extra version costs about US$0.06 a month.
- Gmail sending via an App Password is free (Gmail allows about 500 emails a day).

## What you need to do

> Never paste the App Password into chat, code or a file. Type it only into the `secrets:set` prompt below.

### 1. Create a no-reply Gmail and an App Password for it
Use a separate Gmail account only for sending, so the school's main account password is never involved. The OTP still goes **to** Svvhitech2014@gmail.com.
1. Create a new Gmail account, e.g. `svvschoolgate.noreply@gmail.com` (any free name).
2. In that new account: **Manage your Google Account → Security → 2-Step Verification**, and turn it on. App Passwords need it.
3. Search "App passwords" in the account settings, create one named `SchoolGate OTP`, and copy the 16-character code.

Emails arrive as **"SchoolGate OTP (No Reply)"** from that address. Nobody reads replies to it. To stop it sending, delete the App Password in that account.

### 2. Store the sender details as Functions secrets
Run these from the `functions` folder. Each `secrets:set` command asks you to type the value. It's stored in Google Secret Manager, not in the code.

```bash
cd functions
```
```bash
npx firebase-tools login
```
```bash
npx firebase-tools functions:secrets:set FEE_OTP_GMAIL_USER --project agenticai-recuitment
```
(enter the no-reply Gmail address, e.g. svvschoolgate.noreply@gmail.com)
```bash
npx firebase-tools functions:secrets:set FEE_OTP_GMAIL_APP_PASSWORD --project agenticai-recuitment
```
(paste the 16-character App Password of the no-reply account)

### 3. Deploy only the two new functions
```bash
npx firebase-tools deploy --only functions:requestFeeBillOtp,functions:confirmFeeBillChange --project agenticai-recuitment
```

### 4. Deploy the website
Publish the website the way you usually do (Vercel). Until the functions are deployed, the edit/delete dialog shows "The OTP service is not deployed yet."

### 5. Deploy the tighter database rules (recommended)
Your Firestore rules currently let anyone with the website's public config read and write everything. Without step 5, someone could still change bills directly and skip the OTP. The new rules block direct **edits and deletes** of `feeBills` from browsers and apps. Reading bills and creating new bills still work. Everything outside the fee-bill collections stays as open as it is now.
```bash
npx firebase-tools deploy --only firestore:rules --project agenticai-recuitment
```
Nothing in the website or the mobile app edits or deletes bills directly; the app only reads them. Admin scripts that use the Admin SDK aren't affected by rules.

### 6. Try it
Use a test bill, or edit a real bill and then change it back (both actions are logged in `feeBillAudit`). Click ✏️, change an amount, click **Send OTP**, check the inbox, enter the code and click **Verify & Save**. The Bal column should update immediately.

## Known limits
- The website has no Firebase Authentication. The server therefore can't verify *which* staff member asked, so the "Requested by" name in the email and audit log comes from the browser. The OTP sent to the school inbox is the real check.
- `functions/.env` is committed to git. It existed before this change and probably holds the Cloudinary keys. Consider moving those keys to Functions secrets and removing the file from git.
