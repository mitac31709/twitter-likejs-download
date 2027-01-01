'use strict';

const GALLERY_SIZES = [
  { tile: 112, thumb: 240, label: 'XS' },
  { tile: 148, thumb: 240, label: 'S' },
  { tile: 188, thumb: 360, label: '中' },
  { tile: 252, thumb: 360, label: 'L' },
  { tile: 336, thumb: 720, label: 'XL' },
];

const FMT_DATE = new Intl.DateTimeFormat('ja-JP', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});
const FMT_TWEET_DATE_KEY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo' });
const FMT_SHORT_DATE = new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'Asia/Tokyo',
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});
const FMT_JST_YMD = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo' });

const NETWORK_LAYOUT_DEFAULTS = {
  limit: 180,
  minDegree: 1,
  spread: 78,
  linkDist: 72,
  linkPull: 16,
  nodeSize: 38,
  labels: 'off',
};

function clampNum(n, min, max, fallback) {
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, v));
}

function readNetworkSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem('viewer.network') || '{}');
    const labels = raw.labels === 'off' || raw.labels === 'more' || raw.labels === 'all' ? raw.labels : 'auto';
    return {
      limit: clampNum(raw.limit, 10, 800, NETWORK_LAYOUT_DEFAULTS.limit),
      minDegree: clampNum(raw.minDegree, 1, 15, NETWORK_LAYOUT_DEFAULTS.minDegree),
      spread: clampNum(raw.spread, 0, 100, NETWORK_LAYOUT_DEFAULTS.spread),
      linkDist: clampNum(raw.linkDist, 0, 100, NETWORK_LAYOUT_DEFAULTS.linkDist),
      linkPull: clampNum(raw.linkPull, 0, 100, NETWORK_LAYOUT_DEFAULTS.linkPull),
      nodeSize: clampNum(raw.nodeSize, 0, 100, NETWORK_LAYOUT_DEFAULTS.nodeSize),
      labels,
      dirOut: raw.dirOut !== false,
      dirIn: raw.dirIn !== false,
      tip: raw.tip === true,
      includeDirected: raw.includeDirected === true,
    };
  } catch {
    return { ...NETWORK_LAYOUT_DEFAULTS };
  }
}

function syncNetworkControls() {
  const setVal = (id, value) => {
    const el = $(id);
    if (el) el.value = String(value);
  };
  setVal('network-mode', state.networkMode);
  setVal('network-limit', state.networkLimit);
  setVal('network-limit-num', state.networkLimit);
  setVal('network-min-degree', state.networkMinDegree);
  const minLabel = $('network-min-degree-label');
  if (minLabel) minLabel.textContent = String(state.networkMinDegree);
  setVal('network-spread', state.networkSpread);
  setVal('network-link-dist', state.networkLinkDist);
  setVal('network-link-pull', state.networkLinkPull);
  setVal('network-node-size', state.networkNodeSize);
  setVal('network-labels', state.networkLabels);
  const dirOut = $('network-dir-out');
  const dirIn = $('network-dir-in');
  if (dirOut) dirOut.checked = state.networkDirOut !== false;
  if (dirIn) dirIn.checked = state.networkDirIn !== false;
  const tipChk = $('network-tip-toggle');
  if (tipChk) tipChk.checked = state.networkTip === true;
  const inc = $('network-include-directed');
  if (inc) {
    inc.checked = state.networkIncludeDirected === true;
    inc.disabled = state.networkMode === 'directed';
  }
  syncNetworkDirLegend();
}

function kickNetworkLayout() {
  state.networkKick = 0.55;
  persistNetworkSettings();
  if (typeof state.networkWake === 'function') state.networkWake();
}

function applyNetworkLayoutDefaults() {
  state.networkSpread = NETWORK_LAYOUT_DEFAULTS.spread;
  state.networkLinkDist = NETWORK_LAYOUT_DEFAULTS.linkDist;
  state.networkLinkPull = NETWORK_LAYOUT_DEFAULTS.linkPull;
  state.networkNodeSize = NETWORK_LAYOUT_DEFAULTS.nodeSize;
  state.networkLabels = NETWORK_LAYOUT_DEFAULTS.labels;
  state.networkDirOut = true;
  state.networkDirIn = true;
  state.networkTip = false;
  syncNetworkControls();
  kickNetworkLayout();
}

function persistNetworkSettings() {
  localStorage.setItem(
    'viewer.network',
    JSON.stringify({
      limit: state.networkLimit,
      minDegree: state.networkMinDegree,
      spread: state.networkSpread,
      linkDist: state.networkLinkDist,
      linkPull: state.networkLinkPull,
      nodeSize: state.networkNodeSize,
      labels: state.networkLabels,
      dirOut: state.networkDirOut !== false,
      dirIn: state.networkDirIn !== false,
      tip: state.networkTip === true,
      includeDirected: state.networkIncludeDirected === true,
    })
  );
}

function syncNetworkDirLegend() {
  const outOn = state.networkDirOut !== false;
  const inOn = state.networkDirIn !== false;
  const bout = $('network-legend-dir-out');
  const bin = $('network-legend-dir-in');
  if (bout) {
    bout.setAttribute('aria-pressed', outOn ? 'true' : 'false');
    bout.classList.toggle('is-off', !outOn);
  }
  if (bin) {
    bin.setAttribute('aria-pressed', inOn ? 'true' : 'false');
    bin.classList.toggle('is-off', !inOn);
  }
}

