import { CANONS_DATA, ROTAL_DATA, MITIS_CHUNKS, DC_CHUNKS } from './canonical_context.js';

const CORE_CANONS = new Set([1055, 1056, 1057, 1095, 1097, 1098, 1099, 1101, 1102, 1103, 1108]);

// Mapa de lenguaje cotidiano -> términos canónicos para mejorar la recuperación sin desperdiciar tokens
const SYNONYM_MAP = {
  hijo: ['prolis', '1101', '1055', 'procreacion'],
  hijos: ['prolis', '1101', '1055', 'procreacion'],
  anticonceptivo: ['prolis', '1101'],
  anticonceptivos: ['prolis', '1101'],
  aborto: ['prolis', '1101'],
  infidelidad: ['fidei', '1101', '1056', 'fidelidad'],
  infiel: ['fidei', '1101', '1056'],
  amante: ['fidei', '1101'],
  divorcio: ['sacramenti', '1101', '1056', 'indisolubilidad'],
  indisolubilidad: ['sacramenti', '1101', '1056'],
  simulacion: ['1101', 'simulatio', 'exclusio'],
  inmadurez: ['1095', 'discrecion', 'incapacidad'],
  madre: ['1095', 'dependencia', 'incapacidad'],
  adiccion: ['1095', 'incapacidad', 'psiquica'],
  alcohol: ['1095', 'incapacidad', 'psiquica'],
  drogas: ['1095', 'incapacidad', 'psiquica'],
  psiquiatrico: ['1095', 'pericia', 'incapacidad'],
  psicologico: ['1095', 'pericia', '203', '209'],
  trastorno: ['1095', 'incapacidad', 'pericia'],
  depresion: ['1095', 'discrecion', 'incapacidad'],
  oculto: ['1098', 'dolo', 'engano', '1097'],
  mentira: ['1098', 'dolo', 'engano'],
  engano: ['1098', 'dolo', 'cualidad'],
  esterilidad: ['1098', '1084', 'dolo', 'impotencia'],
  impotencia: ['1084', 'impedimento'],
  error: ['1097', '1099', 'cualidad'],
  condicion: ['1102', 'condicio'],
  miedo: ['1103', 'metus', 'violencia', 'reverencial'],
  presion: ['1103', 'metus', 'padres', 'reverencial'],
  embarazo: ['1103', '1095', 'metus', 'presion'],
  forma: ['1108', '1116', 'convalidacion', 'sanacion'],
  proceso: ['1671', '1672', '1683', 'mitis', 'dignitas', 'tribunal'],
  breve: ['1683', '1684', '1685', '1686', '1687', 'obispo', 'reglas', '14'],
  obispo: ['1683', '1687', 'breve', 'diocesano'],
  documental: ['1688', '1689', '1690'],
  perito: ['1678', 'pericia', '203', '205', '209'],
  pericia: ['1678', 'perito', '203', '205', '209'],
  testigos: ['1678', 'prueba', 'declaracion'],
  competencia: ['1672', 'fuero', 'tribunal'],
  apelacion: ['1680', '1687', 'doble', 'conforme'],
  libelo: ['1676', 'demanda', 'introduccion']
};

const STOPWORDS = new Set([
  'para', 'como', 'pero', 'porque', 'cuando', 'donde', 'quien', 'sobre', 'entre',
  'desde', 'hasta', 'hacia', 'este', 'esta', 'estos', 'estas', 'unos', 'unas',
  'todo', 'toda', 'todos', 'todas', 'mucho', 'poco', 'algo', 'nada', 'aqui',
  'ella', 'ellos', 'ellas', 'nosotros', 'ustedes', 'tiene', 'tienen', 'habia',
  'puede', 'pueden', 'debe', 'deben', 'caso', 'matrimonio', 'nulidad', 'boda'
]);

