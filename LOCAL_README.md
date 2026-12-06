# Run TeamPulse on your computer

Follow these steps in order. It takes about 15 minutes the first time.

## What you need

| Tool | Version | Check with |
|---|---|---|
| Node.js | 22 or newer | `node -v` |
| npm | comes with Node | `npm -v` |
| Docker | any recent one | `docker --version` |

Make sure Docker is **open and running**.

## The ports used

| What | Port |
|---|---|
| Web app (frontend) | 5173 |
| identity-service | 4001 |
| habit-service | 4002 |
| challenge-service | 4003 |
| event-tracking-service | 4004 |
| insight-service | 4005 |
| notification-service | 4006 |
| recommendation-service | 4007 |
| Postgres (from your computer) | **5433** |
| DynamoDB Local | 8000 |

Postgres uses 5433 on your computer on purpose, so it does not clash with a Postgres you may already have on 5432.

## Step 1. Install the packages

Open a terminal in the `TeamPulse` folder (the one with `docker-compose.yml`).

```bash
npm install
cd TeamPulseFE
npm install
cd ..
```

## Step 2. Create the `.env` file

Git Bash / macOS / Linux:

```bash
cp .env.example .env
```

PowerShell:

```powershell
Copy-Item .env.example .env
```

Open `.env` and change **`JWT_ACCESS_SECRET`** to any long random text (at least 16 characters). Example: `my-local-secret-123456789`. Leave the other values as they are.

## Step 3. Start the backend (Docker)

```bash
docker compose up -d --build
```

The first run downloads images and builds the seven services, so it can take a few minutes. When it finishes, check everything is running:

```bash
docker compose ps
```

You should see 9 containers: postgres, dynamodb and the seven services.

Quick health check (should print `"status":"ok"`):

```bash
curl http://localhost:4001/health
```

## Step 4. Add the demo data

```bash
npm run seed
```

This creates demo users and two teams. It is safe to run again.

## Step 5. Start the web app

```bash
cd TeamPulseFE
npm run dev
```

Open **http://localhost:5173** in your browser.

The web app sends every `/api/...` request to the right backend port by itself, so there is nothing else to set up.

## Step 6. Log in

Password for **all** demo users: `ChangeMe123!` (it comes from `SEED_DEFAULT_PASSWORD` in `.env`).

| Role | Email |
|---|---|
| Admin | `admin@teampulse.local` |
| Manager of Team Alpha | `manager.alpha@teampulse.local` |
| Manager of Team Beta | `manager.beta@teampulse.local` |
| Employee (Team Alpha, 6 people) | `alpha1@teampulse.local` ... `alpha6@teampulse.local` |
| Employee (Team Beta, 3 people) | `beta1@teampulse.local` ... `beta3@teampulse.local` |

## What to try

1. **Employee** (`alpha1`): open Habits, create a habit, press **Mark done**. See the streak on the Dashboard.
2. **Manager** (`manager.alpha`): create a challenge for Team Alpha. Open **Admin** to add or remove people on your team. Managers also have their own habits and can join challenges.
3. **Employee** again: join the challenge (joining alone gives no points), then open it and press **Mark today as done**. That adds one point for the day and you can see it on the leaderboard. Marking a matching habit done also scores. Check **Notifications** (the page checks for new ones every so often).
4. **Manager**: open Analytics. Team numbers show as soon as one person has logged activity, and never include names. (The minimum is the `MIN_GROUP_SIZE` setting, default 1. Set it to `5` on `insight-service` to hide small teams.) **Employees do not see team analytics at all**: their Analytics and Dashboard pages show only their own data.
5. **Admin**: create users, change roles and manage teams on the Admin page.
6. **Recommendations**: open **Recommendations** as an employee. A suggestion appears after one completion: create a habit, press **Mark done**, then open the page. For a fuller example run `npm run demo:recommendations` first (it fills in `alpha5@teampulse.local` with several days), then sign in as that user. The full story with screenshots is in `docs/WALKTHROUGH.md`.

## Run the tests

Backend (all seven services and the Lambdas), from `TeamPulse`:

```bash
npm test
```

Frontend, from `TeamPulse/TeamPulseFE`:

```bash
npm test
npm run check
npm run lint
```

If your computer is low on memory and the frontend tests crash, run `npx vitest run --no-file-parallelism` instead.

## Daily use

| I want to... | Command |
|---|---|
| Stop everything (keep the data) | `docker compose stop` |
| Start it again | `docker compose start` |
| See the logs of one service | `docker compose logs -f habit-service` |
| Rebuild after changing backend code | `docker compose up -d --build` |
| Wipe all data and start fresh | `docker compose down -v`, then Step 3 and `npm run seed` |
| Stop and remove the containers | `docker compose down` |

## Run one service without Docker (for coding)

Keep only the databases in Docker, then run the service you are editing with auto-reload:

```bash
docker compose up -d postgres dynamodb
npm run seed
npm run dev -w habit-service
```

Use the service name you want (`identity-service`, `habit-service`, and so on). If the same service is also running in Docker, stop that container first (`docker compose stop habit-service`) so the port is free.


## More guides

- Architecture overview: [README.md](README.md)
- API documentation: [docs/TeamPulse.postman_collection.json](docs/TeamPulse.postman_collection.json)
- User walkthrough with screenshots: [docs/WALKTHROUGH.md](docs/WALKTHROUGH.md)
- Network architecture diagram: [docs/NETWORK.md](docs/NETWORK.md)
