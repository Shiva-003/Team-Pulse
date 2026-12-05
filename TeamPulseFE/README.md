# TeamPulse frontend

SvelteKit 5 single-page app (`adapter-static`, no SSR), TypeScript strict, Svelte 5 runes. See `../../ROADMAP.md`.

## Run

```bash
npm install
npm run dev        # http://localhost:5173, proxies /api/* to the services on ports 4001-4006
```

Start the backend first (`docker compose up -d --build` and `npm run seed` in `..`). Sign in with a seeded account such as
`alpha1@teampulse.local` / `ChangeMe123!`.

## Scripts

- `npm run check`: svelte-check (types and Svelte diagnostics)
- `npm run lint`: Prettier + ESLint (`npm run format` fixes formatting)
- `npm test`: Vitest + Testing Library
- `npm run build`: static site in `build/` (what goes to S3 + CloudFront)

## How it fits together

- **Same origin.** The browser only calls `/api/*`. Vite proxies by path locally; CloudFront -> ALB does it in AWS. That is what lets
  the httpOnly `SameSite=Strict` refresh cookie work with no CORS setup.
- **Tokens.** The access token lives only in memory (`services/session.ts`); the refresh token is an httpOnly cookie the page cannot
  read. A reload restores the session by calling `/auth/refresh`. A 401 triggers one shared refresh and one retry; if refresh is
  rejected the user is sent to login. Multi-tab safe via the Web Locks API.
- **Route guard.** `routes/+layout.ts` restores the session, then `utils/access.ts` decides allow/redirect. This hides screens; the
  backend still enforces roles on every endpoint.
- **Roles.** `utils/role.ts` holds the nav list; the sidebar and route rules both derive from it (Admin is admin-only).
- **Styling.** All colours, type, spacing and radii are CSS variables in `src/lib/styles/tokens.css` (draft, under review). Components
  never hard-code values.
- **Privacy in the UI.** Team figures arrive pre-filtered by the server; a team with too few contributors shows only an explanation. Individual
  standings are shown only to participants. Stores are cleared when nobody is signed in.
- **Notifications.** Polled every 30 s while the tab is visible (`store/notifications.svelte.ts`).

## Layout

`src/lib/{components,services,store,types,utils,validation,styles}` and `src/routes/*` as in `TeamPulseFE.md`. All pages are implemented (M9): dashboard, habits, challenges, challenge detail, analytics, notifications, admin, profile.
