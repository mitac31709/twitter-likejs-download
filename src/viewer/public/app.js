'use strict';

const GALLERY_SIZES = [
  { tile: 112, thumb: 240, label: 'XS' },
  { tile: 148, thumb: 240, label: 'S' },
  { tile: 188, thumb: 360, label: '中' },
  { tile: 252, thumb: 360, label: 'L' },
  { tile: 336, thumb: 720, label: 'XL' },
];

function readGallerySize() {
  const n = Number.parseInt(localStorage.getItem('viewer.gallerySize') || '2', 10);
  return Number.isFinite(n) ? Math.min(4, Math.max(0, n)) : 2;
}

const state = {
  view: 'feed',
  q: '',
  status: '',
  mediaType: '',
  hasMedia: '',
  sort: 'liked',
  errorType: '',
  author: '',
  gallerySize: readGallerySize(),
  offset: 0,
  rendered: 0,
  total: 0,
  items: [],
  loading: false,
  done: false,
  selectedId: null,
  tweet: null,
  tables: [],
  tableName: '',
  tablePage: null,
  sqlResult: null,
  sqlError: '',
  stats: null,
  authors: [],
  lightbox: { items: [], index: 0 },
};

const $ = (id) => document.getElementById(id);
const canvas = $('canvas');
const inspector = $('inspector');
const lightbox = $('lightbox');
let loadObserver = null;

function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

