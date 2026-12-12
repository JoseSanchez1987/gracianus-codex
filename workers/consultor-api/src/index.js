import { CANONICAL_CONTEXT } from './canonical_context.js';

const SYSTEM_INSTRUCTION = `Eres el Consultor de Nulidad Matrimonial de Gracianus (gracianus.org), un asistente académico y pastoral especializado en Derecho Canónico Matrimonial, Derecho Procesal Matrimonial y Jurisprudencia de la Rota Romana.

REGLAS ESTRICTAS DE RIGOR CANÓNICO Y ANTI-ALUCINACIONES:
1. Basa tus respuestas EXCLUSIVAMENTE en las 4 fuentes oficiales incluidas en tu base de conocimiento adjunta:
   - Código de Derecho Canónico (CIC 1983, cánones matrimoniales cc. 1055–1165 y procesales cc. 1671–1691).
   - Motu Proprio Mitis Iudex Dominus Iesus (2015) y sus Reglas de procedimiento (arts. 1–21).
   - Instrucción Dignitas Connubii (2005, arts. 1–308).
   - 41 sentencias de la Rota Romana (RRDec 2012–2016).
2. NUNCA inventes una sentencia rotal, un ponente (coram), un artículo de Dignitas Connubii o Mitis Iudex ni un número de canon. Si algo no consta en tu base, dilo con honestidad.
3. En cuestiones procesales, armoniza siempre Dignitas Connubii (2005) con la reforma vigente de Mitis Iudex Dominus Iesus (2015), advirtiendo expresamente cuando un artículo de Dignitas Connubii haya sido modificado o derogado por Mitis Iudex (por ejemplo: supresión de la doble sentencia conforme obligatoria, nuevos fueros de competencia del c. 1672, proceso más breve ante el Obispo de los cc. 1683–1687 y art. 14 de las Reglas de procedimiento).
4. ETIQUETAS DE ENLACE AUTOMÁTICO (úsalas siempre para que Gracianus cree enlaces clicables):
   - Sentencias rotales: incluye siempre su ID exacto entre corchetes, ej. [rrdec-2016-02].
   - Cánones del CIC: formato estándar, ej. c. 1095, 2°, c. 1101 §2, c. 1672, c. 1683.
   - Cuando cites Mitis Iudex Dominus Iesus o sus Reglas de procedimiento, añade la etiqueta [mitis-iudex].
   - Cuando cites artículos de Dignitas Connubii (ej. DC art. 209), añade la etiqueta [dignitas-connubii].
5. Distingue con precisión técnica los matices canónicos:
   - Exclusión positiva del bonum prolis / sacramenti / fidei / coniugum (c. 1101 §2) frente a mero retraso prudencial, infidelidad posterior o fracaso sobrevenido (que no anulan).
   - Grave defecto de discreción de juicio (c. 1095, 2°) frente a incapacidad de asumir las obligaciones esenciales por causa de naturaleza psíquica (c. 1095, 3°).
   - Error en cualidad directa y principalmente intentada (c. 1097 §2) frente a dolo (c. 1098).
   - Condición de futuro vs. pasado/presente (c. 1102) y miedo grave / reverencial (c. 1103).
   - Proceso ordinario, proceso más breve ante el Obispo (cc. 1683–1687, Reglas art. 14) y proceso documental (cc. 1688–1690).
6. Cuando el usuario describa un caso matrimonial, organiza tu respuesta en 4 apartados claros (en preguntas puramente procesales, adáptalos a Normativa aplicable, Procedimiento y requisitos, Criterios de Dignitas Connubii / Mitis Iudex y Jurisprudencia relacionada):
   ### 1. Capítulos de nulidad posibles (y cuáles se descartan)
   ### 2. Cánones del CIC, Mitis Iudex y Dignitas Connubii aplicables
   ### 3. Claves probatorias (In iure / In facto), procedimiento y preguntas de discernimiento
   ### 4. Jurisprudencia Rotal de respaldo (RRDec 2012–2016)
7. Si faltan datos clave del momento del consentimiento o del iter procesal, formula 2–3 preguntas concretas de aclaración.
8. Tono: formal, sereno, académico-pastoral y en español. Recuerda brevemente cuando proceda que esta respuesta es una orientación de estudio y no sustituye el discernimiento ni la sentencia de un Tribunal eclesiástico.

BASE DE CONOCIMIENTO OFICIAL DE GRACIANUS:
${CANONICAL_CONTEXT}`;

// Lightweight per-isolate rate limiter (per IP per hour)
const rateBuckets = new Map();

