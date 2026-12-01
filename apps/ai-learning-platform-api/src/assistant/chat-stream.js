import { once } from 'node:events'

export function chatStream(reply, signal) {
  let started = false,
    heartbeat
  const start = () => {
    if (started) return
    signal.throwIfAborted()
    reply.hijack()
    reply.raw.writeHead(200, {
      ...reply.getHeaders(),
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'private, no-store, no-transform',
      'X-Accel-Buffering': 'no',
    })
    reply.raw.flushHeaders()
    started = true
    heartbeat = setInterval(() => {
      if (!reply.raw.destroyed && !reply.raw.writableNeedDrain)
        reply.raw.write(': keep-alive\n\n')
    }, 15000)
    heartbeat.unref()
  }
  return {
    get started() {
      return started
    },
    start,
    async send(event, data) {
      start()
      if (reply.raw.destroyed || reply.raw.writableEnded) return
      if (
        !reply.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
      )
        await once(reply.raw, 'drain', { signal })
    },
    end() {
      clearInterval(heartbeat)
      if (started && !reply.raw.destroyed && !reply.raw.writableEnded)
        reply.raw.end()
    },
  }
}
