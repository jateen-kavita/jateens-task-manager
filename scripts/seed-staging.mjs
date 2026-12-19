// Seeds sample tasks and notes into a staging account through the public sync API.
// Usage: node --env-file=.env.local scripts/seed-staging.mjs
import { randomUUID } from 'node:crypto'

const origin = process.env.EXPO_PUBLIC_API_URL
const username = process.env.DAYMARK_STAGING_USERNAME
const password = process.env.DAYMARK_STAGING_PASSWORD
if (!origin?.includes('staging')) throw new Error('Refusing to seed: EXPO_PUBLIC_API_URL is not a staging URL')
if (!username || !password) throw new Error('Set DAYMARK_STAGING_USERNAME and DAYMARK_STAGING_PASSWORD')

const post = async (path, body, token) => {
  const response = await fetch(origin + path, { method:'POST', body:JSON.stringify(body),
    headers:{ 'content-type':'application/json', ...(token ? { authorization:'Bearer ' + token } : {}) } })
  const value = await response.json().catch(() => null)
  if (!response.ok) throw new Error(path + ' failed: ' + response.status + ' ' + JSON.stringify(value))
  return value
}

const { accessToken } = await post('/v1/auth/sign-in', { username, password })
const at = (days, hour, minute = 0) => {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return date.setHours(hour, minute, 0, 0)
}
const steps = (...items) => items.map(([title, done]) => ({ id:randomUUID(), title, done }))
const task = (fields) => ({ id:randomUUID(), area:'Personal', priority:1, workAt:null, dueAt:null,
  remindBefore:null, doneAt:null, focusedSeconds:0, steps:[], ...fields })

const tasks = [
  task({ title:'Practise 15 CSAT questions', area:'Study', minutes:25, priority:2, workAt:at(0,22), dueAt:at(1,19), remindBefore:10,
    steps:steps(['Review 5 percentage formulas',true],['Solve 10 timed ratio questions',false],['Log 3 error-pattern notes',false]) }),
  task({ title:'Send procurement follow-up', area:'Work', minutes:15, priority:2, workAt:at(0,9), dueAt:at(1,17),
    steps:steps(['Draft the email',false],['Attach vendor quote',false]) }),
  task({ title:'Confirm bike insurance renewal date', area:'Personal', minutes:5, workAt:at(0,14),
    steps:steps(['Find policy number',true],['Call the insurer',false]) }),
  task({ title:'Review 5 percentage formulas', area:'Study', minutes:10, workAt:at(0,17,30),
    steps:steps(['Fractions to percent',true],['Successive change',false]) }),
  task({ title:'Plan team sync agenda', area:'Work', minutes:20, priority:1, workAt:at(1,14), remindBefore:15 }),
  task({ title:'Read one chapter', area:'Personal', minutes:30, priority:0, workAt:at(2,21) }),
  task({ title:'Water the plants', area:'Personal', minutes:5, priority:0 }),
]
const notes = [
  { id:randomUUID(), title:'CSAT percentage shortcut formulas', body:'1/8 = 12.5%\n1/6 = 16.67%\nSuccessive change: a + b + ab/100', updatedAt:at(0,14,15) },
  { id:randomUUID(), title:'Procurement vendor quote checklist', body:'- Unit price\n- Delivery date\n- Payment terms', updatedAt:at(-1,17,40) },
]

for (const [kind, values] of [['task', tasks], ['note', notes]]) {
  for (const value of values) {
    await post('/v1/sync/mutations', { kind, id:value.id, value, expectedRevision:0, operationId:randomUUID() }, accessToken)
    console.log('Seeded', kind, '-', value.title)
  }
}
