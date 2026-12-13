# Dashboard development

The React dashboard is in src. The FastAPI server serves the included dist folder.
The upload page posts image or video pairs to /api/v1/analyze. The station
registry uses paged API calls and listens for updates through WebSockets.

- src/pages/DashboardPage.tsx contains the paired classifier comparison.
- src/pages/ParticlesPage.tsx contains station filters, paging and record removal.
- src/api/client.ts and contracts.ts define the API client and response types.
- src/mocks contains older test fixtures. The running application uses FastAPI.

For a fresh local build run npm ci and npm run build, then start FastAPI.
The included dist directory is the supplied dashboard build with the updated
components compiled into it. Keep dist available when starting the server.
