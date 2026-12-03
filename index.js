/**
 * Gemini Aurora skin — Host half.
 *
 * The visual layer is client-only; this half owns one loopback service:
 *  - /gemini-skin/wallpapers: a small library stored in this package's
 *    `wallpapers/` folder (images and MP4/WebM videos), with listing, upload
 *    and delete. A video entry may point `file` at a lighter 1080p H.264
 *    variant while `originalFile` keeps the source, and a `poster` still
 *    feeds the settings grid without decoding any video.
 *
 * Serving is same-origin only for mutations (Origin/Host match) and streams
 * files with Range support so a video wallpaper can be seeked by the browser.
 * URLs carry a `?v=<bytes>` suffix so an entry can swap its file in place
 * without the browser reusing an old immutable cache response.
 */
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { homedir } from 'node:os'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'

export const inject = ['webServer', 'connection']

const PACKAGE_ROOT = dirname(fileURLToPath(import.meta.url))
const WALLPAPER_DIR = join(PACKAGE_ROOT, 'wallpapers')
const INDEX_PATH = join(WALLPAPER_DIR, 'index.json')
const MAX_WALLPAPER_BYTES = 320 * 1024 * 1024
const MAX_OPTIMIZE_SECONDS = 20
const OPTIMIZED_WIDTH = 1920
const OPTIMIZED_HEIGHT = 1080
const FFMPEG_HOME = join(homedir(), '.local', 'share', 'dsh-gemini-skin', 'ffmpeg')
const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif'])
const VIDEO_EXTENSIONS = new Set(['.mp4', '.webm'])
const MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
}

function ensureWallpaperDir() {
  mkdirSync(WALLPAPER_DIR, { recursive: true })
}

/** Resolve a stored file name inside the wallpaper folder; null when it escapes. */
function wallpaperPath(name) {
  if (typeof name !== 'string' || name === '') return null
  const full = resolve(WALLPAPER_DIR, name)
  if (full !== WALLPAPER_DIR && !full.startsWith(WALLPAPER_DIR + sep)) return null
  return full
}

function readIndex() {
  try {
    const parsed = JSON.parse(readFileSync(INDEX_PATH, 'utf8'))
    return Array.isArray(parsed) ? parsed.filter((entry) => entry !== null && typeof entry === 'object') : []
  } catch {
    return []
  }
}

function writeIndex(entries) {
  ensureWallpaperDir()
  writeFileSync(INDEX_PATH, JSON.stringify(entries, null, 2))
}

function publicEntry(entry) {
  const version = encodeURIComponent(String(entry.bytes ?? entry.created ?? 0))
  const poster = typeof entry.poster === 'string' && entry.poster !== ''
    ? `/gemini-skin/wallpapers/${entry.id}/poster?v=${version}`
    : null
  return {
    id: entry.id,
    name: entry.name,
    kind: entry.kind,
    url: `/gemini-skin/wallpapers/${entry.id}?v=${version}`,
    posterUrl: poster,
    bytes: entry.bytes,
    created: entry.created,
    optimized: entry.optimized === true,
  }
}

function safeName(raw) {
  const name = typeof raw === 'string' ? raw : ''
  const cleaned = name.replace(/[\u0000-\u001f/\\:*?"<>|]/g, ' ').trim().slice(0, 180)
  return cleaned === '' ? 'wallpaper' : cleaned
}

function pickExtension(name, kind) {
  const ext = extname(name).toLowerCase()
  if (kind === 'video') return VIDEO_EXTENSIONS.has(ext) ? ext : '.mp4'
  return IMAGE_EXTENSIONS.has(ext) ? ext : '.jpg'
}

function sameOrigin(req) {
  const origin = req.headers.origin
  if (origin === undefined) return true
  try {
    return new URL(origin).host === req.headers.host
  } catch {
    return false
  }
}

function sendJson(res, status, value) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(value))
}

