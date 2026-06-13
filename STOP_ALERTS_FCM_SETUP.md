# Stop Alerts FCM Setup

This project now supports:
- Admin-configured stop alert groups in Transport -> Alert Groups
- Cloud Functions trigger on live bus location updates
- FCM push notifications to parent devices, including background/closed app delivery

## 1) Deploy Cloud Functions

From repository root:

```powershell
cd functions
npm install
npm run build
cd ..
firebase deploy --only functions
```

If you have not initialized Firebase CLI for this repo:

```powershell
firebase login
firebase use <your-firebase-project-id>
```

## 2) Parent App FCM Token Registration

The Flutter parent app now automatically:
- requests notification permission
- gets FCM token after parent login
- saves token to parent Firestore doc (`fcmToken`, `fcmTokens[]`)
- removes token on parent logout

## 3) Admin Configuration

In web app:
- Go to Transport Management -> Alert Groups
- Create a group:
  - select route
  - set trigger stop (example: A)
  - set target stops (example: B and C)
  - set cooldown
- Keep group active

## 4) Firestore Collections Used

- `stopAlertGroups`
  - `name`, `routeId`, `busId`, `triggerStopId`, `targetStopIds[]`, `cooldownMinutes`, `isActive`
- `parents`
  - `fcmToken`, `fcmTokens[]`, stop and bus assignment fields

## 5) Runtime State in Realtime DB

Cloud Function maintains:
- `alertRuntime/{routeId}`
  - last route progress
  - cooldown tracking per group-target pair

## 6) Notes

- Trigger logic is route-progress based (not generic proximity near school cluster).
- Alert sends only when bus crosses trigger stop progress and is near target stop radius.
- Cooldown avoids repeated spam notifications.
