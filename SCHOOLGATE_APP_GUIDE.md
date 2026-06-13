# Schoolgate Unified App - Setup & Configuration Guide

## Project Overview

**Schoolgate** is a unified Flutter Android app that serves both parents and drivers with role-based authentication and dashboards.

```
Single App (schoolgate_app/)
├── Parent Role
│   ├── Real-time bus tracking
│   ├── Academic information
│   └── Student info
└── Driver Role
    ├── Route management
    ├── Student pickup/drop-off
    └── GPS location tracking
```

## Authentication System

```
┌──────────────────────────────────────────┐
│      Login (Unified Screen)              │
│  ┌────────────────────────────────────┐  │
│  │ Role Selector: Parent / Driver     │  │
│  │ ID Input                           │  │
│  │ PIN Input (6 digits)               │  │
│  └────────────────────────────────────┘  │
└──────────────────────────────────────────┘
          ↓
┌─────────────────────────┬────────────────────────┐
│   Parent Dashboard      │   Driver Dashboard     │
├─────────────────────────┼────────────────────────┤
│ • Map & Tracking        │ • Route Management     │
│ • Academics             │ • Student Status       │
│ • Profile & Settings    │ • GPS Toggle           │
└─────────────────────────┴────────────────────────┘
```

## Directory Structure

```
schoolgate_app/
├── lib/
│   ├── main.dart                      # App entry point with role routing
│   ├── firebase_options.dart          # Firebase config
│   ├── models/
│   │   ├── auth_user.dart             # Auth user model
│   │   ├── student.dart               # Student model (parent)
│   │   ├── route.dart                 # Route model
│   │   ├── bus_location.dart          # Real-time bus location
│   │   ├── bus.dart                   # Bus model (driver)
│   │   ├── stop.dart                  # Route stop (driver)
│   │   ├── assignment.dart            # Student/transport assignment
│   │   └── index.dart                 # Model exports
│   ├── services/
│   │   ├── auth_service.dart          # PIN-based auth (role-specific)
│   │   ├── firebase_service.dart      # Firestore/Realtime DB
│   │   └── index.dart                 # Service exports
│   ├── screens/
│   │   ├── login_screen.dart          # Role + ID + PIN
│   │   ├── parent_home_screen.dart    # Parent app screens
│   │   ├── driver_home_screen.dart    # Driver app screens
│   │   └── index.dart                 # Screen exports
│   └── widgets/                       # Reusable UI components
├── pubspec.yaml                       # Dependencies
├── README.md                          # App documentation
└── android/
    └── app/
        └── AndroidManifest.xml        # Permissions & configuration
```

## Dependencies

### Firebase
- `firebase_core`: Core Firebase SDK
- `firebase_firestore`: Document database
- `firebase_database`: Real-time database for live tracking

### Maps & Location
- `google_maps_flutter`: Map display
- `geolocator`: GPS location services
- `polyline`: Polyline encoding/decoding
- `location`: Location permissions

### Other
- `provider`: State management
- `shared_preferences`: Local storage
- `sqflite`: SQLite database
- `workmanager`: Background tasks (driver GPS)
- `http`: Network requests
- `intl`: Internationalization
- `uuid`: ID generation

## Firebase Collections

### routes
```json
{
  "id": "route_1",
  "name": "Downtown Express",
  "encodedPolyline": "encoded_string",
  "totalDistanceKm": 15.5,
  "totalDurationMin": 45
}
```

### stops
```json
{
  "id": "stop_1",
  "routeId": "route_1",
  "name": "Main Gate",
  "latitude": 40.7128,
  "longitude": -74.0060,
  "sequenceOrder": 1
}
```

### busLocations (Realtime DB)
```json
{
  "bus_1": {
    "latitude": 40.7128,
    "longitude": -74.0060,
    "heading": 180.0,
    "speed": 45.5,
    "timestamp": "2026-03-20T10:30:00Z"
  }
}
```

### students
```json
{
  "id": "student_1",
  "name": "John Doe",
  "grade": "5A",
  "parentId": "parent_1",
  "schoolId": "school_1"
}
```

### buses
```json
{
  "id": "bus_1",
  "registrationNumber": "KA01AB1234",
  "routeId": "route_1",
  "driverId": "driver_1"
}
```