function setNetworkDir(which, on) {
  if (which === 'out') state.networkDirOut = !!on;
  else state.networkDirIn = !!on;
  persistNetworkSettings();
  syncNetworkControls();
  if (typeof state.networkWake === 'function') state.networkWake();
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function damp(cur, target, dt, tau = 0.16) {
  const a = 1 - Math.exp(-dt / Math.max(0.001, tau));
  return cur + (target - cur) * a;
}

function readGallerySize() {
  const raw = localStorage.getItem('viewer.gallerySize');
  if (raw == null) {
    if (typeof matchMedia === 'function' && matchMedia('(max-width: 980px)').matches) return 1;
    return 2;
  }
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? Math.min(4, Math.max(0, n)) : 2;
}

function readImageFit() {
  return localStorage.getItem('viewer.imageFit') === 'contain' ? 'contain' : 'cover';
}

function readTheme() {
  const t = localStorage.getItem('viewer.theme');
  return t === 'light' || t === 'dark' || t === 'system' ? t : 'system';
}

function readThemePreset(value) {
  return value === 'light' || value === 'dark' || value === 'system' ? value : 'system';
}

function resolveTheme(pref) {
  if (pref === 'light' || pref === 'dark') return pref;
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

const state = {
  view: 'feed',
  q: '',
  mediaType: '',
  hasMedia: '',
  following: '',
  sort: 'liked',
  errorType: '',
  author: '',
  profileUsername: '',
  profile: null,
  authorTab: 'tweets',
  gallerySize: readGallerySize(),
  imageFit: readImageFit(),
  theme: readTheme(),
  networkMode: 'mutual',
  networkLimit: NETWORK_LAYOUT_DEFAULTS.limit,
  networkMinDegree: NETWORK_LAYOUT_DEFAULTS.minDegree,
  networkSpread: NETWORK_LAYOUT_DEFAULTS.spread,
  networkLinkDist: NETWORK_LAYOUT_DEFAULTS.linkDist,
  networkLinkPull: NETWORK_LAYOUT_DEFAULTS.linkPull,
  networkNodeSize: NETWORK_LAYOUT_DEFAULTS.nodeSize,
  networkLabels: NETWORK_LAYOUT_DEFAULTS.labels,
  networkDirOut: true,
  networkDirIn: true,
  networkTip: false,
  networkIncludeDirected: false,
  networkKick: 0,
  offset: 0,
  rendered: 0,
  total: 0,
  items: [],
  loading: false,
  loadToken: 0,
  done: false,
  selectedId: null,
  tweet: null,
  tables: [],
  tableName: '',
  tablePage: null,
  sqlResult: null,
  sqlError: '',
  stats: null,
  dashboard: null,
  dashboardGranularity: 'month',
  dashboardPeriodPreset: 'all',
  dashboardFrom: '',
  dashboardTo: '',
  dashboardBounds: null,
  authors: [],
  networkStop: null,
  networkWake: null,
  listAbort: null,
  tweetAbort: null,
  authorAbort: null,
  dashboardAbort: null,
  loadMoreObserver: null,
  lightbox: { items: [], index: 0 },
  dateFocus: null,
  dateLoaded: new Set(),
  dateNewest: null,
  dateOldest: null,
  dateEdgeDone: { newer: false, older: false },
  dateBounds: null,
};

{
  const saved = readNetworkSettings();
  state.networkLimit = saved.limit;
  state.networkMinDegree = saved.minDegree;
  state.networkSpread = saved.spread;
  state.networkLinkDist = saved.linkDist;
  state.networkLinkPull = saved.linkPull;
  state.networkNodeSize = saved.nodeSize;
  state.networkLabels = saved.labels;
  state.networkDirOut = saved.dirOut !== false;
  state.networkDirIn = saved.dirIn !== false;
  state.networkTip = saved.tip === true;
  state.networkIncludeDirected = saved.includeDirected === true;
}

const $ = (id) => document.getElementById(id);
const canvas = $('canvas');
const inspector = $('inspector');
const lightbox = $('lightbox');

function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

let dateWheelAttached = false;

function isAbortError(err) {
  return !!err && (err.name === 'AbortError' || err.code === 20 || /aborted/i.test(String(err.message || '')));
}

function beginAbort(previous) {
  if (previous) {
    try {
      previous.abort();
    } catch {
      /* ignore */
    }
  }
  return typeof AbortController !== 'undefined' ? new AbortController() : null;
}

function signalOf(controller) {
  return controller ? controller.signal : undefined;
}

function syncDateWheelListener() {
  const shouldAttach = !!state.dateFocus;
  if (shouldAttach && !dateWheelAttached) {
    canvas.addEventListener('wheel', onDateBrowseWheel, { passive: false });
    dateWheelAttached = true;
  } else if (!shouldAttach && dateWheelAttached) {
    canvas.removeEventListener('wheel', onDateBrowseWheel, { passive: false });
    dateWheelAttached = false;
  }
}

async function api(path, opts = {}) {
  const { signal, ...rest } = opts || {};
  const fetchOpts = signal ? { ...rest, signal } : rest;
  const res = await fetch(path, fetchOpts);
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
  return FMT_DATE.format(d);
}

function tweetDateKey(createdAt) {
  if (!createdAt) return '';
  const d = new Date(createdAt);
  if (Number.isNaN(d.getTime())) return '';
  return FMT_TWEET_DATE_KEY.format(d);
}

function resetDateBrowseSession() {
  hideDateLoadPending();
  if (!state.dateFocus) return;
  const date = state.dateFocus;
  state.dateLoaded = new Set([date]);
  state.dateNewest = date;
  state.dateOldest = date;
  state.dateEdgeDone = { newer: false, older: false };
}

function clearDateBrowse() {
  state.dateFocus = null;
  state.dateLoaded = new Set();
  state.dateNewest = null;
  state.dateOldest = null;
  state.dateEdgeDone = { newer: false, older: false };
  syncDateWheelListener();
  hideDateLoadPending();
  syncDateFilterInput();
}

function syncDateFilterInput() {
  const el = $('feed-date');
  if (el && el.value !== (state.dateFocus || '')) el.value = state.dateFocus || '';
}

function applyDateBounds(bounds) {
  state.dateBounds = bounds;
  const el = $('feed-date');
  if (!el || !bounds) return;
  if (bounds.first_date) el.min = bounds.first_date;
  if (bounds.last_date) el.max = bounds.last_date;
}

function exitDateBrowse() {
  clearDateBrowse();
  resetList();
  showListLoading();
  loadMore();
}

function showDateLoadPending(label = '新しい日を読み込み中…') {
  ensureListShell();
  const feed = canvas.querySelector('.feed');
  if (!feed) return null;
  hideDateLoadPending();
  const el = document.createElement('div');
  el.className = 'date-load-pending';
  el.setAttribute('role', 'status');
  el.innerHTML = `<div class="date-load-pending-skel" aria-hidden="true"></div><div class="date-load-pending-text">${esc(
    label
  )}</div>`;
  feed.insertAdjacentElement('afterbegin', el);
  return el;
}

function hideDateLoadPending() {
  canvas.querySelector('.date-load-pending')?.remove();
}

function updateDateBrowseStatus() {
  if (!state.dateFocus) return;
  const span =
    state.dateNewest && state.dateOldest && state.dateNewest !== state.dateOldest
      ? `${fmtShortDate(state.dateOldest)} 〜 ${fmtShortDate(state.dateNewest)}`
      : fmtShortDate(state.dateFocus);
  setAppStatus(`${span} · ${state.items.length.toLocaleString()} 件 · 上で新しい日 / 下で古い日`);
}

function fmtBytes(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v < 0) return '';
  if (v < 1024) return `${Math.round(v)} B`;
  if (v < 1024 * 1024) return `${(v / 1024).toFixed(v < 10 * 1024 ? 1 : 0)} KB`;
  return `${(v / (1024 * 1024)).toFixed(v < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

function fmtDims(f) {
  if (!f || !f.width || !f.height) return '';
  return `${f.width}×${f.height}`;
}

function fmtDuration(sec) {
  const v = Number(sec);
  if (!Number.isFinite(v) || v < 0) return '';
  const s = Math.round(v);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m > 0 ? `${m}:${String(r).padStart(2, '0')}` : `${s}秒`;
}

function mediaKindLabel(f) {
  if (!f) return '';
  if (f.kind === 'video') return '動画';
  if (f.format) return String(f.format).toUpperCase();
  if (f.mime && f.mime.startsWith('image/')) return f.mime.replace('image/', '').toUpperCase();
  return f.kind === 'image' ? '画像' : f.kind || '';
}

function mediaDetailParts(f) {
  if (!f) return [];
  return [mediaKindLabel(f), fmtDims(f), fmtDuration(f.duration), fmtBytes(f.size), f.name].filter(Boolean);
}

function mediaHoverText(f, author) {
  const head = author ? `@${author}` : '';
  return [head, mediaDetailParts(f).join(' · ')].filter(Boolean).join('\n');
}

function followBadge(isFollowing) {
  if (isFollowing === 1 || isFollowing === true) return `<span class="badge following">フォロー中</span>`;
  if (isFollowing === 0 || isFollowing === false) return `<span class="badge not-following">未フォロー</span>`;
  return '';
}

function statusBadge(status, errorType) {
  if (errorType && !status) return `<span class="badge error">${esc(errorType)}</span>`;
  if (!status) return '';
  if (status === 'pending') return `<span class="badge pending">未処理</span>`;
  return `<span class="badge ${esc(status)}">${esc(status)}</span>`;
}

function queryString(extra = {}) {
  const p = new URLSearchParams();
  const src = {
    q: state.q,
    mediaType: state.mediaType,
    hasMedia: state.hasMedia,
    following: state.following,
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

function setAppStatus(text, { busy = false } = {}) {
  const el = $('result-count');
  if (el) {
    el.textContent = text || '';
    el.classList.toggle('is-busy', busy);
  }
  document.body.classList.toggle('is-busy', busy);
  if (canvas) canvas.setAttribute('aria-busy', busy ? 'true' : 'false');
}

function showListLoading({ keepProfile = false } = {}) {
  setAppStatus('読み込み中…', { busy: true });
  if (keepProfile && canvas.querySelector('.profile')) {
    canvas.querySelector('.feed')?.remove();
    canvas.querySelector('.gallery')?.remove();
    canvas.querySelector('.author-grid')?.remove();
    canvas.querySelector('#load-more')?.remove();
    canvas.querySelector('.list-loading')?.remove();
    canvas.insertAdjacentHTML(
      'beforeend',
      '<div class="empty is-loading list-loading">読み込み中…</div>'
    );
    return;
  }
  canvas.innerHTML = '<div class="empty is-loading">読み込み中…</div>';
}

function stopNetworkSim() {
  if (typeof state.networkStop === 'function') {
    state.networkStop();
    state.networkStop = null;
  }
  state.networkWake = null;
}

function stopLoadMoreObserver() {
  if (state.loadMoreObserver) {
    state.loadMoreObserver.disconnect();
    state.loadMoreObserver = null;
  }
}

function requestLoadMore() {
  // Single funnel for IntersectionObserver, canvas scroll and prefetch:
  // concurrent triggers collapse onto loadMore's in-flight guard.
  if (state.loading || state.done || state.dateFocus) return;
  loadMore();
}

function bindLoadMoreObserver() {
  stopLoadMoreObserver();
  const sentinel = canvas.querySelector('#load-more');
  if (!sentinel || typeof IntersectionObserver !== 'function') return;
  state.loadMoreObserver = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) requestLoadMore();
    },
    { root: canvas, rootMargin: '160px 0px', threshold: 0 }
  );
  state.loadMoreObserver.observe(sentinel);
}

function maybePrefetchMore() {
  if (state.loading || state.done) return;
  if (state.view === 'db' || state.view === 'network' || state.view === 'dashboard') return;
  if (!canvas.querySelector('#load-more')) return;
  if (canvas.scrollHeight <= canvas.clientHeight + 96) requestLoadMore();
}

function resetList({ keepProfile = false } = {}) {
  if (state.listAbort) {
    try {
      state.listAbort.abort();
    } catch {
      /* ignore */
    }
    state.listAbort = null;
  }
  stopNetworkSim();
  stopLoadMoreObserver();
  canvas.classList.remove('is-network');
  stopNetworkSim();
  resetDateBrowseSession();
  state.loadToken += 1;
  state.loading = false;
  state.offset = 0;
  state.rendered = 0;
  state.items = [];
  state.done = false;
  state.total = 0;
  if (keepProfile) {
    canvas.querySelector('.feed')?.remove();
    canvas.querySelector('.gallery')?.remove();
    canvas.querySelector('.author-grid')?.remove();
    canvas.querySelector('#load-more')?.remove();
    canvas.querySelector('.list-loading')?.remove();
  }
}

async function loadMeta() {
  const [meta, stats, authors] = await Promise.all([
    api('/api/meta'),
    api('/api/stats'),
    api(`/api/authors?${queryString({ limit: 80, offset: 0 })}`),
  ]);
  state.stats = stats;
  const metaBounds = meta && (meta.date_bounds || meta.bounds);
  if (metaBounds) applyDateBounds(metaBounds);
  state.authors = authors.items || [];
  $('brand-handle').textContent = meta.handle ? `@${meta.handle}` : 'ローカル閲覧';
  const mobileHandle = $('mobile-brand-handle');
  if (mobileHandle) mobileHandle.textContent = meta.handle ? `@${meta.handle}` : 'ローカル閲覧';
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
    ['ツイート', s.tweets],
    ['成功', s.status.successful],
    ['失敗', s.status.failed],
    ['フォロー', s.archive && s.archive.following],
    ['フォロワー', s.archive && s.archive.followers],
  ]
    .filter(([, n]) => n != null)
    .map(([label, n]) => `<div class="stat"><b>${Number(n).toLocaleString()}</b><span>${label}</span></div>`)
    .join('');
  const hint = $('archive-hint');
  if (hint) {
    hint.hidden = !!(s.archive && s.archive.follow_ready);
    hint.textContent = s.archive && s.archive.follow_ready
      ? ''
      : 'フォロー絞り込みには npm run archive:import が必要です';
  }
}

function renderAuthors() {
  const current = state.profileUsername || state.author;
  const html = state.authors
    .filter((a) => a && a.username)
    .map((a) => {
      const active = current === a.username ? ' is-active' : '';
      const count = Number(a.c);
      return `<button type="button" class="author-item${active}" data-author="${esc(a.username)}">
        ${avatarHtml(a.name, a.username, a.profile_image_url, { className: 'avatar avatar-sm', openAuthor: false })}
        <span class="author-item-text">@${esc(a.username)}<br><small>${esc(a.name || '')}${
          a.is_following === 1 ? ' · フォロー中' : a.is_following === 0 ? ' · 未フォロー' : ''
        }</small></span>
        <span class="n">${Number.isFinite(count) ? count.toLocaleString() : '0'}</span>
      </button>`;
    })
    .join('');
  $('author-list').innerHTML = html || '<div class="muted">投稿者なし</div>';
}

async function loadMore() {
  if (state.loading || state.done) return;
  if (state.dateFocus) return;
  if (state.view === 'db' || state.view === 'network' || state.view === 'dashboard') return;
  const token = state.loadToken;
  const controller = beginAbort(state.listAbort);
  state.listAbort = controller;
  state.loading = true;
  const isFirstPage = state.offset === 0;
  if (isFirstPage) {
    setAppStatus('読み込み中…', { busy: true });
    if (
      !canvas.querySelector('.empty.is-loading') &&
      !canvas.querySelector('.feed, .gallery, .author-grid, table.data')
    ) {
      showListLoading({ keepProfile: state.view === 'author' && !!state.profile });
    }
  } else {
    setAppStatus(
      `${state.items.length.toLocaleString()} / ${state.total.toLocaleString()} 件 · 読み込み中…`,
      { busy: true }
    );
  }
  setLoadMoreStatus('読み込み中…');
  try {
    const limit = state.view === 'gallery' || (state.view === 'author' && state.authorTab === 'media') ? 80 : 40;
    const qs = queryString({ limit, offset: state.offset });
    let data;
    const signal = signalOf(controller);
    if (state.view === 'feed') data = await api(`/api/tweets?${qs}`, { signal });
    else if (state.view === 'gallery') data = await api(`/api/media?${qs}`, { signal });
    else if (state.view === 'authors') data = await api(`/api/authors?${qs}`, { signal });
    else if (state.view === 'author' && state.authorTab === 'media') data = await api(`/api/media?${qs}`, { signal });
    else if (state.view === 'author') data = await api(`/api/tweets?${qs}`, { signal });
    else data = await api(`/api/errors?${qs}`, { signal });
    if (token !== state.loadToken) return;
    const batch = data.items || [];
    state.total = data.total;
    state.items = state.items.concat(batch);
    state.offset += batch.length;
    state.done = state.offset >= state.total || batch.length === 0;
    canvas.querySelector('.list-loading')?.remove();
    if (isFirstPage && canvas.querySelector('.empty.is-loading') && !canvas.querySelector('.profile')) {
      canvas.innerHTML = '';
    }
    setAppStatus(`${state.items.length.toLocaleString()} / ${state.total.toLocaleString()} 件`);
    appendNewItems();
  } catch (err) {
    if (isAbortError(err)) return;
    if (token !== state.loadToken) return;
    canvas.innerHTML = `<div class="error-banner">${esc(err.message)}</div>`;
    state.done = true;
    setAppStatus('読み込みに失敗しました');
  } finally {
    if (state.listAbort === controller) state.listAbort = null;
    if (token !== state.loadToken) return;
    state.loading = false;
    document.body.classList.remove('is-busy');
    canvas.setAttribute('aria-busy', 'false');
    $('result-count')?.classList.remove('is-busy');
    setLoadMoreStatus(state.done ? (state.items.length ? 'すべて読み込みました' : '') : '下にスクロールで続きを表示');
    bindLoadMoreObserver();
    maybePrefetchMore();
  }
}

async function loadNetwork() {
  const token = state.loadToken;
  const controller = beginAbort(state.listAbort);
  state.listAbort = controller;
  setAppStatus('読み込み中…', { busy: true });
  canvas.classList.add('is-network');
  try {
    const qs = new URLSearchParams({
      limit: String(state.networkLimit || 180),
      minDegree: String(state.networkMinDegree || 1),
      q: state.q || '',
    });
    if (state.networkMode === 'directed') qs.set('mutual', '0');
    else if (state.networkIncludeDirected) qs.set('includeDirected', '1');
    const data = await api(`/api/follow-graph?${qs}`, { signal: signalOf(controller) });
    if (token !== state.loadToken) return;
    renderNetwork(data);
  } catch (err) {
    if (isAbortError(err)) return;
    if (token !== state.loadToken) return;
    canvas.classList.remove('is-network');
    canvas.innerHTML = `<div class="error-banner">${esc(err.message)}</div>`;
    setAppStatus('読み込みに失敗しました');
  } finally {
    if (state.listAbort === controller) state.listAbort = null;
    if (token !== state.loadToken) return;
    document.body.classList.remove('is-busy');
    canvas.setAttribute('aria-busy', 'false');
    $('result-count')?.classList.remove('is-busy');
  }
}

function fmtShortDate(s) {
  if (!s) return '';
  const d = new Date(s.includes('T') ? s : `${s}T00:00:00+09:00`);
  if (Number.isNaN(d.getTime())) return String(s);
  return FMT_SHORT_DATE.format(d);
}

function fmtMonthLabel(ym) {
  if (!ym) return '';
  const [y, m] = String(ym).split('-');
  if (!y || !m) return ym;
  return `${y}年${Number(m)}月`;
}

function fmtWeekLabel(wk) {
  if (!wk) return '';
  const m = String(wk).match(/^(\d{4})-W(\d{2})$/);
  if (!m) return wk;
  return `${m[1]}年 第${Number(m[2])}週`;
}

function fmtPeriodLabel(key, granularity) {
  if (!key) return '';
  if (granularity === 'day') return fmtShortDate(key);
  if (granularity === 'week') return fmtWeekLabel(key);
  if (granularity === 'month') return fmtMonthLabel(key);
  if (granularity === 'year') return `${key}年`;
  return String(key);
}

function dashboardGranularityMeta(granularity) {
  switch (granularity) {
    case 'day':
      return { title: '日別推移', sub: 'いいねしたツイートの投稿時期（日単位 · JST）', avg: '日平均', unit: '日' };
    case 'week':
      return { title: '週別推移', sub: 'いいねしたツイートの投稿時期（週単位 · JST）', avg: '週平均', unit: '週' };
    case 'year':
      return { title: '年別推移', sub: 'いいねしたツイートの投稿時期（年単位 · JST）', avg: '年平均', unit: '年' };
    case 'month':
    default:
      return { title: '月別推移', sub: 'いいねしたツイートの投稿時期（月単位 · JST）', avg: '月平均', unit: 'ヶ月' };
  }
}

function dashboardSourceRows(d, granularity) {
  if (granularity === 'day') return (d.daily || []).map((r) => ({ key: r.d, c: r.c }));
  if (granularity === 'week') return (d.weekly || []).map((r) => ({ key: r.week, c: r.c }));
  if (granularity === 'year') return (d.yearly || []).map((r) => ({ key: r.year, c: r.c }));
  return (d.monthly || []).map((r) => ({ key: r.month, c: r.c }));
}

function fmtJstYmd(ms) {
  return FMT_JST_YMD.format(new Date(ms));
}

function dashboardPresetDates(preset, bounds) {
  if (!bounds?.last_date || preset === 'all') return { from: '', to: '' };
  const to = bounds.last_date;
  const days = { '30d': 30, '90d': 90, '1y': 365, '3y': 1095 }[preset];
  if (!days) return { from: '', to: '' };
  const endMs = Date.parse(`${to}T00:00:00+09:00`);
  let from = fmtJstYmd(endMs - (days - 1) * 86_400_000);
  if (bounds.first_date && from < bounds.first_date) from = bounds.first_date;
  return { from, to };
}

function dashboardPeriodLabel(d) {
  if (!d?.first_date && !d?.last_date) return 'データなし';
  const span = `${fmtShortDate(d.first_date)} 〜 ${fmtShortDate(d.last_date)}`;
  const p = d.period || {};
  if (!p.from && !p.to) return `全期間（${span}）`;
  return span;
}

function dashboardQueryString() {
  const qs = {};
  if (state.dashboardFrom) qs.from = state.dashboardFrom;
  if (state.dashboardTo) qs.to = state.dashboardTo;
  return queryString(qs);
}

function applyDashboardPeriod(preset, { from, to, reload = true } = {}) {
  state.dashboardPeriodPreset = preset;
  if (preset === 'custom') {
    state.dashboardFrom = from || '';
    state.dashboardTo = to || '';
  } else if (preset === 'all') {
    state.dashboardFrom = '';
    state.dashboardTo = '';
  } else {
    const bounds = state.dashboardBounds || state.dashboard?.bounds;
    const dates = dashboardPresetDates(preset, bounds);
    state.dashboardFrom = dates.from;
    state.dashboardTo = dates.to;
  }
  if (reload) loadDashboard();
}

function dashboardSeriesStats(series) {
  if (!series.length) return { total: 0, avg: 0, peak: 0, trend: null };
  const total = series.reduce((s, r) => s + r.c, 0);
  const avg = Math.round((total / series.length) * 10) / 10;
  const peak = Math.max(...series.map((r) => r.c));
  let trend = null;
  if (series.length >= 4) {
    const half = Math.floor(series.length / 2);
    const early = series.slice(0, half).reduce((s, r) => s + r.c, 0) / half;
    const late = series.slice(half).reduce((s, r) => s + r.c, 0) / (series.length - half);
    if (early > 0) trend = Math.round(((late - early) / early) * 1000) / 10;
  }
  return { total, avg, peak, trend };
}

function fmtPct(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '';
  return `${v % 1 === 0 ? v : v.toFixed(1)}%`;
}

function dashboardPersonality(d) {
  const cards = [];
  const h = d.highlights || {};
  if (h.peak_hour != null && (h.peak_hour.hour >= 22 || h.peak_hour.hour <= 5)) {
    cards.push({
      title: 'ナイトオウル',
      text: `JST ${h.peak_hour.hour}時台にいいねが集中しています。`,
      tone: 'purple',
    });
  } else if (h.peak_hour != null && h.peak_hour.hour >= 6 && h.peak_hour.hour <= 11) {
    cards.push({
      title: 'モーニング派',
      text: `JST ${h.peak_hour.hour}時台が最も活発です。`,
      tone: 'orange',
    });
  }
  if ((h.weekend_pct || 0) >= 32) {
    cards.push({
      title: '週末好き',
      text: `土日のいいねが全体の ${fmtPct(h.weekend_pct)} を占めます。`,
      tone: 'pink',
    });
  }
  if (d.with_media_pct >= 55) {
    cards.push({
      title: 'ビジュアル派',
      text: `メディア付きツイートが ${fmtPct(d.with_media_pct)} です。`,
      tone: 'blue',
    });
  }
  if (d.unique_authors && d.total_likes && d.unique_authors / d.total_likes >= 0.25) {
    cards.push({
      title: '探索型',
      text: `${Number(d.unique_authors).toLocaleString()} アカウントに広くいいねしています。`,
      tone: 'teal',
    });
  }
  if (d.daily_average >= 10) {
    cards.push({
      title: 'ヘビーユーザー',
      text: `1日平均 ${d.daily_average} 件のペースです。`,
      tone: 'red',
    });
  }
  if (!cards.length) {
    cards.push({
      title: 'バランス型',
      text: '特定の偏りなく、幅広くいいねしています。',
      tone: 'green',
    });
  }
  return cards.slice(0, 3);
}

function drawDashboardChart(svg, series, { width = 800, height = 280, granularity = 'month' } = {}) {
  if (!svg) return;
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  if (!series.length) {
    const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    t.setAttribute('x', '50%');
    t.setAttribute('y', '50%');
    t.setAttribute('text-anchor', 'middle');
    t.setAttribute('class', 'dash-chart-empty');
    t.textContent = 'データがありません';
    svg.appendChild(t);
    return;
  }

  const pad = { l: 48, r: 16, t: 16, b: 36 };
  const w = width - pad.l - pad.r;
  const h = height - pad.t - pad.b;
  const maxY = Math.max(1, ...series.map((r) => r.c));
  const step = w / Math.max(series.length - 1, 1);

  const grid = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  grid.setAttribute('class', 'dash-chart-grid');
  for (let i = 0; i <= 4; i++) {
    const y = pad.t + (h * i) / 4;
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', String(pad.l));
    line.setAttribute('x2', String(pad.l + w));
    line.setAttribute('y1', String(y));
    line.setAttribute('y2', String(y));
    grid.appendChild(line);
    const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    label.setAttribute('x', String(pad.l - 8));
    label.setAttribute('y', String(y + 4));
    label.setAttribute('text-anchor', 'end');
    label.setAttribute('class', 'dash-chart-axis');
    label.textContent = Math.round(maxY * (1 - i / 4)).toLocaleString();
    grid.appendChild(label);
  }
  svg.appendChild(grid);

  const points = series.map((row, i) => {
    const x = pad.l + step * i;
    const y = pad.t + h - (row.c / maxY) * h;
    return { x, y, row };
  });

  const area = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  const linePath = points.map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' ');
  const areaPath = `${linePath} L${points[points.length - 1].x},${pad.t + h} L${points[0].x},${pad.t + h} Z`;
  area.setAttribute('d', areaPath);
  area.setAttribute('class', 'dash-chart-area');
  svg.appendChild(area);

  const stroke = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  stroke.setAttribute('d', linePath);
  stroke.setAttribute('class', 'dash-chart-line');
  svg.appendChild(stroke);

  const ticks = new Set([0, Math.floor((series.length - 1) / 2), series.length - 1]);
  if (series.length > 8) {
    ticks.clear();
    const n = Math.min(6, series.length);
    for (let i = 0; i < n; i++) {
      ticks.add(Math.round((i * (series.length - 1)) / Math.max(n - 1, 1)));
    }
  }
  for (const idx of ticks) {
    const p = points[idx];
    if (!p) continue;
    const tick = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    tick.setAttribute('x', String(p.x));
    tick.setAttribute('y', String(height - 8));
    tick.setAttribute('text-anchor', 'middle');
    tick.setAttribute('class', 'dash-chart-axis');
    tick.textContent = fmtPeriodLabel(p.row.key, granularity);
    svg.appendChild(tick);
  }

  const tip = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  tip.setAttribute('class', 'dash-chart-tip');
  tip.setAttribute('opacity', '0');
  const tipBg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  tipBg.setAttribute('rx', '6');
  tipBg.setAttribute('class', 'dash-chart-tip-bg');
  const tipText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  tipText.setAttribute('class', 'dash-chart-tip-text');
  tip.appendChild(tipBg);
  tip.appendChild(tipText);
  svg.appendChild(tip);

  const showDots = series.length <= 120;
  for (const p of points) {
    if (!showDots) continue;
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    dot.setAttribute('cx', String(p.x));
    dot.setAttribute('cy', String(p.y));
    dot.setAttribute('r', series.length > 60 ? '3' : '5');
    dot.setAttribute('class', 'dash-chart-dot');
    dot.addEventListener('mouseenter', () => {
      const label = `${fmtPeriodLabel(p.row.key, granularity)} · ${Number(p.row.c).toLocaleString()} 件`;
      tipText.textContent = label;
      const bbox = tipText.getBBox();
      tipBg.setAttribute('x', String(p.x - bbox.width / 2 - 8));
      tipBg.setAttribute('y', String(p.y - bbox.height - 18));
      tipBg.setAttribute('width', String(bbox.width + 16));
      tipBg.setAttribute('height', String(bbox.height + 10));
      tipText.setAttribute('x', String(p.x));
      tipText.setAttribute('y', String(p.y - 10));
      tip.setAttribute('opacity', '1');
    });
    dot.addEventListener('mouseleave', () => tip.setAttribute('opacity', '0'));
    svg.appendChild(dot);
  }

  if (!showDots && points.length) {
    const hover = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    hover.setAttribute('x', String(pad.l));
    hover.setAttribute('y', String(pad.t));
    hover.setAttribute('width', String(w));
    hover.setAttribute('height', String(h));
    hover.setAttribute('fill', 'transparent');
    hover.addEventListener('mousemove', (ev) => {
      const rect = svg.getBoundingClientRect();
      const x = ((ev.clientX - rect.left) / rect.width) * width;
      let best = points[0];
      let bestDist = Infinity;
      for (const p of points) {
        const dist = Math.abs(p.x - x);
        if (dist < bestDist) {
          bestDist = dist;
          best = p;
        }
      }
      if (!best) return;
      const label = `${fmtPeriodLabel(best.row.key, granularity)} · ${Number(best.row.c).toLocaleString()} 件`;
      tipText.textContent = label;
      const bbox = tipText.getBBox();
      tipBg.setAttribute('x', String(best.x - bbox.width / 2 - 8));
      tipBg.setAttribute('y', String(best.y - bbox.height - 18));
      tipBg.setAttribute('width', String(bbox.width + 16));
      tipBg.setAttribute('height', String(bbox.height + 10));
      tipText.setAttribute('x', String(best.x));
      tipText.setAttribute('y', String(best.y - 10));
      tip.setAttribute('opacity', '1');
    });
    hover.addEventListener('mouseleave', () => tip.setAttribute('opacity', '0'));
    svg.appendChild(hover);
  }
}

function drawBarChart(svg, rows, { width = 400, height = 160, labelKey = 'label', valueKey = 'count' } = {}) {
  if (!svg) return;
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  if (!rows.length) return;
  const pad = { l: 8, r: 8, t: 8, b: 28 };
  const w = width - pad.l - pad.r;
  const h = height - pad.t - pad.b;
  const max = Math.max(1, ...rows.map((r) => r[valueKey]));
  const barW = w / rows.length - 6;
  rows.forEach((row, i) => {
    const bh = (row[valueKey] / max) * h;
    const x = pad.l + i * (barW + 6);
    const y = pad.t + h - bh;
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    rect.setAttribute('x', String(x));
    rect.setAttribute('y', String(y));
    rect.setAttribute('width', String(barW));
    rect.setAttribute('height', String(Math.max(bh, 2)));
    rect.setAttribute('rx', '4');
    rect.setAttribute('class', 'dash-bar');
    svg.appendChild(rect);
    const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    label.setAttribute('x', String(x + barW / 2));
    label.setAttribute('y', String(height - 6));
    label.setAttribute('text-anchor', 'middle');
    label.setAttribute('class', 'dash-chart-axis');
    label.textContent = row[labelKey];
    svg.appendChild(label);
  });
}

function bindDashboardCharts() {
  const d = state.dashboard;
  if (!d) return;
  const g = state.dashboardGranularity;
  const meta = dashboardGranularityMeta(g);
  const series = dashboardSourceRows(d, g);
  const stats = dashboardSeriesStats(series);
  const main = canvas.querySelector('#dash-main-chart');
  const weekday = canvas.querySelector('#dash-weekday-chart');
  const hour = canvas.querySelector('#dash-hour-chart');
  const title = canvas.querySelector('#dash-chart-title');
  const subtitle = canvas.querySelector('#dash-chart-subtitle');
  const avgLabel = canvas.querySelector('#dash-avg-label');
  const countLabel = canvas.querySelector('#dash-count-label');
  if (title) title.textContent = meta.title;
  if (subtitle) subtitle.textContent = meta.sub;
  if (avgLabel) avgLabel.textContent = meta.avg;
  if (countLabel) countLabel.textContent = meta.unit;
  if (main) {
    const wrap = main.closest('.dash-chart-wrap');
    const w = wrap ? wrap.clientWidth : 800;
    main.setAttribute('viewBox', `0 0 ${w} 280`);
    drawDashboardChart(main, series, { width: w, height: 280, granularity: g });
  }
  if (weekday) drawBarChart(weekday, d.by_weekday || [], { width: 320, height: 140, labelKey: 'label' });
  if (hour) {
    const hours = Array.from({ length: 24 }, (_, hr) => {
      const hit = (d.by_hour || []).find((r) => r.hour === hr);
      return { label: String(hr), count: hit ? hit.c : 0 };
    });
    drawBarChart(hour, hours, { width: 480, height: 140, labelKey: 'label' });
  }
  for (const el of canvas.querySelectorAll('[data-dash-stat]')) {
    const key = el.getAttribute('data-dash-stat');
    if (key === 'total') el.textContent = Number(stats.total).toLocaleString();
    else if (key === 'avg') el.textContent = Number(stats.avg).toLocaleString();
    else if (key === 'peak') el.textContent = Number(stats.peak).toLocaleString();
    else if (key === 'trend') {
      if (stats.trend == null) el.textContent = '—';
      else {
        el.textContent = `${stats.trend >= 0 ? '+' : ''}${stats.trend}%`;
        el.classList.toggle('is-up', stats.trend >= 0);
        el.classList.toggle('is-down', stats.trend < 0);
      }
    } else if (key === 'range') {
      const start = series[0] ? fmtPeriodLabel(series[0].key, g) : '—';
      const end = series.length ? fmtPeriodLabel(series[series.length - 1].key, g) : '—';
      el.textContent = `${start} – ${end}`;
    } else if (key === 'count') el.textContent = `${series.length} ${meta.unit}`;
  }
}

function renderDashboard() {
  const d = state.dashboard;
  if (!d) return;
  canvas.classList.remove('is-network');
  const g = state.dashboardGranularity;
  const meta = dashboardGranularityMeta(g);
  const series = dashboardSourceRows(d, g);
  const stats = dashboardSeriesStats(series);
  const h = d.highlights || {};
  const personalities = dashboardPersonality(d);
  const mediaHtml = (d.media_types || [])
    .slice(0, 6)
    .map(
      (m) =>
        `<div class="dash-media-row"><span>${esc(m.media_type || 'unknown')}</span><b>${Number(m.c).toLocaleString()}</b></div>`
    )
    .join('');
  const topAuthorsHtml = (d.top_authors || [])
    .slice(0, 8)
    .map(
      (a, i) => `<button type="button" class="dash-author-row" data-author="${esc(a.username)}">
        <span class="dash-author-rank">${i + 1}</span>
        <span class="dash-author-name">@${esc(a.username)}</span>
        <span class="dash-author-count">${Number(a.c).toLocaleString()}</span>
      </button>`
    )
    .join('');
  const funFacts = [
    h.longest_streak_days
      ? { label: '最長連続', value: `${h.longest_streak_days} 日`, sub: '連続していいねした日数' }
      : null,
    h.busiest_day
      ? { label: '最多の日', value: `${Number(h.busiest_day.count).toLocaleString()} 件`, sub: fmtShortDate(h.busiest_day.date) }
      : null,
    h.favorite_weekday
      ? { label: '曜日の傾向', value: `${h.favorite_weekday.label}曜`, sub: `期間内の ${fmtPct(h.favorite_weekday.pct)}` }
      : null,
    h.peak_month
      ? { label: 'ピーク月', value: `${Number(h.peak_month.count).toLocaleString()} 件`, sub: fmtMonthLabel(h.peak_month.month) }
      : null,
    h.top_author
      ? {
          label: '最多アカウント',
          value: `@${h.top_author.username}`,
          sub: `${Number(h.top_author.count).toLocaleString()} 件`,
          author: h.top_author.username,
        }
      : null,
    d.following_likes != null
      ? {
          label: 'フォロー中',
          value: `${Number(d.following_likes).toLocaleString()} 件`,
          sub: `期間内の ${fmtPct((d.following_likes / Math.max(d.total_likes, 1)) * 100)}`,
        }
      : null,
  ].filter(Boolean);

  const bounds = d.bounds || state.dashboardBounds || {};
  const periodLabel = dashboardPeriodLabel(d);
  const fromVal = state.dashboardFrom || d.period?.from || '';
  const toVal = state.dashboardTo || d.period?.to || '';
  const minDate = bounds.first_date || '';
  const maxDate = bounds.last_date || '';

  setAppStatus(`${Number(d.total_likes).toLocaleString()} 件 · ${periodLabel}`);

  canvas.innerHTML = `<div class="dashboard">
    <header class="dash-hero">
      <div>
        <p class="dash-kicker">いいねアーカイブ</p>
        <h1 class="dash-title">ダッシュボード</h1>
        <p class="dash-lead">Snowflake ID から推定した投稿時期に基づく、全体の推移と傾向です（JST）。</p>
      </div>
      <div class="dash-hero-stat">
        <b>${Number(d.total_likes).toLocaleString()}</b>
        <span>件を分析</span>
      </div>
    </header>

    <section class="dash-panel dash-period-panel">
      <div class="dash-panel-head">
        <div>
          <h2>分析期間</h2>
          <p id="dash-period-label">${esc(periodLabel)}</p>
        </div>
      </div>
      <div class="dash-period-controls">
        <div class="dash-range" role="group" aria-label="分析期間プリセット">
          ${['all', '30d', '90d', '1y', '3y']
            .map(
              (p) =>
                `<button type="button" class="dash-range-btn${state.dashboardPeriodPreset === p ? ' is-active' : ''}" data-dash-period="${p}">${
                  p === 'all' ? '全期間' : p === '30d' ? '30日' : p === '90d' ? '90日' : p === '1y' ? '1年' : '3年'
                }</button>`
            )
            .join('')}
        </div>
        <div class="dash-period-custom">
          <label class="dash-date-field">
            <span class="visually-hidden">開始日</span>
            <input type="date" id="dash-from" value="${esc(fromVal)}" min="${esc(minDate)}" max="${esc(maxDate)}" />
          </label>
          <span class="dash-period-sep">〜</span>
          <label class="dash-date-field">
            <span class="visually-hidden">終了日</span>
            <input type="date" id="dash-to" value="${esc(toVal)}" min="${esc(minDate)}" max="${esc(maxDate)}" />
          </label>
          <button type="button" class="text-btn dash-period-apply" id="dash-period-apply">適用</button>
        </div>
      </div>
    </section>

    <section class="dash-cards">
      <article class="dash-card tone-a"><p>総いいね数</p><b>${Number(d.total_likes).toLocaleString()}</b><small>${Number(d.days_span).toLocaleString()} 日間</small></article>
      <article class="dash-card tone-b"><p>1日平均</p><b>${d.daily_average}</b><small>件 / 日</small></article>
      <article class="dash-card tone-c"><p>ユニークアカウント</p><b>${Number(d.unique_authors).toLocaleString()}</b><small>投稿者数</small></article>
      <article class="dash-card tone-d"><p>期間</p><b>${fmtShortDate(d.first_date)}</b><small>〜 ${fmtShortDate(d.last_date)}</small></article>
    </section>

    <section class="dash-panel">
      <div class="dash-panel-head">
        <div>
          <h2 id="dash-chart-title">${esc(meta.title)}</h2>
          <p id="dash-chart-subtitle">${esc(meta.sub)}</p>
        </div>
        <div class="dash-panel-controls">
          <div class="dash-range" role="group" aria-label="表示間隔">
            ${['day', 'week', 'month', 'year']
              .map(
                (gr) =>
                  `<button type="button" class="dash-range-btn${state.dashboardGranularity === gr ? ' is-active' : ''}" data-dash-granularity="${gr}">${
                    gr === 'day' ? '1日' : gr === 'week' ? '1週' : gr === 'month' ? '1月' : '1年'
                  }</button>`
              )
              .join('')}
          </div>
        </div>
      </div>
      <div class="dash-mini-stats">
        <div><span>合計</span><b data-dash-stat="total">${Number(stats.total).toLocaleString()}</b></div>
        <div><span id="dash-avg-label">${esc(meta.avg)}</span><b data-dash-stat="avg">${Number(stats.avg).toLocaleString()}</b></div>
        <div><span>ピーク</span><b data-dash-stat="peak">${Number(stats.peak).toLocaleString()}</b></div>
        <div><span>前半→後半</span><b data-dash-stat="trend">${stats.trend == null ? '—' : `${stats.trend >= 0 ? '+' : ''}${stats.trend}%`}</b></div>
      </div>
      <div class="dash-chart-meta">
        <span data-dash-stat="range">${series[0] ? fmtPeriodLabel(series[0].key, g) : '—'} – ${series.length ? fmtPeriodLabel(series[series.length - 1].key, g) : '—'}</span>
        <span data-dash-stat="count">${series.length} ${esc(meta.unit)}</span>
      </div>
      <div class="dash-chart-wrap"><svg id="dash-main-chart" class="dash-chart" role="img" aria-label="いいね数の推移"></svg></div>
    </section>

    <section class="dash-split">
      <div class="dash-panel">
        <div class="dash-panel-head"><div><h2>傾向</h2><p>あなたのいいねのクセ</p></div></div>
        <div class="dash-personality">${personalities
          .map((c) => `<article class="dash-persona tone-${esc(c.tone)}"><h3>${esc(c.title)}</h3><p>${esc(c.text)}</p></article>`)
          .join('')}</div>
      </div>
      <div class="dash-panel">
        <div class="dash-panel-head"><div><h2>ハイライト</h2><p>記録的な数字</p></div></div>
        <div class="dash-facts">${funFacts
          .map(
            (f) =>
              `<article class="dash-fact">${f.author ? `<button type="button" class="dash-fact-btn" data-author="${esc(f.author)}">` : '<div class="dash-fact-inner">'}<span>${esc(f.label)}</span><b>${esc(f.value)}</b><small>${esc(f.sub)}</small>${f.author ? '</button>' : '</div>'}</article>`
          )
          .join('')}</div>
      </div>
    </section>

    <section class="dash-split">
      <div class="dash-panel">
        <div class="dash-panel-head"><div><h2>曜日</h2><p>JST 基準</p></div></div>
        <div class="dash-chart-wrap is-compact"><svg id="dash-weekday-chart" class="dash-chart" role="img" aria-label="曜日別"></svg></div>
      </div>
      <div class="dash-panel">
        <div class="dash-panel-head"><div><h2>時間帯</h2><p>JST 基準 · 0–23時</p></div></div>
        <div class="dash-chart-wrap is-compact"><svg id="dash-hour-chart" class="dash-chart" role="img" aria-label="時間帯別"></svg></div>
      </div>
    </section>

    <section class="dash-split">
      <div class="dash-panel">
        <div class="dash-panel-head"><div><h2>メディア内訳</h2><p>${fmtPct(d.with_media_pct)} がメディア付き</p></div></div>
        <div class="dash-media">${mediaHtml || '<div class="muted">データなし</div>'}</div>
      </div>
      <div class="dash-panel">
        <div class="dash-panel-head"><div><h2>トップアカウント</h2><p>いいね数順</p></div></div>
        <div class="dash-authors">${topAuthorsHtml || '<div class="muted">データなし</div>'}</div>
      </div>
    </section>

    <section class="dash-panel jobs-panel" id="jobs-panel">
      <div class="dash-panel-head"><div><h2>データ取得</h2><p>リモートPCで実行してDBをこのビューアに反映します（完了後、ページ再読み込みで新データが見えます）</p></div></div>
      <div class="jobs-controls">
        <label class="jobs-token">実行トークン <input type="password" id="job-token" autocomplete="off" placeholder="初回だけ入力（このブラウザに保存）" /></label>
        <button type="button" class="text-btn" id="job-start-likes">いいね同期</button>
        <button type="button" class="text-btn" id="job-start-fetch">ツイート+メディア取得</button>
      </div>
      <p class="jobs-status muted" id="job-status">状態を確認中…</p>
      <pre class="jobs-log" id="job-log" hidden></pre>
    </section>
  </div>`;

  bindDashboardCharts();
  mountJobsPanel();
  for (const btn of canvas.querySelectorAll('[data-dash-period]')) {
    btn.addEventListener('click', () => {
      applyDashboardPeriod(btn.getAttribute('data-dash-period') || 'all');
    });
  }
  const applyBtn = canvas.querySelector('#dash-period-apply');
  if (applyBtn) {
    applyBtn.addEventListener('click', () => {
      const fromEl = canvas.querySelector('#dash-from');
      const toEl = canvas.querySelector('#dash-to');
      applyDashboardPeriod('custom', {
        from: fromEl ? fromEl.value : '',
        to: toEl ? toEl.value : '',
      });
    });
  }
  for (const btn of canvas.querySelectorAll('[data-dash-granularity]')) {
    btn.addEventListener('click', () => {
      state.dashboardGranularity = btn.getAttribute('data-dash-granularity') || 'month';
      for (const b of canvas.querySelectorAll('[data-dash-granularity]')) {
        b.classList.toggle('is-active', b === btn);
      }
      bindDashboardCharts();
    });
  }
}

let jobsTimer = null;
function jobToken() {
  try { return localStorage.getItem('viewer.jobToken') || ''; } catch { return ''; }
}
async function refreshJobsPanel() {
  const statusEl = document.getElementById('job-status');
  const logEl = document.getElementById('job-log');
  if (!statusEl) return;
  try {
    const data = await api('/api/jobs/status');
    const st = data.state;
    if (!data.enabled) {
      statusEl.textContent = 'ジョブ機能は無効です（サーバーに job-token がありません）。';
    } else if (!st) {
      statusEl.textContent = 'まだ実行履歴がありません。';
    } else if (st.state === 'running') {
      statusEl.textContent = `実行中: ${st.label || st.job}（${st.phase === 'db-sync' ? 'DB反映中' : 'リモートで取得中'}）開始 ${st.started_at || ''}`;
    } else if (st.state === 'done') {
      statusEl.textContent = `完了: ${st.label || st.job} ${st.ended_at || ''}（ページを再読み込みすると新しいデータが見えます）`;
    } else {
      statusEl.textContent = `失敗: ${st.error || ''}`;
    }
    if (logEl) {
      const tail = data.log_tail || '';
      logEl.hidden = !tail;
      logEl.textContent = tail;
      logEl.scrollTop = logEl.scrollHeight;
    }
    const running = !!(st && st.state === 'running');
    for (const id of ['job-start-likes', 'job-start-fetch']) {
      const b = document.getElementById(id);
      if (b) b.disabled = running || !data.enabled;
    }
    if (running && !jobsTimer) {
      jobsTimer = setInterval(() => {
        if (!document.getElementById('jobs-panel')) {
          clearInterval(jobsTimer);
          jobsTimer = null;
          return;
        }
        refreshJobsPanel();
      }, 5000);
    }
    if (!running && jobsTimer) {
      clearInterval(jobsTimer);
      jobsTimer = null;
    }
  } catch (e) {
    statusEl.textContent = '状態の取得に失敗: ' + e.message;
  }
}
async function startJob(job) {
  const input = document.getElementById('job-token');
  const token = (input && input.value.trim()) || jobToken();
  if (!token) {
    alert('実行トークンを入力してください');
    if (input) input.focus();
    return;
  }
  try { localStorage.setItem('viewer.jobToken', token); } catch { /* ignore */ }
  try {
    const res = await fetch('/api/jobs/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-job-token': token },
      body: JSON.stringify({ job }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || res.statusText);
    refreshJobsPanel();
  } catch (e) {
    const s = document.getElementById('job-status');
    if (s) s.textContent = '開始できませんでした: ' + e.message;
  }
}
function mountJobsPanel() {
  const tokenInput = document.getElementById('job-token');
  if (tokenInput && jobToken()) tokenInput.value = jobToken();
  const likesBtn = document.getElementById('job-start-likes');
  if (likesBtn) likesBtn.addEventListener('click', () => startJob('likes-sync'));
  const fetchBtn = document.getElementById('job-start-fetch');
  if (fetchBtn) fetchBtn.addEventListener('click', () => startJob('fetch-all'));
  refreshJobsPanel();
}

async function loadDashboard() {
  const controller = beginAbort(state.dashboardAbort);
  state.dashboardAbort = controller;
  setAppStatus('読み込み中…', { busy: true });
  canvas.innerHTML = '<div class="empty is-loading">読み込み中…</div>';
  try {
    const qs = dashboardQueryString();
    state.dashboard = await api(qs ? `/api/dashboard?${qs}` : '/api/dashboard', { signal: signalOf(controller) });
    if (state.dashboard.bounds) {
      state.dashboardBounds = state.dashboard.bounds;
      applyDateBounds(state.dashboard.bounds);
    }
    if (state.dashboard.period) {
      if (state.dashboard.period.from) state.dashboardFrom = state.dashboard.period.from;
      if (state.dashboard.period.to) state.dashboardTo = state.dashboard.period.to;
      if (!state.dashboard.period.from && !state.dashboard.period.to) {
        state.dashboardFrom = '';
        state.dashboardTo = '';
      }
    }
    renderDashboard();
  } catch (err) {
    if (isAbortError(err)) return;
    canvas.innerHTML = `<div class="error-banner">${esc(err.message)}</div>`;
    setAppStatus('読み込みに失敗しました');
  } finally {
    if (state.dashboardAbort === controller) state.dashboardAbort = null;
  }
}

function renderNetwork(data) {
  stopNetworkSim();
  const st = (data && data.stats) || {};
  const emptyCrawl = !data || !data.ready || (!st.directed_edges && !(data.nodes || []).length);
  if (emptyCrawl) {
    canvas.classList.remove('is-network');
    canvas.innerHTML = `<div class="empty">フォロー円のつながりを表示するには、先にクロールしてください。<br><code>npm run follow-graph:crawl -- --delay-ms=800</code></div>`;
    setAppStatus('つながりデータなし');
    return;
  }
  if (!(data.nodes || []).length) {
    canvas.classList.remove('is-network');
    canvas.innerHTML =
      '<div class="empty">表示できるつながりがありません。検索を緩めるか、「円内のフォロー」に切り替えてください。</div>';
    setAppStatus('表示できるノードなし');
    return;
  }
  canvas.classList.add('is-network');
  const modeLabel = data.fallback
    ? '相互はまだないため円内フォローを表示'
    : data.mutual
      ? data.include_directed
        ? '相互 + 一方通行'
        : '相互フォロー'
      : '円内のフォロー（太線が相互）';
  const truncated = data.truncated ? ' · 次数の高い順に制限' : '';
  const progress =
    st.targets != null ? ` · 取得 ${Number(st.done || 0).toLocaleString()}/${Number(st.targets).toLocaleString()}` : '';
  setAppStatus(
    `${Number(st.shown_nodes).toLocaleString()}人 · ${Number(st.shown_edges).toLocaleString()}本 · ${modeLabel}${truncated}${progress}`
  );
  canvas.innerHTML = `<div class="network-wrap" id="network-wrap">
    <canvas id="network-canvas" aria-label="フォロー関係のネットワーク図"></canvas>
    <div class="network-nodes" id="network-nodes"></div>
    <div class="network-legend">
      <span class="network-swatch is-mutual"></span>相互
      ${data.self ? '<span class="network-swatch is-self"></span>自分' : ''}
      <button type="button" class="text-btn network-dir-btn" id="network-legend-dir-out" aria-pressed="true">→ フォローしている</button>
      <button type="button" class="text-btn network-dir-btn" id="network-legend-dir-in" aria-pressed="true">← フォローされている</button>
      <span>ドラッグで移動 · ホイールで拡大 · クリックでプロフィール</span>
      <button type="button" class="text-btn network-sim-btn" id="network-sim-toggle">位置を止める</button>
    </div>
    <div class="network-tip" id="network-tip" hidden></div>
  </div>`;
  state.networkStop = mountNetworkGraph(data);
}

function cssVar(name, fallback) {
  const v = getComputedStyle(document.body).getPropertyValue(name).trim();
  return v || fallback;
}

function networkDisplayName(n) {
  if (n && n.is_self) {
    const name = String(n.name || '').trim();
    if (name && !/^\d+$/.test(name)) return name;
    const username = String(n.username || '').trim();
    if (username && !/^\d+$/.test(username)) return username;
    return '自分';
  }
  const name = String(n && n.name ? n.name : '').trim();
  if (name && !/^\d+$/.test(name)) return name;
  const username = String(n && n.username ? n.username : '').trim();
  if (username && !/^\d+$/.test(username)) return username;
  return '';
}

function mountNetworkGraph(data) {
  const wrap = $('network-wrap');
  const cnv = $('network-canvas');
  const layer = $('network-nodes');
  const tip = $('network-tip');
  if (!wrap || !cnv || !layer) return () => {};

  const nodes = data.nodes.map((n, i) => {
    const count = Math.max(data.nodes.length, 1);
    const ang = (i / count) * Math.PI * 2;
    const r = 320 + Math.sqrt(count) * 56 + (i % 19) * 28;
    return { ...n, x: Math.cos(ang) * r, y: Math.sin(ang) * r, vx: 0, vy: 0, fx: n.is_self ? 0 : null, fy: n.is_self ? 0 : null, el: null, hl: 0 };
  });
  for (const n of nodes) {
    if (!n.is_self) continue;
    n.x = 0;
    n.y = 0;
    n.fx = 0;
    n.fy = 0;
  }
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const links = data.edges
    .map((e) => ({
      source: byId.get(e.source),
      target: byId.get(e.target),
      mutual: !!e.mutual,
      ego: !!e.ego,
      hl: 0,
    }))
    .filter((e) => e.source && e.target);
  const overlayDirected = !!(data.mutual && data.include_directed);
  const hasSelf = nodes.some((n) => n.is_self);
  const layoutLinks = overlayDirected
    ? links.filter((l) => l.mutual || l.ego || l.source.is_self || l.target.is_self)
    : links;
  const outOf = new Map(nodes.map((n) => [n.id, new Set()]));
  const inTo = new Map(nodes.map((n) => [n.id, new Set()]));
  const mutualOf = new Map(nodes.map((n) => [n.id, new Set()]));
  for (const l of links) {
    if (l.mutual) {
      mutualOf.get(l.source.id).add(l.target);
      mutualOf.get(l.target.id).add(l.source);
    } else {
      outOf.get(l.source.id).add(l.target);
      inTo.get(l.target.id).add(l.source);
    }
  }

  const frag = document.createDocumentFragment();
  for (const n of nodes) {
    const label = networkDisplayName(n);
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'network-node';
    el.dataset.id = n.id;
    el.setAttribute('aria-label', label || n.username || 'アカウント');
    el.innerHTML = `${avatarHtml(n.name, n.username, n.profile_image_url, {
      size: 'bigger',
      className: 'avatar',
      openAuthor: false,
    })}<span class="network-node-name">${esc(label)}</span>`;
    n.el = el;
    n.nameEl = el.querySelector('.network-node-name');
    frag.appendChild(el);
  }
  layer.appendChild(frag);

  let width = 0;
  let height = 0;
  let dpr = 1;
  const cam = { x: 0, y: 0, k: 0.4 };
  let raf = 0;
  let running = true;
  let simulating = true;
  let alpha = 1;
  let hover = null;
  let dragNode = null;
  let pressNode = null;
  let panning = false;
  let lastPtr = null;
  let moved = 0;
  let ended = false;
  let lastTick = 0;
  let focusAmt = 0;
  let nodesMoved = true;
  let userCam = false;
  let ego = null;
  let cnvRect = null;
  let cachedAccent = '#1da1f2';
  let cachedFaint = '#aab8c2';
  let lastNodeSizeMul = null;
  let drawRaf = 0;
  let tipNode = null;
  let tipW = 160;
  let tipH = 40;

  const degrees = nodes.filter((n) => !n.is_self).map((n) => n.degree || 0);
  const maxDegree = Math.max(1, ...(degrees.length ? degrees : [1]));
  const autoLabelFloor = Math.max(6, [...degrees].sort((a, b) => b - a)[Math.min(11, degrees.length - 1)] || 6);
  for (const n of nodes) {
    const t = Math.log1p(n.degree || 0) / Math.log1p(maxDegree);
    n.pull = lerp(2.7, 0.42, t);
  }

  function sizeMul() {
    return lerp(0.42, 1.45, (state.networkNodeSize ?? 38) / 100);
  }

  function nodeR(n) {
    if (n.is_self) return lerp(12, 20, 0.7) * sizeMul();
    const t = Math.log1p(n.degree || 0) / Math.log1p(maxDegree);
    return lerp(7, 32, t) * sizeMul();
  }

  // Precompute each node's radius once (instead of Math.log1p in the
  // O(N^2) physics loop / draw) and set its base pixel size once.
  lastNodeSizeMul = sizeMul();
  for (const n of nodes) {
    n._r = nodeR(n);
    if (n.el) n.el.style.setProperty('--node-size', `${Math.max(8, n._r * 2)}px`);
    if (n.el) n.el.classList.toggle('is-self', !!n.is_self);
  }

  function refreshCachedColors() {
    cachedAccent = cssVar('--accent', '#1da1f2');
    cachedFaint = cssVar('--faint', '#aab8c2');
  }

  function updateCnvRect() {
    try {
      cnvRect = cnv.getBoundingClientRect();
    } catch {
      cnvRect = null;
    }
    return cnvRect;
  }

  function recomputeNodeRadii() {
    const mul = sizeMul();
    if (mul === lastNodeSizeMul) return;
    lastNodeSizeMul = mul;
    for (const n of nodes) {
      n._r = nodeR(n);
      if (n.el) n.el.style.setProperty('--node-size', `${Math.max(8, n._r * 2)}px`);
    }
    nodesMoved = true;
  }

  function graphBounds() {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of nodes) {
      const r = n._r;
      if (n.x - r < minX) minX = n.x - r;
      if (n.y - r < minY) minY = n.y - r;
      if (n.x + r > maxX) maxX = n.x + r;
      if (n.y + r > maxY) maxY = n.y + r;
    }
    if (!Number.isFinite(minX)) return { minX: -80, minY: -80, maxX: 80, maxY: 80 };
    return { minX, minY, maxX, maxY };
  }

  function fitScale(margin = 48) {
    if (width < 16 || height < 16) return cam.k || 0.4;
    const b = graphBounds();
    const gw = Math.max(b.maxX - b.minX, 80);
    const gh = Math.max(b.maxY - b.minY, 80);
    const kx = (width - margin * 2) / gw;
    const ky = (height - margin * 2 - 28) / gh;
    return Math.max(0.012, Math.min(kx, ky));
  }

  function minZoom() {
    return Math.min(0.22, fitScale(36) * 0.96);
  }

  function applyFit(snap) {
    if (width < 16 || height < 16) return;
    const b = graphBounds();
    const gw = Math.max(b.maxX - b.minX, 80);
    const gh = Math.max(b.maxY - b.minY, 80);
    const targetK = Math.max(0.012, Math.min(0.9, (width - 96) / gw, (height - 124) / gh));
    const t = snap ? 1 : 0.22;
    cam.k += (targetK - cam.k) * t;
    const tx = -((b.minX + b.maxX) / 2) * cam.k;
    const ty = -((b.minY + b.maxY) / 2) * cam.k;
    cam.x += (tx - cam.x) * t;
    cam.y += (ty - cam.y) * t;
    nodesMoved = true;
  }

  function focusNode() {
    return hover || dragNode;
  }

  function dirOutOn() {
    return state.networkDirOut !== false;
  }

  function dirInOn() {
    return state.networkDirIn !== false;
  }

  function dirRef() {
    return focusNode() || ego;
  }

  function linkVisible(l) {
    if (l.mutual) return true;
    if (!dirOutOn() && !dirInOn()) return false;
    const ref = dirRef();
    if (!ref) return true;
    if (l.source === ref) return dirOutOn();
    if (l.target === ref) return dirInOn();
    return true;
  }

  function isNeighbor(n) {
    const focus = focusNode();
    if (!focus || n === focus) return false;
    if (mutualOf.get(focus.id)?.has(n)) return true;
    if (dirOutOn() && outOf.get(focus.id)?.has(n)) return true;
    if (dirInOn() && inTo.get(focus.id)?.has(n)) return true;
    return false;
  }

  function labelByMode(n) {
    if (n.is_self) return true;
    const mode = state.networkLabels || 'off';
    if (mode === 'off') return false;
    if (mode === 'all') return cam.k >= 0.55 || nodes.length <= 36;
    if (mode === 'more') return (n.degree || 0) >= 3 || cam.k >= 1.15;
    return (n.degree || 0) >= autoLabelFloor || cam.k >= 1.45;
  }

  function stepHighlights(dt) {
    const focus = focusNode();
    const wantFocus = focus ? 1 : 0;
    focusAmt = snapDamp(focusAmt, wantFocus, dt, 0.2);
    for (const n of nodes) {
      const target = n === focus ? 1 : isNeighbor(n) ? 0.92 : 0;
      n.hl = snapDamp(n.hl, target, dt, 0.18);
    }
    for (const l of links) {
      const related = !!(focus && linkVisible(l) && (l.source === focus || l.target === focus));
      l.hl = snapDamp(l.hl, related ? 1 : 0, dt, 0.18);
    }
  }

  function snapDamp(cur, target, dt, tau) {
    const next = damp(cur, target, dt, tau);
    return Math.abs(next - target) < 0.006 ? target : next;
  }

  function highlightsBusy() {
    const focus = focusNode();
    if (focusAmt !== (focus ? 1 : 0)) return true;
    for (const n of nodes) {
      const target = n === focus ? 1 : isNeighbor(n) ? 0.92 : 0;
      if (n.hl !== target) return true;
    }
    for (const l of links) {
      const related = !!(focus && linkVisible(l) && (l.source === focus || l.target === focus));
      if (l.hl !== (related ? 1 : 0)) return true;
    }
    return false;
  }

  function startLoop() {
    if (!running || raf) return;
    lastTick = 0;
    raf = requestAnimationFrame(tick);
  }

  function wake() {
    recomputeNodeRadii();
    refreshCachedColors();
    if (state.networkKick && simulating) alpha = Math.max(alpha, state.networkKick);
    nodesMoved = true;
    startLoop();
  }

  function scheduleDraw() {
    if (drawRaf) return;
    drawRaf = requestAnimationFrame(() => {
      drawRaf = 0;
      draw();
    });
  }

  function worldFromEvent(ev) {
    const rect = cnvRect || updateCnvRect() || { left: 0, top: 0 };
    const sx = ev.clientX - rect.left;
    const sy = ev.clientY - rect.top;
    return {
      x: (sx - width / 2 - cam.x) / cam.k,
      y: (sy - height / 2 - cam.y) / cam.k,
      sx,
      sy,
    };
  }

  function nodeFromEvent(ev) {
    const btn = ev.target && ev.target.closest ? ev.target.closest('.network-node') : null;
    return btn ? byId.get(btn.dataset.id) || null : null;
  }

  function hit(wx, wy) {
    let best = null;
    let bestD = Infinity;
    for (const n of nodes) {
      const r = n._r + 4;
      const d = (n.x - wx) ** 2 + (n.y - wy) ** 2;
      if (d <= r * r && d < bestD) {
        best = n;
        bestD = d;
      }
    }
    return best;
  }

  function resize() {
    const rect = wrap.getBoundingClientRect();
    width = Math.max(1, rect.width);
    height = Math.max(1, rect.height);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cnv.width = Math.round(width * dpr);
    cnv.height = Math.round(height * dpr);
    cnv.style.width = `${width}px`;
    cnv.style.height = `${height}px`;
    updateCnvRect();
    refreshCachedColors();
    tipNode = null;
    nodesMoved = true;
    if (!userCam) applyFit(true);
    draw();
  }

  function layoutNodes() {
    for (const n of nodes) {
      const el = n.el;
      if (!el) continue;
      if (nodesMoved) {
        // Base size (--node-size) is set once on creation / slider change;
        // per-frame positioning is GPU-composited transform only.
        const sx = width / 2 + cam.x + n.x * cam.k - n._r;
        const sy = height / 2 + cam.y + n.y * cam.k - n._r;
        const transform = 'translate3d(' + sx + 'px,' + sy + 'px,0) scale(' + cam.k + ')';
        if (n._elTransform !== transform) {
          n._elTransform = transform;
          el.style.transform = transform;
        }
      }
      const dim = focusAmt * (1 - n.hl);
      const opacity = String(lerp(1, 0.16, dim));
      if (n._elOpacity !== opacity) {
        n._elOpacity = opacity;
        el.style.opacity = opacity;
      }
      const filter = dim > 0.002 ? `grayscale(${(0.35 * dim).toFixed(3)})` : '';
      if (n._elFilter !== filter) {
        n._elFilter = filter;
        el.style.filter = filter;
      }
      const isHover = n === hover || n === dragNode;
      if (n._clsHover !== isHover) {
        n._clsHover = isHover;
        el.classList.toggle('is-hover', isHover);
      }
      const isRelated = isNeighbor(n);
      if (n._clsRelated !== isRelated) {
        n._clsRelated = isRelated;
        el.classList.toggle('is-related', isRelated);
      }
      const nameOn = Math.max(n.hl, labelByMode(n) ? 1 : 0);
      const isLabel = nameOn > 0.04;
      if (n._clsLabel !== isLabel) {
        n._clsLabel = isLabel;
        el.classList.toggle('is-label', isLabel);
      }
      if (n.nameEl) {
        const nameOpacity = String(nameOn);
        if (n._nameOpacity !== nameOpacity) {
          n._nameOpacity = nameOpacity;
          n.nameEl.style.opacity = nameOpacity;
        }
      }
    }
    if (!simulating && !dragNode && !panning) nodesMoved = false;
  }

  function drawArrowhead(ctx, tipX, tipY, ux, uy, size) {
    // Adds the triangle to the current batched path (caller begins/fills).
    const aw = size * 0.58;
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - ux * size - uy * aw, tipY - uy * size + ux * aw);
    ctx.lineTo(tipX - ux * size + uy * aw, tipY - uy * size - ux * aw);
    ctx.closePath();
  }

  function draw() {
    const ctx = cnv.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const accent = cachedAccent;
    const faint = cachedFaint;
    ctx.save();
    ctx.translate(width / 2 + cam.x, height / 2 + cam.y);
    ctx.scale(cam.k, cam.k);
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
    const edgeFade = Math.max(0.08, 0.28 - links.length / 9000);
    // Batch edges sharing stroke style/alpha/width into one path+stroke.
    const batches = new Map();
    for (const l of links) {
      if (!linkVisible(l)) continue;
      const baseA = l.mutual ? 0.5 : edgeFade;
      const dimA = 0.05;
      const hiA = 0.95;
      const baseW = (l.mutual ? 1.6 : 0.8) / cam.k;
      const dimW = 0.6 / cam.k;
      const hiW = 2.8 / cam.k;
      const color = l.mutual ? accent : faint;
      const widthW = lerp(lerp(baseW, dimW, focusAmt), hiW, l.hl);
      const alphaW = lerp(lerp(baseA, dimA, focusAmt), hiA, l.hl);

      const dx = l.target.x - l.source.x;
      const dy = l.target.y - l.source.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 0.01;
      const ux = dx / dist;
      const uy = dy / dist;
      const r1 = l.source._r + 1.2;
      const r2 = l.target._r + 1.2;
      const room = dist - r1 - r2;
      const showArrow = !l.mutual && room > 8;
      const ah = showArrow ? Math.min(room * 0.32, 11 / cam.k) : 0;
      const start = Math.min(r1, dist * 0.35);
      const endPad = Math.min(r2, dist * 0.35);
      const x1 = l.source.x + ux * start;
      const y1 = l.source.y + uy * start;
      const tipX = l.target.x - ux * endPad;
      const tipY = l.target.y - uy * endPad;
      const x2 = showArrow ? tipX - ux * ah * 0.7 : tipX;
      const y2 = showArrow ? tipY - uy * ah * 0.7 : tipY;

      const key = `${color}|${widthW.toFixed(3)}|${alphaW.toFixed(3)}`;
      let batch = batches.get(key);
      if (!batch) {
        batch = { color, widthW, alphaW, segments: [], arrows: [] };
        batches.set(key, batch);
      }
      batch.segments.push(x1, y1, x2, y2);
      if (showArrow && ah > 3 / cam.k) batch.arrows.push(tipX, tipY, ux, uy, ah);
    }
    for (const batch of batches.values()) {
      ctx.strokeStyle = batch.color;
      ctx.fillStyle = batch.color;
      ctx.lineWidth = batch.widthW;
      ctx.globalAlpha = batch.alphaW;
      ctx.beginPath();
      for (let i = 0; i < batch.segments.length; i += 4) {
        ctx.moveTo(batch.segments[i], batch.segments[i + 1]);
        ctx.lineTo(batch.segments[i + 2], batch.segments[i + 3]);
      }
      ctx.stroke();
      if (batch.arrows.length) {
        ctx.beginPath();
        for (let i = 0; i < batch.arrows.length; i += 5) {
          drawArrowhead(ctx, batch.arrows[i], batch.arrows[i + 1], batch.arrows[i + 2], batch.arrows[i + 3], batch.arrows[i + 4]);
        }
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    layoutNodes();
  }

  function hideTip() {
    hover = null;
    tipNode = null;
    if (tip) tip.hidden = true;
  }

  function showTip(n, sx, sy) {
    if (!tip) return;
    if (!state.networkTip || !n || dragNode || panning) {
      tip.hidden = true;
      tipNode = null;
      return;
    }
    if (tipNode !== n) {
      const title = networkDisplayName(n) || n.username || '';
      const bits = [n.username && n.name ? `@${n.username}` : '', `次数 ${n.degree}`].filter(Boolean);
      if (!title && !bits.length) {
        tip.hidden = true;
        tipNode = null;
        return;
      }
      tip.innerHTML = `${title ? `<b>${esc(title)}</b>` : ''}${bits.length ? `<span>${esc(bits.join(' · '))}</span>` : ''}`;
      tip.hidden = false;
      tipW = tip.offsetWidth || 160;
      tipH = tip.offsetHeight || 40;
      tipNode = n;
    }
    tip.hidden = false;
    tip.style.left = `${Math.min(width - tipW - 8, Math.max(8, sx + 14))}px`;
    tip.style.top = `${Math.min(height - tipH - 8, Math.max(8, sy + 14))}px`;
  }

  function onPointerDown(ev) {
    if (ev.button != null && ev.button !== 0) return;
    ended = false;
    const w = worldFromEvent(ev);
    const n = nodeFromEvent(ev) || hit(w.x, w.y);
    moved = 0;
    pressNode = n;
    lastPtr = { x: ev.clientX, y: ev.clientY };
    if (n && !n.is_self) {
      dragNode = n;
      ego = n;
      n.fx = n.x;
      n.fy = n.y;
      alpha = Math.max(alpha, 0.28);
    } else {
      if (n && n.is_self) ego = n;
      panning = true;
    }
    wrap.classList.add('is-dragging');
    try {
      wrap.setPointerCapture(ev.pointerId);
    } catch {
      /* ignore */
    }
    ev.preventDefault();
    startLoop();
  }

  function onPointerMove(ev) {
    const w = worldFromEvent(ev);
    if (lastPtr && (dragNode || panning)) {
      const dx = ev.clientX - lastPtr.x;
      const dy = ev.clientY - lastPtr.y;
      moved += Math.abs(dx) + Math.abs(dy);
      lastPtr = { x: ev.clientX, y: ev.clientY };
      if (dragNode) {
        dragNode.fx = w.x;
        dragNode.fy = w.y;
        dragNode.x = w.x;
        dragNode.y = w.y;
      } else if (panning) {
        cam.x += dx;
        cam.y += dy;
        if (moved > 6) userCam = true;
      }
      hideTip();
      nodesMoved = true;
      if (dragNode) alpha = Math.max(alpha, 0.28);
      startLoop();
      scheduleDraw();
      return;
    }
    const next = nodeFromEvent(ev) || hit(w.x, w.y);
    wrap.style.cursor = 'grab';
    if (next === hover) {
      if (hover) showTip(hover, w.sx, w.sy);
      return;
    }
    hover = next;
    if (hover) {
      ego = hover;
      showTip(hover, w.sx, w.sy);
    } else if (tip) {
      tip.hidden = true;
      tipNode = null;
    }
    startLoop();
  }

  function onPointerUp() {
    if (ended) return;
    ended = true;
    const clicked = pressNode;
    if (clicked && moved < 8 && clicked.username) openAuthor(clicked.username);
    if (dragNode) {
      dragNode.fx = null;
      dragNode.fy = null;
    }
    dragNode = null;
    pressNode = null;
    panning = false;
    lastPtr = null;
    wrap.classList.remove('is-dragging');
    wrap.style.cursor = 'grab';
    if (!clicked && moved < 8) ego = null;
    hideTip();
    startLoop();
  }

  function onPointerLeave() {
    if (dragNode || panning) return;
    hideTip();
    startLoop();
  }

  function onWheel(ev) {
    ev.preventDefault();
    userCam = true;
    const w = worldFromEvent(ev);
    const next = Math.min(4, Math.max(minZoom(), cam.k * (ev.deltaY < 0 ? 1.08 : 1 / 1.08)));
    cam.x = w.sx - width / 2 - w.x * next;
    cam.y = w.sy - height / 2 - w.y * next;
    cam.k = next;
    nodesMoved = true;
    scheduleDraw();
  }

  function tick(now) {
    if (!running) {
      raf = 0;
      return;
    }
    const t = typeof now === 'number' ? now : performance.now();
    const dt = lastTick ? Math.min(0.05, (t - lastTick) / 1000) : 0.016;
    lastTick = t;
    if (simulating) {
      nodesMoved = true;
      if (state.networkKick) {
        alpha = Math.max(alpha, state.networkKick);
        state.networkKick = 0;
      }
      alpha = dragNode ? Math.max(alpha, 0.28) : alpha * 0.985;
      if (alpha >= 0.005 || dragNode) {
      const n = nodes.length;
    const tSpread = (state.networkSpread ?? 78) / 100;
    const tDist = (state.networkLinkDist ?? 72) / 100;
    const tPull = (state.networkLinkPull ?? 16) / 100;
    const charge = (7200 + Math.min(n, 400) * 22) * lerp(0.25, 2.6, tSpread);
    const restMutual = (300 + Math.sqrt(n) * 16) * lerp(0.45, 2.4, tDist);
    const restDirected = restMutual * 1.32;
    const restEgo = restMutual * 1.72;
    const spring = lerp(0.00035, 0.0055, tPull);
    const grav = hasSelf ? 0 : 0.00022;
    for (let i = 0; i < n; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < n; j++) {
        const b = nodes[j];
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        const dist2 = dx * dx + dy * dy || 0.01;
        const dist = Math.sqrt(dist2);
        const f = (charge * alpha) / dist2;
        dx /= dist;
        dy /= dist;
        if (a.fx == null) {
          a.vx += dx * f;
          a.vy += dy * f;
        }
        if (b.fx == null) {
          b.vx -= dx * f;
          b.vy -= dy * f;
        }
        const minD = (a._r + b._r) * 2.6 + 18;
        if (dist < minD) {
          const push = ((minD - dist) / dist) * 0.55;
          if (a.fx == null) {
            a.x += dx * (minD - dist) * 0.5;
            a.y += dy * (minD - dist) * 0.5;
          }
          if (b.fx == null) {
            b.x -= dx * (minD - dist) * 0.5;
            b.y -= dy * (minD - dist) * 0.5;
          }
          if (a.fx == null) {
            a.vx += dx * push;
            a.vy += dy * push;
          }
          if (b.fx == null) {
            b.vx -= dx * push;
            b.vy -= dy * push;
          }
        }
      }
    }
    for (const l of layoutLinks) {
      const a = l.source;
      const b = l.target;
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 0.01;
      const rest = l.ego ? restEgo : l.mutual ? restMutual : restDirected;
      const edgePull = l.ego ? 0.72 : l.mutual ? 2.35 : 1;
      const k = (dist - rest) * spring * alpha * edgePull;
      dx = (dx / dist) * k;
      dy = (dy / dist) * k;
      if (a.fx == null) {
        a.vx += dx * a.pull;
        a.vy += dy * a.pull;
      }
      if (b.fx == null) {
        b.vx -= dx * b.pull;
        b.vy -= dy * b.pull;
      }
    }
    for (const node of nodes) {
      if (node.fx != null) {
        node.x = node.fx;
        node.y = node.fy;
        node.vx = 0;
        node.vy = 0;
        continue;
      }
      node.vx += -node.x * grav * alpha;
      node.vy += -node.y * grav * alpha;
      node.vx *= 0.86;
      node.vy *= 0.86;
      node.x += node.vx;
      node.y += node.vy;
    }
      }
    }
    if (simulating && !userCam && !dragNode && !panning && (alpha >= 0.005 || dragNode)) applyFit(false);
    stepHighlights(dt);
    draw();
    const settled = !simulating || (alpha < 0.005 && !dragNode);
    if (!settled || dragNode || panning || highlightsBusy()) raf = requestAnimationFrame(tick);
    else raf = 0;
  }

  function updateSimButton() {
    const btn = $('network-sim-toggle');
    if (!btn) return;
    btn.textContent = simulating ? '位置を止める' : '位置を動かす';
    btn.setAttribute('aria-pressed', simulating ? 'false' : 'true');
  }

  function setSimulating(on) {
    simulating = on;
    if (!simulating) {
      for (const node of nodes) {
        node.vx = 0;
        node.vy = 0;
      }
    } else {
      alpha = Math.max(alpha, 0.4);
    }
    updateSimButton();
    startLoop();
  }

  function onSimToggle(ev) {
    ev.preventDefault();
    ev.stopPropagation();
    setSimulating(!simulating);
  }

  function onToolbarPointer(ev) {
    ev.stopPropagation();
  }

  function onDragStart(ev) {
    ev.preventDefault();
  }

  function onDirLegend(ev, which) {
    ev.preventDefault();
    ev.stopPropagation();
    if (which === 'out') setNetworkDir('out', !dirOutOn());
    else setNetworkDir('in', !dirInOn());
  }

  function onDirOutLegend(ev) {
    onDirLegend(ev, 'out');
  }

  function onDirInLegend(ev) {
    onDirLegend(ev, 'in');
  }

  const simBtn = $('network-sim-toggle');
  if (simBtn) {
    simBtn.addEventListener('click', onSimToggle);
    simBtn.addEventListener('pointerdown', onToolbarPointer);
    simBtn.addEventListener('pointerup', onToolbarPointer);
  }
  const dirOutBtn = $('network-legend-dir-out');
  const dirInBtn = $('network-legend-dir-in');
  if (dirOutBtn) {
    dirOutBtn.addEventListener('click', onDirOutLegend);
    dirOutBtn.addEventListener('pointerdown', onToolbarPointer);
    dirOutBtn.addEventListener('pointerup', onToolbarPointer);
  }
  if (dirInBtn) {
    dirInBtn.addEventListener('click', onDirInLegend);
    dirInBtn.addEventListener('pointerdown', onToolbarPointer);
    dirInBtn.addEventListener('pointerup', onToolbarPointer);
  }
  wrap.addEventListener('pointerdown', onPointerDown);
  wrap.addEventListener('pointermove', onPointerMove);
  wrap.addEventListener('pointerup', onPointerUp);
  wrap.addEventListener('pointercancel', onPointerUp);
  wrap.addEventListener('pointerleave', onPointerLeave);
  wrap.addEventListener('mouseleave', onPointerLeave);
  wrap.addEventListener('dragstart', onDragStart);
  wrap.addEventListener('wheel', onWheel, { passive: false });
  const ro = new ResizeObserver(resize);
  ro.observe(wrap);
  resize();
  updateSimButton();
  syncNetworkDirLegend();
  state.networkWake = wake;
  raf = requestAnimationFrame(tick);

  return () => {
    running = false;
    cancelAnimationFrame(raf);
    raf = 0;
    if (drawRaf) cancelAnimationFrame(drawRaf);
    drawRaf = 0;
    if (state.networkWake === wake) state.networkWake = null;
    hideTip();
    ro.disconnect();
    if (simBtn) {
      simBtn.removeEventListener('click', onSimToggle);
      simBtn.removeEventListener('pointerdown', onToolbarPointer);
      simBtn.removeEventListener('pointerup', onToolbarPointer);
    }
    if (dirOutBtn) {
      dirOutBtn.removeEventListener('click', onDirOutLegend);
      dirOutBtn.removeEventListener('pointerdown', onToolbarPointer);
      dirOutBtn.removeEventListener('pointerup', onToolbarPointer);
    }
    if (dirInBtn) {
      dirInBtn.removeEventListener('click', onDirInLegend);
      dirInBtn.removeEventListener('pointerdown', onToolbarPointer);
      dirInBtn.removeEventListener('pointerup', onToolbarPointer);
    }
    wrap.removeEventListener('pointerdown', onPointerDown);
    wrap.removeEventListener('pointermove', onPointerMove);
    wrap.removeEventListener('pointerup', onPointerUp);
    wrap.removeEventListener('pointercancel', onPointerUp);
    wrap.removeEventListener('pointerleave', onPointerLeave);
    wrap.removeEventListener('mouseleave', onPointerLeave);
    wrap.removeEventListener('dragstart', onDragStart);
    wrap.removeEventListener('wheel', onWheel);
  };
}

function sizedThumbUrl(f, width) {
  if (!f) return '';
  const thumb = f.thumb || '';
  if (thumb) {
    if (/[?&]w=\d+/.test(thumb)) return thumb.replace(/([?&]w=)\d+/, `$1${width}`);
    return `${thumb}${thumb.includes('?') ? '&' : '?'}w=${width}`;
  }
  return f.url || '';
}

function hiResThumbUrl(f) {
  return sizedThumbUrl(f, 1280);
}

function mediaCellHtml(f, i, tweetId, author, extraClass = '') {
  const tip = mediaHoverText(f, author);
  const cls = extraClass ? `media-cell ${extraClass}` : 'media-cell';
  const attrs = `class="${cls}" data-open="${esc(tweetId)}" data-idx="${i}" title="${esc(tip.replace(/\n/g, ' · '))}"`;
  const data = `data-name="${esc(f.name || '')}" data-size="${esc(f.size ?? '')}" data-kind="${esc(f.kind || '')}"`;
  let media = '';
  if (f.kind === 'video') {
    media = `<video src="${esc(f.url)}" muted playsinline preload="none" ${data}></video>`;
  } else {
    media = `<img src="${esc(hiResThumbUrl(f))}" alt="${esc(f.name || '')}" loading="lazy" decoding="async" ${data}>`;
  }
  return `<div ${attrs}>${media}<div class="media-tip" data-author="${esc(author || '')}">${esc(tip)}</div></div>`;
}

function mediaGrid(files, tweetId, author) {
  if (!files || !files.length) return '';
  if (files.length <= 4) {
    const cells = files.map((f, i) => mediaCellHtml(f, i, tweetId, author));
    return `<div class="media-grid n${files.length}">${cells.join('')}</div>`;
  }
  const slides = files.map((f, i) => mediaCellHtml(f, i, tweetId, author, 'media-slide'));
  return `<div class="media-carousel" data-carousel data-total="${files.length}">
    <div class="media-carousel-track">${slides.join('')}</div>
    <button type="button" class="media-carousel-nav prev" data-carousel-nav="-1" aria-label="前のメディア" hidden>‹</button>
    <button type="button" class="media-carousel-nav next" data-carousel-nav="1" aria-label="次のメディア">›</button>
    <div class="media-carousel-count" aria-live="polite">1 / ${files.length}</div>
  </div>`;
}

function syncCarousel(carousel) {
  if (!carousel) return;
  const track = carousel.querySelector('.media-carousel-track');
  if (!track) return;
  const slides = track.querySelectorAll('.media-slide');
  const total = slides.length || Number(carousel.getAttribute('data-total') || 0);
  if (!total) return;
  const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
  const left = track.scrollLeft;
  let current = 1;
  if (maxScroll > 0 && left >= maxScroll - 4) {
    current = total;
  } else {
    let bestDist = Infinity;
    for (let i = 0; i < slides.length; i++) {
      const dist = Math.abs(slides[i].offsetLeft - left);
      if (dist < bestDist) {
        bestDist = dist;
        current = i + 1;
      }
    }
  }
  const countEl = carousel.querySelector('.media-carousel-count');
  if (countEl) countEl.textContent = `${current} / ${total}`;
  const prevBtn = carousel.querySelector('.media-carousel-nav.prev');
  const nextBtn = carousel.querySelector('.media-carousel-nav.next');
  if (prevBtn) prevBtn.hidden = left <= 4;
  if (nextBtn) nextBtn.hidden = maxScroll <= 4 || left >= maxScroll - 4;
}

let carouselRaf = 0;
let pendingCarousel = null;

function scheduleSyncCarousel(carousel) {
  if (!carousel) return;
  pendingCarousel = carousel;
  if (carouselRaf) return;
  carouselRaf = requestAnimationFrame(() => {
    carouselRaf = 0;
    const current = pendingCarousel;
    pendingCarousel = null;
    syncCarousel(current);
  });
}

function stepCarousel(carousel, dir) {
  const track = carousel && carousel.querySelector('.media-carousel-track');
  if (!track) return;
  const firstSlide = track.querySelector('.media-slide');
  const step = firstSlide ? firstSlide.getBoundingClientRect().width + 4 : Math.max(200, track.clientWidth * 0.8);
  track.scrollBy({ left: dir * step, behavior: 'smooth' });
}

function isSafeImageUrl(url) {
  return /^https?:\/\/(pbs\.twimg\.com|abs\.twimg\.com)\//i.test(String(url || ''));
}

function sizedProfileImage(url, variant) {
  const src = String(url || '').trim();
  if (!isSafeImageUrl(src)) return '';
  if (variant === 'orig') {
    return src.replace(/_(normal|bigger|mini|reasonably_small|\d+x\d+)(\.[a-z0-9]+)$/i, '$2');
  }
  if (!variant) return src;
  return src.replace(/_(normal|bigger|mini|reasonably_small|\d+x\d+)(\.[a-z0-9]+)$/i, `_${variant}$2`);
}

function avatarHtml(name, username, imageUrl, { size = 'normal', className = 'avatar', openAuthor = true } = {}) {
  const initial = String(name || username || '?').slice(0, 1).toUpperCase();
  const src = sizedProfileImage(imageUrl, size);
  const img = src
    ? `<img src="${esc(src)}" alt="" draggable="false" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">`
    : '';
  const inner = `${img}<span class="avatar-fallback">${esc(initial)}</span>`;
  if (openAuthor && username) {
    return `<button type="button" class="${esc(className)}" data-open-author="${esc(
      username
    )}" aria-label="@${esc(username)}">${inner}</button>`;
  }
  return `<div class="${esc(className)}" aria-hidden="true">${inner}</div>`;
}

function fmtCount(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v < 0) return '';
  return v.toLocaleString();
}

