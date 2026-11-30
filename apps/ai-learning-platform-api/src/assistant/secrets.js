import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
function key() {
  const value = process.env.AI_CREDENTIALS_KEY || ''
  if (!/^[a-f0-9]{64}$/i.test(value))
    throw Object.assign(
      new Error(
        'Credential storage is not configured. Run npm run setup at the repository root.',
      ),
      { statusCode: 503 },
    )
  return Buffer.from(value, 'hex')
}
export function seal(value, userId, purpose) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(), iv)
  cipher.setAAD(Buffer.from(`${userId}:${purpose}`))
  const encrypted = Buffer.concat([
    cipher.update(value, 'utf8'),
    cipher.final(),
  ])
  return [
    'v1',
    iv.toString('base64url'),
    cipher.getAuthTag().toString('base64url'),
    encrypted.toString('base64url'),
  ].join('.')
}
export function unseal(value, userId, purpose) {
  if (!value) return null
  try {
    const [version, iv, tag, body] = value.split('.')
    if (version !== 'v1') throw new Error('version')
    const cipher = createDecipheriv(
      'aes-256-gcm',
      key(),
      Buffer.from(iv, 'base64url'),
    )
    cipher.setAAD(Buffer.from(`${userId}:${purpose}`))
    cipher.setAuthTag(Buffer.from(tag, 'base64url'))
    return Buffer.concat([
      cipher.update(Buffer.from(body, 'base64url')),
      cipher.final(),
    ]).toString('utf8')
  } catch {
    throw Object.assign(
      new Error(
        'Saved credentials could not be read. Restore the credential encryption key or reconnect this provider in Settings.',
      ),
      { statusCode: 503 },
    )
  }
}
