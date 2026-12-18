const raw = process.env.EXPO_PUBLIC_API_URL
if (!raw) throw new Error('Set DAYMARK_API_URL in the selected GitHub Environment')
const url = new URL(raw)
if (url.protocol !== 'https:' || url.origin !== raw.replace(/\/$/, '') || url.hostname === 'localhost'
  || !url.hostname.includes('.') || /^\d+\.\d+\.\d+\.\d+$/.test(url.hostname)) {
  throw new Error('DAYMARK_API_URL must be the deployed HTTPS origin')
}
const response = await fetch(new URL('/v1/health',url),{signal:AbortSignal.timeout(12000),redirect:'error'})
if (!response.ok) throw new Error('The selected API is unavailable: ' + response.status)
const health = await response.json()
if (!health.ok || health.environment !== process.env.DAYMARK_ENVIRONMENT) {
  throw new Error('The API readiness or environment does not match')
}
console.log('Verified API', url.origin, health.environment, health.migration)
