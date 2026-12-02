import { randomBytes, createHash } from 'node:crypto'
import argon2 from 'argon2'
import { fail } from '../http/validation.js'

// Bound expensive work rather than allowing unbounded password-hash allocations.
let hashing = 0
async function bounded(work) {
  if (hashing >= 2) fail('The server is busy. Please try again shortly.', 503)
  hashing++
  try {
    return await work()
  } finally {
    hashing--
  }
}
export const hashPassword = (password) =>
  bounded(() =>
    argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    }),
  )
let dummyHash
export async function verifyPassword(hash, password) {
  // Equal password work for unknown and known accounts.
  if (!hash) dummyHash ||= await hashPassword(randomBytes(32).toString('hex'))
  return bounded(() => argon2.verify(hash || dummyHash, password))
}
export const newToken = () => randomBytes(32).toString('base64url')
export const tokenHash = (token) =>
  createHash('sha256').update(token).digest('hex')
export const sessionCookie = 'alp_session'
export const cookieOptions = (production = false) => ({
  path: '/',
  httpOnly: true,
  sameSite: 'lax',
  secure: production,
})
