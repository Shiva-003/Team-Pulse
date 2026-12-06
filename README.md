# TeamPulse

TeamPulse is a corporate wellness and team engagement platform. Employees set habits and goals, log completions,
build streaks and join team challenges. Managers see **aggregated** team trends only. A recommendation service
learns when each person usually completes a habit and suggests the best time for a reminder.

| Guide | What is in it |
|---|---|
| **This file** | Architecture overview: services, how they talk to each other, data, security |
| [`SETUP_GUIDE.md`](SETUP_GUIDE.md) | **Setup guide**: run everything locally with Docker Compose, step by step |
| [`docs/TeamPulse.postman_collection.json`](docs/TeamPulse.postman_collection.json) | **API documentation** for all seven services (Postman) |
| [`docs/WALKTHROUGH.md`](docs/WALKTHROUGH.md) | **User walkthrough** with screenshots: account, habit, done/missed, analytics, recommendation |
| [`docs/NETWORK.md`](docs/NETWORK.md) and [`docs/network-architecture.drawio`](docs/network-architecture.drawio) | **Network architecture diagram** (AWS and local Docker network) |

## Who can do what

| Role | Can do |
|---|---|
| Employee | Own habits, goals, streaks, **own analytics only (never a team's)** and recommendations. Join challenges and press **Mark today as done** to earn a point for the day. |
| Manager | Everything an employee can, plus **aggregated** analytics for the teams they manage, creating challenges for managed teams, and adding or removing existing users on their own team. Team results show once one person has logged activity (the minimum is the `MIN_GROUP_SIZE` setting, default 1). |
| Admin | Manages users, teams and challenges. Sees team analytics for any team (counts only). Cannot join challenges, cannot read private habits and has no habits of their own. |

Accounts are created by an admin (or seeded). There is no self-registration.

## Architecture

![Teampulse Event Architecture](images\01-Teampulse-AWS-Event-Architecture.svg)

* **Browser to services.** The SPA only calls `/api/...` on its own origin. Locally Vite forwards each prefix to a
  service port; on AWS CloudFront sends `/api/*` to an Application Load Balancer that routes by path. The access
  token (JWT, 15 minutes) lives in memory, the refresh token is an httpOnly cookie.
* **Service to service.** Only one synchronous call exists: `event-tracking` asks `habit-service` whether the habit
  belongs to the caller. Everything else is asynchronous events.
* **Events.** Services publish events through one `EventPublisher` interface. Locally it posts HTTP to each
  subscriber's `/internal/events` (retries, at-least-once). On AWS the same events go to an EventBridge bus and a
  Lambda router delivers them. Every consumer ignores an event id it has already seen, so a repeat is harmless.
  `/internal/*` is protected by a shared `x-internal-key` and is never routed from the internet.

### The services

| Service | Port | Owns (Postgres schema) | Main API under `/api` | Events |
|---|---|---|---|---|
| identity-service | 4001 | `identity`: users, roles, teams, memberships, refresh tokens | `/auth/*`, `/users`, `/teams` | |
| habit-service | 4002 | `habit`: habits, goals | `/habits`, `/goals` | |
| event-tracking-service | 4004 | `event_tracking`: completions, streaks | `/events/activity`, `/streaks` | publishes `ActivityCompleted`, `StreakMilestone` |
| challenge-service | 4003 | `challenge`: challenges, participants, badge rules, badges | `/challenges`, leaderboards | consumes `ActivityCompleted`; publishes `BadgeAwarded`, `ChallengeCreated`, `ChallengeEndingSoon` |
| insight-service | 4005 | DynamoDB table `teampulse_insights` (counts only, never user ids for managers) | `/insights/dashboard`, `/insights/me/summary`, `/insights/teams/:id/summary` | consumes `ActivityCompleted` |
| notification-service | 4006 | `notification`: notifications, read state | `/notifications` | consumes streak, badge, challenge events |
| **recommendation-service** | 4007 | `recommendation`: per-habit timing counters, decisions | `/recommendations` | consumes `ActivityCompleted` |

No service reads another service's tables. There are no cross-schema foreign keys. Each service has its own copy of
the shared plumbing (`utils`, `middleware`, `config`) so it can be deployed on its own.

### What happens when someone marks a habit done

![Teampulse Sequence Diagram](images\02-Teampulse-Sequence-Diagram.svg)

### Recommendation microservice

It answers one question: *at what time of day does this person usually do this habit?*

1. **Learn.** On each `ActivityCompleted` event it adds one to a 15-minute slot (96 counters per user and habit,
   stored in UTC). Only counters are kept, not a history of events.
2. **Analyse.** When the page asks, the slots are shifted to the person's local time (the browser sends
   `tzOffsetMinutes`). A sliding 2-hour window finds the busiest part of the day.
