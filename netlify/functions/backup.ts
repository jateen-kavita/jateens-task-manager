import type { Config } from '@netlify/functions'
import { finishAccountCleanup } from '../../server/attachments.ts'
import { runBackup } from '../../server/backup.ts'

export default async () => {
  await runBackup()
  await finishAccountCleanup().catch((error) => console.error('Account cleanup failed', error))
}
/** Every night at 2:00 AM in India. */
export const config: Config = { schedule: '30 20 * * *' }
