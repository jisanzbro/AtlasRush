// Pure helpers shared by the isolated page script and tests.
(() => {
  const types = {
    video: 'mp4 m4v mkv webm mov ogv avi mpg mpeg flv',
    audio: 'mp3 wav m4a aac ogg oga flac opus',
    image: 'jpg jpeg png webp gif avif bmp',
    stream: 'm3u8 mpd',
    file: 'pdf zip rar 7z tar gz tgz bz2 xz csv epub srt vtt doc docx xls xlsx ppt pptx iso'
  };
  function safe(value, base) {
    if (!value || typeof value !== 'string' || value.length > 8192) return '';
    try {
      const u = new URL(value, base);
      if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password) return '';
      return u.href;
    } catch { return ''; }
  }
  function kind(url) {
    if (!safe(url)) return '';
    const ext = new URL(url).pathname.split('/').pop().split('.').pop().toLowerCase();
    return Object.keys(types).find(k => types[k].split(' ').includes(ext)) || '';
  }
  const clock = (time, fraction = false) => {
    if (!Number.isFinite(time) || time < 0) return '–:––';
    const t = Math.round(time * 1000);
    const pad = n => String(Math.floor(n)).padStart(2, '0');
    return (t >= 3600000 ? Math.floor(t / 3600000) + ':' : '') +
      pad(t / 60000 % 60) + ':' + pad(t / 1000 % 60) +
      (fraction && t % 1000 ? '.' + String(t % 1000).padStart(3, '0').replace(/0+$/, '') : '');
  };
  function parse(input) {
    const text = String(input).trim();
    if (!/^\d+(?::\d{1,2}){0,2}(?:\.\d{1,3})?$/.test(text)) return NaN;
    const parts = text.split(':').map(Number);
    if (parts.slice(1).some(n => n >= 60)) return NaN;
    return parts.reduce((result, part) => result * 60 + part, 0);
  }
  function validRange(start, end, duration) {
    return Number.isFinite(start) && Number.isFinite(end) && start >= 0 &&
      end - start >= 0.1 && end <= (duration || 86400) + 0.0005 && end <= 86400;
  }
  function title(text) {
    return String(text || '').replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, 180) || 'Untitled';
  }
  globalThis.AtlasCore = {safe, kind, clock, parse, validRange, title};
})();
