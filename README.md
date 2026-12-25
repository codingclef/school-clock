# School Clock (수업 시계)

[한국어](README.ko.md) | **English**

A backend-free, high-legibility classroom countdown clock PWA for teachers. Designed to sit on a desk or lectern smartphone and show the current time to the second alongside the remaining class period — with zero backend, zero accounts, and full offline support.

- **Live App**: [school-clock-kappa.vercel.app](https://school-clock-kappa.vercel.app/)

## Key Features

- **High-Legibility Clock & Countdown**: Large 12-hour (AM/PM) or 24-hour display with Korean date, second-level countdown, iPhone landscape safe-area margins, and instant resync when returning from background.
- **Independent Orientation Control**: Toggle portrait/landscape clock rotation directly from the header regardless of the phone's OS rotation lock.
- **Shared Daily Schedules & Weekly Sets**: Organize daily timetables by school prefix (e.g., `[A학교] 45분`), mix multiple schools within a single Mon–Fri weekly set, and switch active sets safely without overwriting drafts.
- **Smart Period Handling**: Automatically displays pre-class, active period, explicit/automatic breaks, post-class, and empty-day states while blocking invalid or overlapping intervals.
- **Offline PWA & Device Ergonomics**: Installable static PWA with offline service-worker caching, light/dark/system themes, Screen Wake Lock re-acquisition, persistent storage request, and validated JSON backup/restore (`localStorage`).

## Local Development & Verification

Requires Node.js 20.19+ or 22.12+.

```bash
npm ci
npm run dev
```

Run unit tests, mobile E2E checks (Chromium 320px & WebKit 390px), and production build:

```bash
npx playwright install chromium webkit # first time only
npm test
npm run test:e2e
npm run build
npm run preview
```

GitHub Actions runs the same unit, Playwright E2E, and build checks on every push and pull request.

## Deployment & Storage

Deployed automatically on Vercel from `main` (`vercel.json` builds static Vite output to `dist/`). No environment variables or server APIs are required. All schedule data lives strictly in each device's `localStorage`; use **Settings Backup (JSON)** to move data between devices.

## Limitations

- No cross-device cloud sync or automatic backup (local-only by design).
- Weekend schedules, overnight periods crossing midnight, and drag-and-drop sorting are not supported.
- Screen Wake Lock availability depends on browser and OS policies; the clock itself continues running normally if released.
