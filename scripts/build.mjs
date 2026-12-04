import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const order = ['fonts', 'tokens', 'chrome', 'chat', 'hero', 'composer', 'settings', 'glass', 'motion']
let css = order
  .map(name => readFileSync(join(root, 'src', 'styles', `${name}.css`), 'utf8'))
  .join('\n')
const font = readFileSync(join(root, 'src', 'fonts', 'roboto-latin.woff2')).toString('base64')
css = css.replaceAll('__ROBOTO_DATA__', font)
const template = readFileSync(join(root, 'src', 'client.template.js'), 'utf8')
const output = template.replace('__CSS__', JSON.stringify(css))
mkdirSync(join(root, 'lib'), { recursive: true })
writeFileSync(join(root, 'lib', 'client.js'), output)
console.log(`built lib/client.js: ${Buffer.byteLength(output)} bytes (css ${Buffer.byteLength(css)} bytes)`)
