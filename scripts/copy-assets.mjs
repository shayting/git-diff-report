import { copyFile } from 'node:fs/promises'

await copyFile(
  new URL('../src/report.css', import.meta.url),
  new URL('../dist/report.css', import.meta.url),
)
