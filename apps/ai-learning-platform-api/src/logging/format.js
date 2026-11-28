const levels = {
  10: 'TRACE',
  20: 'DEBUG',
  30: 'INFO',
  40: 'WARN',
  50: 'ERROR',
  60: 'FATAL',
}
const singleLine = (value) =>
  String(value).replace(/\r/g, '\\r').replace(/\n/g, '\\n')

export function processLabel(value = 'ed-api') {
  return (
    String(value)
      .replace(/[^a-zA-Z0-9_.-]/g, '-')
      .slice(0, 80) || 'ed-api'
  )
}

export function formatLog(record, processName = 'ed-api') {
  const {
    time,
    level,
    msg = '',
    pid: _pid,
    hostname: _host,
    ...context
  } = record
  if (Number.isFinite(context.responseTime))
    context.responseTime = Number(context.responseTime.toFixed(2))
  const date = new Date(time ?? Date.now())
  const timestamp = Number.isNaN(date.valueOf())
    ? new Date().toISOString()
    : date.toISOString()
  const details = Object.keys(context).length
    ? ` ${JSON.stringify(context)}`
    : ''
  return `${timestamp}: [${processLabel(processName)}]: ${levels[level] || 'INFO'} ${singleLine(msg)}${details}\n`
}
