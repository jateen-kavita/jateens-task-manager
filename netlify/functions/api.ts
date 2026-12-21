import type { Config, Context } from '@netlify/functions'
import { handle } from '../../server/http.ts'

export default (request: Request, context: Context) => handle(request, context.ip)
export const config: Config = { path: '/v1/*' }
