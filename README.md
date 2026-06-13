# Sri Vinayaga Vidyalaya EMIS Portal

School administration portal for admissions, fees, transport, faculty, attendance, and stock management.

## Local Development

Requirements:
- Node.js 18+
- npm

Setup:
```sh
npm install
npm run dev
```

Build:
```sh
npm run build
npm run preview
```

Test:
```sh
npm run test
```

## Tech Stack

- React + TypeScript
- Vite
- Tailwind CSS
- shadcn/ui
- Firebase (Firestore)
- Playwright + Vitest

## Main Routes

- `/` Dashboard
- `/admission` Admission
- `/students` Students
- `/fees` Fee Management
- `/transport` Transport
- `/stock` Stock Management
- `/faculty` Faculty

## Notes

- Authentication currently uses single-admin credentials for demo mode.
- QR scanner is enabled in stock distribution for multi-student issue flow.
