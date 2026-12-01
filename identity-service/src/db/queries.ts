import type { PoolClient } from 'pg';
import { pool, query } from './pool';
import type { Role } from '../types/auth';

export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  full_name: string;
  role: Role;
  is_active: boolean;
  created_at: Date;
}

export interface TeamRow {
  id: string;
  name: string;
  manager_id: string | null;
  member_count: number;
  created_at: Date;
}

export interface MemberRow {
  id: string;
  full_name: string;
  email: string;
  role: Role;
}

export interface RefreshTokenRow {
  id: string;
  user_id: string;
  expires_at: Date;
  revoked_at: Date | null;
}

const USER_COLS = `u.id, u.email, u.password_hash, u.full_name, r.name AS role, u.is_active, u.created_at`;
const USER_FROM = `FROM users u JOIN roles r ON r.id = u.role_id`;

export function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === '23505';
}

export async function findUserByEmail(email: string): Promise<UserRow | undefined> {
  const { rows } = await query<UserRow>(`SELECT ${USER_COLS} ${USER_FROM} WHERE u.email = $1`, [email]);
  return rows[0];
}

export async function findUserById(id: string): Promise<UserRow | undefined> {
  const { rows } = await query<UserRow>(`SELECT ${USER_COLS} ${USER_FROM} WHERE u.id = $1`, [id]);
  return rows[0];
}