function engagementMeta(t) {
  const parts = [];
  if (t.favorite_count != null) parts.push(`♥ ${fmtCount(t.favorite_count)}`);
  if (t.retweet_count != null) parts.push(`RT ${fmtCount(t.retweet_count)}`);
  if (t.reply_count != null) parts.push(`返信 ${fmtCount(t.reply_count)}`);
  if (t.view_count != null) parts.push(`表示 ${fmtCount(t.view_count)}`);
  if (!parts.length) return '';
  return `<span class="eng">${parts.map((p) => esc(p)).join(' · ')}</span>`;
}

function feedCardHtml(t) {
  const sel = t.tweet_id === state.selectedId ? ' is-selected' : '';
  const missing = !t.author_username && !t.text && !t.has_media;
  if (missing) {
    return `<article class="card card-missing${sel}" data-id="${esc(t.tweet_id)}">
        <div class="avatar" aria-hidden="true">?</div>
        <div class="card-main">
          <div class="card-head">
            <div class="who muted">取得できていません</div>
            <div class="meta">${statusBadge(t.status, t.error_type)}<span class="mono">${esc(t.tweet_id)}</span></div>
          </div>
        </div>
      </article>`;
  }
  const name = t.author_name || t.author_username || '不明';
  const user = t.author_username ? `@${t.author_username}` : '';
  const who = t.author_username
    ? `<button type="button" class="who-link" data-open-author="${esc(t.author_username)}"><span class="who-name">${esc(
        name
      )}</span><span>${esc(user)}</span></button>`
    : `<div class="who">${esc(name)}<span>${esc(user)}</span></div>`;
  const stats = engagementMeta(t);
  const dateKey = tweetDateKey(t.created_at);
  const dateLabel = fmtDate(t.created_at);
  const dateHtml = dateKey
    ? `<button type="button" class="date-link" data-open-date="${esc(dateKey)}" title="この日のツイートを見る">${esc(
        dateLabel
      )}</button>`
    : `<span>${esc(dateLabel)}</span>`;
  return `<article class="card${sel}" data-id="${esc(t.tweet_id)}">
        ${avatarHtml(t.author_name, t.author_username, t.profile_image_url)}
        <div class="card-main">
          <div class="card-head">
            ${who}
            <div class="meta">${followBadge(t.is_following)}${statusBadge(t.status, t.error_type)}${dateHtml}</div>
          </div>
          <div class="text">${esc(t.text || '')}</div>
          ${mediaGrid(t.files, t.tweet_id, t.author_username)}
          ${stats ? `<div class="card-eng">${stats}</div>` : ''}
        </div>
      </article>`;
}