async function api(path, options) {
  const res = await fetch(path, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtDate(s) {
  if (!s) return '';
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return String(s);
  return new Intl.DateTimeFormat('ja-JP', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function statusBadge(status, errorType) {
  if (errorType && !status) return `<span class="badge error">${esc(errorType)}</span>`;
  const st = status || 'pending';
  return `<span class="badge ${esc(st)}">${esc(st)}</span>`;
}

function queryString(extra = {}) {
  const p = new URLSearchParams();
  const src = {
    q: state.q,
    status: state.status,
    mediaType: state.mediaType,
    hasMedia: state.hasMedia,
    sort: state.sort,
    author: state.author,
    errorType: state.errorType,
    ...extra,
  };
  for (const [k, v] of Object.entries(src)) {
    if (v != null && String(v) !== '') p.set(k, String(v));
  }
  return p.toString();
}

function resetList() {
  state.offset = 0;
  state.rendered = 0;
  state.items = [];
  state.done = false;
  state.total = 0;
  if (loadObserver) {
    loadObserver.disconnect();
    loadObserver = null;
  }
}

async function loadMeta() {
  const [meta, stats, authors] = await Promise.all([
    api('/api/meta'),
    api('/api/stats'),
    api('/api/authors?limit=80'),
  ]);
  state.stats = stats;
  state.authors = authors.items || [];
  $('brand-handle').textContent = meta.handle ? `@${meta.handle}` : 'ローカル閲覧';
  document.title = meta.handle ? `いいねアーカイブ · @${meta.handle}` : 'いいねアーカイブ';
  renderStats();
  renderAuthors();
  const errSel = $('error-type');
  const current = errSel.value;
  errSel.innerHTML =
    '<option value="">すべてのエラー</option>' +
    (stats.error_types || [])
      .map((e) => `<option value="${esc(e.error_type)}">${esc(e.error_type)} (${e.c})</option>`)
      .join('');
  errSel.value = current;
}

function renderStats() {
  const s = state.stats;
  if (!s) return;
  $('rail-stats').innerHTML = [
    ['いいね', s.liked],
    ['取得済', s.tweets],
    ['成功', s.status.successful],
    ['失敗', s.status.failed],
    ['未処理', s.pending],
    ['エラー', s.errors],
  ]
    .map(([label, n]) => `<div class="stat"><b>${Number(n).toLocaleString()}</b><span>${label}</span></div>`)
    .join('');
}

function renderAuthors() {
  const html = state.authors
    .map((a) => {
      const active = state.author === a.username ? ' is-active' : '';
      return `<button type="button" class="author-item${active}" data-author="${esc(a.username)}">
        <span>@${esc(a.username)}<br><small>${esc(a.name || '')}</small></span>
        <span class="n">${a.c}</span>
      </button>`;
    })
    .join('');
  $('author-list').innerHTML = html || '<div class="muted">投稿者なし</div>';
}

async function loadMore() {
  if (state.loading || state.done) return;
  if (state.view === 'db') return;
  state.loading = true;
  setLoadMoreStatus('読み込み中…');
  try {
    const limit = state.view === 'gallery' ? 80 : 40;
    const qs = queryString({ limit, offset: state.offset });
    let data;
    if (state.view === 'feed') data = await api(`/api/tweets?${qs}`);
    else if (state.view === 'gallery') data = await api(`/api/media?${qs}`);
    else data = await api(`/api/errors?${qs}`);
    const batch = data.items || [];
    state.total = data.total;
    state.items = state.items.concat(batch);
    state.offset += batch.length;
    state.done = state.offset >= state.total || batch.length === 0;
    $('result-count').textContent = `${state.items.length.toLocaleString()} / ${state.total.toLocaleString()} 件`;
    appendNewItems();
  } catch (err) {
    canvas.innerHTML = `<div class="error-banner">${esc(err.message)}</div>`;
    state.done = true;
  } finally {
    state.loading = false;
    setLoadMoreStatus(state.done ? (state.items.length ? 'すべて読み込みました' : '') : '');
    requestAnimationFrame(maybeFill);
  }
}

function mediaGrid(files, tweetId) {
  if (!files || !files.length) return '';
  const n = Math.min(files.length, 4);
  const cells = files.slice(0, 4).map((f, i) => {
    if (f.kind === 'video') {
      return `<video src="${esc(f.url)}" muted playsinline preload="metadata" data-open="${esc(tweetId)}" data-idx="${i}"></video>`;
    }
    const src = f.thumb || f.url;
    return `<img src="${esc(src)}" alt="" loading="lazy" data-open="${esc(tweetId)}" data-idx="${i}">`;
  });
  return `<div class="media-grid n${n}">${cells.join('')}</div>`;
}

function feedCardHtml(t) {
  const sel = t.tweet_id === state.selectedId ? ' is-selected' : '';
  const name = t.author_name || t.author_username || '(未取得)';
  const user = t.author_username ? `@${t.author_username}` : '';
  return `<article class="card${sel}" data-id="${esc(t.tweet_id)}">
        <div class="card-head">
          <div class="who">${esc(name)}<span>${esc(user)}</span></div>
          <div class="meta">${statusBadge(t.status, t.error_type)}<span>${esc(fmtDate(t.created_at))}</span></div>
        </div>
        <div class="text">${esc(t.text || '')}</div>
        ${mediaGrid(t.files, t.tweet_id)}
      </article>`;
}

function galleryItemHtml(m, i) {
  const spec = GALLERY_SIZES[state.gallerySize];
  const f = m.file || (m.files && m.files[0]);
  const who = m.author_username ? `@${m.author_username}` : m.tweet_id;
  let media = '<div class="vid-fallback">ファイルなし</div>';
  if (f && f.kind === 'video') {
    media = `<video src="${esc(f.url)}" muted preload="metadata"></video>`;
  } else if (f) {
    const src =
      f.name && m.tweet_id
        ? `/thumb/${encodeURIComponent(m.tweet_id)}/${encodeURIComponent(f.name)}?w=${spec.thumb}`
        : f.thumb || f.url;
    media = `<img src="${esc(src)}" alt="" loading="lazy">`;
  }
  return `<button type="button" class="g-item" data-gidx="${i}">
        ${media}
        <div class="g-cap">${esc(who)}</div>
      </button>`;
}

function errorRowHtml(e) {
  const msg = e.details && (e.details.message || e.details.reason || '');
  return `<tr data-id="${esc(e.tweet_id)}">
          <td class="mono">${esc(e.tweet_id)}</td>
          <td>${esc(e.error_type || '')}</td>
          <td>${esc(e.retry_count ?? '')}</td>
          <td>${statusBadge(e.status, e.error_type)}</td>
          <td>${esc(e.author_username ? '@' + e.author_username : '')}</td>
          <td>${esc(fmtDate(e.updated_at))}</td>
          <td>${esc(msg)}</td>
        </tr>`;
}

function setLoadMoreStatus(text) {
  const el = canvas.querySelector('#load-more');
  if (el) el.textContent = text || '';
}

function observeLoadMore() {
  if (loadObserver) loadObserver.disconnect();
  const el = canvas.querySelector('#load-more');
  if (!el || state.view === 'db') return;
  loadObserver = new IntersectionObserver(
    (entries) => {
      if (entries.some((en) => en.isIntersecting)) loadMore();
    },
    { root: canvas, rootMargin: '800px 0px' }
  );
  loadObserver.observe(el);
}

function ensureListShell() {
  if (state.view === 'feed' && !canvas.querySelector('.feed')) {
    canvas.innerHTML = '<div class="feed"></div><div class="load-more" id="load-more"></div>';
    observeLoadMore();
  } else if (state.view === 'gallery' && !canvas.querySelector('.gallery')) {
    canvas.innerHTML = '<div class="gallery"></div><div class="load-more" id="load-more"></div>';
    applyGallerySize();
    observeLoadMore();
  } else if (state.view === 'errors' && !canvas.querySelector('table.data tbody')) {
    canvas.innerHTML = `<div class="table-wrap"><table class="data">
      <thead><tr><th>ID</th><th>種類</th><th>再試行</th><th>状態</th><th>投稿者</th><th>更新</th><th>詳細</th></tr></thead>
      <tbody></tbody></table></div><div class="load-more" id="load-more"></div>`;
    observeLoadMore();
  }
}

function appendNewItems() {
  if (!state.items.length) {
    const empty =
      state.view === 'gallery'
        ? '該当するメディアがありません'
        : state.view === 'errors'
          ? 'エラーはありません'
          : '該当するツイートがありません';
    canvas.innerHTML = `<div class="empty">${empty}</div>`;
    return;
  }
  ensureListShell();
  const slice = state.items.slice(state.rendered);
  if (state.view === 'feed') {
    canvas.querySelector('.feed').insertAdjacentHTML('beforeend', slice.map(feedCardHtml).join(''));
  } else if (state.view === 'gallery') {
    const html = slice.map((m, i) => galleryItemHtml(m, state.rendered + i)).join('');
    canvas.querySelector('.gallery').insertAdjacentHTML('beforeend', html);
  } else if (state.view === 'errors') {
    canvas.querySelector('table.data tbody').insertAdjacentHTML('beforeend', slice.map(errorRowHtml).join(''));
  }
  state.rendered = state.items.length;
}

function restyleGallery() {
  applyGallerySize();
  const spec = GALLERY_SIZES[state.gallerySize];
  for (const img of canvas.querySelectorAll('.g-item img')) {
    if (img.src.includes('/thumb/')) img.src = img.src.replace(/([?&])w=\d+/, `$1w=${spec.thumb}`);
  }
}

function highlightSelected() {
  for (const el of canvas.querySelectorAll('.card.is-selected')) el.classList.remove('is-selected');
  if (!state.selectedId) return;
  const el = canvas.querySelector(`.card[data-id="${CSS.escape(state.selectedId)}"]`);
  if (el) el.classList.add('is-selected');
}

function applyGallerySize() {
  const spec = GALLERY_SIZES[state.gallerySize] || GALLERY_SIZES[2];
  canvas.style.setProperty('--gallery-size', `${spec.tile}px`);
  const label = $('gallery-size-label');
  if (label) label.textContent = spec.label;
  const input = $('gallery-size');
  if (input && Number(input.value) !== state.gallerySize) input.value = String(state.gallerySize);
}

function maybeFill() {
  if (state.view === 'db' || state.loading || state.done) return;
  const el = canvas.querySelector('#load-more');
  if (!el) {
    if (canvas.scrollHeight <= canvas.clientHeight + 160) loadMore();
    return;
  }
  const root = canvas.getBoundingClientRect();
  const box = el.getBoundingClientRect();
  if (box.top <= root.bottom + 800) loadMore();
}

function renderDb() {
  const tables = state.tables
    .map((t) => {
      const active = t.name === state.tableName ? ' is-active' : '';
      return `<button type="button" data-table="${esc(t.name)}" class="${active}">
        ${esc(t.name)}<br><small>${t.rows.toLocaleString()} 行 · ${t.columns.length} 列</small>
      </button>`;
    })
    .join('');
  const page = state.tablePage;
  let grid = '<div class="empty">テーブルを選んでください</div>';
  if (page) {
    grid = `<div class="muted" style="margin-bottom:8px">${page.total.toLocaleString()} 行</div>
      <div class="table-wrap"><table class="data"><thead><tr>${page.columns
        .map((c) => `<th>${esc(c)}</th>`)
        .join('')}</tr></thead><tbody>${page.rows
        .map((row) => {
          const id = row.tweet_id ? ` data-id="${esc(row.tweet_id)}"` : '';
          return `<tr${id}>${page.columns
            .map((c) => `<td title="${esc(cellTitle(row[c]))}">${esc(cellPreview(row[c]))}</td>`)
            .join('')}</tr>`;
        })
        .join('')}</tbody></table></div>`;
  }
  const sqlRows = state.sqlResult
    ? `<div class="muted" style="margin:10px 0 6px">${state.sqlResult.total} 行${
        state.sqlResult.truncated ? '（上限で切詰め）' : ''
      }</div>
      <div class="table-wrap"><table class="data"><thead><tr>${state.sqlResult.columns
        .map((c) => `<th>${esc(c)}</th>`)
        .join('')}</tr></thead><tbody>${state.sqlResult.rows
        .map(
          (row) =>
            `<tr>${state.sqlResult.columns
              .map((c) => `<td title="${esc(cellTitle(row[c]))}">${esc(cellPreview(row[c]))}</td>`)
              .join('')}</tr>`
        )
        .join('')}</tbody></table></div>`
    : state.sqlError
      ? `<div class="error-banner">${esc(state.sqlError)}</div>`
      : '';
  canvas.innerHTML = `<div class="db-layout">
    <div class="table-nav">${tables}</div>
    <div>
      ${grid}
      <div class="sql-box">
        <div class="rail-label">読み取り専用 SQL</div>
        <textarea class="sql-input" id="sql">${esc(
          $('sql') ? $('sql').value : 'SELECT tweet_id, author_username, text FROM tweets LIMIT 50'
        )}</textarea>
        <button type="button" class="sql-run" id="sql-run">実行</button>
        ${sqlRows}
      </div>
    </div>
  </div>`;
}

function cellPreview(v) {
  if (v == null) return '';
  if (typeof v === 'object') return JSON.stringify(v);
  const s = String(v);
  return s.length > 80 ? s.slice(0, 80) + '…' : s;
}
function cellTitle(v) {
  if (v == null) return '';
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
}

function setView(view) {
  state.view = view;
  for (const btn of document.querySelectorAll('.nav-btn')) {
    btn.classList.toggle('is-active', btn.dataset.view === view);
  }
  $('filters-feed').classList.toggle('is-hidden', view === 'errors' || view === 'db');
  $('filters-errors').classList.toggle('is-hidden', view !== 'errors');
  $('gallery-size-wrap').classList.toggle('is-hidden', view !== 'gallery');
  if (view === 'gallery') applyGallerySize();
  resetList();
  if (view === 'db') {
    loadDb();
  } else {
    canvas.innerHTML = '<div class="empty">読み込み中…</div>';
    loadMore();
  }
}

async function loadDb() {
  try {
    const data = await api('/api/tables');
    state.tables = data.items || [];
    if (!state.tableName && state.tables[0]) state.tableName = state.tables[0].name;
    if (state.tableName) {
      state.tablePage = await api(`/api/tables/${encodeURIComponent(state.tableName)}?${queryString({ limit: 80, offset: 0, q: state.q })}`);
      $('result-count').textContent = `${state.tablePage.total.toLocaleString()} 行`;
    }
    renderDb();
  } catch (err) {
    canvas.innerHTML = `<div class="error-banner">${esc(err.message)}</div>`;
  }
}

async function selectTweet(id) {
  state.selectedId = id;
  inspector.hidden = false;
  $('ins-title').textContent = id;
  $('ins-body').innerHTML = '<div class="muted">読み込み中…</div>';
  highlightSelected();
  try {
    const tweet = await api(`/api/tweets/${encodeURIComponent(id)}`);
    state.tweet = tweet;
    const xUrl = `https://x.com/i/web/status/${encodeURIComponent(id)}`;
    $('ins-body').innerHTML = `
      <dl class="kv">
        <dt>投稿者</dt><dd>${tweet.author_name ? esc(tweet.author_name) : ''} ${
          tweet.author_username ? '<span class="muted">@' + esc(tweet.author_username) + '</span>' : ''
        }</dd>
        <dt>投稿</dt><dd>${esc(fmtDate(tweet.created_at))}</dd>
        <dt>取得</dt><dd>${esc(fmtDate(tweet.fetched_at))}</dd>
        <dt>状態</dt><dd>${statusBadge(tweet.status, tweet.error_type)}</dd>
        <dt>エラー</dt><dd>${esc(tweet.error_type || '—')} ${
          tweet.retry_count != null ? `(retry ${esc(tweet.retry_count)})` : ''
        }</dd>
        <dt>ソース</dt><dd>${esc(tweet.liked_source || '—')}</dd>
      </dl>
      <div class="text">${esc(tweet.text || '')}</div>
      <div class="actions">
        <a class="text-btn" href="${xUrl}" target="_blank" rel="noreferrer">X で開く</a>
        <button type="button" class="text-btn" data-copy="${esc(id)}">ID をコピー</button>
      </div>
      ${mediaGrid(tweet.files, tweet.tweet_id)}
      ${
        tweet.error_details
          ? `<div class="rail-label">エラー詳細</div><pre class="json">${esc(
              JSON.stringify(tweet.error_details, null, 2)
            )}</pre>`
          : ''
      }
      ${
        tweet.media_failures && tweet.media_failures.length
          ? `<div class="rail-label">メディア失敗</div><pre class="json">${esc(
              JSON.stringify(tweet.media_failures, null, 2)
            )}</pre>`
          : ''
      }
      <div class="rail-label">record JSON</div>
      <pre class="json">${esc(JSON.stringify(tweet.record || tweet, null, 2))}</pre>
    `;
  } catch (err) {
    $('ins-body').innerHTML = `<div class="error-banner">${esc(err.message)}</div>`;
  }
}

function collectLightboxItems(files, tweet) {
  return (files || []).map((f) => ({
    ...f,
    caption: `${tweet.author_username ? '@' + tweet.author_username + ' · ' : ''}${tweet.tweet_id} · ${f.name}`,
  }));
}

function openLightbox(items, index) {
  if (!items.length) return;
  state.lightbox = { items, index };
  renderLightbox();
  if (!lightbox.open) lightbox.showModal();
}

function renderLightbox() {
  const { items, index } = state.lightbox;
  const item = items[index];
  if (!item) return;
  const media = $('lb-media');
  if (item.kind === 'video') {
    media.innerHTML = `<video src="${esc(item.url)}" controls autoplay></video>`;
  } else {
    media.innerHTML = `<img src="${esc(item.url)}" alt="">`;
  }
  $('lb-cap').textContent = `${item.caption || item.name}  (${index + 1}/${items.length})`;
  $('lb-open').onclick = () => window.open(item.url + '?download=1', '_blank');
}

function lightboxStep(dir) {
  const n = state.lightbox.items.length;
  if (!n) return;
  state.lightbox.index = (state.lightbox.index + dir + n) % n;
  renderLightbox();
}

async function onCanvasClick(e) {
  const open = e.target.closest('[data-open]');
  if (open) {
    e.preventDefault();
    e.stopPropagation();
    const id = open.getAttribute('data-open');
    const idx = Number(open.getAttribute('data-idx') || 0);
    const card = state.items.find((t) => t.tweet_id === id) || state.tweet;
    const files = (card && card.files) || [];
    openLightbox(collectLightboxItems(files, { tweet_id: id, author_username: card && card.author_username }), idx);
    return;
  }
  const g = e.target.closest('[data-gidx]');
  if (g) {
    const i = Number(g.getAttribute('data-gidx'));
    const items = state.items
      .map((m) => {
        const f = m.file || (m.files && m.files[0]);
        return f
          ? { ...f, caption: `${m.author_username ? '@' + m.author_username + ' · ' : ''}${m.tweet_id}` }
          : null;
      })
      .filter(Boolean);
    const start = items.findIndex((it) => {
      const src = state.items[i];
      const f = src.file || (src.files && src.files[0]);
      return f && it.url === f.url;
    });
    openLightbox(items, start < 0 ? 0 : start);
    return;
  }
  const row = e.target.closest('[data-id]');
  if (row) selectTweet(row.getAttribute('data-id'));
  const tableBtn = e.target.closest('[data-table]');
  if (tableBtn) {
    state.tableName = tableBtn.getAttribute('data-table');
    loadDb();
  }
  if (e.target.id === 'sql-run') {
    const sql = $('sql').value;
    try {
      state.sqlError = '';
      state.sqlResult = await api('/api/sql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sql }),
      });
    } catch (err) {
      state.sqlResult = null;
      state.sqlError = err.message;
    }
    renderDb();
  }
  const copy = e.target.closest('[data-copy]');
  if (copy) {
    try {
      await navigator.clipboard.writeText(copy.getAttribute('data-copy'));
    } catch {
      /* ignore */
    }
  }
}

function bind() {
  for (const btn of document.querySelectorAll('.nav-btn')) {
    btn.addEventListener('click', () => setView(btn.dataset.view));
  }
  const reload = debounce(() => {
    if (state.view === 'db') loadDb();
    else {
      resetList();
      loadMore();
    }
  }, 220);
  $('q').addEventListener('input', (e) => {
    state.q = e.target.value;
    reload();
  });
  $('status').addEventListener('change', (e) => {
    state.status = e.target.value;
    reload();
  });
  $('media-type').addEventListener('change', (e) => {
    state.mediaType = e.target.value;
    reload();
  });
  $('has-media').addEventListener('change', (e) => {
    state.hasMedia = e.target.value;
    reload();
  });
  $('sort').addEventListener('change', (e) => {
    state.sort = e.target.value;
    reload();
  });
  $('gallery-size').value = String(state.gallerySize);
  applyGallerySize();
  $('gallery-size').addEventListener('input', (e) => {
    state.gallerySize = Number(e.target.value);
    localStorage.setItem('viewer.gallerySize', String(state.gallerySize));
    if (state.view === 'gallery') restyleGallery();
    else applyGallerySize();
  });
  $('error-type').addEventListener('change', (e) => {
    state.errorType = e.target.value;
    reload();
  });
  $('author-q').addEventListener(
    'input',
    debounce(async (e) => {
      const data = await api(`/api/authors?q=${encodeURIComponent(e.target.value)}&limit=80`);
      state.authors = data.items || [];
      renderAuthors();
    }, 220)
  );
  $('author-list').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-author]');
    if (!btn) return;
    const name = btn.getAttribute('data-author');
    state.author = state.author === name ? '' : name;
    renderAuthors();
    reload();
  });
  canvas.addEventListener('click', onCanvasClick);
  $('ins-close').addEventListener('click', () => {
    inspector.hidden = true;
    state.selectedId = null;
    highlightSelected();
  });
  $('ins-body').addEventListener('click', onCanvasClick);
  $('lb-close').addEventListener('click', () => lightbox.close());
  $('lb-prev').addEventListener('click', () => lightboxStep(-1));
  $('lb-next').addEventListener('click', () => lightboxStep(1));
  lightbox.addEventListener('click', (e) => {
    if (e.target === lightbox) lightbox.close();
  });

  canvas.addEventListener('scroll', () => {
    if (canvas.scrollTop + canvas.clientHeight >= canvas.scrollHeight - 480) loadMore();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
      e.preventDefault();
      $('q').focus();
    }
    if (e.key === 'Escape') {
      if (lightbox.open) lightbox.close();
      else inspector.hidden = true;
    }
    if (lightbox.open && (e.key === 'ArrowLeft' || e.key === 'j')) lightboxStep(-1);
    if (lightbox.open && (e.key === 'ArrowRight' || e.key === 'k' || e.key === ' ')) {
      if (e.key === ' ') e.preventDefault();
      lightboxStep(1);
    }
    if (!lightbox.open && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
      if (e.key === 'g') setView('gallery');
      if (e.key === 'f') setView('feed');
      if (e.key === 'e') setView('errors');
      if (e.key === 'd') setView('db');
    }
  });
}

bind();
loadMeta()
  .then(() => setView('feed'))
  .catch((err) => {
    canvas.innerHTML = `<div class="error-banner">${esc(err.message)}</div>`;
  });