function serveRange(req, res, filePath, mime) {
  let stat
  try {
    stat = statSync(filePath)
  } catch {
    res.writeHead(404)
    res.end()
    return
  }
  res.setHeader('content-type', mime)
  res.setHeader('accept-ranges', 'bytes')
  res.setHeader('cache-control', 'public, max-age=31536000, immutable')

  const range = req.headers.range
  if (typeof range === 'string' && range.startsWith('bytes=')) {
    const match = /^(\d*)-(\d*)$/.exec(range.slice(6))
    if (match !== null) {
      const size = stat.size
      let start = match[1] === '' ? size - Number(match[2]) : Number(match[1])
      let end = match[1] === '' || match[2] === '' ? size - 1 : Number(match[2])
      if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end < start || start >= size) {
        res.writeHead(416, { 'content-range': `bytes */${size}` })
        res.end()
        return
      }
      if (end >= size) end = size - 1
      res.writeHead(206, {
        'content-range': `bytes ${start}-${end}/${size}`,
        'content-length': end - start + 1,
      })
      if (req.method === 'HEAD') {
        res.end()
        return
      }
      createReadStream(filePath, { start, end }).pipe(res)
      return
    }
  }

  res.writeHead(200, { 'content-length': stat.size })
  if (req.method === 'HEAD') {
    res.end()
    return
  }
  createReadStream(filePath).pipe(res)
}

function findFfmpeg() {
  const configured = typeof process.env.GEMINI_SKIN_FFMPEG === 'string' ? process.env.GEMINI_SKIN_FFMPEG.trim() : ''
  if (configured !== '' && existsSync(configured)) return configured
  if (existsSync(FFMPEG_HOME)) return FFMPEG_HOME
  const bundled = join(PACKAGE_ROOT, 'vendor', 'ffmpeg')
  if (existsSync(bundled)) return bundled
  return 'ffmpeg'
}

function runFfmpeg(binary, args, timeout = 180000) {
  return new Promise((resolve) => {
    let child
    try {
      child = spawn(binary, args, { stdio: 'ignore' })
    } catch {
      resolve(false)
      return
    }
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL') } catch { /* already gone */ }
    }, timeout)
    child.on('error', () => { clearTimeout(timer); resolve(false) })
    child.on('close', (code) => { clearTimeout(timer); resolve(code === 0) })
  })
}

function probeVideo(binary, filePath) {
  return new Promise((resolve) => {
    let child
    try {
      child = spawn(binary, ['-hide_banner', '-i', filePath], { stdio: ['ignore', 'ignore', 'pipe'] })
    } catch {
      resolve(null)
      return
    }
    let output = ''
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL') } catch { /* already gone */ }
    }, 15000)
    child.stderr.on('data', (chunk) => {
      if (output.length < 24000) output += String(chunk)
    })
    child.on('error', () => { clearTimeout(timer); resolve(null) })
    child.on('close', () => {
      clearTimeout(timer)
      const dims = /,\s*(\d{2,5})x(\d{2,5})/.exec(output)
      const duration = /Duration:\s*(\d+):(\d+):([\d.]+)/.exec(output)
      const codec = /Video:\s*([a-zA-Z0-9_-]+)/.exec(output)
      if (dims === null) {
        resolve(null)
        return
      }
      resolve({
        width: Number(dims[1]),
        height: Number(dims[2]),
        duration: duration === null
          ? null
          : Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3]),
        codec: codec === null ? null : codec[1].toLowerCase(),
      })
    })
  })
}

function shouldOptimize(probe) {
  if (probe === null || probe.duration === null) return false
  if (probe.duration > MAX_OPTIMIZE_SECONDS) return false
  return probe.width > OPTIMIZED_WIDTH || probe.height > OPTIMIZED_HEIGHT || probe.codec !== 'h264'
}

