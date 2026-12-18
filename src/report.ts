import { createHash } from 'node:crypto'
import { preloadPatchFile } from '@pierre/diffs/ssr'

interface Commit {
  sha: string
  subject: string
}

const statusLabels = {
  new: '新增',
  change: '修改',
  deleted: '刪除',
  renamed: '重新命名',
} as const

type FileStatus = keyof typeof statusLabels

function escapeHtml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

function renderCommit(label: string, commit: Commit): string {
  return `<div class="commit">
  <dt>${label} <code title="${commit.sha}">${commit.sha.slice(0, 12)}</code></dt>
  <dd>${escapeHtml(commit.subject || '無提交訊息')}</dd>
</div>`
}

const reportScript = `(() => {
  const root = document.querySelector('diffs-container').shadowRoot;
  const search = root.querySelector('#file-search');
  const status = root.querySelector('#file-status');
  const results = root.querySelector('#filter-count');
  const files = Array.from(root.querySelectorAll('[data-file-link]'), (link) => ({
    link,
    section: root.getElementById(link.hash.slice(1)),
    name: link.textContent.toLowerCase(),
  }));

  function filterFiles() {
    const query = search.value.trim().toLowerCase();
    let count = 0;
    for (const { link, section, name } of files) {
      const visible = name.includes(query) && (!status.value || section.dataset.status === status.value);
      link.closest('li').hidden = !visible;
      section.hidden = !visible;
      if (visible) count += 1;
    }
    results.textContent = count ? '顯示 ' + count + ' / ' + files.length + ' 個檔案' : '沒有符合條件的檔案';
  }

  for (const { link, section } of files) {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      section.open = true;
      section.querySelector('summary').focus();
      section.scrollIntoView({ block: 'start' });
    });
  }
  search.addEventListener('input', filterFiles);
  status.addEventListener('change', filterFiles);
})();`

const styles = `
  :host { display: block; color-scheme: light; }
  .report { background: #f5f7fa; color: #172033; min-height: 100vh; font: 16px/1.5 system-ui, sans-serif; }
  .report main { margin: auto; padding: clamp(16px, 3vw, 48px); }
  .report h1 { margin: 0 0 16px; font-size: clamp(1.6rem, 4vw, 2.4rem); }
  .report h2 { font-size: 1.125rem; margin: 0 0 12px; }
  .report [hidden] { display: none !important; }
  .report :focus-visible { outline: 2px solid #1d4ed8; outline-offset: 2px; }
  .report summary { display: flex; align-items: center; gap: 10px; list-style: none; }
  .report summary::-webkit-details-marker { display: none; }
  .report summary::marker { content: ''; }
  .report summary::before { content: ''; box-sizing: border-box; flex: 0 0 8px; width: 8px; height: 8px; margin-inline: 2px; border-right: 2px solid currentColor; border-bottom: 2px solid currentColor; transform: rotate(-45deg); }
  .report details[open] > summary::before { transform: translateY(-2px) rotate(45deg); }
  .commits { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr)); gap: 12px; margin: 0; }
  .commit, .file-nav, .file-section { background: white; border: 1px solid #d4dce8; border-radius: 8px; }
  .commit, .file-nav { padding: 16px; }
  .commit dt { font-weight: 650; }
  .commit code { margin-inline-start: 8px; color: #44536d; }
  .commit dd { margin: 4px 0 0; overflow-wrap: anywhere; }
  .totals { display: flex; gap: 8px 16px; flex-wrap: wrap; margin: 16px 0; padding: 0; list-style: none; font-weight: 650; }
  .report-body { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .file-nav > summary { cursor: pointer; font-weight: 650; font-size: 1.125rem; }
  .file-filters { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: 16px; }
  .file-nav label { display: block; margin-top: 8px; font-weight: 600; }
  .file-nav input, .file-nav select { box-sizing: border-box; appearance: none; width: 100%; height: 42px; margin-top: 4px; padding: 8px 12px; border: 1px solid #8795aa; border-radius: 6px; background-color: #fff; color: #172033; font: inherit; line-height: 1.5; }
  .select-control { display: block; position: relative; margin-top: 4px; }
  .file-nav .select-control select { appearance: none; margin-top: 0; padding-right: 36px; }
  .select-control::after { content: ''; position: absolute; right: 14px; top: 50%; width: 7px; height: 7px; border-right: 2px solid #44536d; border-bottom: 2px solid #44536d; transform: translateY(-70%) rotate(45deg); pointer-events: none; }
  .file-nav ul { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr)); gap: 6px 16px; max-height: 12rem; overflow: auto; padding: 2px; margin: 0; list-style: none; }
  .file-nav a { display: block; color: #264aa0; overflow-wrap: anywhere; }
  .file-nav [role="status"] { color: #44536d; font-size: 0.875rem; margin: 10px 0; }
  .file-section { min-width: 0; margin-bottom: 10px; scroll-margin-top: 16px; }
  .file-section summary { padding: 12px 14px; cursor: pointer; overflow-wrap: anywhere; }
  .file-section[open] summary { border-bottom: 1px solid #d4dce8; }
  .file-section .no-lines { padding: 0 14px; }
  /* SSR uses display: contents and clips long lines. Give each side its own scroll container. */
  .file-section [data-diff] { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); padding-block: 0; }
  .file-section [data-code] { display: flex; min-width: 0; font-size: 13px; overflow-x: scroll; overflow-y: hidden; scrollbar-gutter: auto; }
  .file-section [data-code] > [data-gutter] { display: block; flex-shrink: 0; }
  .file-section [data-code] > [data-content] { display: block; flex: 1 0 max-content; overflow: visible; }
  .file-section [data-code]::-webkit-scrollbar { height: 10px; }
  .file-section [data-code]::-webkit-scrollbar-track { background: #edf1f7; }
  .file-section [data-code]::-webkit-scrollbar-thumb { background-color: #8795aa; }
  .filename { font-weight: 600; }
  .badge { display: inline-block; background: #e8eef7; color: #344560; padding: 1px 7px; border-radius: 4px; margin-inline: 6px; font-size: .8rem; }
  .file-count { display: inline-flex; gap: 8px; font-size: .875rem; }
  .added { color: #17663c; }
  .deleted { color: #a12338; }
  @media (max-width: 750px) {
    .file-filters { grid-template-columns: minmax(0, 1fr); gap: 0; }
  }
`

