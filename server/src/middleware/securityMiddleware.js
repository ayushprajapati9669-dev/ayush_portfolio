function setSecurityHeaders(req, res, config) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-XSS-Protection', '0');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', "base-uri 'self'; frame-ancestors 'self'; object-src 'none'; form-action 'self'");

  if (config.nodeEnv === 'production' && (config.cookieSecure || req.headers['x-forwarded-proto'] === 'https')) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  const rawOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  const normalizedOrigin = rawOrigin.replace(/\/+$/, '');
  const allowedOrigins = String(config.clientOrigin || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const isDevLocalhost =
    config.nodeEnv !== 'production' &&
    Boolean(normalizedOrigin) &&
    (normalizedOrigin.startsWith('http://localhost:') || normalizedOrigin.startsWith('http://127.0.0.1:'));

  if (normalizedOrigin && (allowedOrigins.includes(normalizedOrigin) || isDevLocalhost)) {
    res.setHeader('Access-Control-Allow-Origin', rawOrigin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-CSRF-Token, Authorization');
  }
}

module.exports = { setSecurityHeaders };
