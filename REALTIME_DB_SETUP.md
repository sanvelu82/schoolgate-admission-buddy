# Firebase Realtime Database Setup

## What's Implemented

The parent and driver apps now use **Firebase Realtime Database** for real-time location updates instead of polling.

### How It Works

1. **Driver App** → Captures geolocation when driver goes "On Duty"
2. **Driver App** → Uploads location to Firebase Realtime DB every 2 seconds at `busLocations/{busId}`
3. **Parent App** → Subscribes to location changes in real-time via Firebase listeners
4. **Parent App** → Updates map instantly as driver location changes

## Firebase Realtime Database Structure

```
realtime-db/
  busLocations/
    {busId}/
      lat: number           // Latitude
      lng: number           // Longitude
      timestamp: number     // Unix timestamp
      speed: number         // Speed in km/h (optional)
      accuracy: number      // GPS accuracy (optional)
```

## Configuration Required

### 1. Enable Realtime Database in Firebase Console

1. Go to [Firebase Console](https://console.firebase.google.com)
2. Select your project: `schoolgate-6e0fa`
3. Go to **Realtime Database** in the left sidebar
4. Click **Create Database**
5. Start in **test mode** (for development)
6. Select region: **asia-southeast1** (Singapore)
7. Copy the database URL from the console

### 2. Update Database URL

If your database URL is different, update it in both apps:

- `parent-app/src/lib/realtimeDb.ts`
- `driver-app/src/lib/realtimeDb.ts`

Change this line:
```typescript
databaseURL: "https://schoolgate-6e0fa-default-rtdb.asia-southeast1.firebaseio.com",
```

### 3. Set Firebase Security Rules (Important for Production)

In Firebase Console → Realtime Database → Rules, set:

```json
{
  "rules": {
    "busLocations": {
      "$busId": {
        ".read": true,
        ".write": "auth.uid != null"
      }
    }
  }
}
```

This allows:
- Anyone to read bus locations (parents can view)
- Only authenticated users to write (drivers only)

## Features Implemented

### Driver App
- ✅ Captures device location in real-time
- ✅ Uploads every 2 seconds when on duty
- ✅ Stops uploading when going off duty
- ✅ Clears location from database when ending shift
- ✅ Shows "seconds ago" for last update
- ✅ Displays speed and GPS accuracy
- ✅ Handles geolocation permission errors

### Parent App
- ✅ Real-time listener subscription (no polling)
- ✅ Instant updates when driver location changes
- ✅ Shows connection status (spinning indicator while connecting)
- ✅ Shows "last updated" time
- ✅ Displays "Bus Active" vs "Bus Not Active" status
- ✅ Automatically unsubscribes when switching students
- ✅ Clean cleanup on logout

## Data Flow Diagram

```
Driver App                Firebase Realtime DB           Parent App
─────────────            ──────────────────────         ──────────
Get Location              
(Geolocation API)
    ↓
Capture Position (2s interval)
    ↓
Upload to DB             ← UPDATE busLocations/{busId} ← 
                                      ↓
                         LISTEN for changes
                                      ↓
                         Real-time update via callback
                                      ↓
                              Update Map & UI
```

## Testing the Real-Time Updates

### Step 1: Create Test Data in Firestore
```javascript
// drivers collection
{
  driverId: "D001",
  name: "Test Driver",
  email: "driver@test.com",
  phone: "9876543210",
  pin: "123456",
  busId: "BUS01",
  busNumber: "TN-08-AB-1234"
}

// parents collection
{
  parentId: "P001",
  name: "Test Parent",
  email: "parent@test.com",
  phone: "9876543211",
  studentIds: ["S001"]
}

// routes collection
{
  routeName: "Route A1",
  busId: "BUS01",
  busNumber: "TN-08-AB-1234",
  stops: [],  // Add your stops
  encodedPolyline: "...",  // Add encoded polyline from admin app
  totalDistanceKm: 25.5,
  totalDurationMin: 45,
  departureTime: "08:00",
  tripType: "morning",
  isActive: true
}
```

### Step 2: Run Both Apps
```bash
# Terminal 1 - Parent App
cd parent-app && bun dev

# Terminal 2 - Driver App
cd driver-app && bun dev
```

### Step 3: Test the Flow
1. **Login to Parent App**: Parent ID `P001`, PIN `543210` (last 6 of phone)
2. **Login to Driver App**: Driver ID `D001`, PIN `123456`
3. **Driver**: Click "Start Duty" (grant geolocation permission)
4. **Parent**: See bus location appear on map in real-time
5. **Driver**: Move around and see location update every 2 seconds
6. **Parent**: Watch location update instantly

## Performance Considerations

- **Update Frequency**: Every 2 seconds (driver uploads)
- **Connection Type**: Uses Firebase's persistent connection
- **Data Bandwidth**: ~200 bytes per update per bus
- **Scalability**: Firebase handles 100,000+ concurrent connections

## Troubleshooting

### "Permission denied" error
- **Cause**: Could not authenticate with Firebase
- **Fix**: Check Firebase config and security rules

### "Database URL not valid"
- **Cause**: Incorrect databaseURL in realtimeDb.ts
- **Fix**: Copy correct URL from Firebase Console

### Location not updating
- **Cause**: Geolocation permission not granted
- **Fix**: Check browser/device location settings and grant permission

### Parent not seeing driver location
- **Cause**: Real-time listener not subscribed
- **Fix**: Check browser console for errors, ensure busId is correct

## Next Steps

1. ✅ Set up Firebase Realtime Database
2. ✅ Implement location uploads (driver) and listeners (parent)
3. ⏭️ **Production Deployment**:
   - Set up SSL/TLS certificates
   - Configure proper Firebase Security Rules
   - Set up error tracking (Sentry, etc.)
   - Test with multiple drivers simultaneously

4. ⏭️ **Mobile App Versions**:
   - React Native for iOS/Android
   - Native geolocation APIs
   - Background location tracking (advanced)

## References

- [Firebase Realtime Database Docs](https://firebase.google.com/docs/database)
- [Firebase Security Rules](https://firebase.google.com/docs/database/security)
- [Geolocation API Docs](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation_API)
