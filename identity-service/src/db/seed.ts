import bcrypt from 'bcryptjs';
import { config } from '../config';
import { logger } from '../logger';
import { closePool, pool } from './pool';

// Dev seed data. Safe to run more than once.
// Not allowed in production, the first admin is added by hand.

const PASSWORD = process.env.SEED_DEFAULT_PASSWORD ?? 'ChangeMe123!';

interface SeedUser {
  email: string;
  fullName: string;
  role: 'employee' | 'manager' | 'admin';
}

const users: SeedUser[] = [
  { email: 'admin@teampulse.local', fullName: 'Ada Admin', role: 'admin' },
  { email: 'manager.alpha@teampulse.local', fullName: 'Maya Alpha', role: 'manager' },
  { email: 'manager.beta@teampulse.local', fullName: 'Ben Beta', role: 'manager' },
  // Team Alpha: 6 members, enough for aggregates to show
  ...[1, 2, 3, 4, 5, 6].map<SeedUser>((n) => ({
    email: `alpha${n}@teampulse.local`,
    fullName: `Alpha Employee ${n}`,
    role: 'employee',
  })),
  // Team Beta: 3 members, too few, used to test the privacy rule
  ...[1, 2, 3].map<SeedUser>((n) => ({
    email: `beta${n}@teampulse.local`,
    fullName: `Beta Employee ${n}`,
    role: 'employee',
  })),
];

const teams = [
  { name: 'Team Alpha', manager: 'manager.alpha@teampulse.local', prefix: 'alpha' },
  { name: 'Team Beta', manager: 'manager.beta@teampulse.local', prefix: 'beta' },
];

async function seed() {
  if (config.NODE_ENV === 'production') {
    throw new Error('Seeding is disabled in production.');
  }

  const hash = await bcrypt.hash(PASSWORD, 10);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    for (const u of users) {
      await client.query(
        `INSERT INTO users (email, password_hash, full_name, role_id)
         VALUES ($1, $2, $3, (SELECT id FROM roles WHERE name = $4))
         ON CONFLICT (email) DO NOTHING`,
        [u.email, hash, u.fullName, u.role],
      );
    }

    for (const t of teams) {
      await client.query(
        `INSERT INTO teams (name, manager_id)
         VALUES ($1, (SELECT id FROM users WHERE email = $2))
         ON CONFLICT (name) DO NOTHING`,
        [t.name, t.manager],
      );
      await client.query(
        `INSERT INTO team_members (team_id, user_id)
         SELECT (SELECT id FROM teams WHERE name = $1), id
         FROM users WHERE email LIKE $2
         ON CONFLICT DO NOTHING`,
        [t.name, `${t.prefix}%@teampulse.local`],
      );
    }

    await client.query('COMMIT');
    logger.info({ users: users.length, teams: teams.length }, 'Seed complete');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

seed()
  .catch((err) => {
    logger.error({ err }, 'Seed failed');
    process.exitCode = 1;
  })
  .finally(() => closePool());
