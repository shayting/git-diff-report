#!/usr/bin/env node

import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { renderReport } from './report.js'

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

function describeCommit(sha: string) {
  return { sha, subject: git('show', '-s', '--format=%s', sha, '--').trimEnd() }
}

async function main(): Promise<void> {
  const { values, positionals: args } = parseArgs({
    options: { dark: { type: 'boolean', default: false } },
    allowPositionals: true,
  })
  if (args.length !== 2) {
    console.error('用法：git-diff-report [--dark] <commit1> <commit2>')
    process.exitCode = 1
    return
  }

  const before = resolveCommit(args[0])
  const after = resolveCommit(args[1])
  const patch = git(
    '-c', 'core.quotePath=false', 'diff', '--patch', '--submodule=short', '--no-color', '--no-ext-diff', '--no-textconv',
    '--src-prefix=a/', '--dst-prefix=b/', '--find-renames', before, after, '--',
  )

  const report = await renderReport(describeCommit(before), describeCommit(after), patch, values.dark ? 'dark' : 'light')

  writeFileSync(outputFile, report, { encoding: 'utf8', flag: 'wx' })
  console.log(`已產生 ${outputFile}`)
}

main().catch((error: NodeJS.ErrnoException) => {
  console.error(error.code === 'EEXIST'
    ? `${outputFile} 已存在，請先移動或更名原檔。`
    : error.message)
  process.exitCode = 1
})
