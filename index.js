/**
 * Host half of the DeepSeek API balance monitor.
 *
 * Polls `GET <origin>/user/balance` with the API key the credentials service
 * resolves — this plugin's own `deepseek-balance/api-key` record first, then
 * the model provider's `DEEPSEEK_API_KEY` reference — caches the latest answer
 * in memory, and serves it to the browser half over three routes:
 *
 *   GET  /deepseek-balance/state    cached balance snapshot as JSON
 *   POST /deepseek-balance/refresh  refresh now, then answer with the snapshot
 *   POST /deepseek-balance/key      validate and store (or clear) an API key
 *
 * The key never leaves this process: the browser only receives a masked hint.
 *
 * Optional row configuration (no schema is declared, so values are validated
 * here): `apiKeyEnv`, `apiKey`, `origin`, `refreshIntervalMs`,
 * `requestTimeoutMs`.
 */

const DEFAULT_API_KEY_ENV = 'DEEPSEEK_API_KEY'
const DEFAULT_ORIGIN = 'https://api.deepseek.com'
const DEFAULT_REFRESH_INTERVAL_MS = 60_000
const DEFAULT_REQUEST_TIMEOUT_MS = 10_000
const MIN_REFRESH_INTERVAL_MS = 15_000
const MAX_REFRESH_INTERVAL_MS = 1_800_000
const MIN_REQUEST_TIMEOUT_MS = 2_000
const MAX_REQUEST_TIMEOUT_MS = 60_000
const MAX_KEY_LENGTH = 512
const MAX_BODY_BYTES = 64 * 1024

/** Routes this plugin owns on the Host web server. */
const STATE_ROUTE = '/deepseek-balance/state'
const REFRESH_ROUTE = '/deepseek-balance/refresh'
const KEY_ROUTE = '/deepseek-balance/key'

/** Plugin-owned credential record; it never overwrites the model provider's key. */
const PLUGIN_RECORD_KEY = 'deepseek-balance/api-key'

/** Required service: the HTTP carrier that serves the Web GUI. */
export const inject = ['webServer']

/**
 * Loader entry point.
 * @param {import('@deepseek-ai/cordis').Context} ctx - plugin context.
 * @param {Record<string, unknown> | undefined} rawConfig - row configuration.
 */
