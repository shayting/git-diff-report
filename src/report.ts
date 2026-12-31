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

function themeStyles(mode: ColorMode): string {
  const colors = mode === 'dark' ? {
    background: '#0d1117', foreground: '#e6edf3', surface: '#161b22', border: '#8b949e',
    muted: '#b1bac4', focus: '#79c0ff', input: '#0d1117', inputBorder: '#8b949e',
    link: '#79c0ff', track: '#21262d', thumb: '#8b949e', badge: '#30363d', badgeText: '#e6edf3',
    added: '#7ee787', deleted: '#ffa198',
  } : {
    background: '#f5f7fa', foreground: '#172033', surface: '#ffffff', border: '#d4dce8',
    muted: '#44536d', focus: '#1d4ed8', input: '#ffffff', inputBorder: '#8795aa',
    link: '#264aa0', track: '#edf1f7', thumb: '#8795aa', badge: '#e8eef7', badgeText: '#344560',
    added: '#17663c', deleted: '#a12338',
  }
  return `:host { color-scheme: ${mode}; ${Object.entries(colors).map(([name, value]) => `--report-${name}: ${value};`).join(' ')} }`
}

const styles = `
  :host { display: block; }
  .report { --report-gutter: clamp(16px, 3vw, 48px); background: var(--report-background); color: var(--report-foreground); min-height: 100vh; font: 16px/1.5 system-ui, sans-serif; }
  .report main { margin: auto; padding: var(--report-gutter); }
  .report h1 { margin: 0 0 16px; font-size: clamp(1.6rem, 4vw, 2.4rem); }
  .report button { padding: 7px 12px; border: 1px solid var(--report-inputBorder); border-radius: 6px; background: var(--report-input); color: var(--report-foreground); font: inherit; cursor: pointer; }
  .report-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 16px; margin-bottom: 16px; }
  .report-actions p { margin: 0; color: var(--report-muted); font-size: .875rem; }
  .report h2 { font-size: 1.125rem; margin: 0 0 12px; }
  .report [hidden] { display: none !important; }
  .report :focus-visible { outline: 2px solid var(--report-focus); outline-offset: 2px; }
  .report summary { display: flex; align-items: center; gap: 10px; list-style: none; }
  .report summary::-webkit-details-marker { display: none; }
  .report summary::marker { content: ''; }
  .report summary::before { content: ''; box-sizing: border-box; flex: 0 0 8px; width: 8px; height: 8px; margin-inline: 2px; border-right: 2px solid currentColor; border-bottom: 2px solid currentColor; transform: rotate(-45deg); }
  .report details[open] > summary::before { transform: translateY(-2px) rotate(45deg); }
  .commits { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr)); gap: 12px; margin: 0; }
  .commit, .file-section { background: var(--report-surface); border: 1px solid var(--report-border); border-radius: 8px; }
  .commit { padding: 16px; }
  .commit dt { font-weight: 650; }
  .commit code { margin-inline-start: 8px; color: var(--report-muted); }
  .commit dd { margin: 4px 0 0; overflow-wrap: anywhere; }
  .totals { display: flex; gap: 8px 16px; flex-wrap: wrap; margin: 16px 0; padding: 0; list-style: none; font-weight: 650; }
  .report-body { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .file-nav { position: sticky; top: 0; z-index: 10; align-self: start; min-width: 0; padding-inline: 16px; background: var(--report-track); border: 1px solid var(--report-border); border-radius: 8px; }
  .file-nav.is-stuck { margin-inline: calc(-1 * var(--report-gutter)); padding-inline: var(--report-gutter); border-inline: 0; border-radius: 0; box-shadow: 0 3px 8px rgb(0 0 0 / 8%); }
  .file-nav > summary { min-height: 48px; padding-block: 4px; cursor: pointer; font-weight: 650; font-size: 1rem; }
  .file-nav > summary::before { order: 1; margin-inline-start: auto; margin-inline-end: 4px; }
  .file-nav-title { display: flex; align-items: center; gap: 8px; }
  .file-nav-title svg { flex-shrink: 0; }
  .file-nav-count { color: var(--report-muted); font-size: 0.875rem; font-weight: 400; }
  .file-nav > nav { max-height: 50vh; max-height: 50dvh; overflow-y: auto; padding: 4px 4px 16px; margin: 0 -4px; border-top: 1px solid var(--report-border); }
  .file-filters { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: 16px; }
  .file-nav label { display: block; margin-top: 8px; font-weight: 600; }
  .file-nav input, .file-nav select { box-sizing: border-box; appearance: none; width: 100%; height: 42px; margin-top: 4px; padding: 8px 12px; border: 1px solid var(--report-inputBorder); border-radius: 6px; background-color: var(--report-input); color: var(--report-foreground); font: inherit; line-height: 1.5; }
  .select-control { display: block; position: relative; margin-top: 4px; }
  .file-nav .select-control select { appearance: none; margin-top: 0; padding-right: 36px; }
  .select-control::after { content: ''; position: absolute; right: 14px; top: 50%; width: 7px; height: 7px; border-right: 2px solid var(--report-muted); border-bottom: 2px solid var(--report-muted); transform: translateY(-70%) rotate(45deg); pointer-events: none; }
  .file-nav ul { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr)); gap: 6px 16px; max-height: 12rem; overflow: auto; padding: 2px; margin: 0; list-style: none; }
  .file-nav a { display: block; color: var(--report-link); overflow-wrap: anywhere; }
  .file-nav [role="status"] { color: var(--report-muted); font-size: 0.875rem; margin: 10px 0; }
  .file-section { min-width: 0; margin-bottom: 10px; }
  .file-section, .file-section summary { scroll-margin-top: calc(var(--file-nav-height, 64px) + 16px); }
  .file-section > summary { padding: 12px 14px; cursor: pointer; overflow-wrap: anywhere; }
  .file-section[open] > summary { border-bottom: 1px solid var(--report-border); }
  .note-icon { flex-shrink: 0; }
  .note-mark { display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; width: 24px; height: 24px; border-radius: 50%; background: var(--report-badge); color: var(--report-link); }
  .file-note { margin: 12px 14px; background: var(--report-track); border-left: 2px solid var(--report-link); border-radius: 0 6px 6px 0; }
  .file-note > summary { padding: 8px 12px; gap: 8px; cursor: pointer; color: var(--report-link); font-size: .875rem; }
  .file-note > summary::before { display: none; }
  .file-note > summary::after { content: '展開'; margin-inline-start: auto; color: var(--report-muted); font-size: .75rem; }
  .file-note[open] > summary::after { content: '收合'; }
  .file-note-body { padding: 0 12px 12px; }
  .file-note-preview { white-space: pre-wrap; overflow-wrap: anywhere; margin: 0 0 12px; }
  .file-note label { display: block; font-weight: 600; }
  .file-note textarea { box-sizing: border-box; display: block; width: 100%; min-height: 140px; margin: 6px 0 10px; padding: 10px; resize: vertical; border: 1px solid var(--report-inputBorder); border-radius: 4px; background: var(--report-input); color: var(--report-foreground); font: inherit; }
  .file-section .no-lines { padding: 0 14px; }
  /* SSR uses display: contents and clips long lines. Give each side its own scroll container. */
  .file-section [data-diff] { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); padding-block: 0; }
  .file-section [data-code] { display: flex; min-width: 0; font-size: 13px; overflow-x: scroll; overflow-y: hidden; scrollbar-gutter: auto; }
  .file-section [data-code] > [data-gutter] { display: block; flex-shrink: 0; }
  .file-section [data-code] > [data-content] { display: block; flex: 1 0 max-content; overflow: visible; }
  .file-section [data-code]::-webkit-scrollbar { height: 10px; }
  .file-section [data-code]::-webkit-scrollbar-track { background: var(--report-track); }
  .file-section [data-code]::-webkit-scrollbar-thumb { background-color: var(--report-thumb); }
  .filename { font-weight: 600; }
  .badge { display: inline-block; background: var(--report-badge); color: var(--report-badgeText); padding: 1px 7px; border-radius: 4px; margin-inline: 6px; font-size: .8rem; }
  .file-count { display: inline-flex; gap: 8px; font-size: .875rem; }
  .added { color: var(--report-added); }
  .deleted { color: var(--report-deleted); }
  @media (max-width: 750px) {
    .file-filters { grid-template-columns: minmax(0, 1fr); gap: 0; }
  }
`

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
      <style>${themeStyles(mode)}${styles}</style>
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
