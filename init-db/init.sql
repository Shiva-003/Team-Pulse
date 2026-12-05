-- TeamPulse database initialisation (runs once, on a fresh Postgres volume).
-- One instance, one schema per service. Re-run from scratch with: docker compose down -v
-- Tables for later milestones are added here as each service is built.

CREATE SCHEMA IF NOT EXISTS identity;
CREATE SCHEMA IF NOT EXISTS habit;
CREATE SCHEMA IF NOT EXISTS challenge;
CREATE SCHEMA IF NOT EXISTS event_tracking;
CREATE SCHEMA IF NOT EXISTS insight;
CREATE SCHEMA IF NOT EXISTS notification;
CREATE SCHEMA IF NOT EXISTS recommendation;

-- ---------------------------------------------------------------------------
-- identity-service (M1)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS identity.roles (
  id   SMALLINT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE CHECK (name IN ('employee', 'manager', 'admin'))
);

INSERT INTO identity.roles (id, name) VALUES (1, 'employee'), (2, 'manager'), (3, 'admin')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS identity.users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name     TEXT NOT NULL,
  role_id       SMALLINT NOT NULL REFERENCES identity.roles(id),
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS identity.teams (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       TEXT NOT NULL UNIQUE,
  manager_id UUID REFERENCES identity.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS identity.team_members (
  team_id   UUID NOT NULL REFERENCES identity.teams(id) ON DELETE CASCADE,
  user_id   UUID NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (team_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_team_members_user ON identity.team_members(user_id);

-- Refresh tokens are stored hashed and rotated on use; revoked_at supports logout.
CREATE TABLE IF NOT EXISTS identity.refresh_tokens (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user ON identity.refresh_tokens(user_id);

-- ---------------------------------------------------------------------------
-- habit-service (M2)
-- Owner/team ids are plain UUIDs: no cross-schema foreign keys (services own their data).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS habit.habits (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id      UUID NOT NULL,
  title         TEXT NOT NULL,
  description   TEXT NOT NULL DEFAULT '',
  activity_type TEXT NOT NULL CHECK (activity_type IN ('exercise','hydration','sleep','nutrition','mindfulness','steps','other')),
  scope         TEXT NOT NULL DEFAULT 'private' CHECK (scope IN ('private','team')),
  team_id       UUID,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((scope = 'team') = (team_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_habits_owner ON habit.habits(owner_id);
CREATE INDEX IF NOT EXISTS idx_habits_team ON habit.habits(team_id) WHERE team_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS habit.goals (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id      UUID NOT NULL,
  title         TEXT NOT NULL,
  activity_type TEXT CHECK (activity_type IN ('exercise','hydration','sleep','nutrition','mindfulness','steps','other')),
  target_count  INTEGER NOT NULL CHECK (target_count > 0),
  start_date    DATE NOT NULL,
  end_date      DATE NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date)
);
CREATE INDEX IF NOT EXISTS idx_goals_owner ON habit.goals(owner_id);

-- ---------------------------------------------------------------------------
-- event-tracking-service (M3)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS event_tracking.activity_events (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL,
  habit_id      UUID NOT NULL,
  activity_type TEXT NOT NULL CHECK (activity_type IN ('exercise','hydration','sleep','nutrition','mindfulness','steps','other')),
  completed_on  DATE NOT NULL,
  team_ids      UUID[] NOT NULL DEFAULT '{}',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, habit_id, completed_on)
);
CREATE INDEX IF NOT EXISTS idx_activity_user_date ON event_tracking.activity_events(user_id, completed_on);

CREATE TABLE IF NOT EXISTS event_tracking.streaks (
  user_id           UUID NOT NULL,
  habit_id          UUID NOT NULL,
  current_streak    INTEGER NOT NULL DEFAULT 0,
  longest_streak    INTEGER NOT NULL DEFAULT 0,
  last_completed_on DATE NOT NULL,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, habit_id)
);

-- ---------------------------------------------------------------------------
-- challenge-service (M4)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS challenge.challenges (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title         TEXT NOT NULL,
  description   TEXT NOT NULL DEFAULT '',
  activity_type TEXT CHECK (activity_type IN ('exercise','hydration','sleep','nutrition','mindfulness','steps','other')),
  start_date    DATE NOT NULL,
  end_date      DATE NOT NULL,
  team_id       UUID,            -- NULL = organisation-wide (teams compete); set = one team's own challenge
  created_by    UUID NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date)
);
CREATE INDEX IF NOT EXISTS idx_challenges_dates ON challenge.challenges(start_date, end_date);

CREATE TABLE IF NOT EXISTS challenge.challenge_participants (
  challenge_id   UUID NOT NULL REFERENCES challenge.challenges(id) ON DELETE CASCADE,
  user_id        UUID NOT NULL,
  user_name      TEXT NOT NULL,
  team_id        UUID,
  team_name      TEXT,
  score          INTEGER NOT NULL DEFAULT 0,
  last_scored_at TIMESTAMPTZ,
  joined_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (challenge_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_participants_user ON challenge.challenge_participants(user_id);

-- "Done for today" check-ins: one row per person, challenge and day (a second tap the same day changes nothing).
-- Leaving a challenge removes its check-ins together with the score.
CREATE TABLE IF NOT EXISTS challenge.challenge_checkins (
  challenge_id UUID NOT NULL,
  user_id      UUID NOT NULL,
  checked_on   DATE NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (challenge_id, user_id, checked_on),
  FOREIGN KEY (challenge_id, user_id) REFERENCES challenge.challenge_participants(challenge_id, user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS challenge.badge_rules (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  challenge_id UUID NOT NULL REFERENCES challenge.challenges(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  metric       TEXT NOT NULL CHECK (metric IN ('completions','streak')),
  threshold    INTEGER NOT NULL CHECK (threshold > 0),
  UNIQUE (challenge_id, name)
);

CREATE TABLE IF NOT EXISTS challenge.badges_awarded (
  challenge_id UUID NOT NULL REFERENCES challenge.challenges(id) ON DELETE CASCADE,
  user_id      UUID NOT NULL,
  rule_id      UUID NOT NULL REFERENCES challenge.badge_rules(id) ON DELETE CASCADE,
  awarded_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (challenge_id, user_id, rule_id)
);

-- Event ids already handled (consumers are idempotent: delivery is at-least-once).
CREATE TABLE IF NOT EXISTS challenge.processed_events (
  event_id     TEXT PRIMARY KEY,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- notification-service (M5)
-- Audience: user_id set = one user; team_id set = a team broadcast; both NULL = everyone.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notification.notifications (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID,
  team_id         UUID,
  type            TEXT NOT NULL,
  title           TEXT NOT NULL,
  body            TEXT NOT NULL DEFAULT '',
  data            JSONB NOT NULL DEFAULT '{}',
  source_event_id TEXT NOT NULL UNIQUE,   -- one notification per event (idempotent consumption)
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (user_id IS NULL OR team_id IS NULL)
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notification.notifications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_team ON notification.notifications(team_id, created_at DESC);

CREATE TABLE IF NOT EXISTS notification.notification_reads (
  notification_id UUID NOT NULL REFERENCES notification.notifications(id) ON DELETE CASCADE,
  user_id         UUID NOT NULL,
  read_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (notification_id, user_id)
);

-- ---------------------------------------------------------------------------
-- recommendation-service
-- Learns when each person tends to complete each habit, from ActivityCompleted events.
-- buckets: 96 counters, one per 15-minute slot of the UTC day. Only counts are kept, no history.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS recommendation.habit_timing (
  user_id       UUID NOT NULL,
  habit_id      UUID NOT NULL,
  activity_type TEXT NOT NULL,
  buckets       INTEGER[] NOT NULL,
  total         INTEGER NOT NULL DEFAULT 0,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, habit_id)
);

-- what the person did with a suggestion
CREATE TABLE IF NOT EXISTS recommendation.decisions (
  user_id       UUID NOT NULL,
  habit_id      UUID NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('accepted','dismissed')),
  reminder_time TEXT,
  decided_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, habit_id)
);

-- one row per event already counted (events can be delivered twice)
CREATE TABLE IF NOT EXISTS recommendation.processed_events (
  event_id     TEXT PRIMARY KEY,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