export function apply(ctx, rawConfig) {
  const options = resolveOptions(rawConfig ?? {})
  const state = {
    configured: false,
    keySource: null,
    maskedKey: null,
    isAvailable: null,
    balances: [],
    updatedAt: null,
    error: null,
    fetching: false,
  }
  let inFlight

  /**
   * Resolve the API key from the explicit configuration, this plugin's own
   * credential record, the model provider's credential reference, or the
   * launch environment, in that order.
   * @returns {{ key: string, source: 'config' | 'plugin' | 'credentials' | 'environment' } | undefined}
   */
  async function resolveKey() {
    if (options.apiKey !== '') return { key: options.apiKey, source: 'config' }
    const credentials = ctx.get('credentials')
    if (credentials !== undefined) {
      const record = await credentials.readRecord(PLUGIN_RECORD_KEY)
      const own = record !== undefined && record.kind === 'api-key' && typeof record.key === 'string'
        ? record.key.trim()
        : ''
      if (own !== '') return { key: own, source: 'plugin' }
      const resolved = await credentials.resolve(options.apiKeyEnv)
      const value = typeof resolved?.value === 'string' ? resolved.value.trim() : ''
      if (value !== '') return { key: value, source: 'credentials' }
    }
    const ambient = process.env[options.apiKeyEnv]
    const value = typeof ambient === 'string' ? ambient.trim() : ''
    if (value !== '') return { key: value, source: 'environment' }
    return undefined
  }

  /**
   * Ask the DeepSeek API for one balance reading.
   * @param {string} key - bearer API key.
   * @returns {Promise<{ ok: true, value: { isAvailable: boolean, balances: object[] } } | { ok: false, error: { code: string, status?: number, message?: string } }>}
   */
  async function fetchBalance(key) {
    const controller = new AbortController()
    const timer = setTimeout(() => { controller.abort() }, options.requestTimeoutMs)
    try {
      const response = await fetch(`${options.origin}/user/balance`, {
        method: 'GET',
        headers: {
          authorization: `Bearer ${key}`,
          accept: 'application/json',
        },
        signal: controller.signal,
        redirect: 'error',
      })
      if (!response.ok) {
        const message = await readErrorMessage(response)
        const code = response.status === 401 || response.status === 403 ? 'auth' : 'http'
        return { ok: false, error: { code, status: response.status, message } }
      }
      let body
      try {
        body = await response.json()
      } catch {
        return { ok: false, error: { code: 'malformed', message: 'The balance response is not JSON.' } }
      }
      const value = normalizeBalance(body)
      if (value === undefined) {
        return { ok: false, error: { code: 'malformed', message: 'The balance response has no readable balance_infos.' } }
      }
      return { ok: true, value }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        return { ok: false, error: { code: 'timeout', message: `No answer within ${options.requestTimeoutMs} ms.` } }
      }
      return {
        ok: false,
        error: { code: 'network', message: error instanceof Error ? error.message : String(error) },
      }
    } finally {
      clearTimeout(timer)
    }
  }

  /** Refresh the cached state once; concurrent callers share one request. */
  function refresh() {
    if (inFlight !== undefined) return inFlight
    const run = (async () => {
      state.fetching = true
      try {
        const resolved = await resolveKey()
        if (resolved === undefined) {
          state.configured = false
          state.keySource = null
          state.maskedKey = null
          state.isAvailable = null
          state.balances = []
          state.updatedAt = null
          state.error = null
          return
        }
        state.configured = true
        state.keySource = resolved.source
        state.maskedKey = maskKey(resolved.key)
        const result = await fetchBalance(resolved.key)
        if (result.ok) {
          state.isAvailable = result.value.isAvailable
          state.balances = result.value.balances
          state.updatedAt = Date.now()
          state.error = null
        } else {
          state.error = { ...result.error, at: Date.now() }
        }
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') {
          state.error = { code: 'timeout', message: 'Balance refresh was cancelled.', at: Date.now() }
        } else {
          state.error = {
            code: 'unexpected',
            message: error instanceof Error ? error.message : String(error),
            at: Date.now(),
          }
        }
      } finally {
        state.fetching = false
      }
    })()
    inFlight = run
    void run.finally(() => {
      if (inFlight === run) inFlight = undefined
    })
    return run
  }

  /** @returns {object} JSON-safe copy of the cached state. */
  function snapshot() {
    return {
      configured: state.configured,
      keySource: state.keySource,
      keyRef: options.apiKeyEnv,
      maskedKey: state.maskedKey,
      isAvailable: state.isAvailable,
      balances: state.balances.map((entry) => ({ ...entry })),
      updatedAt: state.updatedAt,
      error: state.error === null
        ? null
        : {
          code: state.error.code,
          status: state.error.status === undefined ? null : state.error.status,
          at: state.error.at === undefined ? null : state.error.at,
        },
      fetching: state.fetching,
      refreshIntervalMs: options.refreshIntervalMs,
    }
  }

  /**
   * Apply the browser-authentication and Host/Origin fence the connection
   * service owns when this composition has one. Without that service the Web
   * carrier has no authentication to apply, so mutating requests are limited
   * to loopback callers as defense in depth.
   * @param {Headers | Record<string, unknown>} headers - request headers.
   * @param {string | undefined} remoteAddress - socket peer when available.
   * @returns {number | undefined} a 401/403 rejection, or undefined when accepted.
   */
  function rejectionFor(headers, remoteAddress) {
    const connection = ctx.get('connection')
    if (connection !== undefined) return connection.requestRejection({ headers })
    if (remoteAddress !== undefined && !isLoopbackAddress(remoteAddress)) return 403
    return undefined
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: STATE_ROUTE,
    resource: async (request) => {
      const rejection = rejectionFor(request.headers, undefined)
      if (rejection !== undefined) return new Response(null, { status: rejection })
      return new Response(JSON.stringify(snapshot()), { status: 200, headers: JSON_RESPONSE_HEADERS })
    },
  }), 'deepseek-balance: state route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: REFRESH_ROUTE,
    handler: async (request, response) => {
      const rejection = rejectionFor(request.headers, request.socket?.remoteAddress)
      if (rejection !== undefined) {
        response.writeHead(rejection)
        response.end()
        return
      }
      if (request.method !== 'POST') {
        response.writeHead(405, { allow: 'POST' })
        response.end()
        return
      }
      await refresh()
      sendJson(response, 200, snapshot())
    },
  }), 'deepseek-balance: refresh route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: KEY_ROUTE,
    handler: async (request, response) => {
      const rejection = rejectionFor(request.headers, request.socket?.remoteAddress)
      if (rejection !== undefined) {
        response.writeHead(rejection)
        response.end()
        return
      }
      if (request.method !== 'POST') {
        response.writeHead(405, { allow: 'POST' })
        response.end()
        return
      }
      let body
      try {
        body = await readJsonBody(request)
      } catch {
        sendJson(response, 400, { code: 'bad-request', message: 'Expected a JSON request body.' })
        return
      }
      const candidate = typeof body?.apiKey === 'string' ? body.apiKey.trim() : ''
      if (candidate.length > MAX_KEY_LENGTH) {
        sendJson(response, 400, { code: 'bad-request', message: 'The API key is too long.' })
        return
      }
      const credentials = ctx.get('credentials')
      if (credentials === undefined) {
        sendJson(response, 409, {
          code: 'credentials-unavailable',
          message: 'This composition has no credentials service, so the key cannot be stored.',
        })
        return
      }
      if (candidate === '') {
        try {
          await credentials.deleteRecord(PLUGIN_RECORD_KEY)
        } catch {
          sendJson(response, 500, { code: 'save-failed' })
          return
        }
        await refresh()
        sendJson(response, 200, snapshot())
        return
      }
      // Prove the key can read this account's balance before persisting it.
      const probe = await fetchBalance(candidate)
      if (!probe.ok) {
        sendJson(response, probe.error.code === 'auth' ? 401 : 502, {
          code: probe.error.code === 'auth' ? 'auth' : 'probe-failed',
          status: probe.error.status === undefined ? null : probe.error.status,
        })
        return
      }
      try {
        await credentials.modifyRecord(PLUGIN_RECORD_KEY, async () => ({ kind: 'api-key', key: candidate }))
      } catch {
        sendJson(response, 500, { code: 'save-failed' })
        return
      }
      state.configured = true
      state.keySource = 'plugin'
      state.maskedKey = maskKey(candidate)
      state.isAvailable = probe.value.isAvailable
      state.balances = probe.value.balances
      state.updatedAt = Date.now()
      state.error = null
      await refresh()
      sendJson(response, 200, snapshot())
    },
  }), 'deepseek-balance: key route')

  ctx.effect(() => {
    void refresh()
    const timer = setInterval(() => { void refresh() }, options.refreshIntervalMs)
    return () => { clearInterval(timer) }
  }, 'deepseek-balance: polling')

  /** Read one row configuration into validated options. */
  function resolveOptions(config) {
    const origin = resolveOrigin(config.origin)
    return {
      apiKeyEnv: nonEmptyText(config.apiKeyEnv) ?? DEFAULT_API_KEY_ENV,
      apiKey: nonEmptyText(config.apiKey) ?? '',
      origin,
      refreshIntervalMs: boundedInteger(
        config.refreshIntervalMs,
        DEFAULT_REFRESH_INTERVAL_MS,
        MIN_REFRESH_INTERVAL_MS,
        MAX_REFRESH_INTERVAL_MS,
      ),
      requestTimeoutMs: boundedInteger(
        config.requestTimeoutMs,
        DEFAULT_REQUEST_TIMEOUT_MS,
        MIN_REQUEST_TIMEOUT_MS,
        MAX_REQUEST_TIMEOUT_MS,
      ),
    }
  }
}

