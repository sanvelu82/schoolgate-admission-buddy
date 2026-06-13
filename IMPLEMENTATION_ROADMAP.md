# Flutter Apps Implementation Roadmap

## Overview
Building Flutter Android apps for Schoolgate: parent tracking + driver management ecosystem.

## Completed ✅

### Folder Structure
- [x] parent_app/ with lib, models, services, screens
- [x] driver_app/ with lib, models, services, screens
- [x] Android configuration files
- [x] Model classes (Student, Route, BusLocation, etc.)
- [x] Auth services (PIN-based - stub)
- [x] Firebase services (Firestore/RT DB)
- [x] Login screens (UI complete)
- [x] Home screens with tabs (stubs)
- [x] pubspec.yaml with dependencies
- [x] Documentation

## In Progress 🔄

### Firebase Integration (NEXT)
- [ ] Firebase credentials configuration
- [ ] PIN authentication implementation
  - Parent: Parent_ID + last 6 phone digits
  - Driver: Driver_ID + 6-digit PIN
- [ ] Firestore query testing
- [ ] Realtime Database subscription testing

### Parent App Features
- [ ] **Tracking Module**
  - [ ] Maps integration (Google Maps)
  - [ ] Route polyline display
  - [ ] Real-time bus location marker
  - [ ] ETA calculation
  - [ ] Student selector

- [ ] **Academics Module (Extensible)**
  - [ ] Assignments list
  - [ ] Grades dashboard
  - [ ] Attendance calendar
  - [ ] Teacher messages
  - [ ] Report cards

### Driver App Features
- [ ] **Route Management**
  - [ ] Display assigned route
  - [ ] Show stops in order
  - [ ] Display student list per stop
  
- [ ] **GPS Tracking**
  - [ ] Real-time location upload
  - [ ] Background tracking (Workmanager)
  - [ ] Battery optimization
  
- [ ] **Student Management**
  - [ ] Mark pickup/drop-off
  - [ ] Student attendance
  - [ ] Photos verification

## Planned 📋

### Phase 2: Production Ready
- Real-time notifications
- Offline support
- Geofencing for auto pickup
- Route optimization
- Analytics
- Crash reporting

### Phase 3: Admin Integration
- Admin app Firebase sync
- Route balance adjustments
- Student assignment updates
- Driver performance metrics

## Critical TODO Comments in Code

Search for `TODO:` in:
1. `auth_service.dart` - PIN validation logic
2. `firebase_service.dart` - Query implementations
3. `home_screen.dart` - Tracking/Academics screens
4. `firebase_options.dart` - Update with real credentials

## Quick Start Commands

```bash
# Parent App
cd parent_app
flutter pub get
flutter run

# Driver App
cd driver_app
flutter pub get
flutter run
```

## Integration Points

### Admin ↔ Parent/Driver Apps
- Routes created in Admin → Displayed in Parent/Driver apps
- GPS from Driver → Parent sees real-time location
- Student assignments updated in Admin → Parent/Driver see realtime

### Parent App ↔ Driver App
- Shared bus tracking data
- Shared route information
- Independent authentication

### Firebase Collections Sync
```
Admin App (Write)          Parent/Driver Apps (Read)
├── routes             ←→  routes
├── stops              ←→  stops
├── buses              ←→  buses
├── assignments        ←→  assignments
└── (none)             ←   busLocations* (*Driver writes)
```

## Performance Considerations

- Route polyline caching (decoded once)
- Pagination for assignments list
- Background GPS optimization
- Realtime DB connection limits

## Security Notes

- PIN stored in Firestore (hash in production)
- JWT tokens for API calls (future)
- Geofencing validation server-side
- Location history archived weekly

---
**Last Updated**: Current Session
**Status**: MVP Structure Complete - Ready for Firebase Implementation