function galleryItemHtml(m, i) {
  const f = m.file || (m.files && m.files[0]);
  const who = m.author_username ? m.author_username : '';
  const tip = mediaHoverText(f, who);
  let media = '<div class="vid-fallback">ファイルなし</div>';
  const data = f
    ? `data-name="${esc(f.name || '')}" data-size="${esc(f.size ?? '')}" data-kind="${esc(f.kind || '')}"`
    : '';
  if (f && f.kind === 'video') {
    media = `<video src="${esc(f.url)}" muted preload="none" ${data}></video>`;
  } else if (f) {
    const thumbWidth = (GALLERY_SIZES[state.gallerySize] || GALLERY_SIZES[2]).thumb;
    media = `<img src="${esc(sizedThumbUrl(f, thumbWidth))}" alt="${esc(f.name || '')}" loading="lazy" decoding="async" ${data}>`;
  }
  return `<button type="button" class="g-item" data-gidx="${i}" title="${esc(tip.replace(/\n/g, ' · '))}">
        ${media}
        <div class="g-cap" data-author="${esc(who)}">${esc(tip)}</div>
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

function authorCardHtml(a) {
  if (!a || !a.username) return '';
  const name = a.name || a.username;
  const count = Number(a.c);
  const withMedia = Number(a.with_media);
  return `<button type="button" class="author-card" data-open-author="${esc(a.username)}">
    ${avatarHtml(name, a.username, a.profile_image_url, { className: 'avatar', openAuthor: false })}
    <div class="author-card-body">
      <div class="who">${esc(name)} ${followBadge(a.is_following)}</div>
      <div class="handle">@${esc(a.username)}</div>
      <div class="n">${Number.isFinite(count) ? count.toLocaleString() : '0'} 件${
        Number.isFinite(withMedia) && withMedia
          ? ` · メディア ${withMedia.toLocaleString()}`
          : ''
      }</div>
    </div>
  </button>`;
}

function profileHtml(p) {
  if (!p) return '';
  const hero = (p.recent_media || [])
    .map((m) => {
      const f = m.file || (m.files && m.files[0]);
      if (!f) return '';
      if (f.kind === 'video') return `<video src="${esc(f.url)}" muted preload="none"></video>`;
      return `<img src="${esc(hiResThumbUrl(f))}" alt="" loading="lazy" decoding="async">`;
    })
    .join('');
  const types = (p.media_types || []).map((t) => `${t.media_type} ${t.c}`).join(' · ');
  const stats = p.profile && p.profile.statistics ? p.profile.statistics : null;
  return `<section class="profile">
    ${hero ? `<div class="profile-hero">${hero}</div>` : ''}
    <div class="profile-head">
      ${avatarHtml(p.name, p.username, p.profile_image_url || (p.profile && p.profile.profileImageUrl), {
        size: '400x400',
        className: 'profile-avatar',
        openAuthor: false,
      })}
      <div>
        <h1>${esc(p.name || p.username)} ${followBadge(p.is_following)}</h1>
        <div class="muted">@${esc(p.username)}${p.author_id ? ` · id ${esc(p.author_id)}` : ''}</div>
      </div>
    </div>
    ${p.bio ? `<p class="profile-bio">${esc(p.bio)}</p>` : ''}
    <div class="profile-meta">
      ${p.is_follower ? '<span class="badge following">フォロワー</span>' : ''}
      ${p.is_blocked ? '<span class="badge not-following">ブロック中</span>' : ''}
      ${p.is_muted ? '<span class="badge">ミュート</span>' : ''}
      ${p.profile && p.profile.verified ? '<span class="badge following">認証済み</span>' : ''}
      ${p.profile && p.profile.location ? `<span>${esc(p.profile.location)}</span>` : ''}
      ${p.profile && p.profile.url ? `<span><a href="${esc(p.profile.url)}" target="_blank" rel="noreferrer">${esc(p.profile.url)}</a></span>` : ''}
    </div>
    <div class="profile-stats">
      <div><b>${Number(p.tweets).toLocaleString()}</b><span>いいね済み</span></div>
      <div><b>${Number(p.with_media).toLocaleString()}</b><span>メディア付き</span></div>
      <div><b>${Number(p.media_items).toLocaleString()}</b><span>メディア</span></div>
      ${
        stats
          ? `<div><b>${Number(stats.followersCount || 0).toLocaleString()}</b><span>フォロワー</span></div>
             <div><b>${Number(stats.friendsCount || 0).toLocaleString()}</b><span>フォロー</span></div>
             <div><b>${Number(stats.statusesCount || 0).toLocaleString()}</b><span>投稿数</span></div>`
          : ''
      }
      <div><b>${Number(p.status.successful || 0).toLocaleString()}</b><span>成功</span></div>
      <div><b>${Number(p.status.failed || 0).toLocaleString()}</b><span>失敗</span></div>
    </div>
    <div class="profile-meta">
      ${p.oldest ? `<span>最古 ${esc(fmtDate(p.oldest.created_at))}</span>` : ''}
      ${p.newest ? `<span>最新 ${esc(fmtDate(p.newest.created_at))}</span>` : ''}
      ${types ? `<span>${esc(types)}</span>` : ''}
    </div>
    <div class="actions">
      <a class="text-btn" href="https://x.com/${encodeURIComponent(p.username)}" target="_blank" rel="noreferrer">X で開く</a>
      <button type="button" class="text-btn" data-author-feed="${esc(p.username)}">フィードで見る</button>
      <button type="button" class="text-btn" data-author-gallery="${esc(p.username)}">ギャラリーで見る</button>
    </div>
    <div class="profile-tabs">
      <button type="button" class="text-btn${state.authorTab === 'tweets' ? ' is-active' : ''}" data-author-tab="tweets">ツイート</button>
      <button type="button" class="text-btn${state.authorTab === 'media' ? ' is-active' : ''}" data-author-tab="media">メディア</button>
    </div>
  </section>`;
}

function setLoadMoreStatus(text) {
  const el = canvas.querySelector('#load-more');
  if (el) el.textContent = text || '';
}

function ensureListShell() {
  if (state.view === 'feed' && !canvas.querySelector('.feed')) {
    canvas.innerHTML = '<div class="feed"></div><div class="load-more" id="load-more"></div>';
  } else if (state.view === 'gallery' && !canvas.querySelector('.gallery')) {
    canvas.innerHTML = '<div class="gallery"></div><div class="load-more" id="load-more"></div>';
    applyGallerySize();
  } else if (state.view === 'authors' && !canvas.querySelector('.author-grid')) {
    canvas.innerHTML = '<div class="author-grid"></div><div class="load-more" id="load-more"></div>';
  } else if (state.view === 'author') {
    if (!canvas.querySelector('.profile')) {
      canvas.innerHTML = `${profileHtml(state.profile)}<div class="load-more" id="load-more"></div>`;
    }
    if (!canvas.querySelector('#load-more')) {
      canvas.insertAdjacentHTML('beforeend', '<div class="load-more" id="load-more"></div>');
    }
    const more = canvas.querySelector('#load-more');
    if (state.authorTab === 'media') {
      canvas.querySelector('.feed')?.remove();
      if (!canvas.querySelector('.gallery')) more.insertAdjacentHTML('beforebegin', '<div class="gallery"></div>');
      applyGallerySize();
    } else {
      canvas.querySelector('.gallery')?.remove();
      if (!canvas.querySelector('.feed')) more.insertAdjacentHTML('beforebegin', '<div class="feed"></div>');
    }
  } else if (state.view === 'errors' && !canvas.querySelector('table.data tbody')) {
    canvas.innerHTML = `<div class="table-wrap"><table class="data">
      <thead><tr><th>ID</th><th>種類</th><th>再試行</th><th>状態</th><th>投稿者</th><th>更新</th><th>詳細</th></tr></thead>
      <tbody></tbody></table></div><div class="load-more" id="load-more"></div>`;
  }
}

function appendNewItems() {
  if (!state.items.length) {
    if (state.view === 'author' && state.profile) {
      ensureListShell();
      setLoadMoreStatus('投稿がありません');
      return;
    }
    const empty =
      state.view === 'gallery'
        ? '該当するメディアがありません'
        : state.view === 'errors'
          ? 'エラーはありません'
          : state.view === 'authors'
            ? '投稿者がいません'
            : '該当するツイートがありません';
    canvas.innerHTML = `<div class="empty">${empty}</div>`;
    return;
  }
  ensureListShell();
  const slice = state.items.slice(state.rendered);
  let insertedContainer = null;
  if (state.view === 'feed' || (state.view === 'author' && state.authorTab !== 'media')) {
    insertedContainer = canvas.querySelector('.feed');
    insertedContainer.insertAdjacentHTML('beforeend', slice.map(feedCardHtml).join(''));
  } else if (state.view === 'gallery' || (state.view === 'author' && state.authorTab === 'media')) {
    const html = slice.map((m, i) => galleryItemHtml(m, state.rendered + i)).join('');
    insertedContainer = canvas.querySelector('.gallery');
    insertedContainer.insertAdjacentHTML('beforeend', html);
  } else if (state.view === 'authors') {
    canvas.querySelector('.author-grid').insertAdjacentHTML('beforeend', slice.map(authorCardHtml).join(''));
  } else if (state.view === 'errors') {
    canvas.querySelector('table.data tbody').insertAdjacentHTML('beforeend', slice.map(errorRowHtml).join(''));
  }
  state.rendered = state.items.length;
  if (insertedContainer) bindMediaMeta(newlyInserted(insertedContainer, slice.length, 'append'));
  bindLoadMoreObserver();
  maybePrefetchMore();
}

function restyleGallery() {
  applyGallerySize();
}

function feedDateSepHtml(date) {
  return `<div class="feed-date-sep" data-date="${esc(date)}">${esc(fmtShortDate(date))}</div>`;
}

function insertFeedItems(items, { position = 'append', date = null } = {}) {
  if (!items.length) return;
  ensureListShell();
  const feed = canvas.querySelector('.feed');
  if (!feed) return;
  const sep = date && state.dateFocus ? feedDateSepHtml(date) : '';
  const html = `${sep}${items.map(feedCardHtml).join('')}`;
  if (position === 'prepend') {
    const prevH = canvas.scrollHeight;
    feed.insertAdjacentHTML('afterbegin', html);
    state.items = items.concat(state.items);
    canvas.scrollTop += canvas.scrollHeight - prevH;
  } else {
    feed.insertAdjacentHTML('beforeend', html);
    state.items = state.items.concat(items);
    state.rendered = state.items.length;
  }
  bindMediaMeta(newlyInserted(feed, items.length + (sep ? 1 : 0), position));
  bindLoadMoreObserver();
}

async function loadDayTweets(date, { position = 'append', signal } = {}) {
  if (!date || state.dateLoaded.has(date)) return false;
  const data = await api(`/api/tweets?${queryString({ date, limit: 100, offset: 0 })}`, { signal });
  const batch = data.items || [];
  state.dateLoaded.add(date);
  if (!batch.length) return false;
  insertFeedItems(batch, { position, date });
  return true;
}

async function loadAdjacentDate(dir) {
  if (state.loading) return;
  const edgeDate = dir === 'newer' ? state.dateNewest : state.dateOldest;
  const doneKey = dir === 'newer' ? 'newer' : 'older';
  if (!edgeDate || state.dateEdgeDone[doneKey]) return;
  if (dir === 'newer' && canvas.querySelector('.date-load-pending')) return;

  state.loading = true;
  const controller = beginAbort(state.listAbort);
  state.listAbort = controller;
  const signal = signalOf(controller);
  if (dir === 'newer') showDateLoadPending();
  try {
    const adj = await api(
      `/api/tweets/dates/adjacent?${queryString({
        date: edgeDate,
        dir: dir === 'newer' ? 'next' : 'prev',
      })}`,
      { signal }
    );
    if (!adj.date) {
      state.dateEdgeDone[doneKey] = true;
      if (dir === 'newer') setLoadMoreStatus('これより新しい日はありません');
      return;
    }
    const loaded = await loadDayTweets(adj.date, { position: dir === 'newer' ? 'prepend' : 'append', signal });
    if (!loaded) {
      if (dir === 'newer') state.dateNewest = adj.date;
      else state.dateOldest = adj.date;
      return loadAdjacentDate(dir);
    }
    if (dir === 'newer') state.dateNewest = adj.date;
    else state.dateOldest = adj.date;
    updateDateBrowseStatus();
    setLoadMoreStatus('上にスクロールで新しい日 · 下にスクロールで古い日');
  } catch {
    /* ignore AbortError and other date-browse failures */
  } finally {
    if (state.listAbort === controller) {
      state.listAbort = null;
      state.loading = false;
    }
    hideDateLoadPending();
  }
}

function onDateBrowseScroll() {
  if (!state.dateFocus || state.loading) return;
  const nearTop = canvas.scrollTop <= 8;
  const nearBottom = canvas.scrollTop + canvas.clientHeight >= canvas.scrollHeight - 96;
  if (nearTop && !state.dateEdgeDone.newer && !canvas.querySelector('.date-load-pending')) {
    loadAdjacentDate('newer');
  } else if (nearBottom) {
    loadAdjacentDate('older');
  }
}

function onDateBrowseWheel(e) {
  if (!state.dateFocus || state.loading || state.dateEdgeDone.newer) return;
  if (canvas.scrollTop > 12) return;
  if (e.deltaY >= -2) return;
  e.preventDefault();
  if (!canvas.querySelector('.date-load-pending')) loadAdjacentDate('newer');
}

async function openDateBrowse(date) {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
  if (state.view !== 'feed' && !(state.view === 'author' && state.authorTab !== 'media')) {
    state.view = 'feed';
    updateNav();
    updateFilterVisibility();
  }
  if (state.dateFocus !== date) clearDateBrowse();
  state.dateFocus = date;
  state.dateLoaded = new Set([date]);
  state.dateNewest = date;
  state.dateOldest = date;
  state.dateEdgeDone = { newer: false, older: false };
  syncDateWheelListener();
  const keepProfile = state.view === 'author' && state.authorTab !== 'media' && !!state.profile;
  resetList({ keepProfile });
  const token = state.loadToken;
  const controller = beginAbort(state.listAbort);
  state.listAbort = controller;
  showListLoading({ keepProfile });
  state.loading = true;
  try {
    const data = await api(`/api/tweets?${queryString({ date, limit: 100, offset: 0 })}`, { signal: signalOf(controller) });
    if (token !== state.loadToken) return;
    const batch = data.items || [];
    canvas.querySelector('.list-loading')?.remove();
    if (!batch.length) {
      if (keepProfile) {
        canvas.querySelector('.feed')?.remove();
        canvas.querySelector('.empty')?.remove();
        const more = canvas.querySelector('#load-more');
        if (more) {
          more.insertAdjacentHTML(
            'beforebegin',
            `<div class="empty">${esc(fmtShortDate(date))} のツイートはありません</div>`
          );
        }
      } else {
        canvas.innerHTML = `<div class="empty">${esc(fmtShortDate(date))} のツイートはありません</div>`;
      }
      setAppStatus(`${fmtShortDate(date)} · 0 件`);
      syncDateFilterInput();
      return;
    }
    state.items = batch;
    state.rendered = batch.length;
    state.total = data.total;
    state.done = true;
    if (keepProfile) {
      ensureListShell();
    } else {
      canvas.innerHTML = '';
      ensureListShell();
    }
    const feed = canvas.querySelector('.feed');
    feed.innerHTML = feedDateSepHtml(date) + batch.map(feedCardHtml).join('');
    bindMediaMeta(newlyInserted(feed, batch.length + 1, 'append'));
    updateDateBrowseStatus();
    syncDateFilterInput();
    setLoadMoreStatus('上にスクロールで新しい日 · 下にスクロールで古い日');
    canvas.scrollTop = 0;
  } catch (err) {
    if (isAbortError(err) || token !== state.loadToken) return;
    if (keepProfile) {
      canvas.querySelector('.list-loading')?.remove();
      const feed = canvas.querySelector('.feed');
      if (feed) feed.innerHTML = `<div class="error-banner">${esc(err.message)}</div>`;
      else canvas.insertAdjacentHTML('beforeend', `<div class="error-banner">${esc(err.message)}</div>`);
    } else {
      canvas.innerHTML = `<div class="error-banner">${esc(err.message)}</div>`;
    }
    setAppStatus('読み込みに失敗しました');
  } finally {
    if (state.listAbort === controller) state.listAbort = null;
    if (token === state.loadToken) state.loading = false;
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

function applyImageFit() {
  document.body.dataset.imageFit = state.imageFit === 'contain' ? 'contain' : 'cover';
  const sel = $('image-fit');
  if (sel && sel.value !== state.imageFit) sel.value = state.imageFit;
}

function applyTheme() {
  const resolved = resolveTheme(state.theme);
  document.documentElement.dataset.theme = resolved;
  document.body.dataset.theme = resolved;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = resolved === 'dark' ? '#000000' : '#1DA1F2';
  const sel = $('theme');
  if (sel && sel.value !== state.theme) sel.value = state.theme;
  // Refresh cached canvas edge colours (wake() re-reads CSS vars off-frame).
  if (typeof state.networkWake === 'function') state.networkWake();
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

function updateNav() {
  const navView = state.view === 'author' ? 'authors' : state.view;
  for (const btn of document.querySelectorAll('.nav-btn, .tab-btn')) {
    btn.classList.toggle('is-active', btn.dataset.view === navView);
  }
}

function isNarrow() {
  return typeof matchMedia === 'function' && matchMedia('(max-width: 980px)').matches;
}

function setRailOpen(open) {
  document.body.classList.toggle('is-rail-open', open);
  const scrim = $('rail-scrim');
  if (scrim) scrim.hidden = !open;
  const toggle = $('menu-toggle');
  if (toggle) toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function setFiltersOpen(open) {
  document.body.classList.toggle('is-filters-open', open);
  const toggle = $('filters-toggle');
  if (toggle) toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function setInspectorOpen(open) {
  inspector.hidden = !open;
  const showSheet = open && isNarrow();
  document.body.classList.toggle('is-inspector-open', showSheet);
  const scrim = $('inspector-scrim');
  if (scrim) scrim.hidden = !showSheet;
  if (!open) {
    state.selectedId = null;
    highlightSelected();
  }
}

function updateFilterVisibility() {
  const isFeedish = state.view === 'feed' || state.view === 'gallery' || state.view === 'author';
  const isAuthors = state.view === 'authors';
  const isNetwork = state.view === 'network';
  const isDashboard = state.view === 'dashboard';
  $('filters-feed').classList.toggle('is-hidden', !(isFeedish || isAuthors) || isDashboard);
  $('filters-feed').classList.toggle('is-authors-mode', isAuthors);
  $('filters-errors').classList.toggle('is-hidden', state.view !== 'errors');
  $('filters-network').classList.toggle('is-hidden', !isNetwork);
  $('toolbar-filters').classList.toggle('is-hidden', isDashboard);
  $('gallery-size-wrap').classList.toggle(
    'is-hidden',
    state.view !== 'gallery' && !(state.view === 'author' && state.authorTab === 'media')
  );
  const q = $('q');
  if (q) q.placeholder = isNetwork ? 'アカウントを検索' : 'いいねを検索';
}

function setView(view, { keepAuthor = false } = {}) {
  if (view !== 'author') {
    state.profileUsername = '';
    state.profile = null;
  }
  if (!keepAuthor && view !== 'author') state.author = '';
  state.view = view;
  updateNav();
  updateFilterVisibility();
  renderAuthors();
  setRailOpen(false);
  setFiltersOpen(false);
  if (isNarrow()) setInspectorOpen(false);
  if (view === 'gallery' || (view === 'author' && state.authorTab === 'media')) applyGallerySize();
  resetList();
  if (view === 'authors') {
    if (location.hash !== '#authors') history.pushState({ view: 'authors' }, '', '#authors');
  } else if (view === 'network') {
    if (location.hash !== '#network') history.pushState({ view: 'network' }, '', '#network');
  } else if (view === 'dashboard') {
    if (location.hash !== '#dashboard') history.pushState({ view: 'dashboard' }, '', '#dashboard');
  } else if (view !== 'author' && location.hash) {
    history.pushState({ view }, '', location.pathname + location.search);
  }
  if (view === 'db') {
    setAppStatus('読み込み中…', { busy: true });
    canvas.innerHTML = '<div class="empty is-loading">読み込み中…</div>';
    loadDb();
  } else if (view === 'network') {
    showListLoading();
    loadNetwork();
  } else if (view === 'dashboard') {
    loadDashboard();
  } else {
    showListLoading();
    if (
      state.dateFocus &&
      (view === 'feed' || (view === 'author' && state.authorTab !== 'media'))
    ) {
      openDateBrowse(state.dateFocus);
    } else {
      loadMore();
    }
  }
}

async function openAuthor(username, { pushHash = true } = {}) {
  const uname = String(username || '')
    .replace(/^@/, '')
    .trim();
  if (!uname) return;
  state.view = 'author';
  state.profileUsername = uname;
  state.author = uname;
  state.authorTab = 'tweets';
  updateNav();
  updateFilterVisibility();
  renderAuthors();
  setRailOpen(false);
  setFiltersOpen(false);
  resetList();
  const controller = beginAbort(state.authorAbort);
  state.authorAbort = controller;
  showListLoading();
  try {
    state.profile = await api(`/api/authors/${encodeURIComponent(uname)}`, { signal: signalOf(controller) });
    if (state.authorAbort !== controller) return;
    canvas.innerHTML = `${profileHtml(state.profile)}<div class="feed"></div><div class="load-more" id="load-more"></div>`;
    setAppStatus('読み込み中…', { busy: true });
    if (pushHash) {
      const next = `#author/${encodeURIComponent(uname)}`;
      if (location.hash !== next) history.pushState({ view: 'author', username: uname }, '', next);
    }
    if (state.dateFocus) openDateBrowse(state.dateFocus);
    else loadMore();
  } catch (err) {
    if (isAbortError(err)) return;
    canvas.innerHTML = `<div class="error-banner">${esc(err.message)}</div>`;
    setAppStatus('読み込みに失敗しました');
  } finally {
    if (state.authorAbort === controller) state.authorAbort = null;
  }
}