async function transcodeVideo(entryId, filePath, binary) {
  const fileName = `${entryId}-1080p.mp4`
  const target = join(WALLPAPER_DIR, fileName)
  const ok = await runFfmpeg(binary, [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-i', filePath,
    '-vf', `scale=${OPTIMIZED_WIDTH}:${OPTIMIZED_HEIGHT}:force_original_aspect_ratio=increase,crop=${OPTIMIZED_WIDTH}:${OPTIMIZED_HEIGHT},fps=30`,
    '-c:v', 'libx264', '-profile:v', 'high', '-level', '4.1',
    '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart', '-an',
    target,
  ])
  if (!ok || !existsSync(target)) {
    rmSync(target, { force: true })
    return null
  }
  try {
    return { file: fileName, bytes: statSync(target).size }
  } catch {
    return null
  }
}

async function makePoster(entryId, filePath, binary) {
  const fileName = `${entryId}-poster.jpg`
  const target = join(WALLPAPER_DIR, fileName)
  const ok = await runFfmpeg(binary, [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-ss', '1', '-i', filePath,
    '-frames:v', '1', '-vf', 'scale=640:-2', '-q:v', '4',
    target,
  ])
  if (!ok || !existsSync(target)) return null
  return fileName
}

async function finalizeVideo(entry, filePath) {
  const binary = findFfmpeg()
  const probe = await probeVideo(binary, filePath)
  if (shouldOptimize(probe)) {
    const optimized = await transcodeVideo(entry.id, filePath, binary)
    if (optimized !== null) {
      entry.originalFile = entry.file
      entry.originalBytes = entry.bytes
      entry.file = optimized.file
      entry.bytes = optimized.bytes
      entry.optimized = true
      entry.width = OPTIMIZED_WIDTH
      entry.height = OPTIMIZED_HEIGHT
      entry.fps = 30
    }
  }
  if (typeof entry.poster !== 'string' || entry.poster === '') {
    const poster = await makePoster(entry.id, filePath, binary)
    if (poster !== null) entry.poster = poster
  }
}

function storeWallpaper(req, res, url) {
  if (!sameOrigin(req)) {
    sendJson(res, 403, { error: 'origin not allowed' })
    return
  }
  const kind = url.searchParams.get('kind') === 'video' ? 'video' : 'image'
  const name = safeName(url.searchParams.get('name'))
  const extension = pickExtension(name, kind)
  const id = `${Date.now().toString(36)}-${randomBytes(5).toString('hex')}`
  const fileName = `${id}${extension}`
  const target = join(WALLPAPER_DIR, fileName)
  const temporary = join(WALLPAPER_DIR, `.${id}.upload`)
  ensureWallpaperDir()

  const output = createWriteStream(temporary)
  let size = 0
  let aborted = false
  const fail = (status) => {
    if (aborted) return
    aborted = true
    output.destroy()
    rmSync(temporary, { force: true })
    sendJson(res, status, { error: 'upload failed' })
  }

  req.on('data', (chunk) => {
    size += chunk.length
    if (size > MAX_WALLPAPER_BYTES) fail(413)
  })
  req.on('aborted', () => { fail(499) })
  req.on('error', () => { fail(500) })
  output.on('error', () => { fail(500) })
  const finishUpload = async () => {
    if (aborted) return
    const existing = readIndex().find((item) => {
      if (item.name !== name) return false
      if (item.bytes !== size && item.originalBytes !== size) return false
      const file = wallpaperPath(item.file)
      return file !== null && existsSync(file)
    })
    if (existing !== undefined) {
      rmSync(temporary, { force: true })
      sendJson(res, 200, publicEntry(existing))
      return
    }
    try {
      renameSync(temporary, target)
    } catch {
      fail(500)
      return
    }
    const entry = { id, name, kind, file: fileName, bytes: size, created: Date.now() }
    if (kind === 'video') {
      try {
        await finalizeVideo(entry, target)
      } catch {
        // A failed probe/transcode must never lose the uploaded original.
        rmSync(join(WALLPAPER_DIR, `${id}-1080p.mp4`), { force: true })
        rmSync(join(WALLPAPER_DIR, `${id}-poster.jpg`), { force: true })
      }
    }
    const entries = readIndex().filter((item) => item.id !== id)
    entries.unshift(entry)
    writeIndex(entries)
    try {
      sendJson(res, 200, publicEntry(entry))
    } catch {
      // The page may have navigated away while ffmpeg was running.
    }
  }
  output.on('finish', () => { void finishUpload() })
  req.pipe(output)
}

