#!/usr/bin/env node

import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { preloadPatchFile } from '@pierre/diffs/ssr'

const outputFile = 'git-diff-report.html'

function git(...args: string[]): string {
  try {
    return execFileSync('git', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 32 * 1024 * 1024,
    })
  } catch (error) {
    const failure = error as NodeJS.ErrnoException & { stderr?: string }
    throw new Error(failure.stderr?.trim() || failure.message, { cause: error })
  }
}

function resolveCommit(ref: string): string {
  return git('rev-parse', '--verify', '--end-of-options', ref + '^{commit}').trim()
}

function escapeHtml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

async function main(): Promise<void> {
  const args = process.argv.slice(2)
  if (args.length !== 2) {
    console.error('用法：git-diff-report <commit1> <commit2>')
    process.exitCode = 1
    return
  }

  const before = resolveCommit(args[0])
  const after = resolveCommit(args[1])
  const patch = git(
    'diff', '--patch', '--no-color', '--no-ext-diff', '--no-textconv',
    '--src-prefix=a/', '--dst-prefix=b/', '--find-renames', before, after, '--',
  )

  const files = patch ? await preloadPatchFile({
    patch,
    options: { diffStyle: 'split', theme: 'pierre-light', overflow: 'scroll', hunkSeparators: 'simple' },
  }) : []

  const fileLinks = files.map(({ fileDiff }, index) => (
    `<li><a href="#file-${index + 1}">${escapeHtml(fileDiff.name)}</a></li>`
  )).join('')
  const fileList = files.length
    ? `<nav aria-label="變更檔案"><ul>${fileLinks}</ul></nav>`
    : ''

  const content = files.length
    ? files.map(({ fileDiff, prerenderedHTML }, index) => {
      const note = fileDiff.hunks.length === 0 ? '<p>此檔案無逐行差異。</p>' : ''
      return `<section id="file-${index + 1}" aria-label="檔案 ${index + 1}">
  <diffs-container><template shadowrootmode="open">${prerenderedHTML}</template></diffs-container>
  ${note}
</section>`
    }).join('\n')
    : '<p>這兩個版本沒有檔案差異。</p>'

  const report = `<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
  <title>Git 差異報告</title>
  <style>
    body { margin: 0; color: #172033; background: #f4f6fa; font: 16px/1.5 system-ui, sans-serif; }
    main { max-width: 1440px; margin: auto; padding: clamp(16px, 4vw, 48px); }
    h1 { margin: 0 0 12px; }
    .commits { display: flex; gap: 8px 24px; flex-wrap: wrap; margin: 0; }
    .commits div { display: flex; align-items: baseline; gap: 8px; }
    dd { margin: 0; overflow-wrap: anywhere; }
    diffs-container { display: block; min-width: 0; margin: 16px 0; border: 1px solid #d5dce8; border-radius: 8px; overflow: hidden; }
  </style>
</head>
<body>
  <main>
    <h1>Git 差異報告</h1>
    <dl class="commits">
      <div><dt>Before</dt><dd><code title="${before}">${before.slice(0, 12)}</code></dd></div>
      <div><dt>After</dt><dd><code title="${after}">${after.slice(0, 12)}</code></dd></div>
    </dl>
    <p>變更檔案數 ${files.length}</p>
    ${fileList}
    ${content}
  </main>
</body>
</html>
`

  writeFileSync(outputFile, report, { encoding: 'utf8', flag: 'wx' })
  console.log(`已產生 ${outputFile}`)
}

main().catch((error: NodeJS.ErrnoException) => {
  console.error(error.code === 'EEXIST'
    ? `${outputFile} 已存在，請先移動或更名原檔。`
    : error.message)
  process.exitCode = 1
})
