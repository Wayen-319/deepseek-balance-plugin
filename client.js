/**
 * Browser half of the DeepSeek API balance monitor.
 *
 * Registers two slots:
 *   - `conversation.input.right`: the compact balance chip in the message
 *     composer toolbar, beside the model and send controls;
 *   - `shell.overlay`: the detail popover the chip opens (API key setup,
 *     per-wallet amounts, refresh).
 *
 * Data comes from the Host half's `/deepseek-balance/*` routes; the API key
 * itself never reaches this process.
 */
window.__ModuleLoader__.load({
  id: '@local/deepseek-balance',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'deepseek-balance'
    const STATE_ROUTE = '/deepseek-balance/state'
    const REFRESH_ROUTE = '/deepseek-balance/refresh'
    const KEY_ROUTE = '/deepseek-balance/key'
    const POLL_INTERVAL_MS = 15_000

    const zh = {
      'chip.label': 'API 余额',
      'chip.prefix': 'API',
      'chip.unset': '余额未设置',
      'chip.error': '余额读取失败',
      'chip.empty': '—',
      'chip.loading': '…',
      'chip.tooltip.value': 'DeepSeek API 余额：{value}。点击查看详情。',
      'chip.tooltip.unset': 'DeepSeek API 余额未设置。点击添加 API Key。',
      'chip.tooltip.error': 'DeepSeek API 余额读取失败。点击查看详情。',
      'chip.tooltip.loading': '正在读取 DeepSeek API 余额…',
      'chip.tooltip.stale': 'DeepSeek API 余额：{value}（最近一次读取失败，显示上次结果）。',
      'panel.title': 'DeepSeek API 余额',
      'panel.close': '关闭',
      'panel.refresh': '刷新',
      'panel.refreshing': '刷新中…',
      'panel.retry': '重试',
      'panel.updated': '更新于 {time}',
      'panel.stale': '上次成功更新于 {time}',
      'panel.total': '总余额',
      'panel.toppedUp': '充值余额',
      'panel.granted': '赠送余额',
      'panel.extra': '{currency} 余额',
      'panel.insufficient': '余额不足，API 调用可能失败',
      'panel.keySource': '密钥来源',
      'panel.masked': '当前密钥 {masked}',
      'panel.source.config': '插件配置',
      'panel.source.plugin': '插件密钥记录',
      'panel.source.credentials': '本机凭据（{ref}）',
      'panel.source.environment': '环境变量（{ref}）',
      'panel.setup.title': '连接 DeepSeek API',
      'panel.setup.body': '在 DeepSeek 开放平台创建 API Key 后粘贴到这里。插件只用它读取账户余额，不会显示完整密钥，也不会把密钥发送给模型。',
      'panel.setup.placeholder': 'sk-…',
      'panel.setup.keyLabel': 'DeepSeek API Key',
      'panel.setup.save': '保存并查询',
      'panel.setup.saving': '正在验证…',
      'panel.setup.cancel': '取消',
      'panel.change': '更换 API Key',
      'panel.clear': '移除密钥',
      'panel.clearing': '正在移除…',
      'panel.noBalances': '账户暂无余额记录',
      'panel.offline': '无法连接 Harness，请重试。',
      'error.auth': 'API Key 无效或已过期，请更换后重试。',
      'error.http': '余额服务返回错误（HTTP {status}）。',
      'error.hostHttp': 'Harness 返回错误（HTTP {status}）。',
      'error.network': '无法连接 api.deepseek.com，请检查网络或代理。',
      'error.timeout': '请求超时，请稍后重试。',
      'error.malformed': '余额响应无法识别。',
      'error.credentials': '当前环境没有可用的凭据存储，无法保存密钥。',
      'error.save': '保存或验证 API Key 失败，请重试。',
      'error.unknown': '读取余额失败，请重试。',
    }

    const en = {
      'chip.label': 'API balance',
      'chip.prefix': 'API',
      'chip.unset': 'balance not set',
      'chip.error': 'read failed',
      'chip.empty': '—',
      'chip.loading': '…',
      'chip.tooltip.value': 'DeepSeek API balance: {value}. Open details.',
      'chip.tooltip.unset': 'DeepSeek API balance is not set. Add an API key.',
      'chip.tooltip.error': 'Could not read the DeepSeek API balance. Open details.',
      'chip.tooltip.loading': 'Reading the DeepSeek API balance…',
      'chip.tooltip.stale': 'DeepSeek API balance: {value} (the latest read failed; showing the previous result).',
      'panel.title': 'DeepSeek API balance',
      'panel.close': 'Close',
      'panel.refresh': 'Refresh',
      'panel.refreshing': 'Refreshing…',
      'panel.retry': 'Retry',
      'panel.updated': 'Updated {time}',
      'panel.stale': 'Last successful update {time}',
      'panel.total': 'Total balance',
      'panel.toppedUp': 'Topped up',
      'panel.granted': 'Granted credit',
      'panel.extra': '{currency} balance',
      'panel.insufficient': 'Insufficient balance; API calls may fail',
      'panel.keySource': 'Key source',
      'panel.masked': 'Current key {masked}',
      'panel.source.config': 'Plugin configuration',
      'panel.source.plugin': 'Plugin key record',
      'panel.source.credentials': 'Local credentials ({ref})',
      'panel.source.environment': 'Environment ({ref})',
      'panel.setup.title': 'Connect the DeepSeek API',
      'panel.setup.body': 'Create an API key in the DeepSeek Platform and paste it here. The plugin uses it only to read the account balance; the full key is never displayed or sent to the model.',
      'panel.setup.placeholder': 'sk-…',
      'panel.setup.keyLabel': 'DeepSeek API key',
      'panel.setup.save': 'Save and check',
      'panel.setup.saving': 'Checking…',
      'panel.setup.cancel': 'Cancel',
      'panel.change': 'Change API key',
      'panel.clear': 'Remove key',
      'panel.clearing': 'Removing…',
      'panel.noBalances': 'The account returned no balance records',
      'panel.offline': 'Could not reach Harness. Try again.',
      'error.auth': 'The API key is invalid or expired. Replace it and try again.',
      'error.http': 'The balance service returned an error (HTTP {status}).',
      'error.hostHttp': 'Harness returned an error (HTTP {status}).',
      'error.network': 'Could not reach api.deepseek.com. Check the network or proxy.',
      'error.timeout': 'The request timed out. Try again later.',
      'error.malformed': 'The balance response could not be read.',
      'error.credentials': 'No credentials store is available in this composition, so the key cannot be saved.',
      'error.save': 'Could not save or verify the API key. Try again.',
      'error.unknown': 'Could not read the balance. Try again.',
    }

    const CSS = [
      /* Composer toolbar trigger */
      '.dsb-chip{display:inline-flex;align-items:center;gap:5px;height:28px;box-sizing:border-box;padding:0 9px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:18px;white-space:nowrap;cursor:pointer}',
      '.dsb-chip:hover{background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-border-l2)}',
      '.dsb-chip:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}',
      '.dsb-chip-icon{flex:none;display:inline-flex;align-items:center;justify-content:center;color:var(--dsw-alias-label-secondary)}',
      '.dsb-chip-value{font-variant-numeric:tabular-nums}',
      '.dsb-chip-flag{color:var(--dsw-alias-state-warn-primary);font-weight:600}',
      '.dsb-muted{color:var(--dsw-alias-label-secondary)}',
      '.dsb-stale{color:var(--dsw-alias-label-secondary)}',
      '.dsb-warn{color:var(--dsw-alias-state-warn-primary)}',
      '.dsb-error{color:var(--dsw-alias-state-error-primary)}',
      /* Popover */
      '.dsb-backdrop{position:fixed;inset:0;z-index:40;background:transparent;pointer-events:auto}',
      '.dsb-panel{position:fixed;z-index:41;width:320px;max-width:calc(100vw - 24px);max-height:min(70vh,560px);box-sizing:border-box;overflow:auto;padding:14px 16px 16px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.5;pointer-events:auto}',
      '.dsb-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:10px}',
      '.dsb-title{font-size:14px;font-weight:600;line-height:20px}',
      '.dsb-close{flex:none;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;margin:-2px -4px 0 0;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}',
      '.dsb-close:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}',
      '.dsb-close:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}',
      '.dsb-total{font-size:26px;font-weight:600;line-height:32px;letter-spacing:-0.01em;font-variant-numeric:tabular-nums}',
      '.dsb-sub{color:var(--dsw-alias-label-secondary);font-size:12px}',
      '.dsb-rows{display:flex;flex-direction:column;gap:7px;margin-top:12px;padding-top:12px;border-top:1px solid var(--dsw-alias-border-l1)}',
      '.dsb-row{display:flex;align-items:baseline;justify-content:space-between;gap:12px}',
      '.dsb-label{color:var(--dsw-alias-label-secondary)}',
      '.dsb-value{font-variant-numeric:tabular-nums;text-align:right}',
      '.dsb-warning{margin-top:10px;padding:7px 10px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-state-warn-primary);font-size:12px}',
      '.dsb-notice{margin-top:10px;padding:7px 10px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-state-error-primary);font-size:12px}',
      '.dsb-meta{display:flex;align-items:center;gap:6px;margin-top:10px;color:var(--dsw-alias-label-secondary);font-size:12px}',
      '.dsb-source{display:flex;flex-direction:column;gap:2px;margin-top:12px;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);font-size:12px}',
      '.dsb-actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:14px}',
      '.dsb-button{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:30px;padding:0 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;cursor:pointer}',
      '.dsb-button:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2)}',
      '.dsb-button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}',
      '.dsb-button:disabled{opacity:0.5;cursor:default}',
      '.dsb-button-primary{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-brand-primary);font-weight:600}',
      '.dsb-button-primary:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2)}',
      '.dsb-button-ghost{border-color:transparent;background:transparent;color:var(--dsw-alias-label-secondary)}',
      '.dsb-button-ghost:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}',
      '.dsb-form{display:flex;flex-direction:column;gap:8px;margin-top:12px}',
      '.dsb-input{width:100%;height:32px;box-sizing:border-box;padding:0 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px}',
      '.dsb-input::placeholder{color:var(--dsw-alias-label-secondary)}',
      '.dsb-input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-1px;border-color:transparent}',
      '.dsb-hint{margin:0;color:var(--dsw-alias-label-secondary);font-size:12px}',
      '.dsb-spinner{flex:none;width:12px;height:12px;border-radius:50%;border:1.5px solid var(--dsw-alias-border-l2);border-top-color:var(--dsw-alias-label-primary);animation:dsb-spin 0.8s linear infinite}',
      '.dsb-panel:focus{outline:none}',
      '@keyframes dsb-spin{to{transform:rotate(360deg)}}',
      '@media (prefers-reduced-motion: reduce){.dsb-spinner{animation:none}}',
    ].join('')

    /** Small in-memory store shared by the chip and the popover. */
    function createStore() {
      let snapshot = {
        open: false,
        editing: false,
        busy: null,
        state: null,
        phase: 'loading',
        notice: null,
        anchor: null,
        trigger: null,
      }
      const listeners = new Set()
      return {
        get() {
          return snapshot
        },
        set(patch) {
          snapshot = { ...snapshot, ...patch }
          for (const listener of [...listeners]) listener()
        },
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
      }
    }

    function useStore(store) {
      const [snapshot, setSnapshot] = React.useState(store.get)
      React.useEffect(() => {
        const unsubscribe = store.subscribe(() => { setSnapshot(store.get()) })
        setSnapshot(store.get())
        return unsubscribe
      }, [store])
      return snapshot
    }

    /** Browser-side calls into the Host half. */
    async function requestJson(path, init) {
      let response
      try {
        response = await fetch(path, {
          credentials: 'same-origin',
          cache: 'no-store',
          ...init,
        })
      } catch {
        const error = new Error('The Host did not answer.')
        error.code = 'host-offline'
        throw error
      }
      const text = await response.text()
      let payload = null
      if (text !== '') {
        try {
          payload = JSON.parse(text)
        } catch {
          payload = null
        }
      }
      if (!response.ok) {
        const error = new Error(payload?.message ?? `HTTP ${response.status}`)
        error.code = typeof payload?.code === 'string' ? payload.code : 'host-http'
        error.status = response.status
        throw error
      }
      if (payload === null || typeof payload !== 'object') {
        const error = new Error('The Host answered with an unreadable payload.')
        error.code = 'host-malformed'
        throw error
      }
      return payload
    }

    function createActions(store) {
      function failure(error) {
        return {
          code: typeof error?.code === 'string' ? error.code : 'host-offline',
          status: typeof error?.status === 'number' ? error.status : null,
          at: Date.now(),
        }
      }

      async function poll() {
        if (store.get().busy !== null) return
        try {
          const state = await requestJson(STATE_ROUTE)
          store.set({ state, phase: 'ready', notice: null })
        } catch (error) {
          if (store.get().state === null) store.set({ phase: 'error', notice: failure(error) })
        }
      }

      async function refreshNow() {
        if (store.get().busy !== null) return
        store.set({ busy: 'refresh' })
        try {
          const state = await requestJson(REFRESH_ROUTE, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: '{}',
          })
          store.set({ state, phase: 'ready', busy: null, notice: null })
        } catch (error) {
          store.set({ busy: null, notice: failure(error) })
        }
      }

      async function saveKey(value) {
        const apiKey = String(value).trim()
        if (apiKey === '' || store.get().busy !== null) return
        store.set({ busy: 'save', notice: null })
        try {
          const state = await requestJson(KEY_ROUTE, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ apiKey }),
          })
          store.set({ state, phase: 'ready', busy: null, editing: false, notice: null })
        } catch (error) {
          store.set({ busy: null, notice: failure(error) })
        }
      }

      async function clearKey() {
        if (store.get().busy !== null) return
        store.set({ busy: 'clear', notice: null })
        try {
          const state = await requestJson(KEY_ROUTE, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ apiKey: '' }),
          })
          store.set({ state, phase: 'ready', busy: null, editing: false, notice: null })
        } catch (error) {
          store.set({ busy: null, notice: failure(error) })
        }
      }

      function open(anchor, trigger) {
        const state = store.get().state
        store.set({
          open: true,
          anchor: anchor === undefined ? null : anchor,
          trigger: trigger === undefined ? null : trigger,
          editing: state !== null && state.configured === false,
        })
        void poll()
        void refreshNow()
      }

      function close() {
        const trigger = store.get().trigger
        store.set({ open: false, editing: false, notice: null, anchor: null, trigger: null })
        // Return keyboard focus to the chip that opened the popover.
        if (trigger !== null && trigger !== undefined
          && typeof trigger.focus === 'function' && document.contains(trigger)) {
          trigger.focus()
        }
      }

      function toggle(anchor, trigger) {
        if (store.get().open) close()
        else open(anchor, trigger)
      }

      function editKey() {
        store.set({ editing: true, notice: null })
      }

      function cancelEdit() {
        store.set({ editing: false, notice: null })
      }

      return { poll, refreshNow, saveKey, clearKey, open, close, toggle, editKey, cancelEdit }
    }

    const CURRENCY_SYMBOL = { CNY: '¥', USD: '$' }

    function symbolOf(currency) {
      return CURRENCY_SYMBOL[currency] ?? `${currency} `
    }

    function amountText(balance) {
      return `${symbolOf(balance.currency)}${balance.totalBalance}`
    }

    function chipView(t, snapshot) {
      const prefix = t('chip.prefix')
      const state = snapshot.state
      if (state === null) {
        if (snapshot.phase === 'error') {
          return { text: `${prefix} ${t('chip.error')}`, amount: null, tone: 'error', stale: false }
        }
        return { text: `${prefix} ${t('chip.loading')}`, amount: null, tone: 'muted', stale: false }
      }
      if (state.configured !== true) {
        return { text: `${prefix} ${t('chip.unset')}`, amount: null, tone: 'muted', stale: false }
      }
      const primary = Array.isArray(state.balances) ? state.balances[0] : undefined
      if (primary !== undefined) {
        const amount = `${symbolOf(primary.currency)}${primary.totalBalance}`
        const stale = state.error !== null && state.error !== undefined
        return {
          text: `${prefix} ${amount}`,
          amount,
          tone: stale ? 'stale' : (state.isAvailable === false ? 'warn' : 'plain'),
          stale,
          flag: stale,
        }
      }
      if (state.error !== null && state.error !== undefined) {
        return { text: `${prefix} ${t('chip.error')}`, amount: null, tone: 'error', stale: false }
      }
      return { text: `${prefix} ${t('chip.empty')}`, amount: null, tone: 'muted', stale: false }
    }

    function chipTooltip(t, state, view) {
      if (state === null) {
        return view.tone === 'error' ? t('chip.tooltip.error') : t('chip.tooltip.loading')
      }
      if (state.configured !== true) return t('chip.tooltip.unset')
      if (view.tone === 'error' || view.amount === null) return t('chip.tooltip.error')
      if (view.stale) return t('chip.tooltip.stale', { value: view.amount })
      return t('chip.tooltip.value', { value: view.amount })
    }

    function formatTime(ms) {
      try {
        const date = new Date(ms)
        const time = date.toLocaleTimeString(undefined, {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
        const now = new Date()
        if (date.getFullYear() === now.getFullYear()
          && date.getMonth() === now.getMonth()
          && date.getDate() === now.getDate()) return time
        const day = date.toLocaleDateString(undefined, { month: '2-digit', day: '2-digit' })
        return `${day} ${time}`
      } catch {
        return ''
      }
    }

    function noticeText(t, notice) {
      if (notice === null || notice === undefined) return null
      switch (notice.code) {
        case 'auth':
          return t('error.auth')
        case 'http':
          return t('error.http', { status: notice.status === null || notice.status === undefined ? '?' : notice.status })
        case 'timeout':
          return t('error.timeout')
        case 'network':
          return t('error.network')
        case 'host-offline':
          return t('panel.offline')
        case 'host-http':
          return t('error.hostHttp', { status: notice.status === null || notice.status === undefined ? '?' : notice.status })
        case 'malformed':
        case 'host-malformed':
          return t('error.malformed')
        case 'credentials-unavailable':
          return t('error.credentials')
        case 'save-failed':
        case 'probe-failed':
          return t('error.save')
        default:
          return t('error.unknown')
      }
    }

    function sourceText(t, state) {
      if (state === null || state.keySource === null || state.keySource === undefined) return ''
      if (state.keySource === 'config') return t('panel.source.config')
      if (state.keySource === 'plugin') return t('panel.source.plugin')
      if (state.keySource === 'credentials') return t('panel.source.credentials', { ref: state.keyRef })
      return t('panel.source.environment', { ref: state.keyRef })
    }

    function CoinIcon({ size }) {
      const px = typeof size === 'number' ? size : 16
      return h('svg', {
        viewBox: '0 0 20 20',
        width: px,
        height: px,
        'aria-hidden': 'true',
        focusable: 'false',
      },
        h('circle', {
          cx: 10, cy: 10, r: 7.25,
          fill: 'none', stroke: 'currentColor', strokeWidth: 1.5,
        }),
        h('path', {
          d: 'M6.9 6.6 10 10.3 13.1 6.6',
          fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round',
        }),
        h('path', {
          d: 'M10 10.3v3.9',
          fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round',
        }),
        h('path', {
          d: 'M7.4 11.4h5.2M7.4 13.2h5.2',
          fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round',
        }),
      )
    }

    function CloseIcon() {
      return h('svg', { viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': 'true', focusable: 'false' },
        h('path', {
          d: 'M4 4l8 8M12 4l-8 8',
          fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round',
        }),
      )
    }

    function row(label, value, key) {
      return h('div', { className: 'dsb-row', key },
        h('span', { className: 'dsb-label' }, label),
        h('span', { className: 'dsb-value' }, value),
      )
    }

    function BalanceChip({ t, store, actions, translate }) {
      const tr = typeof t === 'function' ? t : translate
      const snapshot = useStore(store)
      const view = chipView(tr, snapshot)
      const tooltip = chipTooltip(tr, snapshot.state, view)
      React.useEffect(() => () => { actions.close() }, [actions])
      const openFromChip = (event) => {
        const rect = event.currentTarget.getBoundingClientRect()
        actions.toggle({ left: rect.left, top: rect.top }, event.currentTarget)
      }
      const trigger = h('button', {
        type: 'button',
        className: 'dsb-chip',
        title: tooltip,
        'aria-label': tooltip,
        'aria-haspopup': 'dialog',
        'aria-expanded': snapshot.open ? 'true' : 'false',
        onClick: openFromChip,
      },
        h('span', { className: 'dsb-chip-icon', key: 'icon' }, h(CoinIcon, { size: 14 })),
        h('span', { className: `dsb-chip-value dsb-${view.tone}`, key: 'value' }, view.text),
        view.flag ? h('span', { className: 'dsb-chip-flag', key: 'flag' }, '!') : null,
      )
      return h(React.Fragment, null,
        h('style', { key: 'style' }, CSS),
        trigger,
      )
    }

    function SetupForm({ t, actions, snapshot, configured, removable }) {
      const [draft, setDraft] = React.useState('')
      const busy = snapshot.busy !== null
      React.useEffect(() => {
        if (!snapshot.editing) setDraft('')
      }, [snapshot.editing])
      return h('form', {
        className: 'dsb-form',
        onSubmit: (event) => {
          event.preventDefault()
          void actions.saveKey(draft)
        },
      },
        h('input', {
          className: 'dsb-input',
          type: 'password',
          value: draft,
          autoComplete: 'off',
          spellCheck: false,
          placeholder: t('panel.setup.placeholder'),
          'aria-label': t('panel.setup.keyLabel'),
          autoFocus: true,
          disabled: busy,
          onChange: (event) => { setDraft(event.target.value) },
        }),
        configured ? null : h('p', { className: 'dsb-hint' }, t('panel.setup.body')),
        h('div', { className: 'dsb-actions' },
          h('button', {
            type: 'submit',
            className: 'dsb-button dsb-button-primary',
            disabled: busy || draft.trim() === '',
          }, snapshot.busy === 'save' ? t('panel.setup.saving') : t('panel.setup.save')),
          configured
            ? h('button', {
              type: 'button',
              className: 'dsb-button dsb-button-ghost',
              disabled: busy,
              onClick: () => { actions.cancelEdit() },
            }, t('panel.setup.cancel'))
            : null,
          configured && removable
            ? h('button', {
              type: 'button',
              className: 'dsb-button dsb-button-ghost',
              disabled: busy,
              onClick: () => { void actions.clearKey() },
            }, snapshot.busy === 'clear' ? t('panel.clearing') : t('panel.clear'))
            : null,
        ),
      )
    }

    function BalanceBody({ t, actions, snapshot }) {
      const state = snapshot.state
      const balances = Array.isArray(state.balances) ? state.balances : []
      const primary = balances[0]
      const extra = balances.slice(1)
      const error = noticeText(t, state.error)
      const notice = noticeText(t, snapshot.notice)
      const updatedAt = typeof state.updatedAt === 'number' ? state.updatedAt : null
      const busy = snapshot.busy !== null
      return h(React.Fragment, null,
        primary !== undefined
          ? h('div', { className: 'dsb-total', 'aria-live': 'polite' }, amountText(primary))
          : h('div', { className: 'dsb-sub' }, t('panel.noBalances')),
        primary !== undefined
          ? h('div', { className: 'dsb-sub' }, `${t('panel.total')} · ${primary.currency}`)
          : null,
        state.isAvailable === false
          ? h('div', { className: 'dsb-warning' }, t('panel.insufficient'))
          : null,
        primary !== undefined
          ? h('div', { className: 'dsb-rows' },
            row(t('panel.toppedUp'), `${symbolOf(primary.currency)}${primary.toppedUpBalance}`, 'topped'),
            row(t('panel.granted'), `${symbolOf(primary.currency)}${primary.grantedBalance}`, 'granted'),
            ...extra.map(balance => row(
              t('panel.extra', { currency: balance.currency }),
              `${symbolOf(balance.currency)}${balance.totalBalance}`,
              balance.currency,
            )),
          )
          : null,
        error !== null ? h('div', { className: 'dsb-notice' }, error) : null,
        notice !== null ? h('div', { className: 'dsb-notice' }, notice) : null,
        updatedAt !== null
          ? h('div', { className: 'dsb-meta' },
            h('span', null, t(state.error === null ? 'panel.updated' : 'panel.stale', { time: formatTime(updatedAt) })),
            busy || state.fetching === true ? h('span', { className: 'dsb-spinner', key: 'spinner', 'aria-hidden': 'true' }) : null,
          )
          : null,
        h('div', { className: 'dsb-source' },
          h('span', null, `${t('panel.keySource')} · ${sourceText(t, state)}`),
          state.maskedKey ? h('span', null, t('panel.masked', { masked: state.maskedKey })) : null,
        ),
        h('div', { className: 'dsb-actions' },
          h('button', {
            type: 'button',
            className: 'dsb-button',
            disabled: busy,
            onClick: () => { void actions.refreshNow() },
          }, snapshot.busy === 'refresh' ? t('panel.refreshing') : t('panel.refresh')),
          state.keySource !== 'config'
            ? h('button', {
              type: 'button',
              className: 'dsb-button dsb-button-ghost',
              disabled: busy,
              onClick: () => { actions.editKey() },
            }, t('panel.change'))
            : null,
        ),
      )
    }

    function BalancePanel({ t, store, actions, translate }) {
      const tr = typeof t === 'function' ? t : translate
      const snapshot = useStore(store)
      const open = snapshot.open
      const panelRef = React.useRef(null)
      React.useEffect(() => {
        if (!open) return undefined
        const panel = panelRef.current
        if (panel !== null && !panel.contains(document.activeElement)) panel.focus()
        const onKeyDown = (event) => {
          if (event.key === 'Escape') {
            actions.close()
            return
          }
          if (event.key !== 'Tab') return
          const node = panelRef.current
          if (node === null) return
          const focusable = node.querySelectorAll(
            'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
          )
          if (focusable.length === 0) {
            event.preventDefault()
            node.focus()
            return
          }
          const first = focusable[0]
          const last = focusable[focusable.length - 1]
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault()
            last.focus()
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault()
            first.focus()
          }
        }
        const onResize = () => { actions.close() }
        document.addEventListener('keydown', onKeyDown)
        window.addEventListener('resize', onResize)
        return () => {
          document.removeEventListener('keydown', onKeyDown)
          window.removeEventListener('resize', onResize)
        }
      }, [open, actions])
      if (!open) return null
      const state = snapshot.state
      const configured = state !== null && state.configured === true
      const anchor = snapshot.anchor
      const viewportWidth = typeof window === 'undefined' ? 1280 : window.innerWidth
      const viewportHeight = typeof window === 'undefined' ? 800 : window.innerHeight
      const panelWidth = Math.min(320, viewportWidth - 24)
      let panelLeft = 12
      let panelBottom = 90
      if (anchor !== null && anchor !== undefined) {
        panelLeft = Math.min(Math.max(12, anchor.left), Math.max(12, viewportWidth - panelWidth - 12))
        panelBottom = Math.max(12, viewportHeight - anchor.top + 8)
      }
      let body
      if (state === null) {
        const waiting = snapshot.phase === 'loading' && snapshot.notice === null
        body = waiting
          ? h('div', { className: 'dsb-meta' }, h('span', { className: 'dsb-spinner', 'aria-hidden': 'true' }), tr('panel.refreshing'))
          : h(React.Fragment, null,
            h('div', { className: 'dsb-notice' }, noticeText(tr, snapshot.notice) ?? tr('panel.offline')),
            h('div', { className: 'dsb-actions' },
              h('button', {
                type: 'button',
                className: 'dsb-button',
                disabled: snapshot.busy !== null,
                onClick: () => { void actions.refreshNow() },
              }, snapshot.busy !== null ? tr('panel.refreshing') : tr('panel.retry')),
            ),
          )
      } else if (snapshot.editing || !configured) {
        body = h(React.Fragment, null,
          configured
            ? null
            : h('div', { className: 'dsb-sub', style: { marginBottom: '2px' } }, tr('panel.setup.title')),
          h(SetupForm, {
            t: tr,
            actions,
            snapshot,
            configured,
            removable: state !== null && state.keySource === 'plugin',
          }),
          noticeText(tr, snapshot.notice) !== null
            ? h('div', { className: 'dsb-notice' }, noticeText(tr, snapshot.notice))
            : null,
        )
      } else {
        body = h(BalanceBody, { t: tr, actions, snapshot })
      }
      return h(React.Fragment, null,
        h('style', { key: 'style' }, CSS),
        h('div', { className: 'dsb-backdrop', key: 'backdrop', onClick: () => { actions.close() } }),
        h('div', {
          className: 'dsb-panel',
          key: 'panel',
          ref: panelRef,
          tabIndex: -1,
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': tr('panel.title'),
          style: { left: `${panelLeft}px`, bottom: `${panelBottom}px` },
          onClick: (event) => { event.stopPropagation() },
        },
          h('div', { className: 'dsb-head' },
            h('div', { className: 'dsb-title' }, tr('panel.title')),
            h('button', {
              type: 'button',
              className: 'dsb-close',
              'aria-label': tr('panel.close'),
              onClick: () => { actions.close() },
            }, h(CloseIcon)),
          ),
          body,
        ),
      )
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'deepseek-balance: dictionaries')
        const translate = ctx.locale.bind(NS)
        const store = createStore()
        const actions = createActions(store)
        ctx.effect(() => ctx.locale.subscribe(() => { store.set({}) }), 'deepseek-balance: locale refresh')
        const injected = () => ({ store, actions, translate })
        ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
          name: 'conversation.input.right',
          id: 'deepseek-balance',
          order: 5,
          locale: NS,
          label: () => translate('chip.label'),
          inject: injected,
        }, BalanceChip))
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'deepseek-balance.panel',
          order: 20,
          locale: NS,
          inject: injected,
        }, BalancePanel))
        ctx.effect(() => {
          void actions.poll()
          const timer = window.setInterval(() => { void actions.poll() }, POLL_INTERVAL_MS)
          return () => { window.clearInterval(timer) }
        }, 'deepseek-balance: state polling')
        ctx.effect(() => {
          const onVisibilityChange = () => {
            if (document.visibilityState === 'visible') void actions.poll()
          }
          document.addEventListener('visibilitychange', onVisibilityChange)
          return () => { document.removeEventListener('visibilitychange', onVisibilityChange) }
        }, 'deepseek-balance: visibility refresh')
      },
    }
  },
})
