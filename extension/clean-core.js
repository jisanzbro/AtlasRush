// Pure helpers for the clean card view. Shared by the page script and the tests.
(() => {
  const BIDI = /[\x00-\x1f\x7f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
  const ID = /^[\w-]{11}$/;

  function clean(value, max = 200) {
    return String(value ?? '').replace(BIDI, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  }
  // First useful text, skipping blanks and anything listed in `not`.
  function first(list, not = []) {
    for (const item of list) {
      const text = clean(item);
      if (text && !not.includes(text)) return text;
    }
    return '';
  }
  function parseUrl(href, base = 'https://www.youtube.com/') {
    if (!href || typeof href !== 'string' || href.length > 4096) return null;
    try {
      const url = new URL(href, base);
      return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url : null;
    } catch { return null; }
  }
  const isYouTubeHost = host => /(^|\.)youtube(-nocookie)?\.com$/.test(host) || host === 'youtu.be';

  // {id, short} for a YouTube watch, Shorts, youtu.be or embed link; null otherwise.
  function youtubeId(href, base) {
    const url = parseUrl(href, base);
    if (!url || !isYouTubeHost(url.hostname)) return null;
    const ok = (id, short = false) => ID.test(id || '') ? {id, short} : null;
    if (url.hostname === 'youtu.be') return ok(url.pathname.slice(1));
    if (url.pathname === '/watch') return ok(url.searchParams.get('v'));
    const match = url.pathname.match(/^\/(shorts|embed|live)\/([\w-]{11})(?:[/?]|$)/);
    return match ? ok(match[2], match[1] === 'shorts') : null;
  }
  const watchUrl = ({id, short}) => short ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}`;
  const youtubeThumb = (id, quality = 'hqdefault') => `https://i.ytimg.com/vi/${id}/${quality}.jpg`;

  // Keep a thumbnail the page already loaded for this video, else build the public one.
  function bestThumb(id, src) {
    const url = parseUrl(src);
    if (url && url.protocol === 'https:' && /(^|\.)ytimg\.com$/.test(url.hostname) && url.pathname.includes('/' + id + '/')) return url.href;
    return youtubeThumb(id);
  }

  // Embedded players worth showing as cards: the page link a viewer would open.
  const EMBEDS = [
    [/(^|\.)player\.vimeo\.com$/, url => {
      const m = url.pathname.match(/^\/video\/(\d+)/);
      return m ? {url: 'https://vimeo.com/' + m[1], source: 'Vimeo'} : null;
    }],
    [/(^|\.)dailymotion\.com$/, url => {
      const m = url.pathname.match(/^\/embed\/video\/(\w+)/);
      return m ? {url: 'https://www.dailymotion.com/video/' + m[1], source: 'Dailymotion'} : null;
    }],
    [/(^|\.)tiktok\.com$/, url => {
      const m = url.pathname.match(/\/embed(?:\/v2)?\/(\d+)/);
      return m ? {url: 'https://www.tiktok.com/video/' + m[1], source: 'TikTok'} : null;
    }],
    [/(^|\.)player\.twitch\.tv$/, url => {
      const channel = url.searchParams.get('channel'), video = url.searchParams.get('video');
      return channel ? {url: 'https://www.twitch.tv/' + encodeURIComponent(channel), source: 'Twitch'} :
        video ? {url: 'https://www.twitch.tv/videos/' + encodeURIComponent(video.replace(/^v/, '')), source: 'Twitch'} : null;
    }],
    [/(^|\.)streamable\.com$/, url => {
      const m = url.pathname.match(/^\/(?:[eo]\/)?(\w+)/);
      return m ? {url: 'https://streamable.com/' + m[1], source: 'Streamable'} : null;
    }],
    [/(^|\.)loom\.com$/, url => {
      const m = url.pathname.match(/^\/embed\/(\w+)/);
      return m ? {url: 'https://www.loom.com/share/' + m[1], source: 'Loom'} : null;
    }]
  ];
  // Cheap check used on every page: known video players embedded in the page.
  const EMBED_SELECTOR = [
    'iframe[src*="youtube.com/embed/"]', 'iframe[src*="youtube-nocookie.com/embed/"]',
    'iframe[src*="player.vimeo.com"]', 'iframe[src*="dailymotion.com/embed"]', 'iframe[src*="player.twitch.tv"]',
    'iframe[src*="tiktok.com/embed"]', 'iframe[src*="streamable.com"]', 'iframe[src*="loom.com/embed"]'
  ].join(',');

  function embed(src, base) {
    const yt = youtubeId(src, base);
    if (yt) return {url: watchUrl(yt), source: 'YouTube', thumb: youtubeThumb(yt.id), youtube: yt.id};
    const url = parseUrl(src, base);
    if (!url) return null;
    for (const [host, read] of EMBEDS) if (host.test(url.hostname)) return read(url);
    return null;
  }

  // Video page links on other sites (a blog post linking to YouTube, a Pinterest pin to Vimeo...).
  function videoLink(href, base) {
    const yt = youtubeId(href, base);
    if (yt) return {url: watchUrl(yt), source: 'YouTube', thumb: youtubeThumb(yt.id), youtube: yt.id, short: yt.short};
    const url = parseUrl(href, base);
    if (!url) return null;
    const host = url.hostname.replace(/^www\./, '');
    if (host === 'vimeo.com' && /^\/\d+\/?$/.test(url.pathname)) return {url: url.href, source: 'Vimeo'};
    if (/(^|\.)tiktok\.com$/.test(host) && /\/video\/\d+/.test(url.pathname)) return {url: url.href, source: 'TikTok'};
    if (/(^|\.)dailymotion\.com$/.test(host) && /^\/video\//.test(url.pathname)) return {url: url.href, source: 'Dailymotion'};
    return null;
  }

  // "1.2M" style counts, truncated the way YouTube shows them.
  function compact(n) {
    if (!Number.isFinite(n) || n < 0) return '';
    const units = [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
    for (const [size, mark] of units) {
      if (n >= size) {
        const v = n / size;
        const shown = v < 10 ? Math.floor(v * 10) / 10 : Math.floor(v);
        return String(shown).replace(/\.0$/, '') + mark;
      }
    }
    return String(Math.floor(n));
  }
  function countFrom(number, mark = '') {
    const m = String(mark || '').toUpperCase();
    const raw = String(number).replace(/\s/g, '');
    let value;
    if (m) value = Number(raw.replace(',', '.'));
    else value = Number(raw.replace(/[.,](?=\d{3}(\D|$))/g, ''));
    if (!Number.isFinite(value)) return NaN;
    return value * ({K: 1e3, M: 1e6, B: 1e9}[m] || 1);
  }
  // Finds "49K views", "1,234,567 views", "1.2K watching" or "No views" in any text.
  function views(text) {
    const value = clean(text, 400);
    if (/\bno views\b/i.test(value)) return 'No Views';
    const m = value.match(/(\d[\d.,\s]*?)\s*([KMB])?\s+(views?|watching)\b/i);
    if (!m) return '';
    const n = countFrom(m[1], m[2]);
    if (!Number.isFinite(n)) return '';
    return compact(n) + (/watching/i.test(m[3]) ? ' Watching' : n === 1 ? ' View' : ' Views');
  }
  // A labelled count, such as Pinterest saves or Reddit votes.
  function count(text, words) {
    const value = clean(text, 400);
    const m = value.match(new RegExp(`(\\d[\\d.,]*)\\s*([KMB])?\\s*(${words})\\b`, 'i'));
    if (!m) return '';
    const n = countFrom(m[1], m[2]);
    return Number.isFinite(n) ? compact(n) : '';
  }
  function pickViews(texts) {
    for (const t of texts) { const v = views(t); if (v) return v; }
    return '';
  }
  function pickDuration(texts) {
    for (const t of texts) {
      const text = clean(t, 40);
      if (/^\d{1,2}(:\d{2}){1,2}$/.test(text)) return text;
      if (/^(live|upcoming)$/i.test(text)) return text.toUpperCase();
    }
    return '';
  }
  function clock(seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) return '';
    const s = Math.round(seconds);
    const pad = n => String(n).padStart(2, '0');
    return s >= 3600 ? `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`;
  }
  // Dark text on light card colours, light text on dark ones.
  function light(hex) {
    const m = /^#?([\da-f]{6})$/i.exec(hex || '');
    if (!m) return false;
    const [r, g, b] = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16) / 255)
      .map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4;
  }
  function siteName(host) {
    const h = String(host || '').replace(/^www\./, '');
    const known = {
      'youtube.com': 'YouTube', 'pinterest.com': 'Pinterest', 'vimeo.com': 'Vimeo', 'tiktok.com': 'TikTok',
      'reddit.com': 'Reddit', 'x.com': 'X', 'twitter.com': 'X', 'instagram.com': 'Instagram',
      'facebook.com': 'Facebook', 'twitch.tv': 'Twitch', 'dailymotion.com': 'Dailymotion'
    };
    for (const [domain, name] of Object.entries(known)) if (h === domain || h.endsWith('.' + domain)) return name;
    return /^(\w+\.)?pinterest\.[a-z.]+$/.test(h) ? 'Pinterest' : h;
  }

  globalThis.AtlasClean = {
    clean, first, parseUrl, youtubeId, watchUrl, youtubeThumb, bestThumb, embed, videoLink,
    compact, views, count, pickViews, pickDuration, clock, light, siteName, EMBED_SELECTOR
  };
})();
