const zlib = require('zlib');

function pickResponseEncoding(req) {
  const accept = String(req?.headers?.['accept-encoding'] || '').toLowerCase();
  if (/\bbr\b/.test(accept)) return 'br';
  if (/\bgzip\b/.test(accept)) return 'gzip';
  return null;
}

function appendVaryAcceptEncoding(res) {
  const existing = res.getHeader('Vary');
  if (!existing) {
    res.setHeader('Vary', 'Accept-Encoding');
  } else if (!String(existing).toLowerCase().includes('accept-encoding')) {
    res.setHeader('Vary', `${existing}, Accept-Encoding`);
  }
}

function compressBufferSync(buf, encoding) {
  if (encoding === 'br') {
    return zlib.brotliCompressSync(buf, {
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 }
    });
  }
  return zlib.gzipSync(buf, { level: 6 });
}

function safeDecodeURIComponent(value, fallback = '') {
  if (typeof value !== 'string') return fallback;
  try {
    return decodeURIComponent(value);
  } catch (_err) {
    return fallback || value;
  }
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeXml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function getClientIp(req, config = {}) {
  const socketIp = String(req?.socket?.remoteAddress || '127.0.0.1').replace(/^::ffff:/, '');
  if (!config?.trustProxy) {
    return socketIp || '127.0.0.1';
  }
  const forwarded = req.headers?.['x-forwarded-for'];
  const firstForwarded = typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : '';
  const cfIp = typeof req.headers?.['cf-connecting-ip'] === 'string' ? req.headers['cf-connecting-ip'].trim() : '';
  const realIp = typeof req.headers?.['x-real-ip'] === 'string' ? req.headers['x-real-ip'].trim() : '';
  return (cfIp || firstForwarded || realIp || socketIp || '127.0.0.1').replace(/^::ffff:/, '');
}

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return cookies;
  cookieHeader.split(';').forEach(pair => {
    const idx = pair.indexOf('=');
    if (idx > -1) {
      const k = pair.slice(0, idx).trim();
      const rawVal = pair.slice(idx + 1).trim();
      if (k) {
        cookies[k] = safeDecodeURIComponent(rawVal, rawVal);
      }
    }
  });
  return cookies;
}

function readJsonBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let total = 0;
    let settled = false;
    let oversized = false;
    const chunks = [];
    req.on('data', chunk => {
      total += chunk.length;
      if (total > maxBytes) {
        oversized = true;
        chunks.length = 0;
        // Abort socket immediately only on extreme floods far beyond maxBytes;
        // normal over-limit requests drain so HTTP clients receive clean 413 JSON without ECONNRESET
        if (total > maxBytes * 4 && !settled) {
          settled = true;
          reject(Object.assign(new Error('Payload too large'), { statusCode: 413 }));
          req.destroy();
        }
        return;
      }
      if (!settled && !oversized) chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      if (oversized) {
        return reject(Object.assign(new Error('Payload too large'), { statusCode: 413 }));
      }
      if (chunks.length === 0) return resolve({});
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(JSON.parse(raw));
      } catch (_err) {
        reject(Object.assign(new Error('Invalid JSON request body'), { statusCode: 400 }));
      }
    });
    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (!res.getHeader('Cache-Control')) {
    res.setHeader('Cache-Control', 'no-store');
  }
  const jsonBuf = Buffer.from(JSON.stringify(payload), 'utf8');
  const encoding = pickResponseEncoding(res.req);
  if (encoding && jsonBuf.length >= 1024) {
    const compressed = compressBufferSync(jsonBuf, encoding);
    appendVaryAcceptEncoding(res);
    res.setHeader('Content-Encoding', encoding);
    res.setHeader('Content-Length', compressed.length);
    return res.end(compressed);
  }
  res.end(jsonBuf);
}

module.exports = {
  pickResponseEncoding,
  appendVaryAcceptEncoding,
  compressBufferSync,
  safeDecodeURIComponent,
  escapeHtml,
  escapeXml,
  getClientIp,
  parseCookies,
  readJsonBody,
  sendJson
};