const JSON_RESPONSE_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
}

/**
 * Turn one API answer into the cached shape.
 * @param {unknown} body - parsed JSON answer.
 * @returns {{ isAvailable: boolean, balances: object[] } | undefined}
 */
function normalizeBalance(body) {
  if (body === null || typeof body !== 'object') return undefined
  const infos = Array.isArray(body.balance_infos) ? body.balance_infos : undefined
  if (infos === undefined) return undefined
  const balances = []
  for (const info of infos) {
    if (info === null || typeof info !== 'object') continue
    const currency = typeof info.currency === 'string' ? info.currency.trim().toUpperCase() : ''
    if (currency === '') continue
    balances.push({
      currency,
      totalBalance: numericText(info.total_balance),
      grantedBalance: numericText(info.granted_balance),
      toppedUpBalance: numericText(info.topped_up_balance),
    })
  }
  return { isAvailable: body.is_available === true, balances }
}

/** Keep a numeric value as the exact server string, or fall back to a readable zero. */
function numericText(value) {
  if (typeof value === 'string' && value.trim() !== '') return value.trim()
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return '0'
}

/** Show only the recognizable head and tail of a key. */
function maskKey(key) {
  if (key.length <= 10) return '••••••••'
  return `${key.slice(0, 3)}…${key.slice(-4)}`
}

/** Read the human-readable part of a failed API answer without throwing. */
async function readErrorMessage(response) {
  try {
    const body = await response.json()
    const message = body?.error?.message
    if (typeof message === 'string' && message !== '') return message
  } catch {
    /* The error body is optional. */
  }
  return `HTTP ${response.status}`
}

/** Send one JSON answer. */
function sendJson(response, status, value) {
  const body = JSON.stringify(value)
  response.writeHead(status, {
    ...JSON_RESPONSE_HEADERS,
    'content-length': Buffer.byteLength(body),
  })
  response.end(body)
}

/** Read a bounded JSON request body. */
function readJsonBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    request.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Request body is too large.'))
        request.destroy()
        return
      }
      chunks.push(chunk)
    })
    request.on('end', () => {
      if (size === 0) {
        resolve({})
        return
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch (error) {
        reject(error)
      }
    })
    request.on('error', reject)
  })
}

/** Normalize the balance origin to one exact HTTP(S) origin without a trailing slash. */
function resolveOrigin(value) {
  const text = nonEmptyText(value) ?? DEFAULT_ORIGIN
  try {
    const url = new URL(text)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return DEFAULT_ORIGIN
    return url.origin
  } catch {
    return DEFAULT_ORIGIN
  }
}

/** Recognize loopback peers in Node's IPv4, IPv6, and mapped-IPv6 spellings. */
function isLoopbackAddress(address) {
  return address === '::1'
    || address === '127.0.0.1'
    || address.startsWith('127.')
    || address.startsWith('::ffff:127.')
}

function nonEmptyText(value) {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed === '' ? undefined : trimmed
}

function boundedInteger(value, fallback, min, max) {
  const number = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, Math.round(number)))
}
