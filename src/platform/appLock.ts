import Constants, { ExecutionEnvironment } from 'expo-constants'
import * as Authentication from 'expo-local-authentication'
import * as SecureStore from 'expo-secure-store'
import { getRandomBytesAsync } from 'expo-crypto'
import { pbkdf2Async } from '@noble/hashes/pbkdf2.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js'

const key = 'daymark.local.pin.v2'
const legacyKey = 'daymark.local.pin.v1'
const options = { keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }
/** A four-digit app PIN. Face ID is always tried first when the device has it; the PIN is the fallback. */
export type LockConfig = { salt:string; verifier:string; iterations:number; failures:number; retryAt:number }
export const pinLength = 4
export const validPin = (pin: string) => /^\d{4}$/.test(pin)
export const expoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient
export async function supportsFaceId() {
  if (expoGo) return false
  return await Authentication.hasHardwareAsync() && await Authentication.isEnrolledAsync()
    && (await Authentication.supportedAuthenticationTypesAsync()).includes(Authentication.AuthenticationType.FACIAL_RECOGNITION)
}
export async function authenticateFaceId() {
  if (!await supportsFaceId()) return false
  const result = await Authentication.authenticateAsync({
    promptMessage:'Unlock Daymark',fallbackLabel:'Use PIN',cancelLabel:'Use PIN',disableDeviceFallback:true,
  })
  return result.success
}
export async function getLock() {
  // The old six-digit PIN is retired; the app asks for a new four-digit one.
  void SecureStore.deleteItemAsync(legacyKey,options).catch(()=>undefined)
  const value = await SecureStore.getItemAsync(key,options)
  return value ? JSON.parse(value) as LockConfig : null
}
export async function storeLock(config: LockConfig | null) {
  if (config) await SecureStore.setItemAsync(key,JSON.stringify(config),options)
  else await SecureStore.deleteItemAsync(key,options)
}
const pinBytes = (pin: string) => Uint8Array.from(pin, (digit) => digit.charCodeAt(0))
// The verifier sits in the Keychain; attempt limits below are what protect a four-digit PIN.
const iterations = 50_000
async function derive(pin: string, salt: string, rounds: number) {
  return bytesToHex(await pbkdf2Async(sha256,pinBytes(pin),hexToBytes(salt),{c:rounds,dkLen:32}))
}
export async function makeLock(pin: string): Promise<LockConfig> {
  const salt = bytesToHex(await getRandomBytesAsync(16))
  return {salt,verifier:await derive(pin,salt,iterations),iterations,failures:0,retryAt:0}
}
export async function verifyPin(pin: string, config: LockConfig) {
  if (Date.now()<config.retryAt) return {ok:false,config}
  const actual = await derive(pin,config.salt,config.iterations)
  let mismatch = actual.length ^ config.verifier.length
  for (let i=0; i<actual.length; i++) mismatch |= actual.charCodeAt(i) ^ config.verifier.charCodeAt(i)
  const failures = mismatch ? config.failures+1 : 0
  const delay = failures>3 ? Math.min(300_000,5000*2**(failures-4)) : 0
  const next = {...config,failures,retryAt:delay ? Date.now()+delay : 0}
  await storeLock(next)
  return {ok:!mismatch,config:next}
}