function setAuthorTab(tab) {
  if (state.view !== 'author' || state.authorTab === tab) return;
  state.authorTab = tab;
  for (const b of canvas.querySelectorAll('[data-author-tab]')) {
    b.classList.toggle('is-active', b.getAttribute('data-author-tab') === tab);
  }
  updateFilterVisibility();
  resetList({ keepProfile: true });
  showListLoading({ keepProfile: true });
  if (state.dateFocus && tab !== 'media') openDateBrowse(state.dateFocus);
  else loadMore();
}

function newlyInserted(container, count, position = 'append') {
  if (!container || !count) return [];
  const kids = Array.from(container.children || []);
  return position === 'prepend' ? kids.slice(0, count) : kids.slice(-count);
}

function bindMediaMeta(root) {
  if (!root) return;
  const roots = Array.isArray(root) || root instanceof NodeList ? Array.from(root) : [root];
  const videos = [];
  for (const r of roots) {
    if (!r) continue;
    if (r.tagName === 'VIDEO') videos.push(r);
    else if (typeof r.querySelectorAll === 'function') videos.push(...r.querySelectorAll('video'));
  }
  for (const v of videos) {
    if (v.dataset.metaBound === '1') continue;
    v.dataset.metaBound = '1';
    const apply = () => {
      if (!v.videoWidth) return;
      const f = {
        name: v.dataset.name,
        kind: 'video',
        size: Number(v.dataset.size),
        width: v.videoWidth,
        height: v.videoHeight,
        duration: v.duration,
      };
      const cap = v.parentElement && v.parentElement.querySelector('.g-cap, .media-tip');
      const author = (cap && cap.dataset.author) || '';
      const text = mediaHoverText(f, author);
      if (cap) cap.textContent = text;
      const host = v.closest('[title]');
      if (host) host.title = text.replace(/\n/g, ' · ');
      const key = v.dataset.name || '';
      if (key && typeof CSS !== 'undefined' && CSS.escape) {
        const sel = CSS.escape(key);
        const scope = v.closest('.media-detail') || roots.find((r) => r && typeof r.contains === 'function' && r.contains(v)) || document;
        const dimEl = scope.querySelector(`[data-media-dim="${sel}"]`);
        const durEl = scope.querySelector(`[data-media-dur="${sel}"]`);
        if (dimEl) dimEl.textContent = fmtDims(f) || '—';
        if (durEl) durEl.textContent = fmtDuration(v.duration) || '—';
      }
    };
    v.addEventListener('loadedmetadata', apply);
    if (v.readyState >= 1) apply();
  }
}