### parents
```json
{
  "id": "parent_1",
  "name": "Jane Doe",
  "phone": "1234567890",
  "students": ["student_1"]
}
```

### drivers
```json
{
  "id": "driver_1",
  "name": "Jack Smith",
  "phone": "9876543210",
  "busId": "bus_1"
}
```

## Implementation Steps

### Phase 1: Setup (Current)
- [x] Project structure created
- [x] Models defined
- [x] Services scaffolded
- [x] UI screens created (stubs)
- [ ] Firebase credentials configured

### Phase 2: Authentication
- [ ] Implement `AuthService.loginWithPIN()`
- [ ] Add PIN validation against Firestore
- [ ] Store session tokens
- [ ] Implement logout

### Phase 3: Parent Features
- [ ] Query parent's students from Firestore
- [ ] Fetch student's assigned route
- [ ] Stream real-time bus location
- [ ] Display map with polyline
- [ ] Calculate ETA
- [ ] Show assignments & grades

### Phase 4: Driver Features
- [ ] Query driver's assigned bus
- [ ] Fetch today's route & stops
- [ ] Get student assignments for bus
- [ ] Implement GPS location service
- [ ] Upload location to Realtime DB
- [ ] Mark student status (picked_up, dropped_off)

### Phase 5: Polish
- [ ] Error handling
- [ ] Offline support
- [ ] Performance optimization
- [ ] Testing

## Configuration

### Firebase Setup
1. Get credentials from Firebase Console
2. Update `lib/firebase_options.dart`:
   ```dart
   static const FirebaseOptions android = FirebaseOptions(
     apiKey: 'YOUR_API_KEY',
     appId: 'YOUR_APP_ID',
     messagingSenderId: 'YOUR_SENDER_ID',
     projectId: 'schoolgate-6e0fa',
     databaseURL: 'https://schoolgate-6e0fa-default-rtdb.asia-southeast1.firebasedatabase.app',
     storageBucket: 'schoolgate-6e0fa.appspot.com',
   );
   ```

### Google Maps API
1. Get API key from Google Cloud Console
2. Update `android/app/AndroidManifest.xml`:
   ```xml
   <meta-data
     android:name="com.google.android.geo.API_KEY"
     android:value="YOUR_MAPS_API_KEY" />
   ```

## Development Commands

```bash
# Get dependencies
flutter pub get

# Run app
flutter run

# Run with debug logs
flutter run -v

# Build release APK
flutter build apk --release

# Build App Bundle (Google Play)
flutter build appbundle --release
```

## Key Screens

### Login Screen
- Role selector (Parent/Driver)
- ID input
- PIN input (max 6 digits)
- Dynamic labels based on role

### Parent Dashboard
- **Tracking Tab**: Bus location on map, route info, ETA
- **Academics Tab**: Assignments, grades, attendance
- **Profile Tab**: Student info, account settings

### Driver Dashboard
- **Route Tab**: Map with route polyline, stops list, GPS status
- **Students Tab**: Today's students, pickup confirmation, status updates
- **Profile Tab**: Driver info, vehicle details, settings

## TODO Comments in Code

Search for `TODO:` throughout codebase for implementation tasks:
- `AuthService`: PIN validation logic
- `FirebaseService`: Firestore query optimization
- `ParentHomeScreen`: Map integration
- `DriverHomeScreen`: GPS service setup

## Troubleshooting

### Firebase Connection
```
Error: Firestore is not initialized
Solution: Verify firebase_options.dart has correct projectId
```

### GPS Not Working
```
Error: Location permission denied
Solution: Check AndroidManifest.xml has location permissions
```

### Maps Blank
```
Error: Google Maps API key invalid
Solution: Verify API key in AndroidManifest.xml and Google Cloud Console
```

## Performance Tips

- Cache decoded polylines in local storage
- Limit real-time DB listener subscriptions
- Use pagination for student lists
- Optimize location update frequency (driver: every 10-15s)
- Archive location history weekly

## References

- [Flutter Docs](https://flutter.dev)
- [Firebase Firestore](https://firebase.google.com/docs/firestore)
- [Realtime Database](https://firebase.google.com/docs/database)
- [Google Maps Flutter](https://pub.dev/packages/google_maps_flutter)
- [Geolocator Package](https://pub.dev/packages/geolocator)
