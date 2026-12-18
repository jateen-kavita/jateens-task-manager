import { authenticate, normalizeUsername, refresh, signIn, validUsername } from './auth'
import { database } from './database'

function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { 'cache-control': 'no-store' } })
}

async function body(request: Request) {
  const raw = await request.text()
  if (raw.length > 16_384) throw new RangeError('Body too large')
  const parsed: unknown = JSON.parse(raw)
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? parsed as Record<string, unknown> : {}
}

export async function handle(request: Request, clientIp = 'local') {
  const path = new URL(request.url).pathname.replace(/\/$/, '')
  try {
    if (path === '/v1/health' && request.method === 'GET') {
      const result = await database().query('SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1')
      return json({ ok: Boolean(result.rows[0]), environment: process.env.DAYMARK_ENVIRONMENT ?? 'local',
        migration: result.rows[0]?.version }, result.rows[0] ? 200 : 503)
    }
    if (path === '/v1/auth/sign-in' && request.method === 'POST') {
      const { username, password } = await body(request)
      if (typeof username !== 'string' || typeof password !== 'string' || password.length > 256) return json({ error: 'Invalid credentials' }, 401)
      const normalized = normalizeUsername(username)
      if (!validUsername(normalized)) return json({ error: 'Invalid credentials' }, 401)
      const result = await signIn(normalized, password, clientIp)
      if (result && 'throttled' in result) return json({ error: 'Try again later' }, 429)
      return result ? json(result) : json({ error: 'Invalid credentials' }, 401)
    }
    if (path === '/v1/auth/refresh' && request.method === 'POST') {
      const { refreshToken } = await body(request)
      if (typeof refreshToken !== 'string' || !/^[\w-]{43}$/.test(refreshToken)) return json({ error: 'Unauthorized' }, 401)
      const result = await refresh(refreshToken)
      return result ? json(result) : json({ error: 'Unauthorized' }, 401)
    }
    if (path === '/v1/auth/sign-out' && request.method === 'POST') {
      const session = await authenticate(request)
      if (!session) return json({ error: 'Unauthorized' }, 401)
      await database().query('UPDATE auth_sessions SET revoked_at=now() WHERE id=$1', [session.id])
      return new Response(null, { status: 204 })
    }
    if (path === '/v1/profile' && (request.method === 'GET' || request.method === 'PATCH')) {
      const session = await authenticate(request)
      if (!session) return json({ error: 'Unauthorized' }, 401)
      if (request.method === 'GET') {
        const result = await database().query(
          'SELECT display_name,revision FROM profiles WHERE owner_id=$1', [session.owner_id])
        return result.rows[0] ? json(result.rows[0]) : json({ error: 'Profile unavailable' }, 404)
      }
      const { displayName, expectedRevision } = await body(request)
      if (typeof displayName !== 'string' || displayName.trim().length > 80
        || typeof expectedRevision !== 'string' || !/^[1-9][0-9]{0,17}$/.test(expectedRevision)) {
        return json({ error: 'Invalid display name or revision' }, 400)
      }
      const result = await database().query(
        `UPDATE profiles SET display_name=$2, revision=revision+1, updated_at=now()
          WHERE owner_id=$1 AND revision=$3 RETURNING display_name,revision`,
        [session.owner_id,displayName.trim(),expectedRevision])
      return result.rows[0] ? json(result.rows[0]) : json({ error: 'Profile revision conflict' }, 409)
    }
    return json({ error: 'Not found' }, 404)
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof RangeError) return json({ error: 'Invalid request body' }, 400)
    return json({ error: 'Service unavailable' }, 503)
  }
}
