import { openDatabaseAsync } from 'expo-sqlite'
import { emptyPlan, type Plan } from '../domain/planner'
import { newWorkspace, type Workspace } from '../domain/workspace'

export const localScope = 'local'
const name = 'daymark-local-v1.db'
let opening: ReturnType<typeof openDatabaseAsync> | undefined
async function getDatabase() {
  if (!opening) {
    opening = openDatabaseAsync(name).then(async (db) => {
      await db.execAsync(`PRAGMA journal_mode=WAL;
        CREATE TABLE IF NOT EXISTS planner (id INTEGER PRIMARY KEY CHECK(id=1), state TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS planner_workspaces (scope TEXT PRIMARY KEY, state TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS drafts (id TEXT PRIMARY KEY, state TEXT NOT NULL);`)
      return db
    }).catch((error: unknown) => {
      opening = undefined
      throw error
    })
  }
  return opening
}

export async function readWorkspace(scope: string): Promise<Workspace> {
  const db = await getDatabase()
  const row = await db.getFirstAsync<{state: string}>('SELECT state FROM planner_workspaces WHERE scope=?',scope)
  if (row) {
    const loaded=JSON.parse(row.state) as Workspace
    return {...loaded,plan:{...emptyPlan,...loaded.plan}}
  }
  if (scope!==localScope) return newWorkspace()
  const legacy=await db.getFirstAsync<{state:string}>('SELECT state FROM planner WHERE id=1')
  return newWorkspace(legacy ? {...emptyPlan,...JSON.parse(legacy.state) as Plan} : emptyPlan)
}

/** Text being typed, kept so nothing is lost if iOS closes the app before it is saved. */
export async function readDraft(id: string): Promise<unknown> {
  const db=await getDatabase()
  const row=await db.getFirstAsync<{state:string}>('SELECT state FROM drafts WHERE id=?',id)
  return row ? JSON.parse(row.state) : null
}
export async function writeDraft(id: string, value: unknown) {
  const db=await getDatabase()
  if (value===null) await db.runAsync('DELETE FROM drafts WHERE id=?',id)
  else await db.runAsync('INSERT INTO drafts(id,state) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET state=excluded.state',id,JSON.stringify(value))
}

export async function removeWorkspace(scope: string) {
  const db=await getDatabase()
  if (scope!==localScope) await db.runAsync('DELETE FROM drafts')
  await db.runAsync('DELETE FROM planner_workspaces WHERE scope=?',scope)
}

export async function writeWorkspace(scope: string, workspace: Workspace) {
  const db=await getDatabase()
  await db.runAsync(`INSERT INTO planner_workspaces(scope,state) VALUES(?,?)
    ON CONFLICT(scope) DO UPDATE SET state=excluded.state`,scope,JSON.stringify(workspace))
}
