// Writes a .gz next to every text file, so the server never compresses assets itself.
import { gzipSync } from 'node:zlib'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'

for (const dir of ['dist', 'dist/assets']) {
  for (const f of readdirSync(dir)) {
    if (/\.(js|css|html|svg)$/.test(f)) writeFileSync(`${dir}/${f}.gz`, gzipSync(readFileSync(`${dir}/${f}`), { level: 9 }))
  }
}