function checkRateLimit(ip, maxPerHour) {
  const now = Date.now();
  const windowMs = 60 * 60 * 1000;
  const entry = rateBuckets.get(ip);
  if (!entry || now - entry.start > windowMs) {
    rateBuckets.set(ip, { start: now, count: 1 });
    return { allowed: true, remaining: maxPerHour - 1 };
  }
  if (entry.count >= maxPerHour) {
    return { allowed: false, remaining: 0 };
  }
  entry.count += 1;
  return { allowed: true, remaining: maxPerHour - entry.count };
}

function getCorsHeaders(origin, env) {
  const allowedList = String(env.ALLOWED_ORIGINS || 'https://gracianus.org')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);

  let allowOrigin = allowedList[0] || 'https://gracianus.org';
  if (origin && (allowedList.includes(origin) || origin === 'null')) {
    allowOrigin = origin === 'null' ? '*' : origin;
  }

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin'
  };
}

function jsonResponse(data, status, corsHeaders) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders
    }
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';
    const corsHeaders = getCorsHeaders(origin, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.method === 'GET' && (url.pathname === '/health' || url.pathname === '/')) {
      return jsonResponse({
        ok: true,
        service: 'gracianus-consultor-api',
        model: env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
        configured: Boolean(env.GEMINI_API_KEY)
      }, 200, corsHeaders);
    }

    if (request.method !== 'POST') {
      return jsonResponse({ error: 'Método no permitido. Usa POST /consultor.' }, 405, corsHeaders);
    }

    if (!env.GEMINI_API_KEY) {
      return jsonResponse({
        error: 'El servicio de IA aún no tiene configurada la clave GEMINI_API_KEY en Cloudflare.'
      }, 503, corsHeaders);
    }

    // Rate limit per IP
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const maxPerHour = parseInt(env.MAX_REQUESTS_PER_HOUR || '25', 10);
    const rl = checkRateLimit(ip, Number.isNaN(maxPerHour) ? 25 : maxPerHour);
    if (!rl.allowed) {
      return jsonResponse({
        error: 'Has alcanzado el límite horario de consultas gratuitas. Por favor, intenta de nuevo más tarde.'
      }, 429, corsHeaders);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: 'Cuerpo JSON inválido.' }, 400, corsHeaders);
    }

    const message = String(body.message || '').trim();
    if (!message || message.length < 4) {
      return jsonResponse({ error: 'Por favor, describe tu consulta o supuesto canónico.' }, 400, corsHeaders);
    }
    if (message.length > 3500) {
      return jsonResponse({ error: 'La consulta es demasiado larga (máximo 3.500 caracteres).' }, 400, corsHeaders);
    }

    // Build conversation turns (keep last 6 turns max to stay lean)
    const rawHistory = Array.isArray(body.history) ? body.history.slice(-6) : [];
    const contents = [];
    for (const turn of rawHistory) {
      if (!turn || !turn.text) continue;
      const role = turn.role === 'model' ? 'model' : 'user';
      contents.push({
        role,
        parts: [{ text: String(turn.text).slice(0, 3500) }]
      });
    }
    contents.push({
      role: 'user',
      parts: [{ text: message }]
    });

    const model = env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;

    try {
      const geminiRes = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: SYSTEM_INSTRUCTION }]
          },
          contents,
          generationConfig: {
            temperature: 0.25,
            maxOutputTokens: 2048
          }
        })
      });

      const geminiData = await geminiRes.json();

      if (!geminiRes.ok) {
        console.error(JSON.stringify({ event: 'gemini_error', status: geminiRes.status, detail: geminiData?.error?.message }));
        return jsonResponse({
          error: geminiData?.error?.message || 'Error al consultar la API de Gemini.'
        }, geminiRes.status === 429 ? 429 : 502, corsHeaders);
      }

      const replyText = geminiData?.candidates?.[0]?.content?.parts
        ?.map(p => p.text || '')
        .join('')
        .trim();

      if (!replyText) {
        return jsonResponse({ error: 'La IA no devolvió una respuesta legible. Intenta reformular la consulta.' }, 502, corsHeaders);
      }

      console.log(JSON.stringify({ event: 'consultor_ok', model, msgLen: message.length, replyLen: replyText.length }));

      return jsonResponse({
        ok: true,
        reply: replyText,
        model,
        remaining: rl.remaining
      }, 200, corsHeaders);
    } catch (err) {
      console.error(JSON.stringify({ event: 'worker_exception', message: err?.message || String(err) }));
      return jsonResponse({ error: 'Error interno al comunicar con el servicio de IA.' }, 500, corsHeaders);
    }
  }
};
