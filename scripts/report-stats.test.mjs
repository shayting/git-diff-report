import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { renderReport } from '../dist/report.js'

const before = { sha: '1'.repeat(40), subject: 'Before' }
const after = { sha: '2'.repeat(40), subject: 'After' }
const fileCounts = (html) => [...html.matchAll(/class="file-count"><span class="added">\+(\d+)<\/span><span class="deleted">−(\d+)<\/span>/g)]
  .map(([, added, deleted]) => [Number(added), Number(deleted)])

test('demo counts changed lines, excluding context, in both themes', async () => {
  const patch = await readFile(new URL('../demo/example.patch', import.meta.url), 'utf8')
  for (const mode of ['light', 'dark']) {
    const html = await renderReport(before, after, patch, mode)
    assert.deepEqual(fileCounts(html), [
      ...Array.from({ length: 13 }, () => [2, 1]),
      [4, 0], [0, 3], [0, 0],
    ])
    assert.ok(html.includes('+30 行新增'))
    assert.ok(html.includes('−16 行刪除'))
  }
})

test('sums changes across multiple hunks without counting context', async () => {
  const patch = `diff --git a/example.ts b/example.ts
--- a/example.ts
+++ b/example.ts
@@ -1,3 +1,4 @@
 const first = 1;
-const value = 2;
+const value = 3;
+const added = true;
 const last = 4;
@@ -20,3 +21,2 @@
 const next = 5;
-const removed = true;
 const end = 6;
`
  const html = await renderReport(before, after, patch)
  assert.deepEqual(fileCounts(html), [[2, 2]])
  assert.ok(html.includes('+2 行新增'))
  assert.ok(html.includes('−2 行刪除'))
})