function matchMediaItem(tweet, file) {
  const items = (tweet && tweet.media_items) || [];
  const name = file && file.name;
  if (!name) return null;
  return (
    items.find((m) => {
      const g = m.guessed_filename || m.local_filename || '';
      return g === name || String(g).replace(/:orig$/, '') === name;
    }) || null
  );
}

function inspectorMediaHtml(tweet) {
  const files = tweet.files || [];
  const items = tweet.media_items || [];
  if (!files.length && !items.length) return '';
  const cards = files
    .map((f, i) => {
      const db = matchMediaItem(tweet, f);
      const preview =
        f.kind === 'video'
          ? `<video src="${esc(f.url)}" muted playsinline preload="metadata" data-name="${esc(f.name || '')}" data-size="${esc(
              f.size ?? ''
            )}"></video>`
          : `<img src="${esc(f.url)}" alt="" decoding="async">`;
      const tip = mediaHoverText(f, tweet.author_username);
      return `<div class="media-detail">
        <div class="media-cell" data-open="${esc(tweet.tweet_id)}" data-idx="${i}" title="${esc(tip.replace(/\n/g, ' · '))}">
          ${preview}
          <div class="media-tip" data-author="${esc(tweet.author_username || '')}">${esc(tip)}</div>
        </div>
        <dl class="kv">
          <dt>ファイル</dt><dd class="mono">${esc(f.name || '—')}</dd>
          <dt>種類</dt><dd>${esc(mediaKindLabel(f) || '—')}</dd>
          <dt>解像度</dt><dd data-media-dim="${esc(f.name || '')}">${esc(fmtDims(f) || '—')}</dd>
          <dt>長さ</dt><dd data-media-dur="${esc(f.name || '')}">${esc(
            f.kind === 'video' ? fmtDuration(f.duration) || '…' : '—'
          )}</dd>
          <dt>容量</dt><dd>${esc(fmtBytes(f.size) || '—')}</dd>
          <dt>形式</dt><dd>${esc(f.format || f.mime || '—')}</dd>
          <dt>更新</dt><dd>${esc(fmtDate(f.mtime) || '—')}</dd>
          <dt>DB</dt><dd>${esc(db ? `${db.media_type || ''} ${db.download_status || ''}`.trim() : '—')}</dd>
          <dt>URL</dt><dd class="mono">${
            db && db.remote_url
              ? `<a href="${esc(db.remote_url)}" target="_blank" rel="noreferrer">${esc(db.remote_url)}</a>`
              : '—'
          }</dd>
        </dl>
        <div class="actions">
          <a class="text-btn" href="${esc(f.url)}" target="_blank" rel="noreferrer">開く</a>
          <a class="text-btn" href="${esc(f.url)}?download=1">保存</a>
        </div>
      </div>`;
    })
    .join('');
  const missing = items.filter((m) => {
    const g = m.guessed_filename || m.local_filename;
    if (!g) return true;
    return !files.some((f) => f.name === g || f.name === String(g).replace(/:orig$/, ''));
  });
  const missingHtml = missing.length
    ? `<div class="rail-label">未取得 / DB のみ</div>${missing
        .map(
          (m) => `<dl class="kv">
            <dt>種別</dt><dd>${esc(m.media_type || '—')}</dd>
            <dt>状態</dt><dd>${esc(m.download_status || '—')}</dd>
            <dt>ファイル</dt><dd class="mono">${esc(m.guessed_filename || m.local_filename || '—')}</dd>
            <dt>URL</dt><dd class="mono">${
              m.remote_url
                ? `<a href="${esc(m.remote_url)}" target="_blank" rel="noreferrer">${esc(m.remote_url)}</a>`
                : '—'
            }</dd>
          </dl>`
        )
        .join('')}`
    : '';
  return `<div class="rail-label">メディア詳細</div>${cards}${missingHtml}`;
}

