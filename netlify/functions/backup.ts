import type { Config } from '@netlify/functions'
import { runBackup } from '../../server/backup.ts'

export default async () => { await runBackup() }
/** Every night at 2:00 AM in India. */
export const config: Config = { schedule: '30 20 * * *' }
