# Live Tracking Application

This is a Flutter application designed for live tracking, featuring a driver dashboard and real-time location updates.

## Project Structure

- **lib/**: Contains the main application code.
  - **main.dart**: Entry point of the application.
  - **app.dart**: Sets up the main application structure and theme.
  - **routing/**: Contains routing logic.
    - **app_router.dart**: Manages navigation and routing.
    - **route_names.dart**: Defines route names for navigation.
  - **features/**: Contains different features of the application.
    - **driver_dashboard/**: Contains the driver dashboard feature.
      - **presentation/**: UI components for the driver dashboard.
        - **driver_dashboard_page.dart**: Main UI for the driver dashboard.
        - **widgets/**: Contains reusable widgets for the dashboard.
          - **trip_status_card.dart**: Displays trip status information.
      - **data/**: Data handling for the driver dashboard.
        - **driver_repository.dart**: Handles data operations related to the driver.
    - **live_tracking/**: Contains the live tracking feature.
      - **presentation/**: UI components for live tracking.
        - **live_tracking_page.dart**: Main UI for live tracking.
      - **services/**: Services related to live tracking.
        - **location_service.dart**: Manages location tracking and updates.
  - **shared/**: Contains shared widgets across the application.
    - **widgets/**: Reusable widgets.
      - **app_scaffold.dart**: Common layout structure for the application.

- **test/**: Contains unit tests for the application.
  - **app_test.dart**: Tests for core functionality.

- **SVVSmart/**: A separate project folder that is not part of this application.

## Setup Instructions

1. Clone the repository:
   ```
   git clone <repository-url>
   ```

2. Navigate to the project directory:
   ```
   cd live_tracking_app
   ```

3. Install dependencies:
   ```
   flutter pub get
   ```

4. Run the application:
   ```
   flutter run
   ```

## Features

- **Driver Dashboard**: A comprehensive dashboard for drivers to view their trip details and status.
- **Live Tracking**: Real-time tracking of the driver's location and route.

## Contribution

Contributions are welcome! Please open an issue or submit a pull request for any enhancements or bug fixes.

## License

This project is licensed under the MIT License. See the LICENSE file for details.