async function loadDb() {
  setAppStatus('読み込み中…', { busy: true });
  try {
    const data = await api('/api/tables');
    state.tables = data.items || [];
    if (!state.tableName && state.tables[0]) state.tableName = state.tables[0].name;
    if (state.tableName) {
      state.tablePage = await api(`/api/tables/${encodeURIComponent(state.tableName)}?${queryString({ limit: 80, offset: 0, q: state.q })}`);
      setAppStatus(`${state.tablePage.total.toLocaleString()} 行`);
    } else {
      setAppStatus('');
    }
    renderDb();
  } catch (err) {
    canvas.innerHTML = `<div class="error-banner">${esc(err.message)}</div>`;
    setAppStatus('読み込みに失敗しました');
  }
}

async function selectTweet(id) {
  const controller = beginAbort(state.tweetAbort);
  state.tweetAbort = controller;
  state.selectedId = id;
  setInspectorOpen(true);
  $('ins-title').textContent = id;
  $('ins-body').innerHTML = '<div class="muted">読み込み中…</div>';
  highlightSelected();
  try {
    const tweet = await api(`/api/tweets/${encodeURIComponent(id)}`, { signal: signalOf(controller) });
    if (state.tweetAbort !== controller) return;
    state.tweet = tweet;
    const xUrl = `https://x.com/i/web/status/${encodeURIComponent(id)}`;
    const author = tweet.author || (tweet.record && tweet.record.author) || null;
    const aStats = author && author.statistics ? author.statistics : null;
    $('ins-body').innerHTML = `
      <dl class="kv">
        <dt>投稿者</dt><dd class="ins-author">${avatarHtml(
          tweet.author_name,
          tweet.author_username,
          tweet.profile_image_url || (author && (author.profileImageUrl || author.profile_image_url)),
          { className: 'avatar avatar-sm' }
        )}${
          tweet.author_username
            ? `<button type="button" class="who-link" data-open-author="${esc(tweet.author_username)}">${
                tweet.author_name ? esc(tweet.author_name) + ' ' : ''
              }<span class="muted">@${esc(tweet.author_username)}</span></button>`
            : tweet.author_name
              ? esc(tweet.author_name)
              : '—'
        }</dd>
        <dt>関係</dt><dd>${followBadge(tweet.is_following) || '—'}${
          tweet.is_follower ? ' <span class="badge following">フォロワー</span>' : ''
        }${tweet.is_blocked ? ' <span class="badge not-following">ブロック</span>' : ''}${
          tweet.is_muted ? ' <span class="badge">ミュート</span>' : ''
        }</dd>
        <dt>account id</dt><dd class="mono">${esc(tweet.author_id || '—')}</dd>
        <dt>bio</dt><dd>${esc((author && author.bio) || '—')}</dd>
        <dt>所在地</dt><dd>${esc((author && author.location) || '—')}</dd>
        <dt>投稿者統計</dt><dd>${
          aStats
            ? `フォロワー ${Number(aStats.followersCount || 0).toLocaleString()} · フォロー ${Number(
                aStats.friendsCount || 0
              ).toLocaleString()} · 投稿 ${Number(aStats.statusesCount || 0).toLocaleString()}`
            : '—'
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
        <button type="button" class="text-btn" data-copy="${esc(xUrl)}">URL をコピー</button>
        <button type="button" class="text-btn" data-copy="${esc(id)}">ID をコピー</button>
      </div>
      ${inspectorMediaHtml(tweet)}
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
    const insBody = $('ins-body');
    bindMediaMeta(newlyInserted(insBody, insBody.children.length, 'append'));
  } catch (err) {
    if (isAbortError(err)) return;
    $('ins-body').innerHTML = `<div class="error-banner">${esc(err.message)}</div>`;
  } finally {
    if (state.tweetAbort === controller) state.tweetAbort = null;
  }
}

function collectLightboxItems(files, tweet) {
  return (files || []).map((f) => ({
    ...f,
    author: tweet.author_username || '',
    tweet_id: tweet.tweet_id,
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
  const setCap = (f = item) => {
    const cap =
      [f.author ? `@${f.author}` : '', f.tweet_id, ...mediaDetailParts(f)].filter(Boolean).join(' · ') ||
      f.name ||
      '';
    $('lb-cap').textContent = `${cap}  (${index + 1}/${items.length})`;
  };
  setCap();
  const video = media.querySelector('video');
  if (video) {
    video.addEventListener('loadedmetadata', () => {
      setCap({
        ...item,
        width: video.videoWidth,
        height: video.videoHeight,
        duration: video.duration,
      });
    });
  }
  $('lb-open').onclick = () => window.open(item.url + '?download=1', '_blank');
}

function lightboxStep(dir) {
  const n = state.lightbox.items.length;
  if (!n) return;
  state.lightbox.index = (state.lightbox.index + dir + n) % n;
  renderLightbox();
}

async function onCanvasClick(e) {
  const openAuthorBtn = e.target.closest('[data-open-author]');
  if (openAuthorBtn) {
    e.preventDefault();
    e.stopPropagation();
    openAuthor(openAuthorBtn.getAttribute('data-open-author'));
    return;
  }
  const tabBtn = e.target.closest('[data-author-tab]');
  if (tabBtn) {
    e.preventDefault();
    setAuthorTab(tabBtn.getAttribute('data-author-tab'));
    return;
  }
  const feedBtn = e.target.closest('[data-author-feed]');
  if (feedBtn) {
    e.preventDefault();
    state.author = feedBtn.getAttribute('data-author-feed');
    setView('feed', { keepAuthor: true });
    return;
  }
  const galBtn = e.target.closest('[data-author-gallery]');
  if (galBtn) {
    e.preventDefault();
    state.author = galBtn.getAttribute('data-author-gallery');
    setView('gallery', { keepAuthor: true });
    return;
  }
  const dateBtn = e.target.closest('[data-open-date]');
  if (dateBtn) {
    e.preventDefault();
    e.stopPropagation();
    openDateBrowse(dateBtn.getAttribute('data-open-date'));
    return;
  }
  const carouselNav = e.target.closest('[data-carousel-nav]');
  if (carouselNav) {
    e.preventDefault();
    e.stopPropagation();
    const dir = Number(carouselNav.getAttribute('data-carousel-nav') || 0);
    stepCarousel(carouselNav.closest('[data-carousel]'), dir);
    return;
  }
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
          ? { ...f, author: m.author_username || '', tweet_id: m.tweet_id }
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
  for (const btn of document.querySelectorAll('.nav-btn, .tab-btn')) {
    btn.addEventListener('click', () => setView(btn.dataset.view));
  }
  const menuToggle = $('menu-toggle');
  if (menuToggle) {
    menuToggle.addEventListener('click', () => {
      const open = !document.body.classList.contains('is-rail-open');
      if (open) setFiltersOpen(false);
      setRailOpen(open);
    });
  }
  const railClose = $('rail-close');
  if (railClose) railClose.addEventListener('click', () => setRailOpen(false));
  const railScrim = $('rail-scrim');
  if (railScrim) railScrim.addEventListener('click', () => setRailOpen(false));
  const filtersToggle = $('filters-toggle');
  if (filtersToggle) {
    filtersToggle.addEventListener('click', () => {
      const open = !document.body.classList.contains('is-filters-open');
      if (open) setRailOpen(false);
      setFiltersOpen(open);
    });
  }
  const inspectorScrim = $('inspector-scrim');
  if (inspectorScrim) inspectorScrim.addEventListener('click', () => setInspectorOpen(false));

  function reloadNow() {
    if (state.view === 'db') loadDb();
    else if (state.view === 'network') {
      resetList();
      showListLoading();
      loadNetwork();
    } else if (state.view === 'dashboard') loadDashboard();
    else if (state.dateFocus) {
      openDateBrowse(state.dateFocus);
    } else if (state.view === 'author') {
      resetList({ keepProfile: true });
      showListLoading({ keepProfile: true });
      loadMore();
    } else {
      resetList();
      showListLoading();
      loadMore();
    }
  }
  const reload = debounce(reloadNow, 220);
  $('q').addEventListener('input', (e) => {
    state.q = e.target.value;
    reload();
  });
  const feedDate = $('feed-date');
  if (feedDate) {
    feedDate.addEventListener('change', (e) => {
      const v = e.target.value;
      if (!v) {
        if (state.dateFocus) syncDateFilterInput();
        return;
      }
      openDateBrowse(v);
    });
  }
  $('media-type').addEventListener('change', (e) => {
    state.mediaType = e.target.value;
    reload();
  });
  $('has-media').addEventListener('change', (e) => {
    state.hasMedia = e.target.value;
    reload();
  });
  $('following').addEventListener('change', (e) => {
    state.following = e.target.value;
    reload();
    api(`/api/authors?${queryString({ limit: 80, offset: 0 })}`)
      .then((data) => {
        state.authors = data.items || [];
        renderAuthors();
      })
      .catch(() => {});
  });
  $('sort').addEventListener('change', (e) => {
    state.sort = e.target.value;
    reload();
  });
  $('gallery-size').value = String(state.gallerySize);
  applyGallerySize();
  applyImageFit();
  applyTheme();
  syncNetworkControls();
  $('gallery-size').addEventListener('input', (e) => {
    state.gallerySize = Number(e.target.value);
    localStorage.setItem('viewer.gallerySize', String(state.gallerySize));
    if (state.view === 'gallery' || (state.view === 'author' && state.authorTab === 'media')) restyleGallery();
    else applyGallerySize();
  });
  $('image-fit').addEventListener('change', (e) => {
    state.imageFit = e.target.value === 'contain' ? 'contain' : 'cover';
    localStorage.setItem('viewer.imageFit', state.imageFit);
    applyImageFit();
  });
  $('theme').value = state.theme;
  $('theme').addEventListener('change', (e) => {
    state.theme = readThemePreset(e.target.value);
    localStorage.setItem('viewer.theme', state.theme);
    applyTheme();
  });
  if (typeof matchMedia === 'function') {
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (state.theme === 'system') applyTheme();
    });
  }
  $('error-type').addEventListener('change', (e) => {
    state.errorType = e.target.value;
    reload();
  });
  $('network-mode').addEventListener('change', (e) => {
    state.networkMode = e.target.value === 'directed' ? 'directed' : 'mutual';
    persistNetworkSettings();
    syncNetworkControls();
    if (state.view === 'network') reload();
  });
  const reloadNetworkData = debounce(() => {
    persistNetworkSettings();
    if (state.view === 'network') reloadNow();
  }, 250);
  function setNetworkLimit(raw) {
    state.networkLimit = clampNum(raw, 10, 800, 180);
    const range = $('network-limit');
    const num = $('network-limit-num');
    if (range) range.value = String(state.networkLimit);
    if (num) num.value = String(state.networkLimit);
    reloadNetworkData();
  }
  $('network-limit').addEventListener('input', (e) => setNetworkLimit(e.target.value));
  $('network-limit-num').addEventListener('change', (e) => setNetworkLimit(e.target.value));
  $('network-min-degree').addEventListener('input', (e) => {
    state.networkMinDegree = clampNum(e.target.value, 1, 15, 1);
    const label = $('network-min-degree-label');
    if (label) label.textContent = String(state.networkMinDegree);
    reloadNetworkData();
  });
  function bindLayoutSlider(id, key) {
    $(id).addEventListener('input', (e) => {
      state[key] = clampNum(e.target.value, 0, 100, 50);
      kickNetworkLayout();
    });
  }
  bindLayoutSlider('network-spread', 'networkSpread');
  bindLayoutSlider('network-link-dist', 'networkLinkDist');
  bindLayoutSlider('network-link-pull', 'networkLinkPull');
  bindLayoutSlider('network-node-size', 'networkNodeSize');
  $('network-labels').addEventListener('change', (e) => {
    const v = e.target.value;
    state.networkLabels = v === 'auto' || v === 'more' || v === 'all' ? v : 'off';
    persistNetworkSettings();
    if (typeof state.networkWake === 'function') state.networkWake();
  });
  $('network-include-directed').addEventListener('change', (e) => {
    state.networkIncludeDirected = !!e.target.checked;
    persistNetworkSettings();
    if (state.view === 'network' && state.networkMode !== 'directed') reload();
  });
  $('network-dir-out').addEventListener('change', (e) => setNetworkDir('out', e.target.checked));
  $('network-dir-in').addEventListener('change', (e) => setNetworkDir('in', e.target.checked));
  $('network-tip-toggle').addEventListener('change', (e) => {
    state.networkTip = !!e.target.checked;
    persistNetworkSettings();
    if (!state.networkTip) {
      const tip = $('network-tip');
      if (tip) tip.hidden = true;
    }
  });
  $('network-reset').addEventListener('click', () => applyNetworkLayoutDefaults());
  $('author-q').addEventListener(
    'input',
    debounce(async (e) => {
      const qs = new URLSearchParams({
        q: e.target.value,
        limit: '80',
      });
      if (state.following) qs.set('following', state.following);
      const data = await api(`/api/authors?${qs}`);
      state.authors = data.items || [];
      renderAuthors();
    }, 220)
  );
  $('author-list').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-author]');
    if (!btn) return;
    openAuthor(btn.getAttribute('data-author'));
  });
  canvas.addEventListener('click', onCanvasClick);
  canvas.addEventListener(
    'scroll',
    (e) => {
      const track = e.target && e.target.classList && e.target.classList.contains('media-carousel-track') ? e.target : null;
      if (track) scheduleSyncCarousel(track.closest('[data-carousel]'));
    },
    true
  );
  $('ins-close').addEventListener('click', () => setInspectorOpen(false));
  $('ins-body').addEventListener('click', onCanvasClick);
  $('lb-close').addEventListener('click', () => lightbox.close());
  $('lb-prev').addEventListener('click', () => lightboxStep(-1));
  $('lb-next').addEventListener('click', () => lightboxStep(1));
  lightbox.addEventListener('click', (e) => {
    if (e.target.closest('.lightbox-nav, .lightbox-bar, .lightbox-media img, .lightbox-media video')) return;
    lightbox.close();
  });
  bindLightboxSwipe();

  canvas.addEventListener('scroll', () => {
    if (state.dateFocus) {
      onDateBrowseScroll();
      return;
    }
    if (canvas.scrollTop + canvas.clientHeight >= canvas.scrollHeight - 80) requestLoadMore();
  }, { passive: true });
  syncDateWheelListener();

  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
      e.preventDefault();
      $('q').focus();
      if (isNarrow()) setFiltersOpen(true);
    }
    if (e.key === 'Escape') {
      if (lightbox.open) lightbox.close();
      else if (state.dateFocus) exitDateBrowse(); else if (document.body.classList.contains('is-rail-open')) setRailOpen(false);
      else if (document.body.classList.contains('is-filters-open')) setFiltersOpen(false);
      else if (!inspector.hidden) setInspectorOpen(false);
    }
    if (lightbox.open && (e.key === 'ArrowLeft' || e.key === 'j')) lightboxStep(-1);
    if (lightbox.open && (e.key === 'ArrowRight' || e.key === 'k' || e.key === ' ')) {
      if (e.key === ' ') e.preventDefault();
      lightboxStep(1);
    }
    if (!lightbox.open && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
      if (e.key === 'g') setView('gallery');
      if (e.key === 'f') setView('feed');
      if (e.key === 'h') setView('dashboard');
      if (e.key === 'p') setView('authors');
      if (e.key === 'n') setView('network');
      if (e.key === 'e') setView('errors');
      if (e.key === 'd') setView('db');
    }
  });
  window.addEventListener('popstate', () => {
    if (!applyLocation()) setView('feed');
  });
  const redrawDashboardOnResize = debounce(() => {
    if (state.view === 'dashboard' && state.dashboard) bindDashboardCharts();
  }, 150);
  window.addEventListener('resize', () => {
    redrawDashboardOnResize();
    if (!isNarrow()) {
      setRailOpen(false);
      setFiltersOpen(false);
      document.body.classList.remove('is-inspector-open');
      const scrim = $('inspector-scrim');
      if (scrim) scrim.hidden = true;
    } else if (!inspector.hidden) {
      document.body.classList.add('is-inspector-open');
      const scrim = $('inspector-scrim');
      if (scrim) scrim.hidden = false;
    }
  });
}

function bindLightboxSwipe() {
  let startX = 0;
  let startY = 0;
  let tracking = false;
  const stage = lightbox.querySelector('.lightbox-stage');
  if (!stage) return;
  stage.addEventListener(
    'touchstart',
    (e) => {
      if (!e.touches[0]) return;
      tracking = true;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
    },
    { passive: true }
  );
  stage.addEventListener(
    'touchend',
    (e) => {
      if (!tracking || !e.changedTouches[0]) return;
      tracking = false;
      const dx = e.changedTouches[0].clientX - startX;
      const dy = e.changedTouches[0].clientY - startY;
      if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      if (dx < 0) lightboxStep(1);
      else lightboxStep(-1);
    },
    { passive: true }
  );
}

function applyLocation() {
  const h = decodeURIComponent((location.hash || '').replace(/^#/, ''));
  const m = h.match(/^author\/(.+)$/);
  if (m) {
    openAuthor(m[1], { pushHash: false });
    return true;
  }
  if (h === 'authors') {
    if (state.view !== 'authors') setView('authors');
    return true;
  }
  if (h === 'network') {
    if (state.view !== 'network') setView('network');
    return true;
  }
  if (h === 'dashboard') {
    if (state.view !== 'dashboard') setView('dashboard');
    return true;
  }
  return false;
}

bind();
setAppStatus('読み込み中…', { busy: true });
canvas.innerHTML = '<div class="empty is-loading">読み込み中…</div>';
loadMeta()
  .then(() => {
    if (!applyLocation()) setView('feed');
  })
  .catch((err) => {
    canvas.innerHTML = `<div class="error-banner">${esc(err.message)}</div>`;
    setAppStatus('読み込みに失敗しました');
  });
