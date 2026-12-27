// Pure helpers shared by the isolated page script, background worker, options page and tests.
(() => {
  const DEFAULT_SUBFOLDER = 'AtlasRush';
  const RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;
  const INVALID_PATH_CHARS = /[<>:"|?*]/;
  const CONTROL_CHARS = /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/;
  const types = {
    video: 'mp4 m4v mkv webm mov ogv avi mpg mpeg flv',
    audio: 'mp3 wav m4a aac ogg oga flac opus',
    image: 'jpg jpeg png webp gif avif bmp',
    stream: 'm3u8 mpd',
    file: 'pdf zip rar 7z tar gz tgz bz2 xz csv epub srt vtt doc docx xls xlsx ppt pptx iso'
  };
  const errorMessages = {
    FILE_ACCESS_DENIED: 'Could not write to the destination folder (access denied).',
    FILE_NO_SPACE: 'Not enough disk space in the destination folder.',
    FILE_NAME_TOO_LONG: 'Destination path or file name is too long.',
    FILE_TOO_LARGE: 'File is too large for the destination drive.',
    FILE_VIRUS_INFECTED: 'Download was blocked by security software.',
    FILE_TRANSIENT_ERROR: 'Temporary file error while saving. Try again.',
    FILE_BLOCKED: 'Download was blocked by browser or system policy.',
    FILE_SECURITY_CHECK_FAILED: 'Security check failed for this file.',
    FILE_TOO_SHORT: 'Download ended before the full file was received.',
    FILE_FAILED: 'Could not save the file to the destination folder.',
    NETWORK_FAILED: 'Network error while downloading.',
    NETWORK_TIMEOUT: 'Download timed out. Check your connection and retry.',
    NETWORK_DISCONNECTED: 'Connection was lost during download.',
    NETWORK_SERVER_DOWN: 'The media server is currently unreachable.',
    NETWORK_INVALID_REQUEST: 'The server rejected the download request.',
    SERVER_FAILED: 'The server failed while sending this file.',
    SERVER_NO_RANGE: 'The server does not support resuming this download.',
    SERVER_BAD_CONTENT: 'The file was not found or returned invalid content.',
    SERVER_UNAUTHORIZED: 'This file requires sign-in or authorization.',
    SERVER_CERT_PROBLEM: 'The site has an invalid security certificate.',
    SERVER_FORBIDDEN: 'The server denied access to this file (403).',
    SERVER_UNREACHABLE: 'The server could not be reached.',
    SERVER_CONTENT_LENGTH_MISMATCH: 'The downloaded file size did not match the server.',
    USER_CANCELED: 'Canceled',
    USER_SHUTDOWN: 'Interrupted when the browser closed.',
    CRASH: 'Download stopped unexpectedly.'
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
  function validateSegment(segment) {
    if (!segment || segment === '.' || segment === '..') return 'Destination contains an invalid folder name.';
    if (INVALID_PATH_CHARS.test(segment) || /[ .]$/.test(segment)) return 'Destination contains unsupported path characters.';
    if (RESERVED_NAMES.test(segment)) return 'Destination uses a reserved Windows folder name.';
    return '';
  }
  function relativeToDownloads(absPath, downloadsDir) {
    if (!downloadsDir || typeof downloadsDir !== 'string') return '';
    const normAbs = absPath.replace(/\\/g, '/').replace(/\/+$/, '');
    const normBase = downloadsDir.replace(/\\/g, '/').replace(/\/+$/, '');
    if (!normBase) return '';
    const win = /^[a-zA-Z]:/.test(normBase);
    const a = win ? normAbs.toLowerCase() : normAbs;
    const b = win ? normBase.toLowerCase() : normBase;
    if (a === b) return '';
    if (a.startsWith(b + '/')) return normAbs.slice(normBase.length + 1);
    return '';
  }
  function normalizeDestination(input, downloadsDir = '') {
    if (input == null || String(input).trim() === '') {
      return {
        valid: true, kind: 'default', value: '', browserSubfolder: DEFAULT_SUBFOLDER,
        display: 'Downloads/' + DEFAULT_SUBFOLDER, error: ''
      };
    }
    const raw = String(input).trim();
    if (raw.length > 240 || CONTROL_CHARS.test(raw)) {
      return { valid: false, kind: 'invalid', value: raw, browserSubfolder: '', display: raw, error: 'Destination path is invalid or too long.' };
    }
    if (raw.startsWith('\\\\') || raw.startsWith('//')) {
      return { valid: false, kind: 'invalid', value: raw, browserSubfolder: '', display: raw, error: 'Network paths are not supported. Choose a local folder.' };
    }
    if (/^[a-zA-Z]:(?![\\/])/.test(raw)) {
      return { valid: false, kind: 'invalid', value: raw, browserSubfolder: '', display: raw, error: 'Use a full folder path or a subfolder name.' };
    }
    const isWinAbs = /^[a-zA-Z]:[\\/]/.test(raw);
    const isUnixAbs = raw.startsWith('/');
    if (isWinAbs || isUnixAbs) {
      const rest = isWinAbs ? raw.slice(3) : raw.slice(1);
      const parts = rest.split(/[\\/]+/).filter(Boolean);
      for (const part of parts) {
        const err = validateSegment(part);
        if (err) return { valid: false, kind: 'invalid', value: raw, browserSubfolder: '', display: raw, error: err };
      }
      const rel = relativeToDownloads(raw, downloadsDir);
      const cleaned = isWinAbs ? raw.slice(0, 2) + '\\' + parts.join('\\') : '/' + parts.join('/');
      return {
        valid: true, kind: 'absolute', value: cleaned, browserSubfolder: rel,
        display: rel ? 'Downloads/' + rel : cleaned, error: ''
      };
    }
    let relRaw = raw.replace(/\\/g, '/').replace(/^~\/Downloads\/?/i, '').replace(/^Downloads\/?/i, '').replace(/^\/+|\/+$/g, '');
    if (!relRaw) {
      return {
        valid: true, kind: 'default', value: '', browserSubfolder: DEFAULT_SUBFOLDER,
        display: 'Downloads/' + DEFAULT_SUBFOLDER, error: ''
      };
    }
    const parts = relRaw.split('/').filter(Boolean);
    for (const part of parts) {
      const err = validateSegment(part);
      if (err) return { valid: false, kind: 'invalid', value: raw, browserSubfolder: '', display: raw, error: err };
    }
    const joined = parts.join('/');
    return {
      valid: true, kind: joined.toLowerCase() === DEFAULT_SUBFOLDER.toLowerCase() ? 'default' : 'relative',
      value: joined, browserSubfolder: joined, display: 'Downloads/' + joined, error: ''
    };
  }
  function sanitizeFilename(name, fallback = DEFAULT_SUBFOLDER) {
    const base = String(name || '').split(/[\\/]/).pop() || '';
    const cleaned = base.replace(/[\x00-\x1f\x7f<>:"/\\|?*\u202a-\u202e\u2066-\u2069]/g, ' ')
      .replace(/\s+/g, ' ').trim().replace(/^[ .]+|[ .]+$/g, '');
    if (!cleaned || RESERVED_NAMES.test(cleaned)) return fallback;
    if (cleaned.length <= 120) return cleaned;
    const dot = cleaned.lastIndexOf('.');
    if (dot > 0 && cleaned.length - dot <= 10) {
      const ext = cleaned.slice(dot);
      return cleaned.slice(0, 120 - ext.length).replace(/[ .]+$/, '') + ext;
    }
    return cleaned.slice(0, 120).replace(/[ .]+$/, '') || fallback;
  }
  function buildBrowserPath(subfolder, filename) {
    const cleanFile = sanitizeFilename(filename, DEFAULT_SUBFOLDER);
    const dest = normalizeDestination(subfolder);
    const folder = dest.valid && dest.browserSubfolder ? dest.browserSubfolder : DEFAULT_SUBFOLDER;
    return folder + '/' + cleanFile;
  }
  function formatDownloadError(code) {
    if (!code) return '';
    return errorMessages[code] || `Download failed (${code}).`;
  }
  function displayDestination(settings) {
    if (!settings || settings.destinationMode === 'default') return 'Downloads/' + DEFAULT_SUBFOLDER;
    if (settings.destinationMode === 'ask') return 'Ask every time';
    const dest = normalizeDestination(settings.customPath, settings.downloadsDir || '');
    return dest.valid ? dest.display : 'Downloads/' + DEFAULT_SUBFOLDER;
  }

  globalThis.AtlasCore = {
    DEFAULT_SUBFOLDER, safe, kind, clock, parse, validRange, title,
    normalizeDestination, sanitizeFilename, buildBrowserPath, formatDownloadError, displayDestination
  };
})();
