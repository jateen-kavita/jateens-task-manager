import { openDatabaseAsync } from 'expo-sqlite'
import { emptyPlan, type Plan } from '../domain/planner'

const name = 'daymark-local-v1.db'
let opening: ReturnType<typeof openDatabaseAsync> | undefined
async function getDatabase() {
  if (!opening) {
    opening = openDatabaseAsync(name).then(async (db) => {
      await db.execAsync(`PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS planner (id INTEGER PRIMARY KEY CHECK(id=1), state TEXT NOT NULL);`)
      return db
    }).catch((error: unknown) => {
      opening = undefined
      throw error
    })
  }
  return opening
}

export async function readPlan(): Promise<Plan> {
  const db = await getDatabase()
  const row = await db.getFirstAsync<{state: string}>('SELECT state FROM planner WHERE id=1')
  return row ? { ...emptyPlan, ...JSON.parse(row.state) } : emptyPlan
}

export async function writePlan(plan: Plan) {
  const db = await getDatabase()
  await db.runAsync('INSERT INTO planner(id,state) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET state=excluded.state', JSON.stringify(plan))
}
