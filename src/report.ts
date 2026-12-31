import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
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

const noteIcon = '<svg class="note-icon" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20 15a3 3 0 0 1-3 3H9l-5 3V6a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3Z"/><path d="M8 8h8M8 12h5"/></svg>'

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
  const fileNav = root.querySelector('.file-nav');
  const reportBody = root.querySelector('.report-body');
  const downloadStatus = root.querySelector('#download-status');
  const notes = Array.from(root.querySelectorAll('.file-note'));

  function updateNoteState(note, value) {
    note.querySelector('[data-note-label]').textContent = value.trim() ? '檔案說明' : '新增說明';
    note.closest('.file-section').querySelector('[data-note-mark]').hidden = !value.trim();
  }

  function showNote(note, editing = false) {
    const value = note.querySelector('textarea').value;
    updateNoteState(note, value);
    note.querySelector('[data-note-preview]').textContent = value;
    note.querySelector('[data-note-preview]').hidden = editing || !value.trim();
    note.querySelector('[data-note-editor]').hidden = !editing;
    note.querySelector('[data-note-edit]').hidden = editing;
  }

  for (const note of notes) {
    const textarea = note.querySelector('textarea');
    if (!textarea) continue;
    textarea.value = note.querySelector('[data-note-preview]').textContent;
    showNote(note);
    const edit = () => {
      showNote(note, true);
      textarea.focus();
    };
    note.addEventListener('toggle', () => {
      if (note.open && !textarea.value.trim()) edit();
    });
    note.querySelector('[data-note-edit]').addEventListener('click', edit);
    note.querySelector('[data-note-done]').addEventListener('click', () => {
      showNote(note);
      if (!textarea.value.trim()) note.open = false;
    });
    textarea.addEventListener('input', () => {
      updateNoteState(note, textarea.value);
      downloadStatus.textContent = '說明有變更，請下載可編輯備份以保存進度。';
    });
  }

  function downloadReport(editable) {
    const copy = document.documentElement.cloneNode(true);
    const template = document.createElement('template');
    template.setAttribute('shadowrootmode', 'open');
    for (const child of root.childNodes) template.content.append(child.cloneNode(true));
    const savedNotes = template.content.querySelectorAll('.file-note');
    notes.forEach((note, index) => {
      const saved = savedNotes[index];
      const value = note.querySelector('textarea').value;
      if (!editable && !value.trim()) {
        saved.remove();
        return;
      }
      saved.querySelector('textarea').value = value;
      showNote(saved);
      if (!editable) {
        saved.querySelector('[data-note-editor]').remove();
        saved.querySelector('[data-note-edit]').remove();
      }
    });
    for (const section of template.content.querySelectorAll('.file-section')) section.hidden = false;
    for (const link of template.content.querySelectorAll('[data-file-link]')) link.closest('li').hidden = false;
    template.content.querySelector('#filter-count').textContent = '顯示 ' + notes.length + ' / ' + notes.length + ' 個檔案';
    template.content.querySelector('.file-nav').classList.remove('is-stuck');
    if (editable) {
      template.content.querySelector('#download-status').textContent = '繼續編輯請下載備份；分享請下載閱讀版。';
    } else {
      template.content.querySelector('.report-actions').remove();
    }
    copy.querySelector('diffs-container').replaceChildren(template);
    const blob = new Blob(['<!doctype html>\\n' + copy.outerHTML], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = editable ? 'git-diff-report.backup.html' : 'git-diff-report.annotated.html';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    downloadStatus.textContent = editable ? '已開始下載可編輯備份，重新開啟即可繼續編輯。' : '已開始下載含目前說明的閱讀版報告。';
  }
  root.querySelector('#download-report')?.addEventListener('click', () => downloadReport(false));
  root.querySelector('#download-backup')?.addEventListener('click', () => downloadReport(true));
  function updateStickyState() {
    const stuck = reportBody.getBoundingClientRect().top <= 0;
    fileNav.classList.toggle('is-stuck', stuck);
    return stuck;
  }

  function updateNavHeight() {
    reportBody.style.setProperty('--file-nav-height', fileNav.getBoundingClientRect().height + 'px');
  }

  new ResizeObserver(() => {
    updateStickyState();
    updateNavHeight();
  }).observe(fileNav);
  window.addEventListener('scroll', updateStickyState, { passive: true });
  window.addEventListener('resize', updateStickyState);
  updateStickyState();
  updateNavHeight();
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
      if (updateStickyState()) fileNav.open = false;
      section.open = true;
      updateNavHeight();
      section.querySelector('summary').focus({ preventScroll: true });
      section.scrollIntoView({ block: 'start' });
    });
  }
  search.addEventListener('input', filterFiles);
  status.addEventListener('change', filterFiles);
})();`

type ColorMode = 'light' | 'dark'

const styles = readFileSync(new URL('./report.css', import.meta.url), 'utf8')

function reportStyles(mode: ColorMode): string {
  // Theme blocks contain palette declarations; embed only the selected palette.
  return styles.replace(
    /:host\(\[data-theme="(light|dark)"\]\)\s*\{[^}]*\}/g,
    (rule, theme: ColorMode) => theme === mode ? rule.replace(/^:host\([^)]*\)/, ':host') : '',
  ).trim()
}

export async function renderReport(before: Commit, after: Commit, patch: string, mode: ColorMode = 'light'): Promise<string> {
  const rendered = patch ? await preloadPatchFile({
    patch,
    options: {
      diffStyle: 'split',
      theme: mode === 'dark' ? 'github-dark-default' : 'github-light',
      themeType: mode,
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
      additions: total.additions + hunk.additionLines,
      deletions: total.deletions + hunk.deletionLines,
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
  <summary><span class="filename">${name}</span><span class="note-mark" data-note-mark role="img" aria-label="有檔案說明" title="有檔案說明" hidden>${noteIcon}</span><span class="badge">${statusLabels[status]}</span><span class="file-count"><span class="added">+${additions}</span><span class="deleted">−${deletions}</span></span></summary>
  <details class="file-note">
    <summary>${noteIcon}<span data-note-label>新增說明</span></summary>
    <div class="file-note-body">
      <p class="file-note-preview" data-note-preview hidden></p>
      <button type="button" data-note-edit>編輯說明</button>
      <div data-note-editor hidden>
        <label for="${id}-note">檔案說明（純文字）</label>
        <textarea id="${id}-note" placeholder="補充修改原因、注意事項或驗證方式…"></textarea>
        <button type="button" data-note-done>完成</button>
      </div>
    </div>
  </details>
  ${markup}
</details>`,
  ).join('\n')
  const body = files.length ? `<div class="report-body">
  <details class="file-nav">
    <summary><span class="file-nav-title"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M7 5h10M7 10h10M7 15h10M3 5h1M3 10h1M3 15h1"/></svg>異動檔案</span><span class="file-nav-count">${files.length} 個檔案</span></summary>
    <nav aria-label="異動檔案">
    <div class="file-filters">
      <label for="file-search">搜尋檔名<input id="file-search" type="search"></label>
      <label for="file-status">異動類型<span class="select-control"><select id="file-status"><option value="">全部類型</option>${options}</select></span></label>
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
  <meta name="color-scheme" content="${mode}">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-${scriptHash}'">
  <title>Git Diff Report</title>
  <style>body { margin: 0; }</style>
</head>
<body>
  <diffs-container>
    <template shadowrootmode="open">
      ${[...sharedStyles].join('\n')}
      <style>${reportStyles(mode)}</style>
      <div class="report">
        <main>
          <h1>Git Diff Report</h1>
          <dl class="commits" hidden>${renderCommit('Before', before)}${renderCommit('After', after)}</dl>
          <ul class="totals" aria-label="變更摘要">
            <li>${files.length} 個檔案</li>
            <li class="added">+${totalAdded} 行新增</li>
            <li class="deleted">−${totalDeleted} 行刪除</li>
          </ul>
          ${files.length ? `<div class="report-actions"><button type="button" id="download-backup">下載可編輯備份</button><button type="button" id="download-report">下載閱讀版報告</button><p id="download-status" role="status">繼續編輯請下載備份；分享請下載閱讀版。</p></div>` : ''}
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
