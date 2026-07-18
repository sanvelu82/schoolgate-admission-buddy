# Schoolgate App - Flutter

Single unified Flutter Android app with role-based login for Parents and Drivers.

## Project Structure

```
lib/
├── main.dart                    # Entry point with role-based routing
├── firebase_options.dart        # Firebase configuration
├── models/                      # All data models
│   ├── auth_user.dart
│   ├── student.dart
│   ├── route.dart
│   ├── bus_location.dart
│   ├── bus.dart
│   ├── stop.dart
│   ├── assignment.dart
│   └── index.dart
├── services/                    # Firebase & Auth services
│   ├── auth_service.dart        # Role-based authentication
│   ├── firebase_service.dart    # Firestore & Realtime DB
│   └── index.dart
├── screens/                     # Unified screens
│   ├── login_screen.dart        # Role selector + login
│   ├── parent_home_screen.dart  # Parent: Tracking, Academics, Profile
│   ├── driver_home_screen.dart  # Driver: Route, Students, Profile
│   └── index.dart
└── widgets/                     # Reusable UI components
```

## Features

### Login Screen
- ✅ Role selector (Parent / Driver)
- ✅ ID + PIN authentication
- ✅ Dynamic labels based on role

### Parent App Features
- 📍 **Tracking Module**: Real-time bus tracking with route visualization
- 📚 **Academics Module**: Assignments, grades, attendance (extensible)
- 👤 **Profile**: Parent info and settings

### Driver App Features
- 📍 **Route Management**: View assigned route and stops
- 👥 **Student List**: Manage pickups and drop-offs
- 🎯 **GPS Tracking**: Activate/deactivate GPS tracking
- 👤 **Profile**: Driver info and settings

## Authentication

### Parent Login
- **ID**: Unique Parent Identifier
- **PIN**: Last 6 digits of phone number

### Driver Login
- **ID**: Unique Driver Identifier
- **PIN**: 6-digit numeric PIN

## Firebase Integration

- **Project**: `schoolgate-6e0fa`
- **Database**: Asia Southeast 1 (asia-southeast1)
- **Collections**: routes, stops, buses, assignments, parents, drivers, students
- **Real-time DB**: `busLocations/{busId}` for live tracking

## Setup

1. **Install Flutter**: `3.1+`
2. **Get Dependencies**:
   ```bash
   flutter pub get
   ```

3. **Configure Firebase**:
   - Update `firebase_options.dart` with your Firebase credentials
   - Update Google Maps API key in `android/app/AndroidManifest.xml`

4. **Run App**:
   ```bash
   flutter run
   ```

## Architecture

The app uses a single codebase with role-based routing:

1. **Login Screen** → Select role (Parent/Driver)
2. **AuthService** → Validates PIN and sets user role
3. **Main App** → Routes to `ParentHomeScreen` or `DriverHomeScreen`
4. **Shared Services** → Both roles use same Firebase service

## Next Steps

1. Implement PIN authentication (`auth_service.dart`)
2. Connect Firebase queries (`firebase_service.dart`)
3. Integrate Google Maps for tracking
4. Add GPS background tracking for drivers
5. Implement real-time location updates
