// Inline Vite's production entry and bundled fonts for an offline, single-file game.
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const data = (path, mime) => 'data:' + mime + ';base64,' + readFileSync('dist' + path).toString('base64')
const inlineCSS = (path) =>
  readFileSync('dist' + path, 'utf8').replace(
    /url\(["']?(\/assets\/[^)"']+\.woff2?)["']?\)/g,
    (_, file) => 'url(' + data(file, file.endsWith('2') ? 'font/woff2' : 'font/woff') + ')',
  )
const licenses = [
  'morphdom',
  'lucide',
  '@fontsource/ibm-plex-mono',
  '@fontsource-variable/inter',
  '@fontsource-variable/space-grotesk',
]
  .map((pkg) => pkg + '\n' + readFileSync('node_modules/' + pkg + '/LICENSE', 'utf8'))
  .join('\n\n')

const html = readFileSync('dist/index.html', 'utf8')
  .replace('/votive.svg', data('/votive.svg', 'image/svg+xml'))
  .replace(/<link rel="stylesheet"[^>]*?href="([^"]+)"[^>]*>/g, (_, p) => '<style>' + inlineCSS(p) + '</style>')
  .replace(
    /<script type="module"[^>]*?src="([^"]+)"[^>]*><\/script>/g,
    (_, p) =>
      '<script type="module">' +
      readFileSync('dist' + p, 'utf8')
        .replace(/\/assets\/Votive-[\w-]+\.json/g, (path) => data(path, 'application/json'))
        .replace(/<\/script/gi, '<\\/script') +
      '</script>',
  )
  .replace('</body>', () => '<!--\n' + licenses.replaceAll('-->', '-- >') + '\n-->\n  </body>')
assert(html.includes('<script type="module">') && html.includes('<style>'))
assert(!/\/assets\/|\/votive\.svg/.test(html), 'Standalone game still references external assets')
writeFileSync('dist/Votive.html', html)