function deleteWallpaper(res, id) {
  const entries = readIndex()
  const entry = entries.find((item) => item.id === id)
  if (entry === undefined) {
    sendJson(res, 404, { error: 'not found' })
    return
  }
  const files = new Set([
    typeof entry.file === 'string' ? entry.file : `${entry.id}${pickExtension(entry.name, entry.kind)}`,
    typeof entry.originalFile === 'string' ? entry.originalFile : null,
    typeof entry.poster === 'string' ? entry.poster : null,
  ])
  for (const name of files) {
    const file = wallpaperPath(name)
    if (file !== null) rmSync(file, { force: true })
  }
  writeIndex(entries.filter((item) => item.id !== id))
  res.writeHead(204)
  res.end()
}

export function apply(ctx) {
  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: '/gemini-skin',
    handler: (req, res) => {
      let rejection
      try {
        rejection = ctx.connection.requestRejection(req)
      } catch {
        rejection = 401
      }
      if (rejection !== undefined) {
        res.statusCode = rejection
        res.end()
        return
      }
      const url = new URL(req.url ?? '/', 'http://localhost')
      const path = url.pathname

      if (path === '/gemini-skin/ping') {
        res.writeHead(200, { 'content-type': 'text/plain' })
        res.end('ok')
        return
      }

      if (path === '/gemini-skin/wallpapers') {
        if (req.method === 'GET') {
          sendJson(res, 200, readIndex().map(publicEntry))
          return
        }
        if (req.method === 'POST') {
          storeWallpaper(req, res, url)
          return
        }
        res.writeHead(405)
        res.end()
        return
      }

      const posterMatch = /^\/gemini-skin\/wallpapers\/([^/]+)\/poster$/.exec(path)
      if (posterMatch !== null) {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.writeHead(405)
          res.end()
          return
        }
        const id = decodeURIComponent(posterMatch[1])
        const entry = readIndex().find((item) => item.id === id)
        if (entry === undefined || typeof entry.poster !== 'string' || entry.poster === '') {
          res.writeHead(404)
          res.end()
          return
        }
        const extension = extname(entry.poster).toLowerCase()
        const file = wallpaperPath(entry.poster)
        if (file === null) {
          res.writeHead(404)
          res.end()
          return
        }
        serveRange(req, res, file, MIME[extension] ?? 'image/jpeg')
        return
      }

      if (path.startsWith('/gemini-skin/wallpapers/')) {
        const id = decodeURIComponent(path.slice('/gemini-skin/wallpapers/'.length))
        if (id === '' || id.includes('/')) {
          res.writeHead(404)
          res.end()
          return
        }
        if (req.method === 'DELETE') {
          if (!sameOrigin(req)) {
            sendJson(res, 403, { error: 'origin not allowed' })
            return
          }
          deleteWallpaper(res, id)
          return
        }
        if (req.method === 'GET' || req.method === 'HEAD') {
          const entry = readIndex().find((item) => item.id === id)
          if (entry === undefined) {
            res.writeHead(404)
            res.end()
            return
          }
          const fileName = String(entry.file ?? `${entry.id}${pickExtension(entry.name, entry.kind)}`)
          const extension = extname(fileName).toLowerCase()
          const file = wallpaperPath(fileName)
          if (file === null) {
            res.writeHead(404)
            res.end()
            return
          }
          serveRange(req, res, file, MIME[extension] ?? 'application/octet-stream')
          return
        }
        res.writeHead(405)
        res.end()
        return
      }

      res.writeHead(404)
      res.end()
    },
  }), 'gemini-aurora: wallpapers')
}
