import assert from 'node:assert/strict'
const origin = process.env.DAYMARK_SMOKE_ORIGIN
const credential = JSON.parse(process.env.DAYMARK_SMOKE_CREDENTIALS)
async function request(path, method, payload, token) {
  return fetch(new URL(path, origin), {
    method, signal:AbortSignal.timeout(25_000), redirect:'error',
    headers:{...(payload ? {'content-type':'application/json'} : {}), ...(token ? {authorization:'Bearer '+token} : {})},
    body:payload ? JSON.stringify(payload) : undefined,
  })
}
const health=await request('/v1/health','GET')
assert.equal(health.status,200,'health')
assert.deepEqual(await health.json(),{ok:true,environment:'staging',migration:'002_runtime_role'})
assert.equal((await request('/v1/profile','GET')).status,401,'anonymous access')
const signin=await request('/v1/auth/sign-in','POST',credential)
assert.equal(signin.status,200,'username and password')
const tokens=await signin.json()
try {
  const get=await request('/v1/profile','GET',undefined,tokens.accessToken)
  assert.equal(get.status,200,'owner profile read')
  const initial=await get.json()
  const write=await request('/v1/profile','PATCH',{displayName:'Daymark staging verification',expectedRevision:initial.revision},tokens.accessToken)
  assert.equal(write.status,200,'owner profile write')
  const changed=await write.json()
  const readback=await request('/v1/profile','GET',undefined,tokens.accessToken)
  assert.deepEqual(await readback.json(),changed,'profile readback')
  assert.equal(changed.display_name,'Daymark staging verification')
  const stale=await request('/v1/profile','PATCH',{displayName:'Stale write',expectedRevision:initial.revision},tokens.accessToken)
  assert.equal(stale.status,409,'stale revision')
  const rotate=await request('/v1/auth/refresh','POST',{refreshToken:tokens.refreshToken})
  assert.equal(rotate.status,200,'refresh')
  const rotated=await rotate.json()
  assert.equal((await request('/v1/auth/refresh','POST',{refreshToken:tokens.refreshToken})).status,401,'rotated refresh token reuse')
  assert.equal((await request('/v1/auth/sign-out','POST',undefined,rotated.accessToken)).status,204,'sign out')
  assert.equal((await request('/v1/profile','GET',undefined,rotated.accessToken)).status,401,'revoked token')
} finally {
  await request('/v1/auth/sign-out','POST',undefined,tokens.accessToken).catch(()=>undefined)
}
console.log('Staging sign-in, owner profile read/write, stale revision, refresh rotation and sign-out passed.')
