/**
 * Google Gemini REST API Client (Zero external SDK dependency, Node native fetch)
 * Handles timeouts, optional multimodal image inlineData, and resilient JSON parsing.
 */

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

function resolveGeminiConfig(customConfig = {}) {
  const apiKey = (customConfig.geminiApiKey !== undefined ? customConfig.geminiApiKey : (process.env.GEMINI_API_KEY || '')).trim();
  const model = (customConfig.geminiModel || process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
  return { apiKey, model };
}

function isGeminiConfigured(customConfig = {}) {
  return Boolean(resolveGeminiConfig(customConfig).apiKey);
}

function parseImageDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif)|application\/pdf)(?:;[a-zA-Z0-9=+-]+)*;base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) return null;
  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const data = match[2];
  if (data.length > 8 * 1024 * 1024) return null;
  return { mimeType, data };
}

function extractJsonObject(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) return null;
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch (_e) {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
      } catch (_nestedErr) {
        return null;
      }
    }
    return null;
  }
}

async function callGemini({
  systemInstruction = '',
  prompt = '',
  imageDataUrl = '',
  expectJson = false,
  temperature = 0.45,
  maxOutputTokens = 1024,
  timeoutMs = 12000,
  config = {}
}) {
  const { apiKey, model } = resolveGeminiConfig(config);
  if (!apiKey) {
    return { ok: false, reason: 'not_configured' };
  }
  if (typeof fetch !== 'function') {
    return { ok: false, reason: 'fetch_unavailable' };
  }

  const parts = [];
  if (prompt) {
    parts.push({ text: String(prompt) });
  }
  const inlineImage = parseImageDataUrl(imageDataUrl);
  if (inlineImage) {
    parts.push({ inlineData: inlineImage });
  }
  if (parts.length === 0) {
    return { ok: false, reason: 'empty_prompt' };
  }

  const payload = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature,
      maxOutputTokens,
      ...(expectJson ? { responseMimeType: 'application/json' } : {})
    }
  };

  if (systemInstruction) {
    payload.systemInstruction = { parts: [{ text: String(systemInstruction) }] };
  }

  const maxAttempts = 2;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const endpoint = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal
      });

      if (!response.ok) {
        const isTransient = response.status === 503 || response.status === 429;
        if (isTransient && attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 350));
          continue;
        }
        return { ok: false, reason: `http_${response.status}` };
      }

      const data = await response.json();
      const candidateParts = data?.candidates?.[0]?.content?.parts || [];
      const text = candidateParts
        .map((p) => (typeof p?.text === 'string' ? p.text : ''))
        .join('\n')
        .trim();

      if (!text) {
        return { ok: false, reason: 'empty_response' };
      }

      if (expectJson) {
        const json = extractJsonObject(text);
        if (!json || typeof json !== 'object') {
          return { ok: false, reason: 'invalid_json', text };
        }
        return { ok: true, text, json, model };
      }

      return { ok: true, text, json: null, model };
    } catch (err) {
      if (attempt < maxAttempts && err?.name !== 'AbortError') {
        await new Promise((r) => setTimeout(r, 300));
        continue;
      }
      return {
        ok: false,
        reason: err?.name === 'AbortError' ? 'timeout' : 'network_error'
      };
    } finally {
      clearTimeout(timer);
    }
  }
  return { ok: false, reason: 'unavailable' };
}

module.exports = {
  isGeminiConfigured,
  resolveGeminiConfig,
  parseImageDataUrl,
  callGemini,
  extractJsonObject
};
