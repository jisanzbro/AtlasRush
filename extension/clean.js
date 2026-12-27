// AtlasRush clean view: a button on pages with video that turns the page's videos into clean cards.
// Runs on every http(s) page, so it stays idle until a video appears and builds UI only on demand.
// No innerHTML: some sites (YouTube) enforce Trusted Types.
(() => {
  if (globalThis.atlasCleanLoaded || window.top !== window) return;
  globalThis.atlasCleanLoaded = true;
  const api = globalThis.browser || chrome;
  const A = globalThis.AtlasClean;
  const NS = 'http://www.w3.org/2000/svg';
  const host = location.hostname;
  const onYouTube = host === 'www.youtube.com';

  // ---------- small DOM helpers ----------
  function el(tag, props = {}, ...kids) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? '' : v);
    }
    node.append(...kids.filter(Boolean));
    return node;
  }
  function svg(viewBox, parts) {
    const root = document.createElementNS(NS, 'svg');
    root.setAttribute('viewBox', viewBox);
    root.setAttribute('aria-hidden', 'true');
    for (const [tag, attrs] of parts) {
      const node = document.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
      root.append(node);
    }
    return root;
  }
  const PATHS = {
    close: 'M6 6l12 12M6 18 18 6', copy: 'M9 8h10q2 0 2 2v9q0 2-2 2H9q-2 0-2-2v-9q0-2 2-2ZM3 15V5q0-2 2-2h10',
    download: 'M12 3v12m-5-5 5 5 5-5M4 16v3q0 2 2 2h12q2 0 2-2v-3', down: 'M6 9l6 6 6-6',
    collect: 'M12 5v14M5 12h14M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20', saved: 'm7 12 3.5 3.5L17 9M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20',
    expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', shrink: 'M9 4v5H4m11-5v5h5M9 20v-5H4m11 5v-5h5',
    eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
    play: 'M8 5v14l11-7z', check: 'm4 12 5 5L20 6', grid: 'M4 4h7v7H4Zm9 0h7v7h-7ZM4 13h7v7H4Zm9 0h7v7h-7Z'
  };
  const icon = name => svg('0 0 24 24', [['path', {d: PATHS[name], fill: name === 'play' ? 'currentColor' : 'none',
    stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round'}]]);
  const verifiedMark = () => svg('0 0 24 24', [['path', {fill: 'currentColor',
    d: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-1.6 14.2-4-4 1.4-1.4 2.6 2.6 5.8-5.8 1.4 1.4-7.2 7.2Z'}]]);
  // The AtlasRush icon from extension/icons/atlas.svg, built as nodes.
  function atlasIcon() {
    const root = document.createElementNS(NS, 'svg');
    root.setAttribute('viewBox', '0 0 128 128');
    root.setAttribute('aria-hidden', 'true');
    const defs = document.createElementNS(NS, 'defs');
    for (const [id, stops] of [['ar-violet', [['0', '#974eff'], ['.61', '#6901eb'], ['1', '#3702a0']]],
      ['ar-graphite', [['0', '#514e59'], ['.55', '#27222e'], ['1', '#110e1a']]]]) {
      const g = document.createElementNS(NS, 'linearGradient');
      g.setAttribute('id', id); g.setAttribute('x2', id === 'ar-violet' ? '.75' : '.8'); g.setAttribute('y2', '1');
      for (const [offset, color] of stops) {
        const s = document.createElementNS(NS, 'stop');
        s.setAttribute('offset', offset); s.setAttribute('stop-color', color); g.append(s);
      }
      defs.append(g);
    }
    root.append(defs);
    const parts = [
      ['rect', {x: 1, y: 11, width: 67, height: 88, rx: 20, fill: 'url(#ar-violet)', stroke: '#a986ff', 'stroke-width': 2}],
      ['rect', {x: 61, y: 28, width: 66, height: 88, rx: 20, fill: 'url(#ar-graphite)', stroke: '#81788b', 'stroke-width': 2}],
      ['path', {fill: '#fffaff', 'fill-rule': 'evenodd', d: 'M4 82 23 28H41L60 82H45L42 72H22L19 82ZM25.5 60H38.5L32 39Z'}],
      ['path', {fill: '#fffaff', 'fill-rule': 'evenodd', d: 'M72 100V45H96Q117 45 117 63Q117 75 106 79L121 100H104L92 82H86V100ZM86 56V70H95Q103 70 103 63Q103 56 95 56Z'}]
    ];
    for (const [tag, attrs] of parts) {
      const node = document.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
      root.append(node);
    }
    return root;
  }
  const textOf = node => node ? (node.getAttribute?.('title') || node.getAttribute?.('aria-label') || node.textContent || '') : '';
  const q = (root, selector) => { try { return root?.querySelector(selector) || null; } catch { return null; } };
  const qa = (root, selector, max = 400) => { try { return [...root.querySelectorAll(selector)].slice(0, max); } catch { return []; } };
  const texts = (root, selector, max = 60) => qa(root, selector, max).map(n => n.textContent);
  function largestImg(root) {
    let best = null, area = 0;
    for (const img of qa(root, 'img', 12)) {
      const a = (img.naturalWidth || img.width || 0) * (img.naturalHeight || img.height || 0);
      const src = A.parseUrl(img.currentSrc || img.src, document.baseURI);
      if (src && a >= area) { best = src.href; area = a; }
    }
    return best;
  }

  // Something a viewer would call a video: a visible player, a poster, or a known embed.
  function hasVideo() {
    if (q(document, A.EMBED_SELECTOR)) return true;
    return qa(document, 'video', 40).some(v => {
      if (v.poster) return true;
      const r = v.getBoundingClientRect();
      return r.width * r.height >= 160 * 90;
    });
  }

  // ---------- site adapters: what a card means on each site ----------
  const YT_TILE = ['ytd-rich-item-renderer', 'ytd-video-renderer', 'ytd-compact-video-renderer', 'ytd-grid-video-renderer',
    'ytd-playlist-video-renderer', 'ytd-playlist-panel-video-renderer', 'ytd-reel-item-renderer', 'ytd-radio-renderer',
    'ytd-compact-radio-renderer', 'yt-lockup-view-model', 'ytm-shorts-lockup-view-model', 'ytm-shorts-lockup-view-model-v2'].join(',');
  const YT_SKIP = 'ytd-masthead,#masthead-container,tp-yt-app-drawer,ytd-mini-guide-renderer,ytd-player,#movie_player,ytd-ad-slot-renderer,ytd-in-feed-ad-layout-renderer,[hidden]';

  const youtube = {
    name: 'YouTube',
    match: () => onYouTube,
    cards() {
      const out = new Map();
      for (const link of qa(document, 'a[href*="/watch?v="],a[href^="/shorts/"]', 3000)) {
        if (out.size >= 300) break;
        const video = A.youtubeId(link.getAttribute('href'));
        if (!video || out.has(video.id)) continue;
        const tile = link.closest(YT_TILE);
        if (!tile || tile.closest(YT_SKIP)) continue;
        const title = A.first([textOf(q(tile, '#video-title')), textOf(q(tile, '#video-title-link')),
          textOf(q(tile, '.yt-lockup-metadata-view-model__title')), textOf(q(tile, 'h3 a')), textOf(q(tile, 'h3')),
          textOf(q(tile, '[class*="title"]'))]);
        if (!title) continue;
        const channel = A.first([textOf(q(tile, 'ytd-channel-name #text')), textOf(q(tile, '#channel-name #text')),
          textOf(q(tile, 'ytd-channel-name a')), q(tile, 'a[href^="/@"],a[href^="/channel/"]')?.textContent,
          q(tile, '.yt-content-metadata-view-model__metadata-row span')?.textContent], [title]);
        const labels = qa(tile, '[aria-label]', 20).map(n => n.getAttribute('aria-label'));
        const img = qa(tile, 'img', 4).map(i => i.currentSrc || i.src).find(s => s && s.includes('/vi/' + video.id + '/'));
        out.set(video.id, {
          key: video.id, url: A.watchUrl(video), title, left: channel, short: video.short,
          verified: !!q(tile, '.badge-style-type-verified,.badge-style-type-verified-artist,[aria-label="Verified"],[aria-label*="Official Artist"],[aria-label*="erified"]'),
          right: A.pickViews([...texts(tile, '#metadata-line span,.inline-metadata-item,span,yt-formatted-string', 80), ...labels]),
          badge: A.pickDuration(texts(tile, 'badge-shape,ytd-thumbnail-overlay-time-status-renderer,[class*="time-status"],[class*="badge"] *', 30)),
          thumb: A.bestThumb(video.id, img), youtube: video.id, target: tile
        });
      }
      return [...out.values()];
    },
    // Between the search and mic area and Create, matching the top bar's own icon buttons.
    mount(node) {
      const end = q(document, 'ytd-masthead #end');
      if (end) { if (node.parentNode !== end || end.firstElementChild !== node) end.prepend(node); return true; }
      const voice = q(document, 'ytd-masthead #voice-search-button');
      if (voice) { if (voice.nextSibling !== node) voice.after(node); return true; }
      return false;
    },
    top: () => Math.max(0, Math.min(120, q(document, '#masthead-container')?.getBoundingClientRect().bottom ?? 56)),
    present: () => true
  };

  const PIN = '[data-grid-item],[data-test-id="pin"],[data-test-id="pinWrapper"]';
  const pinterest = {
    name: 'Pinterest',
    match: () => /(^|\.)pinterest\.[a-z.]+$/.test(host),
    cards() {
      const out = new Map();
      const board = q(document, 'h1')?.textContent;
      for (const box of qa(document, PIN, 600)) {
        if (out.size >= 200 || box.parentElement?.closest(PIN)) continue;
        const badge = A.pickDuration(texts(box, 'div,span', 60));
        const video = q(box, 'video');
        if (!video && !badge) continue;
        const link = q(box, 'a[href*="/pin/"]');
        const url = A.parseUrl(link?.getAttribute('href'), location.href)?.href;
        if (!url || out.has(url)) continue;
        const title = A.first([link?.getAttribute('aria-label'), q(box, 'img')?.alt, video?.getAttribute('aria-label'),
          textOf(q(box, '[data-test-id="pinrep-footer"] div')), 'Video Pin']);
        const creator = A.first([textOf(q(box, '[data-test-id="pinner-name"],[data-test-id="creator-profile-name"],[data-test-id="official-user-attribution"]')),
          q(box, 'a[href^="/"]:not([href*="/pin/"])')?.textContent, board, 'Pinterest'], [title]);
        const saves = A.count(box.textContent, 'saves?');
        out.set(url, {key: url, url, title, left: creator, right: saves ? saves + ' Saves' : 'Video Pin', badge,
          thumb: A.parseUrl(video?.poster, location.href)?.href || largestImg(box), frame: video, target: box});
      }
      return [...out.values()];
    },
    mount: floating, top: () => 0, present: () => hasVideo() || pinterest.cards().length > 0
  };

  const reddit = {
    name: 'Reddit',
    match: () => /(^|\.)reddit\.com$/.test(host),
    cards() {
      const out = [];
      for (const post of qa(document, 'shreddit-post', 200)) {
        const player = q(post, 'shreddit-player,shreddit-player-2,video');
        if (!player && post.getAttribute('post-type') !== 'video') continue;
        const url = A.parseUrl(post.getAttribute('permalink'), location.href)?.href;
        if (!url) continue;
        const score = Number(post.getAttribute('score'));
        out.push({key: url, url, title: A.first([post.getAttribute('post-title'), 'Reddit video']),
          left: A.first([post.getAttribute('subreddit-prefixed-name'), 'Reddit']),
          right: Number.isFinite(score) ? A.compact(Math.max(0, score)) + ' Upvotes' : '',
          thumb: A.parseUrl(player?.getAttribute('poster') || player?.getAttribute('preview'), location.href)?.href || largestImg(post),
          frame: q(post, 'video'), target: post});
      }
      return out;
    },
    mount: floating, top: () => 0, present: () => hasVideo() || !!q(document, 'shreddit-player,shreddit-post[post-type="video"]')
  };

  const twitter = {
    name: 'X',
    match: () => /(^|\.)(x|twitter)\.com$/.test(host),
    cards() {
      const out = [];
      for (const post of qa(document, 'article[data-testid="tweet"]', 120)) {
        const video = q(post, 'video');
        if (!video) continue;
        const url = A.parseUrl(q(post, 'a[href*="/status/"]:has(time)')?.getAttribute('href') ||
          q(post, 'a[href*="/status/"]')?.getAttribute('href'), location.href)?.href;
        if (!url) continue;
        const name = q(post, '[data-testid="User-Name"]');
        out.push({key: url, url, title: A.first([q(post, '[data-testid="tweetText"]')?.textContent, 'Video post']),
          left: A.first([name?.querySelector('span')?.textContent, 'X']),
          verified: !!q(post, '[data-testid="icon-verified"]'),
          right: A.pickViews(qa(post, 'a[href$="/analytics"],[aria-label*="iew"]', 6).map(n => n.getAttribute('aria-label'))),
          badge: A.clock(video.duration), thumb: A.parseUrl(video.poster, location.href)?.href, frame: video, target: post});
      }
      return out;
    },
    mount: floating, top: () => 0, present: hasVideo
  };

  const tiktok = {
    name: 'TikTok',
    match: () => /(^|\.)tiktok\.com$/.test(host),
    cards() {
      const out = new Map();
      const owner = (location.pathname.match(/^\/(@[^/]+)/) || [])[1];
      for (const item of qa(document, '[data-e2e="user-post-item"],[data-e2e="search_top-item"],[data-e2e="recommend-list-item-container"]', 300)) {
        const link = q(item, 'a[href*="/video/"]');
        const url = A.parseUrl(link?.getAttribute('href'), location.href)?.href;
        if (!url || out.has(url)) continue;
        const user = (url.match(/\/(@[^/]+)\/video\//) || [])[1] || owner;
        const plays = A.clean(q(item, '[data-e2e="video-views"]')?.textContent);
        const likes = A.clean(q(item, '[data-e2e="like-count"],[data-e2e="browse-like-count"]')?.textContent);
        out.set(url, {key: url, url, title: A.first([q(item, '[data-e2e="video-desc"]')?.textContent, q(item, 'img')?.alt, 'TikTok video']),
          left: user || 'TikTok', right: plays ? plays + ' Plays' : likes ? likes + ' Likes' : '',
          thumb: largestImg(item), frame: q(item, 'video'), target: item});
      }
      return [...out.values()];
    },
    mount: floating, top: () => 0, present: () => hasVideo() || !!q(document, '[data-e2e="user-post-item"]')
  };

  // Any other site: video elements, known embeds and links to video pages.
  const CONTAINER = 'article,figure,li,[role="listitem"],[role="article"],[data-testid],[class*="card"],[class*="Card"]';
  function boxOf(node) {
    const box = node.closest(CONTAINER);
    if (box && box !== document.body) return box;
    let n = node;
    for (let i = 0; i < 3 && n.parentElement && n.parentElement !== document.body; i++) n = n.parentElement;
    return n;
  }
  const generic = {
    name: '',
    match: () => true,
    cards() {
      const out = new Map();
      const site = A.first([q(document, 'meta[property="og:site_name"]')?.content, A.siteName(host)]);
      const pageTitle = A.first([q(document, 'meta[property="og:title"]')?.content, document.title, site]);
      const add = card => { if (card.key && !out.has(card.key) && out.size < 150) out.set(card.key, card); };
      qa(document, 'video', 120).forEach((video, i) => {
        const r = video.getBoundingClientRect();
        if (r.width * r.height < 160 * 90 && !video.poster) return;
        const box = boxOf(video);
        const link = video.closest('a[href]') || q(box, 'a[href]:not([href^="#"]):not([href^="javascript"])');
        const linkUrl = A.parseUrl(link?.getAttribute('href'), document.baseURI)?.href;
        const direct = A.parseUrl(video.currentSrc || video.src, document.baseURI)?.href;
        const url = linkUrl || direct || location.href;
        add({key: linkUrl || direct || 'video-' + i, url, kind: linkUrl ? 'page' : direct ? 'video' : 'page',
          title: A.first([video.getAttribute('aria-label'), video.title, box.getAttribute?.('aria-label'),
            q(box, 'figcaption,h1,h2,h3,h4')?.textContent, q(box, 'img[alt]')?.alt, link?.textContent, pageTitle]),
          left: site, right: video.paused ? 'Video' : 'Playing', badge: A.clock(video.duration),
          thumb: A.parseUrl(video.poster, document.baseURI)?.href || largestImg(box), frame: video, target: video});
      });
      for (const frame of qa(document, 'iframe[src]', 80)) {
        const found = A.embed(frame.getAttribute('src'), document.baseURI);
        if (!found) continue;
        add({key: found.url, url: found.url, title: A.first([frame.title, q(boxOf(frame), 'h1,h2,h3,figcaption')?.textContent, pageTitle]),
          left: found.source, right: 'Embedded', thumb: found.thumb, youtube: found.youtube, target: frame});
      }
      for (const link of qa(document, 'a[href]', 2500)) {
        if (out.size >= 150) break;
        const found = A.videoLink(link.getAttribute('href'), document.baseURI);
        if (!found) continue;
        add({key: found.url, url: found.url, short: found.short,
          title: A.first([link.getAttribute('aria-label'), link.title, link.textContent, q(link, 'img')?.alt, found.source + ' video']),
          left: found.source, right: 'Link', thumb: found.thumb || largestImg(link), youtube: found.youtube, target: link});
      }
      const og = A.parseUrl(q(document, 'meta[property="og:video"],meta[property="og:video:url"]')?.content, document.baseURI);
      if (!out.size && og) add({key: og.href, url: location.href, title: pageTitle, left: site, right: 'Video',
        thumb: A.parseUrl(q(document, 'meta[property="og:image"]')?.content, document.baseURI)?.href});
      return [...out.values()];
    },
    mount: floating, top: () => 0, present: hasVideo
  };
  const site = [youtube, pinterest, reddit, twitter, tiktok].find(a => a.match()) || generic;
  function collect() {
    let cards = [];
    try { cards = site.cards(); } catch {}
    if (!cards.length && site !== generic) { try { cards = generic.cards(); } catch {} }
    return cards.filter(c => c.url && c.title);
  }

  // ---------- the button ----------
  const BUTTON_CSS = `
    :host{all:initial;display:inline-flex;align-items:center;justify-content:center;flex:none}
    button{all:unset;box-sizing:border-box;width:40px;height:40px;border-radius:50%;display:grid;place-items:center;cursor:pointer;
      position:relative;-webkit-tap-highlight-color:transparent}
    button:hover{background:var(--yt-spec-10-percent-layer,rgba(127,127,127,.18))}
    button:focus-visible{outline:2px solid #8a4dff;outline-offset:2px}
    button[aria-pressed="true"]{background:rgba(138,77,255,.22);box-shadow:inset 0 0 0 1.5px #9b6bff}
    svg{width:24px;height:24px;display:block}
    :host(.float){position:fixed;right:20px;bottom:20px;z-index:2147483000}
    :host(.float) button{width:48px;height:48px;background:#17121d;box-shadow:0 6px 22px rgba(0,0,0,.45),inset 0 0 0 1px #3a3044}
    :host(.float) button:hover{background:#221a2b}
    :host(.float) svg{width:26px;height:26px}
    .count{position:absolute;top:-3px;right:-3px;min-width:18px;height:18px;padding:0 5px;box-sizing:border-box;border-radius:9px;
      background:#6901eb;color:#fff;font:600 11px/18px Roboto,Arial,sans-serif;text-align:center;display:none}
    :host(.float) .count{display:block}
    .count:empty{display:none!important}
    .hide{position:absolute;top:-8px;left:-8px;width:20px;height:20px;border-radius:50%;background:#2b2333;color:#ddd;border:0;
      display:none;place-items:center;cursor:pointer;padding:0}
    .hide svg{width:12px;height:12px}
    :host(.float:hover) .hide{display:grid}`;
  let buttonHost, buttonEl, countEl, dismissed = false;
  function floating(node) {
    node.classList.add('float');
    if (node.parentNode !== document.documentElement) document.documentElement.append(node);
    return true;
  }
  function makeButton() {
    buttonHost = el('atlasrush-button');
    const root = buttonHost.attachShadow({mode: 'closed'});
    buttonEl = el('button', {type: 'button', 'aria-label': 'AtlasRush clean view', title: 'AtlasRush clean view', 'aria-pressed': 'false',
      onclick: e => { if (e.isTrusted) view.toggle(); }}, atlasIcon());
    countEl = el('span', {class: 'count'});
    buttonEl.append(countEl);
    const hide = el('button', {class: 'hide', type: 'button', 'aria-label': 'Hide AtlasRush button on this page', title: 'Hide on this page',
      onclick: e => { e.stopPropagation(); if (!e.isTrusted) return; dismissed = true; view.close(); buttonHost.remove(); }}, icon('close'));
    root.append(el('style', {text: BUTTON_CSS}), buttonEl, hide);
  }

  // ---------- the clean view ----------
  const SWATCHES = ['#f1f1f1', '#aab6d3', '#d9b3b3', '#c8e6c3', '#e7b8dd', '#1f1f1f', '#26447c', '#7c2b2b', '#2f6b2f', '#8a2a8a'];
  const VIEW_CSS = `
    :host{all:initial}
    *{box-sizing:border-box}
    .layer{position:fixed;left:0;right:0;bottom:0;z-index:2147482000;overflow:auto;overscroll-behavior:contain;
      background:rgba(8,6,10,.72);backdrop-filter:blur(14px) saturate(.9);-webkit-backdrop-filter:blur(14px);
      font:14px/1.35 Roboto,"YouTube Sans",Arial,sans-serif;color:#f1f1f1;--card:#1f1f1f;--ink:#f1f1f1;--sub:#2b2b2b;--soft:#aaa;
      animation:fade .18s ease-out}
    .layer:focus{outline:none}
    .layer.light{background:rgba(245,244,247,.78)}
    .layer.inkdark{--ink:#0f0f0f;--sub:rgba(0,0,0,.08);--soft:#444}
    @keyframes fade{from{opacity:0}to{opacity:1}}
    header{position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:12px;padding:14px 24px;
      background:linear-gradient(rgba(8,6,10,.85),rgba(8,6,10,0));color:#f1f1f1}
    .layer.light header{background:linear-gradient(rgba(245,244,247,.95),rgba(245,244,247,0));color:#0f0f0f}
    header svg.logo{width:26px;height:26px}
    header b{font-size:16px;font-weight:600}
    header .meta{opacity:.7}
    header .fill{flex:1}
    button{font:inherit;color:inherit;cursor:pointer}
    .round{all:unset;cursor:pointer;width:40px;height:40px;border-radius:12px;display:grid;place-items:center;
      background:rgba(30,26,34,.9);color:#f1f1f1;box-shadow:inset 0 0 0 1px rgba(255,255,255,.12)}
    .round:hover{background:rgba(52,45,60,.95)}
    .round:focus-visible,.card:focus-visible,.chip:focus-visible{outline:2px solid #9b6bff;outline-offset:2px}
    .round svg{width:20px;height:20px}
    .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:20px;padding:4px 24px 40px;max-width:1500px;margin:0 auto}
    .card{position:relative;border-radius:18px;padding:10px;background:var(--card);color:var(--ink);cursor:pointer;outline:none;
      box-shadow:0 10px 30px rgba(0,0,0,.35),inset 0 0 0 1px rgba(255,255,255,.08);transition:transform .15s ease,box-shadow .15s ease;
      display:flex;flex-direction:column;gap:10px}
    .card:hover{transform:translateY(-2px);box-shadow:0 16px 36px rgba(0,0,0,.45),inset 0 0 0 1px rgba(255,255,255,.18)}
    .card.flash{box-shadow:0 0 0 3px #9b6bff,0 16px 36px rgba(0,0,0,.45)}
    .thumb{position:relative;aspect-ratio:16/9;border-radius:12px;overflow:hidden;background:#0d0b10;display:grid;place-items:center}
    .thumb img,.thumb canvas{width:100%;height:100%;object-fit:cover;display:block}
    .thumb .none{color:#9b6bff;display:grid;place-items:center;gap:6px;font-size:12px;opacity:.85}
    .thumb .none svg{width:34px;height:34px}
    .badge{position:absolute;right:8px;bottom:8px;padding:2px 6px;border-radius:6px;background:rgba(0,0,0,.78);color:#fff;font-weight:600;font-size:12.5px}
    .badge.live{background:#cc0000}
    h3{margin:0;padding:0 4px;font-size:16px;font-weight:600;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:2.6em}
    .strip{display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;background:var(--sub);font-size:14.5px;margin-top:auto}
    .strip .who{display:flex;align-items:center;gap:5px;min-width:0;flex:1}
    .strip .who span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .strip .who svg{width:14px;height:14px;flex:none;opacity:.85}
    .strip .what{white-space:nowrap;font-weight:500}
    .empty{grid-column:1/-1;text-align:center;padding:80px 20px;opacity:.75}
    .more{grid-column:1/-1;justify-self:center;opacity:.6;font-size:13px;padding:8px}
    .shade{position:fixed;inset:0;z-index:3;display:grid;place-items:center;background:rgba(5,4,7,.55);padding:20px}
    .panel{display:grid;grid-template-columns:auto 48px;gap:12px;align-items:start;max-width:min(860px,96vw)}
    .actions{grid-column:1;display:flex;gap:10px;justify-content:center;flex-wrap:wrap;position:relative}
    .chip{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:8px;padding:9px 14px;border-radius:12px;font-weight:600;
      background:rgba(24,20,28,.95);color:#f1f1f1;box-shadow:inset 0 0 0 1px rgba(255,255,255,.14)}
    .chip:hover{background:rgba(44,38,52,.98)}
    .chip svg{width:18px;height:18px}
    .chip .caret{width:14px;height:14px;opacity:.75}
    .chip.on{box-shadow:inset 0 0 0 1.5px #9b6bff;color:#d9c7ff}
    .menu{position:absolute;top:46px;z-index:4;min-width:220px;padding:6px;border-radius:12px;background:#1b1720;box-shadow:0 12px 30px rgba(0,0,0,.5),inset 0 0 0 1px rgba(255,255,255,.12)}
    .menu button{all:unset;cursor:pointer;display:block;padding:9px 12px;border-radius:8px;color:#f1f1f1}
    .menu button:hover,.menu button:focus-visible{background:rgba(255,255,255,.08)}
    .menu small{display:block;opacity:.6;font-size:12px}
    .big{grid-column:1;display:grid;grid-template-columns:200px 1fr;gap:14px;padding:10px;border-radius:18px;background:var(--card);color:var(--ink);
      box-shadow:0 18px 50px rgba(0,0,0,.55),inset 0 0 0 1px rgba(255,255,255,.1);cursor:default}
    .big .thumb{width:200px}
    .big .body{display:flex;flex-direction:column;gap:10px;min-width:0}
    .big h3{font-size:17px;min-height:0;-webkit-line-clamp:3}
    .big h3 a{color:inherit;text-decoration:none}
    .big h3 a:hover{text-decoration:underline}
    .panel.wide .big{grid-template-columns:1fr;width:min(560px,90vw)}
    .panel.wide .big .thumb{width:100%}
    .side{grid-column:2;grid-row:2;display:flex;flex-direction:column;gap:12px}
    .swatches{grid-column:1;justify-self:center;display:grid;grid-template-columns:repeat(5,22px);gap:10px 12px;padding:12px 14px;border-radius:14px;
      background:rgba(24,20,28,.95);box-shadow:inset 0 0 0 1px rgba(255,255,255,.12)}
    .swatches button{all:unset;cursor:pointer;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;box-shadow:inset 0 0 0 1px rgba(255,255,255,.25)}
    .swatches button svg{width:14px;height:14px;color:#fff;mix-blend-mode:difference}
    .swatches button:focus-visible{outline:2px solid #9b6bff;outline-offset:2px}
    .toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:5;padding:10px 16px;border-radius:12px;background:#1b1720;color:#f1f1f1;
      box-shadow:0 10px 30px rgba(0,0,0,.5),inset 0 0 0 1px rgba(255,255,255,.12)}
    .toast.error{box-shadow:0 10px 30px rgba(0,0,0,.5),inset 0 0 0 1px #ff6b6a}
    .ring{position:fixed;z-index:2147482500;border-radius:14px;box-shadow:0 0 0 3px #9b6bff,0 0 0 9999px rgba(0,0,0,.35);pointer-events:none;transition:opacity .4s}
    @media (max-width:640px){.grid{grid-template-columns:1fr;padding:4px 12px 30px}.big{grid-template-columns:1fr}.big .thumb{width:100%}}
    @media (prefers-reduced-motion:reduce){.layer{animation:none}.card{transition:none}}`;

  const view = (() => {
    let hostNode, root, layer, grid, header, countLabel, shade, toastTimer, observer, rescanTimer, moreTimer;
    let cards = [], open = false, pageScroll = 0, fingerprint = '', library = new Set(), swatch = '#1f1f1f';
    api.storage?.local.get('cleanView').then(v => { if (v?.cleanView?.swatch && SWATCHES.includes(v.cleanView.swatch)) swatch = v.cleanView.swatch; }).catch(() => {});
    const darkPage = () => onYouTube ? document.documentElement.hasAttribute('dark') : matchMedia('(prefers-color-scheme: dark)').matches;

    async function send(action, fields = {}) {
      let response;
      try { response = await api.runtime.sendMessage({...fields, action}); }
      catch { throw Error('AtlasRush was updated. Reload this page.'); }
      if (!response || response.error) throw Error(response?.error || 'Reload this page and try again.');
      return response.value;
    }
    function toast(message, error = false) {
      root.querySelector('.toast')?.remove();
      clearTimeout(toastTimer);
      const t = el('div', {class: 'toast' + (error ? ' error' : ''), role: 'status', text: message});
      root.append(t);
      toastTimer = setTimeout(() => t.remove(), 2600);
    }
    const guard = fn => async event => {
      if (event && event.isTrusted === false) return;
      try { await fn(event); } catch (e) { toast(e.message || 'Something went wrong.', true); }
    };
    function applySwatch() {
      layer.style.setProperty('--card', swatch);
      layer.classList.toggle('inkdark', A.light(swatch));
    }

    function thumbFor(card, large = false) {
      const box = el('div', {class: 'thumb'});
      if (card.thumb) {
        const img = el('img', {alt: '', loading: large ? 'eager' : 'lazy', decoding: 'async', referrerpolicy: 'no-referrer', draggable: 'false'});
        img.addEventListener('error', () => { img.replaceWith(placeholder(card)); }, {once: true});
        img.src = card.thumb;
        box.append(img);
      } else if (card.frame?.videoWidth && card.frame.readyState >= 2) {
        // Draw the player's current frame; the canvas is only shown, never read.
        const c = el('canvas');
        c.width = Math.min(640, card.frame.videoWidth);
        c.height = Math.round(c.width * card.frame.videoHeight / card.frame.videoWidth);
        try { c.getContext('2d').drawImage(card.frame, 0, 0, c.width, c.height); box.append(c); }
        catch { box.append(placeholder(card)); }
      } else box.append(placeholder(card));
      if (card.badge) box.append(el('span', {class: 'badge' + (card.badge === 'LIVE' ? ' live' : ''), text: card.badge}));
      return box;
    }
    function placeholder(card) {
      return el('div', {class: 'none'}, icon('play'), el('span', {text: card.left || A.siteName(host)}));
    }
    function strip(card) {
      const who = el('span', {class: 'who'}, el('span', {text: card.left || A.siteName(host)}));
      if (card.verified) who.append(verifiedMark());
      return el('div', {class: 'strip'}, who, card.right ? el('span', {class: 'what', text: card.right}) : null);
    }
    function cardNode(card) {
      const node = el('article', {class: 'card', tabindex: '0', role: 'button', 'aria-label': card.title, 'data-key': card.key},
        thumbFor(card), el('h3', {text: card.title, title: card.title}), strip(card));
      node.addEventListener('click', guard(() => focusOn(card)));
      node.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); focusOn(card); } });
      return node;
    }
    function render() {
      const next = cards.map(c => c.key + '\u0001' + c.title + '\u0001' + c.right).join('\u0002');
      if (next === fingerprint) return;
      fingerprint = next;
      countLabel.textContent = cards.length ? `${cards.length} video${cards.length === 1 ? '' : 's'}` : '';
      if (!cards.length) {
        grid.replaceChildren(el('div', {class: 'empty', text: 'No videos found on this part of the page yet. Scroll the page or play a video, then open AtlasRush again.'}));
        return;
      }
      grid.replaceChildren(...cards.map(cardNode), el('div', {class: 'more', text: 'Scroll for more'}));
    }
    function rescan() {
      if (!open) return;
      cards = collect();
      if (countEl) countEl.textContent = cards.length || '';
      render();
    }
    // Reaching the end of the grid scrolls the page underneath, so the site loads its next videos.
    function nearEnd() {
      if (moreTimer || layer.scrollTop + layer.clientHeight < layer.scrollHeight - 400) return;
      moreTimer = setTimeout(() => { moreTimer = null; }, 1500);
      window.scrollTo({top: document.documentElement.scrollHeight, behavior: 'instant'});
    }

    function menu(anchor, items) {
      root.querySelector('.menu')?.remove();
      const box = el('div', {class: 'menu', role: 'menu'});
      for (const [label, note, fn] of items) {
        box.append(el('button', {role: 'menuitem', type: 'button', onclick: guard(async () => { box.remove(); await fn(); })},
          document.createTextNode(label), note ? el('small', {text: note}) : null));
      }
      anchor.parentNode.append(box);
      box.style.left = anchor.offsetLeft + 'px';
      box.querySelector('button')?.focus();
    }
    async function copy(text, what) {
      await navigator.clipboard.writeText(text).catch(() => { throw Error('Clipboard is blocked on this page.'); });
      toast(what + ' copied.');
    }
    function bestImage(card) {
      if (!card.youtube) return Promise.resolve(card.thumb);
      return new Promise(resolve => {
        const probe = new Image();
        probe.referrerPolicy = 'no-referrer';
        probe.onload = () => resolve(probe.naturalWidth > 200 ? probe.src : A.youtubeThumb(card.youtube));
        probe.onerror = () => resolve(A.youtubeThumb(card.youtube));
        probe.src = A.youtubeThumb(card.youtube, 'maxresdefault');
      });
    }
    function showOnPage(card) {
      const target = card.target;
      close(false);
      if (!target?.isConnected) return;
      target.scrollIntoView({block: 'center', behavior: 'smooth'});
      setTimeout(() => {
        const r = target.getBoundingClientRect();
        if (!r.width) return;
        const ring = el('div');
        const ringRoot = ring.attachShadow({mode: 'closed'});
        const box = el('div', {class: 'ring'});
        Object.assign(box.style, {left: r.left - 6 + 'px', top: r.top - 6 + 'px', width: r.width + 12 + 'px', height: r.height + 12 + 'px'});
        ringRoot.append(el('style', {text: VIEW_CSS}), box);
        document.documentElement.append(ring);
        setTimeout(() => { box.style.opacity = '0'; }, 1400);
        setTimeout(() => ring.remove(), 1900);
      }, 450);
    }

    // One video in focus: copy, send to AtlasRush, collect, show on page, card colour.
    function focusOn(card) {
      shade?.remove();
      let wide = false;
      const saved = () => library.has(card.url);
      const collectBtn = el('button', {class: 'chip', type: 'button'});
      const paintCollect = () => {
        collectBtn.replaceChildren(icon(saved() ? 'saved' : 'collect'), document.createTextNode(saved() ? 'Collected' : 'Collect'));
        collectBtn.classList.toggle('on', saved());
        collectBtn.setAttribute('aria-pressed', String(saved()));
      };
      paintCollect();
      collectBtn.addEventListener('click', guard(async () => {
        const list = await send('toggle', {url: card.url, title: card.title, kind: card.kind || 'page'});
        library = new Set(list.map(x => x.url));
        paintCollect();
        toast(saved() ? 'Collected in AtlasRush.' : 'Removed from AtlasRush.');
      }));
      const copyBtn = el('button', {class: 'chip', type: 'button', 'aria-haspopup': 'menu'}, icon('copy'), document.createTextNode('Copy'), svgCaret());
      copyBtn.addEventListener('click', guard(() => menu(copyBtn, [
        ['Link', '', () => copy(card.url, 'Link')],
        ['Title', '', () => copy(card.title, 'Title')],
        ['Title and link', '', () => copy(card.title + '\n' + card.url, 'Title and link')]
      ])));
      const getBtn = el('button', {class: 'chip', type: 'button', 'aria-haspopup': 'menu'}, icon('download'), document.createTextNode('Download'), svgCaret());
      getBtn.addEventListener('click', guard(() => menu(getBtn, [
        ['Open in AtlasRush', 'Choose quality or cut a clip', async () => {
          close();
          await send('openAtlas', {url: card.url, title: card.title, poster: card.thumb || ''});
        }],
        ...(card.thumb ? [['Save thumbnail', 'One image to your AtlasRush folder', async () => {
          const url = await bestImage(card);
          await send('save', {url, title: card.title + ' thumbnail', native: false, direct: true, format: 'best'});
          toast('Saving the thumbnail.');
        }]] : [])
      ])));
      const actions = el('div', {class: 'actions'}, copyBtn, getBtn, collectBtn);
      const link = el('a', {href: card.url, text: card.title, title: 'Open video'});
      link.addEventListener('click', () => close(false));
      const big = el('div', {class: 'big'}, thumbFor(card, true), el('div', {class: 'body'}, el('h3', {}, link), strip(card)));
      const sizeBtn = el('button', {class: 'round', type: 'button', 'aria-label': 'Larger preview', title: 'Larger preview'}, icon('expand'));
      const panel = el('div', {class: 'panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': card.title});
      sizeBtn.addEventListener('click', () => {
        wide = !wide;
        panel.classList.toggle('wide', wide);
        sizeBtn.replaceChildren(icon(wide ? 'shrink' : 'expand'));
        sizeBtn.setAttribute('aria-label', wide ? 'Smaller preview' : 'Larger preview');
        sizeBtn.title = sizeBtn.getAttribute('aria-label');
      });
      const eyeBtn = el('button', {class: 'round', type: 'button', 'aria-label': 'Show on page', title: 'Show on page', onclick: () => showOnPage(card)}, icon('eye'));
      const swatches = el('div', {class: 'swatches', role: 'radiogroup', 'aria-label': 'Card colour'});
      const paintSwatches = () => swatches.replaceChildren(...SWATCHES.map(color => {
        const b = el('button', {type: 'button', role: 'radio', 'aria-checked': String(color === swatch), 'aria-label': 'Card colour ' + color, title: color});
        b.style.background = color;
        if (color === swatch) b.append(icon('check'));
        b.addEventListener('click', () => {
          swatch = color;
          applySwatch();
          paintSwatches();
          api.storage?.local.set({cleanView: {swatch}}).catch(() => {});
        });
        return b;
      }));
      paintSwatches();
      panel.append(actions, big, el('div', {class: 'side'}, sizeBtn, eyeBtn), swatches);
      shade = el('div', {class: 'shade'}, panel);
      shade.addEventListener('click', e => {
        if (e.target === shade) { shade.remove(); shade = null; }
        else if (!e.target.closest?.('.menu,.chip')) root.querySelector('.menu')?.remove();
      });
      layer.append(shade);
      copyBtn.focus();
    }
    function svgCaret() { const s = icon('down'); s.classList.add('caret'); return s; }

    function build() {
      hostNode = el('atlasrush-view');
      root = hostNode.attachShadow({mode: 'closed'});
      countLabel = el('span', {class: 'meta'});
      const logo = atlasIcon(); logo.classList.add('logo');
      header = el('header', {}, logo, el('b', {text: 'Clean view'}),
        el('span', {class: 'meta', text: site.name || A.siteName(host)}), countLabel, el('div', {class: 'fill'}),
        el('button', {class: 'round', type: 'button', 'aria-label': 'Close clean view', title: 'Close (Esc)', onclick: () => close()}, icon('close')));
      grid = el('div', {class: 'grid', role: 'list'});
      layer = el('div', {class: 'layer', tabindex: '-1', role: 'region', 'aria-label': 'AtlasRush clean view'}, header, grid);
      layer.addEventListener('scroll', nearEnd, {passive: true});
      root.append(el('style', {text: VIEW_CSS}), layer);
      // Keep site shortcuts (YouTube's k, j, f, /) from firing while the view is open.
      for (const type of ['keydown', 'keyup', 'keypress']) hostNode.addEventListener(type, e => {
        if (type === 'keydown' && e.key === 'Escape') {
          if (root.querySelector('.menu')) root.querySelector('.menu').remove();
          else if (shade?.isConnected) { shade.remove(); shade = null; }
          else close();
        }
        e.stopPropagation();
      });
    }
    function openView() {
      if (open) return;
      if (!hostNode) build();
      open = true;
      pageScroll = window.scrollY;
      fingerprint = '';
      layer.style.top = site.top() + 'px';
      layer.classList.toggle('light', !darkPage());
      applySwatch();
      document.documentElement.append(hostNode);
      buttonEl?.setAttribute('aria-pressed', 'true');
      rescan();
      layer.focus({preventScroll: true});
      send('collection').then(list => { library = new Set((list || []).map(x => x.url)); }).catch(() => {});
      // Throttled, not debounced: a playing video changes the page every moment.
      observer = new MutationObserver(() => {
        if (!rescanTimer) rescanTimer = setTimeout(() => { rescanTimer = null; rescan(); }, 1000);
      });
      observer.observe(document.body || document.documentElement, {childList: true, subtree: true});
    }
    function close(restore = true) {
      if (!open) return;
      open = false;
      observer?.disconnect();
      clearTimeout(rescanTimer);
      rescanTimer = null;
      shade?.remove(); shade = null;
      hostNode.remove();
      buttonEl?.setAttribute('aria-pressed', 'false');
      if (restore && Math.abs(window.scrollY - pageScroll) > 2) window.scrollTo({top: pageScroll, behavior: 'instant'});
    }
    return {toggle: () => open ? close() : openView(), close, rescan, isOpen: () => open,
      reposition: () => { if (open) layer.style.top = site.top() + 'px'; }};
  })();

  // ---------- lifecycle: stay cheap on pages without video ----------
  let lastUrl = location.href, delay = 1500, timer;
  function tick() {
    if (dismissed) return;
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      delay = 1500;
      if (view.isOpen()) view.rescan();
    }
    let present = false;
    try { present = site.present(); } catch {}
    if (present && !document.fullscreenElement) {
      if (!buttonHost) makeButton();
      if (!site.mount(buttonHost) && site !== generic) floating(buttonHost);
      if (!onYouTube && !view.isOpen()) {
        const n = collect().length;
        countEl.textContent = n > 99 ? '99+' : n || '';
      }
    } else if (buttonHost?.isConnected && !view.isOpen()) buttonHost.remove();
    view.reposition();
    // Check often at first and after navigation, then back off on quiet pages.
    delay = Math.min(delay * 1.5, onYouTube ? 3000 : 8000);
    timer = setTimeout(tick, delay);
  }
  function soon() { clearTimeout(timer); delay = 1000; timer = setTimeout(tick, 150); }
  // YouTube is a single-page app: re-check right after its own navigation finishes.
  if (onYouTube) document.addEventListener('yt-navigate-finish', soon);
  document.addEventListener('fullscreenchange', soon);
  window.addEventListener('popstate', soon);
  tick();
})();
