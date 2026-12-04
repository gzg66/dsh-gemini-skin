/* Gemini Aurora — client half.
 *
 * Injects one scoped stylesheet and the settings section. No slot occupancy
 * beyond `settings.section`, so it cannot collide with another skin; every
 * resource is released through ctx.effect. Decorative motion pauses whenever
 * the window is in the background, and video wallpapers pause with it. */
window.__ModuleLoader__.load({
  id: 'dsh-gemini-skin',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const CSS = __CSS__;
    const ATTR = 'data-dsh-gemini';
    const STYLE_ID = 'dsh-gemini-skin-style';
    const SETTINGS_KEY = 'dsh-gemini:settings:v1';
    const DEFAULT_SETTINGS = Object.freeze({
      motion: 'full',
      glass: 'frosted',
      glassVideo: false,
      aurora: 70,
      wallpaper: null,
      wallpaperOpacity: 35,
      wallpaperKind: null,
      wallpaperName: null,
      wallpaperId: null,
      wallpaperUrl: null,
    })
    const WALLPAPER_API = '/gemini-skin/wallpapers'
    const WP_DB = 'dsh-gemini-wallpaper'
    const WP_STORE = 'wallpaper'
    const WP_KEY = 'video'
    const ASSET_VERSION = '2'
    let wallpaperToken = 0
    let wallpaperLayer = null
    let wallpaperVideo = null
    let wallpaperObjectUrl = null
    let wallpaperMountedKey = null
    let legacyVideoMigrating = false
    let legacyImageMigrating = false
    let windowActive = true

    function readSettings() {
      try {
        const stored = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null')
        return { ...DEFAULT_SETTINGS, ...(stored !== null && typeof stored === 'object' ? stored : {}) }
      } catch {
        return { ...DEFAULT_SETTINGS }
      }
    }

    function writeSettings(settings) {
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
        return true
      } catch {
        return false
      }
    }

    async function listWallpapers() {
      try {
        const response = await fetch(WALLPAPER_API, { headers: { accept: 'application/json' } })
        if (!response.ok) return []
        const list = await response.json()
        return Array.isArray(list) ? list : []
      } catch {
        return []
      }
    }

    async function uploadWallpaper(blob, name, kind) {
      const response = await fetch(`${WALLPAPER_API}?name=${encodeURIComponent(name)}&kind=${kind}`, {
        method: 'POST',
        headers: { 'content-type': blob.type || (kind === 'video' ? 'video/mp4' : 'image/jpeg') },
        body: blob,
      })
      if (!response.ok) throw new Error(`wallpaper upload failed: ${response.status}`)
      return response.json()
    }

    async function deleteStoredWallpaper(id) {
      try {
        const response = await fetch(`${WALLPAPER_API}/${encodeURIComponent(id)}`, { method: 'DELETE' })
        return response.ok
      } catch {
        return false
      }
    }

    function openWallpaperDb() {
      return new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') {
          reject(new Error('indexedDB unavailable'))
          return
        }
        const request = indexedDB.open(WP_DB, 1)
        request.onupgradeneeded = () => {
          const db = request.result
          if (!db.objectStoreNames.contains(WP_STORE)) db.createObjectStore(WP_STORE)
        }
        request.onsuccess = () => { resolve(request.result) }
        request.onerror = () => { reject(request.error) }
      })
    }

    async function getLegacyVideo() {
      try {
        const db = await openWallpaperDb()
        try {
          const blob = await new Promise((resolve, reject) => {
            const transaction = db.transaction(WP_STORE, 'readonly')
            const request = transaction.objectStore(WP_STORE).get(WP_KEY)
            request.onsuccess = () => { resolve(request.result) }
            request.onerror = () => { reject(request.error) }
          })
          return blob instanceof Blob ? blob : null
        } finally {
          db.close()
        }
      } catch {
        return null
      }
    }

    async function deleteLegacyVideo() {
      try {
        const db = await openWallpaperDb()
        try {
          await new Promise((resolve, reject) => {
            const transaction = db.transaction(WP_STORE, 'readwrite')
            transaction.objectStore(WP_STORE).delete(WP_KEY)
            transaction.oncomplete = () => { resolve() }
            transaction.onerror = () => { reject(transaction.error) }
          })
        } finally {
          db.close()
        }
      } catch {
        // Nothing to remove.
      }
    }

    function removeWallpaperVideo() {
      wallpaperToken += 1
      wallpaperMountedKey = null
      if (wallpaperLayer !== null) {
        wallpaperLayer.remove()
        wallpaperLayer = null
      }
      wallpaperVideo = null
      if (wallpaperObjectUrl !== null) {
        URL.revokeObjectURL(wallpaperObjectUrl)
        wallpaperObjectUrl = null
      }
    }

    function versionedAsset(url) {
      if (typeof url !== 'string' || url === '') return url
      if (!url.startsWith('/gemini-skin/wallpapers/')) return url
      if (url.includes('?v=')) return url
      return `${url}?v=${ASSET_VERSION}`
    }

    function pageInactive() {
      return document.hidden || !windowActive
    }

    function syncDecorativePause() {
      document.documentElement.toggleAttribute('data-gemini-paused', pageInactive())
    }

    function syncVideoPlayback(motion) {
      if (wallpaperVideo === null) return
      if (motion === 'off' || pageInactive()) wallpaperVideo.pause()
      else void wallpaperVideo.play().catch(() => {})
    }

    function mountVideoLayer(url, key, motion) {
      if (wallpaperLayer !== null && wallpaperMountedKey === key) {
        syncVideoPlayback(motion)
        return
      }
      removeWallpaperVideo()
      wallpaperMountedKey = key
      const layer = document.createElement('div')
      layer.className = 'gm-wallpaper-video-layer'
      layer.setAttribute('aria-hidden', 'true')
      const video = document.createElement('video')
      video.muted = true
      video.loop = true
      video.autoplay = true
      video.playsInline = true
      video.src = url
      const veil = document.createElement('div')
      veil.className = 'gm-wallpaper-video-veil'
      layer.append(video, veil)
      document.body.prepend(layer)
      wallpaperLayer = layer
      wallpaperVideo = video
      syncVideoPlayback(motion)
    }

    async function migrateLegacyVideo(blob, settings) {
      if (legacyVideoMigrating) return
      legacyVideoMigrating = true
      try {
        let entry = null
        try {
          const existing = await listWallpapers()
          entry = existing.find((item) => item.kind === 'video' && item.bytes === blob.size) || null
        } catch {
          entry = null
        }
        if (entry === null) entry = await uploadWallpaper(blob, settings.wallpaperName || 'wallpaper.mp4', 'video')
        const current = readSettings()
        if (current.wallpaperKind !== 'video' || current.wallpaperUrl !== null) return
        const next = {
          ...current,
          wallpaper: null,
          wallpaperKind: 'video',
          wallpaperName: entry.name,
          wallpaperId: entry.id,
          wallpaperUrl: entry.url,
        }
        writeSettings(next)
        await deleteLegacyVideo()
        applySettings(next)
        window.dispatchEvent(new Event('gemini-wallpaper-changed'))
      } catch {
        // Keep the legacy blob playing when the host store is unavailable.
      } finally {
        legacyVideoMigrating = false
      }
    }

    async function migrateLegacyImage(settings) {
      if (legacyImageMigrating || typeof settings.wallpaper !== 'string') return
      legacyImageMigrating = true
      try {
        const response = await fetch(settings.wallpaper)
        const blob = await response.blob()
        let entry = null
        try {
          const existing = await listWallpapers()
          entry = existing.find((item) => item.kind === 'image' && item.bytes === blob.size) || null
        } catch {
          entry = null
        }
        if (entry === null) entry = await uploadWallpaper(blob, settings.wallpaperName || 'wallpaper.jpg', 'image')
        const current = readSettings()
        if (current.wallpaperUrl !== null || current.wallpaper !== settings.wallpaper) return
        const next = {
          ...current,
          wallpaper: null,
          wallpaperKind: 'image',
          wallpaperName: entry.name,
          wallpaperId: entry.id,
          wallpaperUrl: entry.url,
        }
        writeSettings(next)
        applySettings(next)
        window.dispatchEvent(new Event('gemini-wallpaper-changed'))
      } catch {
        // The data URL stays valid.
      } finally {
        legacyImageMigrating = false
      }
    }

    async function mountWallpaperVideo(settings) {
      const source = versionedAsset(settings.wallpaperUrl)
      if (typeof source === 'string' && source !== '') {
        mountVideoLayer(source, source, settings.motion)
        return
      }
      const key = settings.wallpaperName || 'legacy-video'
      if (wallpaperLayer !== null && wallpaperMountedKey === key) {
        syncVideoPlayback(settings.motion)
        return
      }
      removeWallpaperVideo()
      const token = wallpaperToken
      const blob = await getLegacyVideo()
      if (token !== wallpaperToken || blob === null) return
      const url = URL.createObjectURL(blob)
      wallpaperObjectUrl = url
      mountVideoLayer(url, key, settings.motion)
      void migrateLegacyVideo(blob, settings)
    }

    function applySettings(settings) {
      const root = document.documentElement
      syncDecorativePause()
      root.setAttribute('data-gemini-motion', settings.motion)
      root.style.setProperty('--gemini-aurora-strength', String(Math.max(0, Math.min(100, settings.aurora)) / 100))

      const hasUrl = typeof settings.wallpaperUrl === 'string' && settings.wallpaperUrl !== ''
      const hasLegacyImage = typeof settings.wallpaper === 'string' && settings.wallpaper.startsWith('data:image/')
      const kind = settings.wallpaperKind === 'video'
        ? 'video'
        : (hasUrl || hasLegacyImage ? 'image' : null)
      const veil = 1 - 0.65 * (Math.max(0, Math.min(100, settings.wallpaperOpacity)) / 100)

      root.toggleAttribute('data-dsh-gemini-wallpaper', kind === 'image')
      root.toggleAttribute('data-dsh-gemini-wallpaper-video', kind === 'video')

      const glass = ['off', 'clear', 'frosted', 'liquid'].includes(settings.glass) ? settings.glass : 'frosted'
      // Large surfaces lose their blur over a playing video unless the user
      // forces it; cards, composer and menus keep their small glass layer.
      const largeGlass = (glass === 'frosted' || glass === 'liquid') && kind === 'video' && settings.glassVideo !== true
        ? 'clear'
        : glass
      root.setAttribute('data-gemini-glass', glass)
      root.setAttribute('data-gemini-glass-large', largeGlass)

      if (kind === null) {
        root.style.removeProperty('--gemini-wallpaper-image')
        root.style.removeProperty('--gemini-wallpaper-veil')
        removeWallpaperVideo()
        return
      }

      root.style.setProperty('--gemini-wallpaper-veil', veil.toFixed(3))
      if (kind === 'image') {
        const image = hasUrl ? versionedAsset(settings.wallpaperUrl) : settings.wallpaper
        root.style.setProperty('--gemini-wallpaper-image', `url("${image}")`)
        removeWallpaperVideo()
        if (!hasUrl && hasLegacyImage) void migrateLegacyImage(settings)
        return
      }

      root.style.removeProperty('--gemini-wallpaper-image')
      void mountWallpaperVideo(settings)
      syncVideoPlayback(settings.motion)
    }

    function clearSettingsAttributes() {
      const root = document.documentElement
      root.removeAttribute('data-gemini-motion')
      root.removeAttribute('data-dsh-gemini-wallpaper')
      root.removeAttribute('data-dsh-gemini-wallpaper-video')
      root.removeAttribute('data-gemini-paused')
      root.removeAttribute('data-gemini-glass')
      root.removeAttribute('data-gemini-glass-large')
      root.style.removeProperty('--gemini-aurora-strength')
      root.style.removeProperty('--gemini-wallpaper-image')
      root.style.removeProperty('--gemini-wallpaper-veil')
      removeWallpaperVideo()
    }

    async function fileToWallpaper(file) {
      const url = URL.createObjectURL(file)
      try {
        const image = await new Promise((resolve, reject) => {
          const node = new Image()
          node.onload = () => { resolve(node) }
          node.onerror = () => { reject(new Error('image decode failed')) }
          node.src = url
        })
        const max = 2560
        const scale = Math.min(1, max / Math.max(image.naturalWidth, image.naturalHeight))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
        const context = canvas.getContext('2d')
        if (context === null) throw new Error('canvas unavailable')
        context.drawImage(image, 0, 0, canvas.width, canvas.height)
        return canvas.toDataURL('image/jpeg', 0.84)
      } finally {
        URL.revokeObjectURL(url)
      }
    }

    function Seg({ value, options, onChange }) {
      return h('div', { className: 'gm-seg' }, options.map(([id, label]) => h('button', {
        key: id,
        type: 'button',
        className: value === id ? 'gm-on' : '',
        onClick: () => { onChange(id) },
      }, label)))
    }

    function SettingsPage() {
      const [settings, setSettings] = React.useState(() => readSettings())
      const [status, setStatus] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [history, setHistory] = React.useState([])
      const fileRef = React.useRef(null)

      const refreshHistory = async () => { setHistory(await listWallpapers()) }

      React.useEffect(() => {
        let alive = true
        void refreshHistory()
        const onChanged = () => {
          // A migration writes new host-backed settings; pick them up while the
          // page is open instead of showing a stale preview.
          void refreshHistory().then(() => { if (alive) setSettings(readSettings()) })
        }
        window.addEventListener('gemini-wallpaper-changed', onChanged)
        return () => {
          alive = false
          window.removeEventListener('gemini-wallpaper-changed', onChanged)
        }
      }, [])

      const update = (patch) => {
        const next = { ...settings, ...patch }
        setSettings(next)
        setStatus(writeSettings(next) ? '' : '保存失败：浏览器存储空间不足')
        applySettings(next)
      }

      const pick = () => { if (fileRef.current !== null) fileRef.current.click() }

      const applyEntry = (entry) => {
        const next = {
          ...settings,
          wallpaper: null,
          wallpaperKind: entry.kind === 'video' ? 'video' : 'image',
          wallpaperName: entry.name,
          wallpaperId: entry.id,
          wallpaperUrl: entry.url,
        }
        setSettings(next)
        writeSettings(next)
        applySettings(next)
        setStatus('')
      }

      const onFile = async (event) => {
        const file = event.target.files && event.target.files[0]
        event.target.value = ''
        if (!file) return
        setBusy(true)
        const isVideo = file.type === 'video/mp4' || file.type === 'video/webm'
        setStatus(isVideo ? '正在导入视频并生成 1080p 轻量副本…' : '正在导入…')
        try {
          let blob = file
          let name = file.name
          if (!isVideo) {
            const dataUrl = await fileToWallpaper(file)
            blob = await (await fetch(dataUrl)).blob()
            name = `${file.name.replace(/\.[^.]+$/, '')}.jpg`
          }
          const entry = await uploadWallpaper(blob, name, isVideo ? 'video' : 'image')
          applyEntry(entry)
          await refreshHistory()
          setStatus(entry.optimized === true ? '已导入并应用（1080p 轻量副本）' : '已导入并应用')
        } catch {
          setStatus('导入失败：请检查文件大小或宿主存储权限')
        } finally {
          setBusy(false)
        }
      }

      const removeWallpaper = async () => {
        const next = {
          ...settings,
          wallpaper: null,
          wallpaperKind: null,
          wallpaperName: null,
          wallpaperId: null,
          wallpaperUrl: null,
        }
        setSettings(next)
        writeSettings(next)
        applySettings(next)
        await deleteLegacyVideo()
      }

      const removeHistory = async (entry) => {
        await deleteStoredWallpaper(entry.id)
        if (settings.wallpaperId === entry.id) await removeWallpaper()
        await refreshHistory()
      }

      const reset = async () => {
        const next = { ...DEFAULT_SETTINGS }
        setSettings(next)
        writeSettings(next)
        applySettings(next)
        await deleteLegacyVideo()
        setStatus('已恢复默认（历史壁纸保留）')
      }

      const isVideo = settings.wallpaperKind === 'video'
      const currentEntry = history.find((entry) => entry.id === settings.wallpaperId) || null
      const posterSrc = isVideo ? (currentEntry === null ? null : currentEntry.posterUrl) : null
      const imageSrc = settings.wallpaperUrl || settings.wallpaper
      const hasMedia = isVideo || (typeof imageSrc === 'string' && imageSrc !== '')

      return h('div', { className: 'gm-settings' },
        h('div', { className: 'gm-settings-head' },
          h('h2', null, 'Gemini 皮肤'),
          h('p', null, '深色 Gemini 外观、玻璃材质、动效强度与本地壁纸。壁纸存放在插件目录的 wallpapers/ 下，设置只保存在当前浏览器。')),
        h('section', { className: 'gm-card' },
          h('h3', null, '动效'),
          h('div', { className: 'gm-row' },
            h('div', { className: 'gm-row-label' },
              h('b', null, '强度'),
              h('span', null, '完整：极光、星标与扫光全开；轻柔：关闭循环动画；关闭：全部静止并暂停视频壁纸。')),
            h(Seg, {
              value: settings.motion,
              options: [['full', '完整'], ['soft', '轻柔'], ['off', '关闭']],
              onChange: (motion) => update({ motion }),
            }))),
        h('section', { className: 'gm-card' },
          h('h3', null, '玻璃质感'),
          h('div', { className: 'gm-row' },
            h('div', { className: 'gm-row-label' },
              h('b', null, '材质'),
              h('span', null, '通透：只加半透明底色与高光边，无模糊最省；磨砂：面板和卡片带背景模糊；液态：更强的模糊、圆角与 Gemini 高光边。')),
            h(Seg, {
              value: settings.glass,
              options: [['off', '关闭'], ['clear', '通透'], ['frosted', '磨砂'], ['liquid', '液态']],
              onChange: (glass) => update({ glass }),
            })),
          (settings.glass === 'frosted' || settings.glass === 'liquid')
            ? h('div', { className: 'gm-row' },
                h('div', { className: 'gm-row-label' },
                  h('b', null, '视频壁纸'),
                  h('span', null, '默认让侧栏、顶栏、右栏和提交页改为通透底，输入卡/菜单/弹层仍保留磨砂。')),
                h(Seg, {
                  value: settings.glassVideo === true ? 'force' : 'auto',
                  options: [['auto', '自动降级'], ['force', '视频也模糊']],
                  onChange: (value) => update({ glassVideo: value === 'force' }),
                }))
            : null,
          h('p', { className: 'gm-note' }, '「视频也模糊」会让大面积面板每帧重新采样视频，GPU 开销明显；默认自动降级。代码块、终端和 diff 面板始终保留深色底。')),
        h('section', { className: 'gm-card' },
          h('h3', null, '首页极光'),
          h('div', { className: 'gm-row' },
            h('div', { className: 'gm-row-label' },
              h('b', null, '强度'),
              h('span', null, '空态页面顶部那层蓝紫粉光晕的浓度。')),
            h('div', { className: 'gm-range' },
              h('input', {
                type: 'range', min: 0, max: 100, value: settings.aurora,
                onChange: (event) => update({ aurora: Number(event.target.value) }),
              }),
              h('b', null, `${settings.aurora}%`)))),
        h('section', { className: 'gm-card' },
          h('h3', null, '当前壁纸'),
          h('p', null, '支持 JPG / PNG / WebP 图片和 MP4 / WebM 动态壁纸；导入后存在插件目录，可反复使用。'),
          h('div', { className: 'gm-wall' },
            hasMedia
              ? (isVideo
                ? (posterSrc !== null
                  ? h('img', { className: 'gm-thumb', src: posterSrc, alt: settings.wallpaperName || '视频壁纸' })
                  : h('div', { className: 'gm-thumb gm-video-empty' }, 'MP4 动态壁纸'))
                : h('img', { className: 'gm-thumb', src: imageSrc, alt: '当前壁纸' }))
              : h('div', { className: 'gm-thumb gm-empty' }, '未选择壁纸'),
            h('div', { className: 'gm-buttons' },
              h('button', { type: 'button', className: 'gm-btn gm-primary', onClick: pick, disabled: busy }, busy ? '导入中…' : '选择图片 / MP4'),
              hasMedia
                ? h('button', { type: 'button', className: 'gm-btn gm-danger', onClick: () => { void removeWallpaper() } }, '移除壁纸')
                : null,
              h('input', {
                ref: fileRef, type: 'file', accept: 'image/*,video/mp4,video/webm',
                style: { display: 'none' }, onChange: onFile,
              }))),
          settings.wallpaperName !== null
            ? h('p', { className: 'gm-note' }, `当前：${settings.wallpaperName}${isVideo && currentEntry !== null && currentEntry.optimized ? '（1080p 轻量副本）' : ''}`)
            : null,
          h('div', { className: 'gm-row' },
            h('div', { className: 'gm-row-label' },
              h('b', null, '透明度'),
              h('span', null, '数值越高，壁纸越清晰；视频同样跟随此值。')),
            h('div', { className: 'gm-range' },
              h('input', {
                type: 'range', min: 0, max: 100, value: settings.wallpaperOpacity,
                onChange: (event) => update({ wallpaperOpacity: Number(event.target.value) }),
              }),
              h('b', null, `${settings.wallpaperOpacity}%`)))),
          isVideo
            ? h('p', { className: 'gm-note' }, '视频在窗口失焦或页面隐藏时自动暂停。导入 4K/AV1 视频时，宿主会用 ffmpeg 自动生成 1080p H.264 轻量副本和封面；没有 ffmpeg 时按原文件播放。')
            : null,
        h('section', { className: 'gm-card' },
          h('h3', null, '历史壁纸'),
          h('p', null, '已经导入过的图片和视频；点击缩略图即可再次使用。'),
          history.length === 0
            ? h('p', { className: 'gm-empty-hint' }, '还没有历史壁纸，导入一张后会出现在这里。')
            : h('div', { className: 'gm-history' }, history.map((entry) => h('div', {
              key: entry.id,
              className: `gm-history-item${settings.wallpaperId === entry.id ? ' gm-history-active' : ''}`,
            },
            h('button', {
              type: 'button', className: 'gm-history-pick', title: entry.name,
              onClick: () => { applyEntry(entry) },
            }, entry.kind === 'video'
              ? (entry.posterUrl !== null && entry.posterUrl !== undefined
                ? h('img', { className: 'gm-history-thumb', src: entry.posterUrl, alt: entry.name, loading: 'lazy' })
                : h('div', { className: 'gm-history-thumb gm-history-video' }, 'MP4'))
              : h('img', { className: 'gm-history-thumb', src: entry.url, alt: entry.name, loading: 'lazy' })),
            h('div', { className: 'gm-history-meta' },
              h('b', null, entry.name),
              h('span', null, entry.kind === 'video' ? (entry.optimized === true ? '视频 · 1080p' : '视频') : '图片')),
            h('button', {
              type: 'button', className: 'gm-history-delete',
              onClick: () => { void removeHistory(entry) },
            }, '删除')))),
          h('p', { className: 'gm-note' }, '文件保存在插件目录 wallpapers/，删除历史会同时删掉磁盘文件。视频只加载封面图，不会下载整段视频。')),
        h('div', { className: 'gm-actions' },
          h('button', { type: 'button', className: 'gm-btn', onClick: () => { void reset() } }, '恢复默认'),
          status !== '' ? h('span', { className: 'gm-status' }, status) : null))
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.effect(() => {
          const html = document.documentElement
          html.setAttribute(ATTR, '')

          let style = document.getElementById(STYLE_ID)
          const owned = style === null
          if (style === null) {
            style = document.createElement('style')
            style.id = STYLE_ID
            style.setAttribute('data-dsh-gemini', '')
            document.head.append(style)
          }
          style.textContent = CSS
          applySettings(readSettings())

          // Working state comes from the Session store, not from per-chunk DOM
          // markers: `running` stays true across tool calls and flips false when
          // the turn settles, so the composer's static working ring stops
          // exactly then. A missing service is retried briefly, then reported.
          const busyCleanups = []
          let busyTimer
          const connectBusy = () => {
            const ui = ctx.get('uiSession')
            const status = ui === undefined ? undefined : ui.sessionStatus
            if (status === undefined) return false
            const root = document.documentElement
            const read = () => {
              const node = document.querySelector('[data-conversation-session]')
              const id = node === null ? null : node.getAttribute('data-conversation-session')
              if (id === null) return false
              return status.getSnapshot().get(id)?.running === true
            }
            const update = () => { root.toggleAttribute('data-dsh-gemini-busy', read()) }
            update()
            const off = status.subscribe(update)
            const watch = new MutationObserver(update)
            watch.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-conversation-session'] })
            root.setAttribute('data-gemini-busy-signal', 'ok')
            busyCleanups.push(() => {
              off()
              watch.disconnect()
              root.removeAttribute('data-dsh-gemini-busy')
              root.removeAttribute('data-gemini-busy-signal')
            })
            return true
          }
          if (!connectBusy()) {
            let attempts = 0
            busyTimer = setInterval(() => {
              if (connectBusy()) { clearInterval(busyTimer); return }
              attempts += 1
              if (attempts >= 40) {
                document.documentElement.setAttribute('data-gemini-busy-signal', 'missing')
                clearInterval(busyTimer)
              }
            }, 250)
          }

          return () => {
            if (busyTimer !== undefined) clearInterval(busyTimer)
            for (const cleanup of busyCleanups) cleanup()
            if (owned || style.parentNode !== null) style.remove()
            html.removeAttribute(ATTR)
            clearSettingsAttributes()
          }
        }, 'gemini-aurora: stylesheet')
        const onActivity = () => {
          syncDecorativePause()
          syncVideoPlayback(readSettings().motion)
        }
        const onFocus = () => { windowActive = true; onActivity() }
        const onBlur = () => { windowActive = false; onActivity() }
        document.addEventListener('visibilitychange', onActivity)
        window.addEventListener('focus', onFocus)
        window.addEventListener('blur', onBlur)
        ctx.effect(() => () => {
          document.removeEventListener('visibilitychange', onActivity)
          window.removeEventListener('focus', onFocus)
          window.removeEventListener('blur', onBlur)
        }, 'gemini-aurora: wallpaper activity')

        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'gemini-aurora',
          order: 25,
          label: 'Gemini 皮肤',
        }, SettingsPage))
      },
    }
  },
});