export async function renderReport(before: Commit, after: Commit, patch: string): Promise<string> {
  const rendered = patch ? await preloadPatchFile({
    patch,
    options: {
      diffStyle: 'split',
      theme: 'pierre-light',
      overflow: 'scroll',
      hunkSeparators: 'simple',
      disableFileHeader: true,
    },
  }) : []

  if (patch.trim() && !rendered.length) {
    throw new Error('有 Git 差異，但無法解析成報告。')
  }

  const sharedStyles = new Set<string>()
  const files = rendered.map(({ fileDiff, prerenderedHTML }, index) => {
    const status: FileStatus = fileDiff.type === 'rename-pure' || fileDiff.type === 'rename-changed'
      ? 'renamed'
      : fileDiff.type
    const name = fileDiff.prevName ? `${fileDiff.prevName} → ${fileDiff.name}` : fileDiff.name
    const stats = fileDiff.hunks.reduce((total, hunk) => ({
      additions: total.additions + hunk.additionCount,
      deletions: total.deletions + hunk.deletionCount,
    }), { additions: 0, deletions: 0 })
    // The pinned SSR renderer emits these styles before each file's markup.
    const markup = prerenderedHTML.replace(
      /<style data-(?:core|theme)-css="">[\s\S]*?<\/style>/g,
      (style) => {
        sharedStyles.add(style)
        return ''
      },
    )
    return {
      id: `file-${index + 1}`,
      name: escapeHtml(name),
      status,
      ...stats,
      markup: fileDiff.hunks.length ? markup : '<p class="no-lines">此檔案無逐行差異。</p>',
    }
  })
  const totalAdded = files.reduce((sum, file) => sum + file.additions, 0)
  const totalDeleted = files.reduce((sum, file) => sum + file.deletions, 0)
  const options = Object.entries(statusLabels)
    .map(([value, label]) => `<option value="${value}">${label}</option>`).join('')
  const links = files.map(({ id, name }) =>
    `<li><a data-file-link href="#${id}">${name}</a></li>`,
  ).join('')
  const diffs = files.map(({ id, name, status, additions, deletions, markup }) =>
    `<details class="file-section" id="${id}" data-status="${status}">
  <summary><span class="filename">${name}</span><span class="badge">${statusLabels[status]}</span><span class="file-count"><span class="added">+${additions}</span><span class="deleted">−${deletions}</span></span></summary>
  ${markup}
</details>`,
  ).join('\n')
  const body = files.length ? `<div class="report-body">
  <details class="file-nav" open>
    <summary>異動檔案</summary>
    <nav aria-label="異動檔案">
    <div class="file-filters">
      <label for="file-search">搜尋檔名<input id="file-search" type="search"></label>
      <label for="file-status">變更類型<span class="select-control"><select id="file-status"><option value="">全部類型</option>${options}</select></span></label>
    </div>
    <p id="filter-count" role="status">顯示 ${files.length} / ${files.length} 個檔案</p>
    <ul>${links}</ul>
    </nav>
  </details>
  <div>${diffs}</div>
</div>` : '<p>這兩個版本沒有檔案差異。</p>'
  const scriptHash = createHash('sha256').update(reportScript).digest('base64')

  return `<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-${scriptHash}'">
  <title>Git Diff Report</title>
  <style>body { margin: 0; }</style>
</head>
<body>
  <diffs-container>
    <template shadowrootmode="open">
      ${[...sharedStyles].join('\n')}
      <style>${styles}</style>
      <div class="report">
        <main>
          <h1>Git Diff Report</h1>
          <dl class="commits" hidden>${renderCommit('Before', before)}${renderCommit('After', after)}</dl>
          <ul class="totals" aria-label="變更摘要">
            <li>${files.length} 個檔案</li>
            <li class="added">+${totalAdded} 行新增</li>
            <li class="deleted">−${totalDeleted} 行刪除</li>
          </ul>
          ${body}
        </main>
      </div>
    </template>
  </diffs-container>
  ${files.length ? `<script>${reportScript}</script>` : ''}
</body>
</html>
`
}
