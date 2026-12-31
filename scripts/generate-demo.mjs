import { readFile, writeFile } from 'node:fs/promises'
import { renderReport } from '../dist/report.js'

const demoDirectory = new URL('../demo/', import.meta.url)
const patch = await readFile(new URL('example.patch', demoDirectory), 'utf8')
const before = { sha: '1111111111111111111111111111111111111111', subject: 'Demo: initial shop settings' }
const after = { sha: '2222222222222222222222222222222222222222', subject: 'Demo: update shop settings' }

for (const [mode, filename] of [['light', 'index.html'], ['dark', 'dark.html']]) {
  const html = await renderReport(before, after, patch, mode)
  await writeFile(new URL(filename, demoDirectory), html)
  console.log(`已產生 demo/${filename}`)
}