3. **Recommend.** A suggestion is made as soon as there is **one completion**, as long as **at least half of the
   completions fall inside the window** (with one completion that is always true). The suggested reminder time is the first completion slot in that window. The text explains
   itself, for example "4 of your 5 completions are between 07:15 and 09:15".
4. **Decide.** The person can **accept** (the reminder time is saved) or **dismiss** (hidden for 14 days).
5. **Privacy.** Only the signed-in user's own data is read. A user id always comes from the token, never from the URL,
   so nobody can see or accept someone else's suggestion. Admins have no habits and no Recommendations page.

It is deliberately simple counting, not machine learning, so every suggestion can be explained in one sentence.
The time recorded is when the person pressed "done", so a completion back-filled for yesterday counts at the time
it was entered.

### Data and privacy rules

* One Postgres instance, one schema per service. DynamoDB holds the analytics aggregates.
* Manager-facing analytics contain counts and rates only. Team results show as soon as one person has logged activity. The minimum group size is a setting (`MIN_GROUP_SIZE`, default **1**): set it to `5` on the insight service to hide small teams again.
* Private habits are visible to their owner only, not to managers or admins. Admins cannot join challenges.
* Access tokens are signed HS256 JWTs checked by every service. Rate limits are counted per signed-in user.

### Technology

Node 22, TypeScript (strict), Express, `pg`, zod, pino, Vitest and supertest. Frontend: SvelteKit 2 with Svelte 5,
built as a static SPA (`adapter-static`). Local: Docker Compose (Postgres 16, DynamoDB Local). AWS: S3 + CloudFront,
ALB, ECS Fargate, RDS, DynamoDB, EventBridge, Lambda, CloudWatch. CI/CD: GitHub Actions.

## Quick start

Full instructions are in [`SETUP_GUIDE.md`](SETUP_GUIDE.md). The short version:

```bash
cp .env.example .env            # set JWT_ACCESS_SECRET (16+ characters)
npm install && (cd TeamPulseFE && npm install)
docker compose up -d --build    # postgres, dynamodb and 7 services
npm run seed                    # demo users and two teams
cd TeamPulseFE && npm run dev   # http://localhost:5173
```

Demo sign-in: `alpha1@teampulse.local` (employee), `manager.alpha@teampulse.local`, `admin@teampulse.local`,
password `ChangeMe123!`.

## Checks

| Command (from `TeamPulse`) | What it checks |
|---|---|
| `npm test` | Unit and API tests for all services and the Lambdas (no infrastructure needed) |
| `cd TeamPulseFE && npm run e2e` | Browser tests in real Chrome: roles, journeys, accessibility, speed |

## Repository layout

```
TeamPulse/
  identity-service/ habit-service/ challenge-service/ event-tracking-service/
  insight-service/ notification-service/ recommendation-service/   one folder per service
  lambdas/            event-router and reminder (AWS)
  TeamPulseFE/        the web app and its browser tests
  init-db/init.sql    schemas and tables (runs on a fresh Postgres volume)
  docs/               Postman, walkthrough, network diagram
  docker-compose.yml  local stack
```

Conventions: each service has `routes` -> `controllers` -> `services` -> `db/queries.ts`. Responses are
`{ success: true, data }` or `{ success: false, error: { code, message, details? } }`. `init-db/init.sql` only runs on
a fresh volume; reset with `docker compose down -v`.
