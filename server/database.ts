import { neon, Pool, type PoolClient } from '@neondatabase/serverless'

type Rows<R> = { rows: R[]; rowCount: number | null }
type Http = ReturnType<typeof neon<false, true>>
let pool: Pool | undefined
let http: Http | undefined

function connectionString() {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('Database configuration is missing')
  return url
}

/**
 * Single statements go over HTTP: one round trip, no connection to open. Most requests
 * (auth checks, bootstrap, change polling) are only these, which keeps them fast.
 */
export function database() {
  http ??= neon(connectionString(), { fullResults: true })
  const sql = http
  return {
    async query<R = any>(text: string, params: unknown[] = []): Promise<Rows<R>> {
      const result = await sql.query(text, params)
      return { rows: result.rows as R[], rowCount: result.rowCount }
    },
  }
}

/** Interactive transactions need a session, so they use a pooled WebSocket connection. */
export async function transaction<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  pool ??= new Pool({ connectionString: connectionString(), max: 2 })
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await operation(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}
