(() => {
  const api = globalThis.browser || chrome;
  const {safe, kind, title, clock, parse, validRange} = globalThis.AtlasCore;
  const {icon,markup} = globalThis.AtlasFace;
  const marks = {page:'Web page', video:'Video', audio:'Audio', stream:'Stream', image:'Image', file:'File'};
  const domain = url => new URL(url).hostname.replace(/^www\./,'');
  const label = url => {
    try { return decodeURIComponent(new URL(url).pathname.split('/').pop()) || domain(url); }
    catch { return domain(url); }
  };
  const media = k => ['video','audio','page','stream'].includes(k);
  const needBridge = k => ['page','stream'].includes(k);
  const describe = k => k === 'page' ? 'Public video page' : marks[k];
  async function send(action, fields = {}) {
    const response = await api.runtime.sendMessage({...fields, action});
    if (!response || response.error) throw Error(response?.error || 'Reload this page and reopen AtlasRush.');
    return response.value;
  }

  function discover(focus, hint = {}) {
    const result = new Map();
    const pageName = title(document.querySelector('meta[property="og:title"]')?.content || document.title);
    const poster = safe(document.querySelector('meta[property="og:image"]')?.content, location.href);
    function add(value, type, text, details = {}) {
      const url = safe(value, document.baseURI);
      if (!url || result.has(url) || result.size >= 150) return;
      const k = kind(url);
      result.set(url,{url, kind:k === 'stream' ? k : type || k || 'page',
        title:title(text || label(url)), ...details});
    }
    const players = [...document.querySelectorAll('video,audio')].sort((a,b) =>
      Number(a.paused) - Number(b.paused) || b.clientWidth*b.clientHeight - a.clientWidth*a.clientHeight);
    for (const player of players) {
      const watchPage = /(^|\.)(youtube\.com|youtu\.be|vimeo\.com|tiktok\.com|twitch\.tv|dailymotion\.com)$/.test(location.hostname);
      const src = watchPage ? '' : safe(player.currentSrc || player.src);
      const duration = Number.isFinite(player.duration) ? player.duration : 0;
      const info = {player, poster:player.poster || poster, duration, blocked:!!player.mediaKeys || player.duration === Infinity};
      const type = player.localName;
      add(src || location.href, src ? type : 'page', player.title || pageName, info);
      if (src && !info.blocked) for (const alt of player.querySelectorAll('source[src]')) {
        add(alt.src, type, label(alt.src), {...info, player:null});
      }
    }
    if (focus && !result.has(focus)) {
      const img = [...document.images].find(im => im.currentSrc === focus);
      add(focus, img ? 'image' : kind(focus), img?.alt || hint.title || label(focus), hint.poster ? {poster: safe(hint.poster)} : {});
    }
    for (const el of document.querySelectorAll('meta[property="og:video"],meta[property="og:video:url"],meta[property="og:audio"]')) {
      const url = safe(el.content, document.baseURI);
      if (url && kind(url)) add(url,kind(url),pageName,{poster});
    }
    for (const iframe of document.querySelectorAll('iframe[src]')) {
      if (/\/(embed|video|player)\//.test(iframe.src) || iframe.allow?.includes('autoplay'))
        add(iframe.src,'page',iframe.title || pageName);
    }
    if (!players.some(p => p.mediaKeys)) {
      for (const item of performance.getEntriesByType('resource').reverse()) {
        const k = kind(item.name);
        if (k === 'stream' || (['video','audio'].includes(k) && !/[/-](?:seg|chunk|frag|init)[-_]?\d*/i.test(item.name)))
          add(item.name,k,label(item.name));
      }
    }
    for (const el of document.querySelectorAll('a[href]')) {
      if (result.size >= 120) break;
      const k = kind(el.href);
      if (el.hasAttribute('download') || (k && k !== 'image')) add(el.href, k || 'file', el.download || el.textContent.trim() || label(el.href));
    }
    add(location.href,'page',pageName,{poster});
    if (poster) add(poster,'image',pageName + ' • Cover');
    for (const img of document.images) {
      if (result.size >= 150) break;
      if (img.naturalWidth >= 360 && img.naturalHeight >= 180) add(img.currentSrc || img.src,'image',img.alt || '');
    }
    return [...result.values()].sort((a,b) => Number(b.url === focus) - Number(a.url === focus));
  }

  globalThis.atlasShow = function(focus, hint = {}) {
    if (globalThis.atlasClose) {
      globalThis.atlasClose();
      if (!focus) return;
    }
    const sources = discover(focus, hint || {});
    if (!sources.length) return;
    const host = document.createElement('div');
    const root = host.attachShadow({mode:'closed'});
    root.innerHTML = markup;
    const $ = selector => root.querySelector(selector);
    const dialog = $('dialog');
    const logo = $('.logo');
    const logoContext = logo.getContext('2d');
    logoContext.fillStyle = '#EEE7E3';
    logoContext.font = 'bold 96px Arial';
    logoContext.fillText('AR', 18, 100);
    // Decode locally so the page's image policy never needs an exception.
    const bytes = Uint8Array.from(atob(globalThis.AtlasBadge),c=>c.charCodeAt(0));
    createImageBitmap(new Blob([bytes],{type:'image/webp'})).then(bmp=>{
      logoContext.clearRect(0,0,192,126);
      logoContext.drawImage(bmp,0,0);
      bmp.close();
    }).catch(()=>{});
    document.documentElement.append(host);
    let current, clip, start, end, library = [], view = 'editor', bridge, preview, polling, busy = false;
    let settings = {destinationMode:'default', customPath:'', display:'Downloads/AtlasRush'};
    let invalidField = null;
    const initialUrl = location.href;
    const notice = (msg = '', error = false) => {
      $('#notice').textContent = msg;
      $('#notice').className = error ? 'error' : '';
      $('#notice').hidden = !msg;
    };
    const guard = fn => async event => {
      if (!event.isTrusted) return;
      try { await fn(event); } catch (e) { notice(e.message, true); }
    };
    const on = (selector, fn, type = 'click') => $(selector).addEventListener(type, guard(fn));

    let original, position = 0, stripPlayer, seekTask = 0, loadingListener;
    function updatePosition(t) {
      const max = current.duration || Math.max(end,60);
      position = Math.max(0,Math.min(t || 0, max));
      const offset = (position/max*100) + '%';
      $('#seek').max = max;
      $('#seek').value = position;
      $('#seek').style.setProperty('--seek',offset);
      $('#position').textContent = clock(position);
      $('#length').textContent = clock(current.duration);
      $('.transport').hidden = !(current.player && current.duration && !current.blocked);
      $('.timeline').style.setProperty('--at', offset);
      $('#playhead').hidden = !current.player;
    }
    function stopPreview() {
      if (!preview) return;
      clearInterval(preview.id);
      preview.player.pause();
      preview = null;
      $('#play').classList.remove('playing');
      $('#play').innerHTML = icon('play');
      $('#play').setAttribute('aria-label','Preview selection');
    }
    function releasePlayer() {
      stopPreview();
      clearTimeout(seekTask);
      if (stripPlayer) {
        stripPlayer.onseeked = null;
        stripPlayer.removeAttribute('src');
        stripPlayer.load();
        stripPlayer = null;
      }
      if (!original) return;
      const {player,time,paused,src} = original;
      original = null;
      player.removeEventListener('seeked',frame);
      player.removeEventListener('loadedmetadata',loadingListener);
      if (player.isConnected && player.currentSrc === src && location.href === initialUrl) {
        if (Number.isFinite(player.duration) && Math.abs(time-player.currentTime) > .01) player.currentTime = time;
        if (!paused) player.play().catch(() => {});
      }
    }
    function seek(t) {
      stopPreview();
      updatePosition(t);
      clearTimeout(seekTask);
      const p = current.player;
      if (p && !current.blocked && current.duration) {
        seekTask = setTimeout(() => {
          if (p.isConnected && p === current.player && !p.mediaKeys) p.currentTime = position;
        },70);
      }
    }
    function filmstrip() {
      const c = $('#strip'), player = current.player;
      if (!clip || stripPlayer || !c.hidden || !player?.videoWidth || !current.duration ||
          current.kind !== 'video' || current.blocked || current.duration > 600 ||
          new URL(current.url).origin !== location.origin || player.srcObject) return;
      // Sample a detached, muted player for short same-origin files only.
      // Never seek the viewer's player to generate thumbnails.
      const p = document.createElement('video');
      stripPlayer = p;
      p.muted = true;
      p.preload = 'metadata';
      const ctx = c.getContext('2d');
      const count = 9, w = 104, h = 92;
      c.width = count*w;
      c.height = h;
      let i = 0;
      const step = () => {
        if (stripPlayer !== p) return;
        if (i === count) {
          c.hidden = false;
          p.onseeked = null;
          p.removeAttribute('src');
          p.load();
          stripPlayer = null;
          return;
        }
        p.currentTime = (i+.5)*current.duration/count;
      };
      p.onloadedmetadata = step;
      p.onseeked = () => {
        if (stripPlayer !== p || !p.videoWidth) return;
        const factor = Math.max(w/p.videoWidth,h/p.videoHeight);
        ctx.drawImage(p,(p.videoWidth-w/factor)/2,(p.videoHeight-h/factor)/2,
          w/factor,h/factor,i*w,0,w,h);
        ctx.fillStyle = '#0003';
        ctx.fillRect(i*w,0,2,h);
        i++;
        step();
      };
      p.src = current.url;
    }
    function close() {
      releasePlayer();
      clearInterval(polling);
      if (dialog.open) dialog.close();
      host.remove();
      delete globalThis.atlasClose;
    }
    globalThis.atlasClose = close;
    on('#close', close);
    dialog.addEventListener('cancel', e => {e.preventDefault(); close();});
    dialog.addEventListener('keydown', e => e.stopPropagation());
    dialog.addEventListener('click', e => {
      if (e.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
    });
    function frame() {
      const p = current.player, canvas = $('#frame');
      if (!p?.videoWidth || p.readyState < 2 || current.blocked) return;
      const width = Math.min(1100,p.videoWidth);
      const height = Math.round(width * p.videoHeight / p.videoWidth);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      canvas.getContext('2d').drawImage(p,0,0,canvas.width,canvas.height);
      canvas.hidden = false;
      $('img').hidden = true;
      $('.art').setAttribute('hidden','');
    }
    async function play() {
      if (preview) return stopPreview();
      const player = current.player;
      if (!player || current.blocked || !player.isConnected) return;
      if (clip && !inputRange()) return;
      clearTimeout(seekTask);
      const state = {player};
      preview = state;
      if (clip) player.currentTime = start;
      else if (current.duration && position >= current.duration - .1) player.currentTime = 0;
      else if (current.duration) player.currentTime = position;
      $('#play').setAttribute('aria-label','Pause preview');
      $('#play').classList.add('playing');
      $('#play').innerHTML = icon('pause');
      try { await player.play(); } catch { stopPreview(); throw Error('Start playback on the page first.'); }
      if (preview !== state) return;
      state.id = setInterval(() => {
        if (player.ended || player.paused || !player.isConnected || (clip && player.currentTime >= end)) {
          stopPreview();
          if (clip) seek(start);
        }
        else {
          frame();
          updatePosition(player.currentTime);
        }
      }, 50);
    }
    on('#seek',e=>seek(Number(e.target.value)),'input');
    on('#about',()=>send('guide'));
    on('#quick',()=>setMode(true));
    on('#paste',()=>{switchTo('sources');$('#link').focus();});
    function updateSaved() {
      const saved = library.some(x => x.url === current.url);
      $('#collect').classList.toggle('on',saved);
      $('#collect span').textContent = saved ? 'Saved' : 'Collect';
      $('#collect').title = saved ? 'Remove from saved links' : 'Collect this link';
      $('#collect').setAttribute('aria-label',$('#collect').title);
      $('#collect').setAttribute('aria-pressed',String(saved));
    }
    function updateStatus() {
      const required = needBridge(current.kind) || clip || $('#format').value === 'mp3';
      const missing = required && !bridge;
      const blocked = current.blocked || current.player?.mediaKeys;
      $('#download').disabled = !!blocked || busy || (required && bridge === undefined);
      $('#download span').textContent = blocked ? 'Unavailable' : busy ? 'Preparing…' :
        missing && bridge !== undefined ? 'Set up Bridge' : clip ? 'Download clip' : 'Download';
      $('#note').hidden = !(blocked || (missing && bridge === null));
      $('#setup').hidden = !!blocked;
      $('#note span').textContent = blocked ? 'Live or protected playback is unsupported.' :
        'Clips, streams and audio conversion use the free local Bridge.';
    }

    function sync() {
      invalidField = null;
      const max = current.duration || Math.max(60,end);
      const size = clip ? end-start : current.duration;
      for (const [id,t] of [['start',start],['end',end],['duration',size]]) {
        const input = $('#'+id);
        input.value = t || id !== 'duration' ? clock(t,true) : media(current.kind) ? 'Full length' : marks[current.kind];
        input.classList.toggle('long',input.value.length>7);
        input.classList.toggle('longer',input.value.length>9);
      }
      for (const [id, value] of [['in',start],['out',end]]) {
        $('#'+id).max = max;
        $('#'+id).value = value;
        $('#'+id).setAttribute('aria-valuetext',clock(value,true));
        $('.timeline').style.setProperty(id === 'in' ? '--a' : '--b', (value / max * 100) + '%');
      }
      const ratio = clip ? (end - start)/max : 1;
      $('.arc').setAttribute('stroke-dasharray',`${ratio*100} 100`);
      $('.arc').setAttribute('transform',`rotate(${(clip ? start/max*360 : 0)-90} 80 80)`);
      $('.needle').style.transform = `rotate(${clip ? end/max*360 : 60}deg)`;
      const lengths = !current.duration || current.duration >= 60 ? [15,30,60] :
        current.duration >= 30 ? [5,15,30] : current.duration >= 15 ? [5,10,15] : [1,3,5];
      for (const [i,b] of [...root.querySelectorAll('[data-seconds]')].entries()) {
        b.dataset.seconds = lengths[i];
        b.textContent = lengths[i] === 60 ? '1m' : lengths[i]+'s';
        b.setAttribute('aria-pressed',String(Math.abs(size - Number(b.dataset.seconds)) < .001));
        b.hidden = !!current.duration && Number(b.dataset.seconds) > current.duration+.001;
      }
      $('#scale').replaceChildren(...[0,.25,.5,.75,1].map(n=>element('span','',clock(n*max,max<20))));
      updatePosition(position);
    }
    function inputRange(changed = invalidField) {
      const a = parse($('#start').value);
      let b = parse($('#end').value);
      if (changed === 'duration') b = a + parse($('#duration').value);
      if (changed === 'start' && a >= b) b = Math.min(current.duration || 86400,a+end-start);
      if (!validRange(a,b,current.duration)) {
        invalidField = changed;
        notice('Use seconds or hh:mm:ss. End must follow start and fit within the media.',true);
        return false;
      }
      start = a; end = b;
      if (changed === 'start') seek(a);
      if (changed === 'end') seek(Math.max(a,b-.06));
      notice();
      sync();
      return true;
    }
    function setMode(value) {
      stopPreview();
      clip = value;
      $('#format').options[0].textContent = needBridge(current.kind) ? 'Best quality' :
        clip ? (current.kind === 'audio' ? 'MP3 audio' : 'MP4 video') : 'Original';
      $('#format').hidden = !media(current.kind) || !!current.blocked || (clip && current.kind === 'audio');
      $('.format').hidden = $('#format').hidden;
      $('.options').classList.toggle('clipping',clip);
      $('.options').classList.toggle('simple',!media(current.kind) || !!current.blocked);
      $('#range').hidden = $('.presets').hidden = $('.fields').hidden = !clip;
      $('#duration').readOnly = !clip;
      $('#duration-label').textContent = media(current.kind) ? (clip ? 'Clip duration' : 'Duration') : 'File type';
      $('#quick').hidden = clip || !media(current.kind) || !!current.blocked;
      if (clip) filmstrip();
      $('#full').setAttribute('aria-pressed',String(!clip));
      $('#clip').setAttribute('aria-pressed',String(clip));
      sync();
      updateStatus();
      notice();
    }
    function select(item) {
      releasePlayer();
      current = item;
      position = 0;
      $('#strip').hidden = true;
      const {url, kind:k, player, duration, poster} = item;
      start = 0;
      end = Math.min(duration || 30,30);
      if (player && !item.blocked) {
        original = {player,paused:player.paused,time:player.currentTime,src:player.currentSrc};
        position = player.currentTime;
        player.pause();
        player.addEventListener('seeked',frame);
        loadingListener = () => {
          if (!Number.isFinite(player.duration) || current !== item) return;
          current.duration = player.duration;
          end = Math.min(end,current.duration);
          frame();sync();filmstrip();
        };
        player.addEventListener('loadedmetadata',loadingListener);
      }
      $('#title').textContent = item.title;
      $('#title').title = item.title;
      $('#host span').textContent = domain(url);
      $('#host').title = url;
      $('#sources span').textContent = sources.length + (sources.length === 1 ? ' source' : ' sources');
      const resolution = player?.videoHeight ? '  ·  ' + player.videoHeight + 'p' : '';
      $('#type').innerHTML = icon(player ? player.localName : k);
      $('#type').append((player ? marks[player.localName] : marks[k]) + resolution);
      $('#play').hidden = !player || !!item.blocked;
      $('#now').hidden = !player || !duration;
      $('#frame').hidden = true;
      $('.art').removeAttribute('hidden');
      const img = $('img');
      img.hidden = true;
      img.removeAttribute('src');
      const src = k === 'image' ? url : safe(poster);
      if (src) {
        img.onload = () => {
          if (current === item && $('#frame').hidden) { img.hidden = false; $('.art').setAttribute('hidden',''); }
        };
        img.src = src;
      }
      frame();
      $('.controls').hidden = !media(k) || !!item.blocked;
      $('#full span').textContent = k === 'audio' ? 'Full audio' : 'Full video';
      $('#format').hidden = !media(k) || !!item.blocked;
      for (const o of $('#format').options) o.hidden = !needBridge(k) && /^\d/.test(o.value);
      $('#format').options[0].textContent = needBridge(k) ? 'Best quality' : 'Original';
      $('#format').value = 'best';
      updateSaved();
      setMode(false);
      switchTo('editor');
    }
    on('#play', play);
    on('#clip', () => setMode(true));
    on('#full', () => setMode(false));
    on('#format', updateStatus,'change');
    for (const id of ['start','end','duration']) {
      on('#' + id, () => { stopPreview(); inputRange(id); },'change');
      on('#' + id, event => { if (event.key === 'Enter') event.target.blur(); },'keydown');
    }
    function move(which, value) {
      stopPreview();
      if (which === 'in') start = Math.max(0, Math.min(value,end - 0.11));
      else end = Math.min(current.duration || 86400, Math.max(value,start + 0.11));
      seek(which === 'in' ? start : Math.max(start,end-.06));
      notice();
      sync();
    }
    for (const id of ['in','out']) on('#' + id, event => move(id, Number(event.target.value)), 'input');
    on('.timeline', e => {
      if (e.target.localName === 'input') return;
      const rect = $('.timeline').getBoundingClientRect();
      const t = Math.round((e.clientX-rect.x)/rect.width*Number($('#in').max)*100)/100;
      move(Math.abs(t-start) < Math.abs(t-end) ? 'in' : 'out', t);
    });
    on('#now', () => {
      const t = Math.round(position * 100)/100;
      const size = end - start;
      stopPreview();
      start = Math.min(t,Math.max(0,(current.duration || 86400) - 0.11));
      end = Math.min(start + size,current.duration || 86400);
      sync();
    });
    for (const button of root.querySelectorAll('[data-seconds]')) {
      button.addEventListener('click',guard(() => {
        stopPreview();
        const seconds = Number(button.dataset.seconds);
        if (current.duration && start+seconds > current.duration) start = Math.max(0,current.duration-seconds);
        end = Math.min(start+seconds,current.duration || 86400);
        seek(start);
        sync(); notice();
      }));
    }
    on('#copy', async () => {
      try { await navigator.clipboard.writeText(current.url); }
      catch {
        const field = document.createElement('textarea');
        field.value = current.url;
        dialog.append(field);
        field.select();
        const ok = document.execCommand('copy');
        field.remove();
        if (!ok) throw Error('Clipboard unavailable on this page.');
      }
      notice('Source link copied.');
    });
    async function toggle(item) {
      library = await send('toggle',{url:item.url, title:item.title, kind:item.kind});
      updateSaved();
    }
    on('#collect', async () => {
      await toggle(current);
      notice($('#collect').classList.contains('on') ? 'Link saved on this device.' : 'Removed from saved links.');
    });
    function renderDestination() {
      const mode = settings.destinationMode || 'default';
      $('#dest-label').textContent = settings.display || 'Downloads/AtlasRush';
      $('#dest-btn').title = 'Save location: ' + (settings.display || 'Downloads/AtlasRush');
      $('#dest-default').setAttribute('aria-pressed', String(mode === 'default'));
      $('#dest-custom').setAttribute('aria-pressed', String(mode === 'custom'));
      $('#dest-ask').setAttribute('aria-pressed', String(mode === 'ask'));
      $('#dest-form').hidden = mode !== 'custom';
      $('#dest-browse').hidden = !bridge;
      if (mode === 'custom' && document.activeElement !== $('#dest-input')) {
        $('#dest-input').value = settings.customPath || '';
      }
      $('#dest-hint').textContent = mode === 'ask'
        ? 'Asks where to save each download.'
        : mode === 'custom'
          ? 'Enter a subfolder inside Downloads or a full local path. Full paths outside Downloads prompt for browser downloads.'
          : 'Saves automatically to Downloads/AtlasRush with the AtlasRush Windows folder icon.';
    }
    on('#dest-btn', () => {
      const panel = $('#dest-panel');
      panel.hidden = !panel.hidden;
      $('#dest-btn').setAttribute('aria-expanded', String(!panel.hidden));
      if (!panel.hidden) renderDestination();
    });
    on('#dest-default', async () => {
      settings = await send('setSettings', {destinationMode:'default', customPath:''});
      renderDestination();
      notice('Saving to Downloads/AtlasRush.');
    });
    on('#dest-custom', () => {
      settings = {...settings, destinationMode:'custom'};
      renderDestination();
      $('#dest-input').focus();
    });
    on('#dest-ask', async () => {
      settings = await send('setSettings', {destinationMode:'ask'});
      renderDestination();
      notice('AtlasRush will ask where to save each download.');
    });
    on('#dest-form', async e => {
      e.preventDefault();
      settings = await send('setSettings', {destinationMode:'custom', customPath:$('#dest-input').value});
      renderDestination();
      notice('Save location updated to ' + settings.display + '.');
    }, 'submit');
    on('#dest-browse', async () => {
      const res = await send('pickFolder');
      if (res?.canceled) return;
      if (res?.settings) {
        settings = res.settings;
        renderDestination();
        notice('Save location updated to ' + settings.display + '.');
      }
    });
    on('#dest-open', async () => {
      await send('openFolder');
    });
    on('#setup', () => send('guide'));
    on('#download', async () => {
      if (busy || current.blocked || current.player?.mediaKeys) return;
      stopPreview();
      if (clip && !inputRange()) return;
      const format = $('#format').value;
      const native = clip || needBridge(current.kind) || format === 'mp3';
      if (native && !bridge) return send('guide');
      if (current.player && (!current.player.isConnected || location.href.split('#')[0] !== initialUrl.split('#')[0]))
        throw Error('The page changed. Reopen AtlasRush.');
      busy = true;
      updateStatus();
      try {
        const result = await send('save',{url:current.url, title: current.title, native, direct: !needBridge(current.kind),
          format:clip && current.kind === 'audio' ? 'mp3' : format, clip, start, end, duration:current.duration});
        if (result?.canceled) {
          notice('Download canceled.');
          return;
        }
        switchTo('jobs');
      } finally {
        busy = false;
        updateStatus();
      }
    });

    function element(tag, cls, text) {
      const el = document.createElement(tag);
      el.className = cls;
      if (text) el.textContent = text;
      return el;
    }
    function listRow(row, jobs, saved) {
      const item = element('div','item');
      const badge = element('div','badge ' + (row.status || ''));
      const jobIcon = row.status === 'complete' ? 'check' :
        ['failed','interrupted'].includes(row.status) ? 'alert' : 'download';
      badge.innerHTML = icon(jobs ? jobIcon : row.kind);
      const info = element('div','fill');
      const subtitle = jobs ? row.status + (row.pct != null && row.status === 'running' ? ' · ' + row.pct + '%' : '') +
        (row.detail ? ' • ' + row.detail : '') : describe(row.kind) + '  ·  ' + domain(row.url);
      const subCls = jobs && ['failed','interrupted'].includes(row.status) ? 'sub error' : 'sub';
      info.append(element('h3','ellipsis',row.title), element('p',subCls,subtitle));
      info.title = row.path || row.url || row.title;
      if (jobs && row.status === 'running') {
        const bar = element('progress','');
        bar.max = 100;
        if (row.pct !== null) bar.value = row.pct;
        info.append(bar);
      }
      const buttons = element('div','actions');
      const action = (text, fn) => {
        const b = element('button',text === 'Select' ? 'pick' : '',text);
        b.addEventListener('click',guard(fn));
        buttons.append(b);
      };
      if (jobs) {
        const control = (command, text) => action(text, async () => {
          await send('control',{command,id:row.id});
          await renderList();
        });
        if (row.status === 'running' && !row.native) control('pause','Pause');
        if (row.status === 'paused') control('resume','Resume');
        if (['running','paused'].includes(row.status)) control('cancel','Cancel');
        if (row.status === 'complete' && ((row.native && row.path) || (!row.native && row.exists !== false))) control('show','Show');
        if (['failed','interrupted','canceled'].includes(row.status) && row.request) {
          action('Retry', async () => {
            await send('retry', {id: row.id});
            await renderList();
          });
        }
      } else {
        if (saved) action('Remove',async () => {await toggle(row); renderList();});
        action('Select',() => select(sources.find(s => s.url === row.url) || row));
      }
      item.append(badge,info,buttons);
      return item;
    }
    let lastRender = '';
    async function renderList() {
      const mode = view;
      const rows = mode === 'jobs' ? await send('jobs') : mode === 'saved' ? library : sources;
      if (mode !== view) return;
      const fingerprint = mode === 'jobs' ? JSON.stringify(rows) : '';
      if (fingerprint && fingerprint === lastRender) return;
      lastRender = fingerprint;
      $('#items').replaceChildren(...rows.map(row => listRow(row,mode === 'jobs',mode === 'saved')));
      if (!rows.length) {
        const empty = element('div','empty');
        empty.innerHTML = icon(mode==='jobs'?'download':'saved');
        empty.append(element('h3','',mode==='jobs'?'No transfers yet':'No saved links'),
          element('p','',mode==='jobs'?'Your AtlasRush downloads appear here for this session.' :
            'Use the bookmark beside a title to keep it on this device.'));
        $('#items').append(empty);
      }
      $('#clear').hidden = mode !== 'jobs' || !rows.some(row => !['running','paused'].includes(row.status));
    }
    function switchTo(mode) {
      stopPreview();
      notice();
      clearInterval(polling);
      view = mode;
      lastRender = '';
      dialog.scrollTop = 0;
      $('#editor').hidden = mode !== 'editor';
      $('#paste').hidden = mode === 'sources';
      $('#list').hidden = $('#back').hidden = mode === 'editor';
      for (const id of ['saved','jobs']) $('#' + id).classList.toggle('on',id === mode);
      if (mode === 'editor') return;
      $('#heading').textContent = {jobs:'Downloads',saved:'Saved links',sources:'Sources'}[mode];
      $('#add').hidden = mode !== 'sources';
      const refresh = () => renderList().catch(e => notice(e.message,true));
      refresh();
      if (mode === 'jobs') polling = setInterval(refresh,800);
    }
    for (const id of ['saved','jobs','sources']) on('#' + id, () => switchTo(id === view ? 'editor' : id));
    on('#back', () => switchTo('editor'));
    on('#clear', async () => {await send('clear'); renderList();});
    on('#add', e => {
      e.preventDefault();
      const url = safe($('#link').value.trim());
      if (!url) throw Error('Enter a full http or https link.');
      const mode = $('#mode').value;
      const item = {url,kind:mode === 'auto' ? kind(url) || 'page' : mode,title:label(url)};
      sources.unshift(item);
      $('#link').value = '';
      select(item);
    }, 'submit');
    select(sources[0]);
    dialog.showModal();
    dialog.tabIndex = -1;
    dialog.focus({preventScroll:true});
    send('collection').then(list => {library = list; updateSaved(); if (view === 'saved') renderList();}).catch(e=>notice(e.message,true));
    send('getSettings').then(s => { if (s) { settings = s; renderDestination(); } }).catch(() => {});
    send('check').then(result => {bridge = result; updateStatus(); renderDestination();}).catch(() => {bridge = null; updateStatus(); renderDestination();});
  };
})();
