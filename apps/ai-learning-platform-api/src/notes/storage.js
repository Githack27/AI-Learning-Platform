import { constants } from 'node:fs'
import { mkdir, open, lstat, unlink } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fail } from '../http/validation.js'

export const MAX_NOTE_BYTES = 262144
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function noteStorage(
  root = process.env.NOTES_DIRECTORY ||
    fileURLToPath(new URL('../../../../data/notes/', import.meta.url)),
) {
  root = resolve(root)
  function location(userId, note) {
    if (
      ![userId, note.id, note.revision].every((value) => uuid.test(value)) ||
      !['txt', 'md'].includes(note.format)
    )
      throw Error('Invalid note storage identity.')
    const folder = resolve(root, userId)
    return {
      folder,
      file: resolve(folder, `${note.id}.${note.revision}.${note.format}`),
    }
  }
  async function directory(folder, create = false) {
    if (create) await mkdir(folder, { recursive: true, mode: 0o700 })
    const info = await lstat(folder)
    if (!info.isDirectory() || info.isSymbolicLink())
      throw Error('Invalid note directory.')
  }
  return {
    async write(userId, note, content) {
      const { folder, file } = location(userId, note)
      if (Buffer.byteLength(content) > MAX_NOTE_BYTES)
        fail('Notes can contain at most 256 KB of text.', 400)
      await directory(folder, true)
      const handle = await open(
        file,
        constants.O_WRONLY |
          constants.O_CREAT |
          constants.O_EXCL |
          (constants.O_NOFOLLOW || 0),
        0o600,
      )
      try {
        await handle.writeFile(content, 'utf8')
        await handle.sync()
      } catch (error) {
        await unlink(file).catch(() => {})
        throw error
      } finally {
        await handle.close()
      }
    },
    async read(userId, note) {
      const { folder, file } = location(userId, note)
      await directory(folder)
      const handle = await open(
        file,
        constants.O_RDONLY | (constants.O_NOFOLLOW || 0),
      )
      try {
        const info = await handle.stat()
        if (!info.isFile() || info.size > MAX_NOTE_BYTES)
          throw Error('Invalid note file.')
        return await handle.readFile('utf8')
      } finally {
        await handle.close()
      }
    },
    async remove(userId, note) {
      const { folder, file } = location(userId, note)
      try {
        await directory(folder)
        await unlink(file)
      } catch (error) {
        if (error.code !== 'ENOENT') throw error
      }
    },
  }
}
