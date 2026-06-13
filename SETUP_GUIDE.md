# SchoolGate - Full Setup Guide

This project consists of three main applications:
1. **Main Admin App** (`/`) - Admin dashboard for managing buses, stops, routes
2. **Parent App** (`/parent-app`) - Parent tracking app for monitoring bus location
3. **Driver App** (`/driver-app`) - Driver app for sharing location and managing routes

## Prerequisites

- Node.js 18+
- Bun (recommended) or npm
- Firebase project with Firestore and Realtime Database

## Firestore Collection Structure

### 1. Collection: `parents`
Used for parent authentication and tracking.

```firestore
parents/
  {docId}/
    parentId: string          // Unique parent ID (from admission form)
    name: string              // Parent name
    email: string             // Parent email
    phone: string             // Parent phone (last 6 digits = PIN)
    studentIds: string[]      // Array of student IDs assigned to this parent
```

### 2. Collection: `drivers`
Used for driver authentication.

```firestore
drivers/
  {docId}/
    driverId: string          // Unique driver ID
    name: string              // Driver name
    email: string             // Driver email
    phone: string             // Driver phone
    pin: string               // 6-digit PIN
    busId: string             // Assigned bus ID
    busNumber: string         // Bus registration number
```

### 3. Collection: `routes`
Stores route information with encoding polyline.

```firestore
routes/
  {docId}/
    routeName: string                  // e.g., "Route A1"
    busId: string                      // Reference to bus
    busNumber: string                  // Bus registration number
    stops: RouteStop[]                 // Array of stops
    encodedPolyline: string            // Google polyline format (from admin app)
    totalDistanceKm: number            // Total distance
    totalDurationMin: number           // Total estimated duration
    departureTime: string              // e.g., "08:00"
    tripType: string                   // "morning" | "evening" | "both"
    isActive: boolean                  // Is this route active?
```

### 4. Collection: `busLocations`
Real-time bus location tracking (updated frequently).

```firestore
busLocations/
  {docId}/
    busId: string              // Bus ID
    lat: number                // Current latitude
    lng: number                // Current longitude
    timestamp: number          // Last update timestamp
    speed: number              // Speed in km/h (optional)
```

## Running the Applications

### Main Admin App

```bash
# Install dependencies
bun install
# or npm install

# Run development server (port 5173)
bun dev
# or npm run dev
```

### Parent App

```bash
cd parent-app

# Install dependencies
bun install
# or npm install

# Run development server (port 5174)
bun dev
# or npm run dev
```

### Driver App

```bash
cd driver-app

# Install dependencies
bun install
# or npm install

# Run development server (port 5175)
bun dev
# or npm run dev
```

## Authentication

### Parents
- **Username**: Parent ID (from admission form)
- **PIN**: Last 6 digits of phone number

Example:
- Parent ID: `P001`
- Phone: `9876543210`
- PIN: `543210`

### Drivers
- **Username**: Driver ID
- **PIN**: 6-digit PIN from database

Example:
- Driver ID: `D001`
- PIN: `123456`

## Features Implemented

### Parent App ✅
- [x] Role-based login (Parent ID + PIN)
- [x] View assigned student's bus route on map
- [x] Display current bus location
- [x] Route information (distance, duration, stops)
- [x] Poll for location updates (5-second interval)
- [ ] WebSocket for real-time updates (coming next)

### Driver App ✅
- [x] Role-based login (Driver ID + PIN)
- [x] View assigned route on map
- [x] Display current location with accuracy circle
- [x] Duty status management (Start/End Duty)
- [x] Geolocation tracking when on duty
- [x] Speed display
- [ ] WebSocket to upload location updates (coming next)

### Admin App ✅
- [x] Route editor with fullscreen map
- [x] Auto-calculated distance and duration
- [x] Encoded polyline storage
- [x] Stop relocation with recalculation
- [x] Live metrics preview
- [x] Timeout protection on route calculations

## Next Steps

### 1. Set Up Firestore Data
Create test data in Firestore:
```javascript
// Add sample parent
{
  parentId: "P001",
  name: "John Doe",
  email: "john@example.com",
  phone: "9876543210",
  studentIds: ["S001"]
}

// Add sample driver
{
  driverId: "D001",
  name: "Driver Ahmed",
  email: "driver@example.com",
  phone: "9876543211",
  pin: "123456",
  busId: "BUS01",
  busNumber: "TN-08-AB-1234"
}

// Add sample route (copy from admin app after creating one)
{
  routeName: "Route A1",
  busId: "BUS01",
  busNumber: "TN-08-AB-1234",
  stops: [...],
  encodedPolyline: "...",
  totalDistanceKm: 25.5,
  totalDurationMin: 45,
  departureTime: "08:00",
  tripType: "morning",
  isActive: true
}
```

### 2. Configure Firebase in Both Apps
Currently using shared Firebase config. Verify it's correct in:
- `parent-app/src/lib/firebase.ts`
- `driver-app/src/lib/firebase.ts`

### 3. Implement WebSocket Connection
- Create WebSocket server for real-time location updates
- Driver app sends location updates to server
- Server broadcasts to parent app subscribers
- Alternative: Use Firebase Realtime Database for real-time sync

### 4. Enable Geolocation Permission
- Ask for geolocation permission when driver starts duty
- Handle permission denial gracefully

### 5. Production Deployment
- Build and deploy to Firebase Hosting/Vercel
- Set up SSL certificates
- Configure CORS for WebSocket

## Troubleshooting

### Authentication not working
- Check Firestore collection names match exactly
- Verify parent PIN is last 6 digits of phone

### Map not showing
- Ensure encoded polyline is valid (from admin app)
- Check browser console for decode errors

### Location not updating
- Check if driver app has geolocation permission
- Verify Firestore `busLocations` collection exists
- Check browser location services are enabled

### WebSocket connection failing
- Verify server is running and accessible
- Check firewall/network settings
- Look for CORS configuration issues

## File Structure

```
schoolgate-admission-buddy/
├── (admin app files)
├── parent-app/
│   ├── src/
│   │   ├── lib/
│   │   │   ├── firebase.ts
│   │   │   ├── auth.ts
│   │   │   ├── polyline.ts
│   │   │   └── routeService.ts
│   │   ├── pages/
│   │   │   ├── Login.tsx
│   │   │   └── Dashboard.tsx
│   │   ├── components/
│   │   │   └── BusTrackingMap.tsx
│   │   ├── App.tsx
│   │   └── main.tsx
│   ├── package.json
│   ├── vite.config.ts
│   └── README.md
└── driver-app/
    ├── src/
    │   ├── lib/
    │   │   ├── firebase.ts
    │   │   ├── auth.ts
    │   │   ├── polyline.ts
    │   │   └── routeService.ts
    │   ├── pages/
    │   │   ├── Login.tsx
    │   │   └── Dashboard.tsx
    │   ├── components/
    │   │   └── DriverRouteMap.tsx
    │   ├── App.tsx
    │   └── main.tsx
    ├── package.json
    ├── vite.config.ts
    └── README.md
```

## API Integration

### For WebSocket Implementation
You'll need a backend server (Node.js with Socket.io, Python with Flask, etc.) to:
1. Accept location updates from driver app
2. Broadcast to parent app subscribers
3. Store location history
4. Handle disconnections

Or use Firebase Realtime Database for serverless solution.
