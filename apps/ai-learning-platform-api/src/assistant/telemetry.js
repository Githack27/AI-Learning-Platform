import { limitedJson } from './providers.js'
import { gatewayModel } from './gateway.js'
const base = () =>
  (process.env.LITELLM_BASE_URL || 'http://litellm:4000/v1').replace(
    /\/v1\/?$/,
    '',
  )
export async function gatewayJson(
  path,
  { body, fetcher = fetch, maxBytes = 4 * 1024 * 1024 } = {},
) {
  const response = await fetcher(base() + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: 'Bearer ' + process.env.LITELLM_API_KEY,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(90000),
  })
  if (!response.ok)
    throw Object.assign(
      new Error(
        'LiteLLM could not complete this operation. Native compaction may be unsupported by the selected model.',
      ),
      { statusCode: 503 },
    )
  return {
    data: await limitedJson(response, maxBytes),
    cost:
      response.headers.get('x-litellm-response-cost') === null
        ? null
        : Number(response.headers.get('x-litellm-response-cost')),
  }
}
export async function gatewayLimit(credentials, fetcher = fetch, cache) {
  const key = 'model-window:' + gatewayModel(credentials)
  const cached = await cache?.get(key)
  if (cached) return cached.limit
  try {
    const { data } = await gatewayJson('/model/info', {
      fetcher,
      maxBytes: 12 * 1024 * 1024,
    })
    const name = gatewayModel(credentials)
    const row = data.data?.find(
      (row) => row.model_name === name || row.litellm_params?.model === name,
    )
    const info = row?.model_info
    const limit = Number(info?.max_input_tokens || info?.max_context_tokens || info?.context_window) || null
    await cache?.put(key, { limit }, 300)
    return limit
  } catch {
    return null
  }
}
export async function gatewaySpend(userId, fetcher = fetch) {
  // Calendar windows use the application's Indian timezone. Values are gateway ledger totals.
  const now = new Date(),
    indian = new Date(now.getTime() + 330 * 60000),
    day = new Date(
      Date.UTC(
        indian.getUTCFullYear(),
        indian.getUTCMonth(),
        indian.getUTCDate(),
      ) -
        330 * 60000,
    )
  const week = new Date(
      day.getTime() - ((indian.getUTCDay() + 6) % 7) * 86400000,
    ),
    month = new Date(
      Date.UTC(indian.getUTCFullYear(), indian.getUTCMonth(), 1) - 330 * 60000,
    )
  const periods = [
    ['Today', day, new Date(day.getTime() + 86400000)],
    ['This week', week, new Date(week.getTime() + 7 * 86400000)],
    [
      'This month',
      month,
      new Date(
        Date.UTC(indian.getUTCFullYear(), indian.getUTCMonth() + 1, 1) -
          330 * 60000,
      ),
    ],
  ]
  const totals = periods.map(([label, start, reset]) => ({
    label,
    start: start.toISOString(),
    resetsAt: reset.toISOString(),
    spend: 0,
    limit: null,
  }))
  let available = true
  try {
    let finished = false
    for (let page = 1; page <= 20; page++) {
      const params = new URLSearchParams({
        end_user: userId,
        start_date:
          month < week
            ? month.toISOString().slice(0, 19).replace('T', ' ')
            : week.toISOString().slice(0, 19).replace('T', ' '),
        end_date: now.toISOString().slice(0, 19).replace('T', ' '),
        page: String(page),
        page_size: '1000',
      })
      const { data } = await gatewayJson('/spend/logs/v2?' + params, {
        fetcher,
      })
      const rows = data.data || data.logs || []
      if (!Array.isArray(rows)) throw Error()
      for (const row of rows) {
        if (row.end_user !== userId) throw Error('Unscoped gateway result')
        const time = new Date(row.startTime || row.start_time)
        if (row.spend==null || !Number.isFinite(Number(row.spend))) throw Error()
        for (const period of totals)
          if (time >= new Date(period.start)) period.spend += Number(row.spend)
      }
      if (rows.length < 1000) {
        finished = true
        break
      }
    }
    if (!finished) throw Error('Ledger truncated')
  } catch {
    available = false
  }
  return {
    source: 'litellm',
    available,
    periods: totals.map((period) => ({
      ...period,
      spend: available ? period.spend : null,
    })),
  }
}
