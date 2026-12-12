/* ===================================================================
   GRACIANUS — Consultor de Nulidad Matrimonial (Fase 2: Cloudflare + Gemini)
   =================================================================== */

document.addEventListener('DOMContentLoaded', () => {
  // Endpoint en vivo del Cloudflare Worker (funciona en gracianus.org y también en pruebas locales)
  const CONSULTOR_API_URL = window.GRACIANUS_CONSULTOR_API || 'https://gracianus-consultor-api.gracianus.workers.dev/consultor';

  // --- Mobile Sidebar ---
  const hamburgerBtn = document.getElementById('hamburgerBtn');
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebarOverlay');
  if (hamburgerBtn && sidebar && overlay) {
    const openSidebar = () => {
      sidebar.classList.add('open');
      overlay.classList.add('active');
      hamburgerBtn.classList.add('active');
      document.body.style.overflow = 'hidden';
    };
    const closeSidebar = () => {
      sidebar.classList.remove('open');
      overlay.classList.remove('active');
      hamburgerBtn.classList.remove('active');
      document.body.style.overflow = '';
    };
    hamburgerBtn.addEventListener('click', () => {
      sidebar.classList.contains('open') ? closeSidebar() : openSidebar();
    });
    overlay.addEventListener('click', closeSidebar);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && sidebar.classList.contains('open')) closeSidebar();
    });
  }

  const messagesEl = document.getElementById('consultorMessages');
  const formEl = document.getElementById('consultorForm');
  const inputEl = document.getElementById('consultorInput');
  const sendBtn = document.getElementById('consultorSendBtn');
  const clearBtn = document.getElementById('consultorClearBtn');
  const statusHint = document.getElementById('consultorStatusHint');
  const exampleBtns = document.querySelectorAll('[data-example]');

  let history = [];
  let isBusy = false;

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatInlineMarkdown(text) {
    let html = escapeHtml(text);
    // Bold & italic
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    // Auto-link Rotal sentence IDs like [rrdec-2016-02]
    html = html.replace(/\[(rrdec-\d{4}-\d{2})\]/gi, (_, id) => {
      const cleanId = id.toLowerCase();
      return `<a href="./jurisprudencia.html?id=${cleanId}" class="consultor-inline-rotal" target="_blank" rel="noopener">⚖ Ver sentencia (${cleanId})</a>`;
    });
    // Auto-link Mitis Iudex and Dignitas Connubii PDFs
    html = html.replace(/\[mitis-iudex\]/gi, () =>
      `<a href="./assets/documentos/mitis_iudex.pdf" class="consultor-inline-rotal" target="_blank" rel="noopener">📄 Mitis Iudex (PDF)</a>`
    );
    html = html.replace(/\[dignitas-connubii\]/gi, () =>
      `<a href="./assets/documentos/dignitas_connubii.pdf" class="consultor-inline-rotal" target="_blank" rel="noopener">📄 Dignitas Connubii (PDF)</a>`
    );
    // Auto-link CIC canons like c. 1095 or can. 1101
    html = html.replace(/\b(cann?\.?|c\.)\s*(\d{3,4})\b/gi, (match, prefix, num) => {
      const n = parseInt(num, 10);
      if (n >= 1 && n <= 1752) {
        return `<a href="./index.html?canon=${n}" class="consultor-inline-canon" target="_blank" rel="noopener">${prefix} ${n}</a>`;
      }
      return match;
    });
    return html;
  }

  function renderMarkdownReply(md) {
    const lines = String(md || '').split(/\r?\n/);
    const out = [];
    let inUl = false;
    let inOl = false;

    const closeLists = () => {
      if (inUl) { out.push('</ul>'); inUl = false; }
      if (inOl) { out.push('</ol>'); inOl = false; }
    };

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        closeLists();
        continue;
      }
      if (/^#{1,4}\s+/.test(line)) {
        closeLists();
        const headingText = line.replace(/^#{1,4}\s+/, '');
        out.push(`<h3>${formatInlineMarkdown(headingText)}</h3>`);
      } else if (/^[-*•]\s+/.test(line)) {
        if (inOl) { out.push('</ol>'); inOl = false; }
        if (!inUl) { out.push('<ul>'); inUl = true; }
        out.push(`<li>${formatInlineMarkdown(line.replace(/^[-*•]\s+/, ''))}</li>`);
      } else if (/^\d+\.\s+/.test(line)) {
        if (inUl) { out.push('</ul>'); inUl = false; }
        if (!inOl) { out.push('<ol>'); inOl = true; }
        out.push(`<li>${formatInlineMarkdown(line.replace(/^\d+\.\s+/, ''))}</li>`);
      } else {
        closeLists();
        out.push(`<p>${formatInlineMarkdown(line)}</p>`);
      }
    }
    closeLists();
    return out.join('\n');
  }

  function appendMessage(role, contentHtml, extraClass = '') {
    const div = document.createElement('div');
    div.className = `consultor-msg consultor-msg--${role}${extraClass ? ' ' + extraClass : ''}`;
    div.innerHTML = contentHtml;
    messagesEl.appendChild(div);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return div;
  }

  const INITIAL_PLACEHOLDER = 'Describe el supuesto sin nombres reales (p. ej., antecedentes previos al consentimiento, intención de las partes, posibles anomalías o presiones)…';
  const FOLLOWUP_PLACEHOLDER = 'Haz una pregunta de seguimiento sobre esta respuesta o aporta más datos del caso…';

  function resetConsultation() {
    history = [];
    if (clearBtn) clearBtn.style.display = 'none';
    messagesEl.innerHTML = `
      <div class="consultor-msg consultor-msg--model">
        <h3>Nueva consulta iniciada</h3>
        <p>Describe tu nuevo supuesto matrimonial anonimizado o pregunta procesal. Puedes seguir repreguntando sobre la respuesta que recibas o reiniciar desde cero cuando quieras.</p>
      </div>
    `;
    if (inputEl) {
      inputEl.value = '';
      inputEl.placeholder = INITIAL_PLACEHOLDER;
      inputEl.focus();
    }
    messagesEl.scrollTop = 0;
  }

  async function sendQuery(text) {
    const trimmed = String(text || '').trim();
    if (!trimmed || isBusy) return;

    isBusy = true;
    sendBtn.disabled = true;
    inputEl.value = '';
    if (clearBtn) clearBtn.style.display = '';

    appendMessage('user', escapeHtml(trimmed).replace(/\n/g, '<br>'));
    const loadingEl = appendMessage('model', '<span class="consultor-loading">Analizando cánones del CIC y jurisprudencia rotal…</span>');

    try {
      const res = await fetch(CONSULTOR_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history
        })
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.reply) {
        loadingEl.classList.add('consultor-msg--error');
        loadingEl.innerHTML = `<p><strong>No se pudo completar la consulta:</strong> ${escapeHtml(data.error || `Error HTTP ${res.status}`)}</p>`;
        return;
      }

      loadingEl.innerHTML = renderMarkdownReply(data.reply) + `
        <div class="consultor-followup-bar">
          <span>💬 Puedes seguir haciendo preguntas sobre este mismo caso aquí abajo, o empezar de cero:</span>
          <button type="button" class="consultor-followup-reset" data-reset-chat="1">🔄 Iniciar nueva consulta</button>
        </div>
      `;
      const inlineReset = loadingEl.querySelector('[data-reset-chat]');
      if (inlineReset) {
        inlineReset.addEventListener('click', resetConsultation);
      }

      history.push({ role: 'user', text: trimmed });
      history.push({ role: 'model', text: data.reply });

      if (inputEl) {
        inputEl.placeholder = FOLLOWUP_PLACEHOLDER;
      }

      if (statusHint && typeof data.remaining === 'number') {
        const providerNames = {
          gemini: 'Gemini',
          mistral: 'Mistral',
          cerebras: 'Cerebras'
        };
        const providerLabel = providerNames[data.provider] || (
          String(data.model || '').toLowerCase().includes('mistral') ? 'Mistral' : 'Gemini'
        );
        statusHint.textContent = `Powered by ${providerLabel} · Consultas restantes esta hora: ${data.remaining}`;
      }
    } catch (err) {
      loadingEl.classList.add('consultor-msg--error');
      loadingEl.innerHTML = `
        <p><strong>No se pudo conectar con el servidor del Consultor de IA.</strong></p>
        <p style="font-size:0.84rem; margin-bottom:0;">Asegúrate de que el Cloudflare Worker (<code>gracianus-consultor-api</code>) esté desplegado o corriendo en local con <code>wrangler dev</code>.</p>
      `;
    } finally {
      isBusy = false;
      sendBtn.disabled = false;
      messagesEl.scrollTop = messagesEl.scrollHeight;
    }
  }

  if (formEl) {
    formEl.addEventListener('submit', (e) => {
      e.preventDefault();
      sendQuery(inputEl.value);
    });
  }

  if (inputEl) {
    inputEl.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        sendQuery(inputEl.value);
      }
    });
  }

  exampleBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const q = btn.dataset.example || '';
      if (q) {
        inputEl.value = q;
        inputEl.focus();
      }
    });
  });

  if (clearBtn) {
    clearBtn.addEventListener('click', resetConsultation);
  }
});