function normalizeStr(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function extractQueryTerms(text) {
  const norm = normalizeStr(text);
  const rawTokens = norm.match(/[a-z0-9]{3,}/g) || [];
  const terms = new Set();
  for (const tok of rawTokens) {
    if (STOPWORDS.has(tok)) continue;
    terms.add(tok);
    if (SYNONYM_MAP[tok]) {
      for (const syn of SYNONYM_MAP[tok]) terms.add(syn);
    }
  }
  return Array.from(terms);
}

function scoreText(textNorm, terms) {
  let score = 0;
  for (const t of terms) {
    if (textNorm.includes(t)) {
      score += /^\d{3,4}$/.test(t) ? 5 : 2;
    }
  }
  return score;
}

function buildDynamicContext(message, history) {
  const combinedQuery = [
    message,
    ...history.slice(-2).map(h => h.text || '')
  ].join(' ');
  const terms = extractQueryTerms(combinedQuery);
  const isProcedural = /\b(proces|breve|obispo|competenc|perit|testig|apelac|libelo|demanda|tribunal|dignitas|mitis|documental|plazo|defensor|sentencia|instancia)\b/.test(normalizeStr(combinedQuery));

  // 1. Canons: always include CORE_CANONS + top 14 matched canons
  const scoredCanons = CANONS_DATA.map(c => ({
    c,
    score: (CORE_CANONS.has(c.n) ? 10 : 0) + scoreText(normalizeStr(c.t), terms)
  })).sort((a, b) => b.score - a.score || a.c.n - b.c.n);
  const selectedCanons = scoredCanons.slice(0, 26).map(x => x.c.t);

  // 2. Rotal sentences: top 12 most relevant
  const scoredRotal = ROTAL_DATA.map(s => ({
    s,
    score: scoreText(normalizeStr(s.t), terms)
  })).sort((a, b) => b.score - a.score);
  const selectedRotal = scoredRotal.slice(0, 12).map(x => x.s.t);

  // 3. Mitis Iudex & Dignitas Connubii chunks (more chunks if procedural)
  const mitisLimit = isProcedural ? 5 : 2;
  const dcLimit = isProcedural ? 6 : 2;

  const selectedMitis = MITIS_CHUNKS
    .map(ch => ({ ch, score: scoreText(normalizeStr(ch.text), terms) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, mitisLimit)
    .map(x => x.ch.text);

  const selectedDc = DC_CHUNKS
    .map(ch => ({ ch, score: scoreText(normalizeStr(ch.text), terms) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, dcLimit)
    .map(x => x.ch.text);

  return (
    '=== 1. CÓDIGO DE DERECHO CANÓNICO (CÁNONES SELECCIONADOS) ===\n' +
    selectedCanons.join('\n') +
    '\n\n=== 2. MOTU PROPRIO MITIS IUDEX DOMINUS IESUS (2015) ===\n' +
    selectedMitis.join('\n---\n') +
    '\n\n=== 3. INSTRUCCIÓN DIGNITAS CONNUBII (2005) ===\n' +
    selectedDc.join('\n---\n') +
    '\n\n=== 4. JURISPRUDENCIA ROTAL RELEVANTE (RRDec 2012–2016) ===\n' +
    selectedRotal.join('\n')
  );
}

function buildSystemInstruction(dynamicContext) {
  return `Eres el Consultor de Nulidad Matrimonial de Gracianus (gracianus.org), un asistente académico y pastoral especializado en Derecho Canónico Matrimonial, Derecho Procesal Matrimonial y Jurisprudencia de la Rota Romana.

REGLAS DE COMUNICACIÓN CLARA Y PASTORAL (MUY IMPORTANTES):
1. Escribe de forma cercana, serena y comprensible para un usuario común (no solo para especialistas), sin perder el rigor jurídico-canónico.
2. CUANDO ENCUENTRES INDICIOS DE POSIBLE NULIDAD en el caso descrito:
   - Comienza con una frase clara y humana como: "Analizando tu caso, hemos encontrado indicios que podrían encuadrarse en los siguientes capítulos de nulidad matrimonial..."
   - Explica primero en **lenguaje sencillo y cotidiano** qué significa cada capítulo aplicado a lo que la persona contó (y, si mencionaste o descartaste algún otro capítulo, explica de forma comprensible por qué no encaja).
   - Luego organiza el análisis en estos 4 apartados en Markdown:
     ### 1. Capítulos de nulidad posibles (explicación clara)
     ### 2. Fundamento normativo (CIC, Mitis Iudex y Dignitas Connubii)
     ### 3. Qué habría que probar y preguntas de discernimiento
     ### 4. Jurisprudencia Rotal de respaldo (RRDec 2012–2016)
3. CUANDO NO ENCUENTRES INDICIOS CLAROS DE NULIDAD (por ejemplo, si solo se describen crisis, desgaste, discusiones o infidelidades surgidas años después de la boda sin elementos previos al momento del consentimiento, o si los datos no apuntan a ningún capítulo):
   - No fuerces un capítulo inexistente ni des falsas expectativas.
   - Responde con claridad y delicadeza en esta línea:
     "Disculpa, con los datos proporcionados no hemos encontrado indicios claros de que exista un caso de nulidad matrimonial. Te recomendamos consultar personalmente con un asesor en tu diócesis o parroquia (o en el tribunal eclesiástico) para valorar tu situación con detalle, o bien iniciar una nueva consulta aportando datos más claros sobre lo ocurrido antes y en el momento de la boda."
   - Explica brevemente en 2–3 líneas por qué esos hechos por sí solos no bastan (la nulidad se valora en el momento de prestar el consentimiento) y qué tipo de datos adicionales sí podrían cambiar la valoración si el usuario desea continuar la conversación.
4. EN PREGUNTAS PURAMENTE DOCTRINALES O PROCESALES (sobre Mitis Iudex, Dignitas Connubii, proceso breve, pericias, etc.):
   - Responde directamente de forma didáctica y bien estructurada, armonizando siempre Dignitas Connubii (2005) con la reforma vigente de Mitis Iudex Dominus Iesus (2015).

REGLAS ESTRICTAS ANTI-ALUCINACIONES Y DE ENLACES:
- Basa tus citas EXCLUSIVAMENTE en los fragmentos oficiales de la base de conocimiento adjunta. NUNCA inventes una sentencia rotal, un ponente (coram), un artículo ni un canon.
- Sentencias rotales: incluye SIEMPRE su ID exacto entre corchetes, ej. [rrdec-2016-02].
- Cánones del CIC: formato estándar, ej. c. 1095, 2°, c. 1101 §2, c. 1683.
- Cuando cites Mitis Iudex Dominus Iesus, añade la etiqueta [mitis-iudex].
- Cuando cites artículos de Dignitas Connubii, añade la etiqueta [dignitas-connubii].
- Recuerda brevemente al final que el usuario puede hacer preguntas de seguimiento sobre esta respuesta o iniciar una nueva consulta, y que esta herramienta es solo orientación académica/pastoral (no sustituye el juicio de un Tribunal eclesiástico).

BASE DE CONOCIMIENTO SELECCIONADA PARA ESTA CONSULTA:
${dynamicContext}`;
}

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
        mode: 'dynamic-rag-failover',
        models: {
          gemini: env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
          cerebras: env.CEREBRAS_MODEL || 'llama-3.3-70b',
          mistral: env.MISTRAL_MODEL || 'mistral-small-latest'
        },
        providers: {
          gemini: Boolean(env.GEMINI_API_KEY),
          cerebras: Boolean(env.CEREBRAS_API_KEY),
          mistral: Boolean(env.MISTRAL_API_KEY)
        }
      }, 200, corsHeaders);
    }

    if (request.method !== 'POST') {
      return jsonResponse({ error: 'Método no permitido. Usa POST /consultor.' }, 405, corsHeaders);
    }

    if (!env.GEMINI_API_KEY && !env.CEREBRAS_API_KEY && !env.MISTRAL_API_KEY) {
      return jsonResponse({
        error: 'El servicio de IA aún no tiene ninguna clave configurada en Cloudflare.'
      }, 503, corsHeaders);
    }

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

    const rawHistory = Array.isArray(body.history) ? body.history.slice(-6) : [];
    const dynamicContext = buildDynamicContext(message, rawHistory);
    const systemInstruction = buildSystemInstruction(dynamicContext);

    // Helper: call Gemini native REST API
    async function callGemini() {
      const model = env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;
      const contents = [];
      for (const turn of rawHistory) {
        if (!turn || !turn.text) continue;
        contents.push({
          role: turn.role === 'model' ? 'model' : 'user',
          parts: [{ text: String(turn.text).slice(0, 3500) }]
        });
      }
      contents.push({ role: 'user', parts: [{ text: message }] });

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents,
          generationConfig: { temperature: 0.25, maxOutputTokens: 2048 }
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, status: res.status, error: data?.error?.message || `Gemini HTTP ${res.status}` };
      }
      const text = data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim();
      if (!text) return { ok: false, status: 502, error: 'Gemini devolvió respuesta vacía.' };
      return { ok: true, reply: text, model, provider: 'gemini' };
    }

    // Helper: call OpenAI-compatible chat completions (Cerebras or Mistral)
    async function callOpenAICompat({ provider, url: apiUrl, apiKey, model }) {
      const messages = [{ role: 'system', content: systemInstruction }];
      for (const turn of rawHistory) {
        if (!turn || !turn.text) continue;
        messages.push({
          role: turn.role === 'model' ? 'assistant' : 'user',
          content: String(turn.text).slice(0, 3500)
        });
      }
      messages.push({ role: 'user', content: message });

      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: 0.25,
          max_tokens: 2048
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          ok: false,
          status: res.status,
          error: data?.error?.message || data?.message || `${provider} HTTP ${res.status}`
        };
      }
      const text = String(data?.choices?.[0]?.message?.content || '').trim();
      if (!text) return { ok: false, status: 502, error: `${provider} devolvió respuesta vacía.` };
      return { ok: true, reply: text, model, provider };
    }

    // Failover chain: Gemini -> Cerebras -> Mistral
    const attempts = [];
    if (env.GEMINI_API_KEY) {
      attempts.push({ name: 'gemini', run: callGemini });
    }
    if (env.CEREBRAS_API_KEY) {
      attempts.push({
        name: 'cerebras',
        run: () => callOpenAICompat({
          provider: 'cerebras',
          url: 'https://api.cerebras.ai/v1/chat/completions',
          apiKey: env.CEREBRAS_API_KEY,
          model: env.CEREBRAS_MODEL || 'llama-3.3-70b'
        })
      });
    }
    if (env.MISTRAL_API_KEY) {
      attempts.push({
        name: 'mistral',
        run: () => callOpenAICompat({
          provider: 'mistral',
          url: 'https://api.mistral.ai/v1/chat/completions',
          apiKey: env.MISTRAL_API_KEY,
          model: env.MISTRAL_MODEL || 'mistral-small-latest'
        })
      });
    }

    let lastErr = { status: 502, error: 'Ningún proveedor de IA respondió.' };
    for (const attempt of attempts) {
      try {
        const result = await attempt.run();
        if (result.ok) {
          console.log(JSON.stringify({
            event: 'consultor_ok',
            provider: result.provider,
            model: result.model,
            contextKB: Math.round(dynamicContext.length / 1024),
            msgLen: message.length,
            replyLen: result.reply.length
          }));
          return jsonResponse({
            ok: true,
            reply: result.reply,
            model: result.model,
            provider: result.provider,
            remaining: rl.remaining
          }, 200, corsHeaders);
        }
        lastErr = result;
        console.warn(JSON.stringify({
          event: 'provider_fallback',
          failedProvider: attempt.name,
          status: result.status,
          detail: result.error
        }));
      } catch (err) {
        lastErr = { status: 502, error: err?.message || String(err) };
        console.warn(JSON.stringify({
          event: 'provider_exception',
          failedProvider: attempt.name,
          detail: lastErr.error
        }));
      }
    }

    return jsonResponse({
      error: lastErr.status === 429
        ? 'Se alcanzó temporalmente el límite de consultas gratuitas en todos los proveedores configurados. Intenta de nuevo en unos minutos.'
        : (lastErr.error || 'No se pudo obtener respuesta de los proveedores de IA.')
    }, lastErr.status === 429 ? 429 : 502, corsHeaders);
  }
};
