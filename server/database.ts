import { Pool, type PoolClient } from '@neondatabase/serverless'

let pool: Pool | undefined

export function database() {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('Database configuration is missing')
  return pool ??= new Pool({ connectionString: url, max: 2 })
}

export async function transaction<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await database().connect()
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