export async function listUsers(opts: {
  role?: Role;
  search?: string;
  limit: number;
  offset: number;
}): Promise<{ rows: UserRow[]; total: number }> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.role) {
    params.push(opts.role);
    where.push(`r.name = $${params.length}`);
  }
  if (opts.search) {
    params.push(`%${opts.search}%`);
    where.push(`(u.email ILIKE $${params.length} OR u.full_name ILIKE $${params.length})`);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = await query<{ count: string }>(`SELECT count(*) ${USER_FROM} ${clause}`, params);
  const rows = await query<UserRow>(
    `SELECT ${USER_COLS} ${USER_FROM} ${clause} ORDER BY u.created_at DESC, u.id LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, opts.limit, opts.offset],
  );
  return { rows: rows.rows, total: Number(total.rows[0]?.count ?? 0) };
}

export async function createUser(u: {
  email: string;
  passwordHash: string;
  fullName: string;
  role: Role;
}): Promise<UserRow> {
  const { rows } = await query<{ id: string }>(
    `INSERT INTO users (email, password_hash, full_name, role_id)
     VALUES ($1, $2, $3, (SELECT id FROM roles WHERE name = $4)) RETURNING id`,
    [u.email, u.passwordHash, u.fullName, u.role],
  );
  return (await findUserById(rows[0]!.id))!;
}

export interface UserPatch {
  fullName?: string;
  role?: Role;
  isActive?: boolean;
  passwordHash?: string;
}

export async function updateUser(id: string, patch: UserPatch): Promise<UserRow | undefined> {
  const sets: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, value: unknown) => {
    params.push(value);
    sets.push(sql.replace('?', `$${params.length}`));
  };
  if (patch.fullName !== undefined) add('full_name = ?', patch.fullName);
  if (patch.role !== undefined) add('role_id = (SELECT id FROM roles WHERE name = ?)', patch.role);
  if (patch.isActive !== undefined) add('is_active = ?', patch.isActive);
  if (patch.passwordHash !== undefined) add('password_hash = ?', patch.passwordHash);
  if (sets.length === 0) return findUserById(id);
  sets.push('updated_at = now()');
  params.push(id);
  const res = await query(`UPDATE users SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
  return res.rowCount ? findUserById(id) : undefined;
}

export interface UserTeams {
  memberIds: string[];
  managedIds: string[];
  names: Record<string, string>; // team id -> name
}

export async function getUserTeams(userId: string): Promise<UserTeams> {
  const { rows } = await query<{ id: string; name: string; kind: 'member' | 'managed' }>(
    `SELECT t.id, t.name, 'member' AS kind FROM team_members m JOIN teams t ON t.id = m.team_id WHERE m.user_id = $1
     UNION ALL
     SELECT t.id, t.name, 'managed' AS kind FROM teams t WHERE t.manager_id = $1`,
    [userId],
  );
  const out: UserTeams = { memberIds: [], managedIds: [], names: {} };
  for (const r of rows) {
    if (r.kind === 'member') {
      out.memberIds.push(r.id);
    } else {
      out.managedIds.push(r.id);
    }
    out.names[r.id] = r.name;
  }
  return out;
}

export async function insertRefreshToken(userId: string, tokenHash: string, expiresAt: Date): Promise<void> {
  await query(`INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`, [
    userId,
    tokenHash,
    expiresAt,
  ]);
}

export async function findRefreshToken(tokenHash: string): Promise<RefreshTokenRow | undefined> {
  const { rows } = await query<RefreshTokenRow>(
    `SELECT id, user_id, expires_at, revoked_at FROM refresh_tokens WHERE token_hash = $1`,
    [tokenHash],
  );
  return rows[0];
}

// Returns false if the token was already revoked (lost the race).
export async function revokeRefreshToken(id: string): Promise<boolean> {
  const res = await query(`UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL`, [id]);
  return (res.rowCount ?? 0) > 0;
}

export async function revokeAllRefreshTokens(userId: string): Promise<void> {
  await query(`UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [userId]);
}

const TEAM_SELECT = `SELECT t.id, t.name, t.manager_id, t.created_at,
  (SELECT count(*)::int FROM team_members m WHERE m.team_id = t.id) AS member_count FROM teams t`;

export async function listTeams(ids?: string[]): Promise<TeamRow[]> {
  if (ids) {
    if (ids.length === 0) return [];
    const { rows } = await query<TeamRow>(`${TEAM_SELECT} WHERE t.id = ANY($1::uuid[]) ORDER BY t.name`, [ids]);
    return rows;
  }
  const { rows } = await query<TeamRow>(`${TEAM_SELECT} ORDER BY t.name`);
  return rows;
}

export async function findTeam(id: string): Promise<TeamRow | undefined> {
  const { rows } = await query<TeamRow>(`${TEAM_SELECT} WHERE t.id = $1`, [id]);
  return rows[0];
}

export async function createTeam(name: string, managerId: string | null): Promise<TeamRow> {
  const { rows } = await query<{ id: string }>(`INSERT INTO teams (name, manager_id) VALUES ($1, $2) RETURNING id`, [
    name,
    managerId,
  ]);
  return (await findTeam(rows[0]!.id))!;
}

export async function updateTeam(
  id: string,
  patch: { name?: string; managerId?: string | null },
): Promise<TeamRow | undefined> {
  const sets: string[] = [];
  const params: unknown[] = [];
  if (patch.name !== undefined) {
    params.push(patch.name);
    sets.push(`name = $${params.length}`);
  }
  if (patch.managerId !== undefined) {
    params.push(patch.managerId);
    sets.push(`manager_id = $${params.length}`);
  }
  if (sets.length === 0) return findTeam(id);
  params.push(id);
  const res = await query(`UPDATE teams SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
  return res.rowCount ? findTeam(id) : undefined;
}

export async function listMembers(teamId: string): Promise<MemberRow[]> {
  const { rows } = await query<MemberRow>(
    `SELECT u.id, u.full_name, u.email, r.name AS role
     FROM team_members m JOIN users u ON u.id = m.user_id JOIN roles r ON r.id = u.role_id
     WHERE m.team_id = $1 ORDER BY u.full_name`,
    [teamId],
  );
  return rows;
}

export async function listCandidates(teamId: string): Promise<MemberRow[]> {
  const { rows } = await query<MemberRow>(
    `SELECT u.id, u.full_name, u.email, r.name AS role
     FROM users u JOIN roles r ON r.id = u.role_id
     WHERE u.is_active AND r.name <> 'admin'
       AND NOT EXISTS (SELECT 1 FROM team_members m WHERE m.team_id = $1 AND m.user_id = u.id)
     ORDER BY u.full_name`,
    [teamId],
  );
  return rows;
}

export async function addMember(teamId: string, userId: string): Promise<void> {
  await query(`INSERT INTO team_members (team_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [teamId, userId]);
}

export async function removeMember(teamId: string, userId: string): Promise<boolean> {
  const res = await query(`DELETE FROM team_members WHERE team_id = $1 AND user_id = $2`, [teamId, userId]);
  return (res.rowCount ?? 0) > 0;
}

export async function withTransaction<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
