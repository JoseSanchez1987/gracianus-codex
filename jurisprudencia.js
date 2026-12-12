/* ===================================================================
   GRACIANUS — Jurisprudencia Rotal (Fase 1, 100 % estática)
   Árbol por capítulos de nulidad, filtros, ficha con SUMMARIUM y citas
   =================================================================== */

document.addEventListener('DOMContentLoaded', () => {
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

  // --- DOM Refs ---
  const rotalPage = document.querySelector('.rotal-page');
  const treePanel = document.getElementById('rotalTreePanel');
  const treeMobileToggle = document.getElementById('rotalTreeMobileToggle');
  const treeMobileLabel = document.getElementById('rotalTreeMobileLabel');
  const listHeader = document.getElementById('rotalListHeader');
  const treeContainer = document.getElementById('rotalTreeContainer');
  const allBtn = document.getElementById('rotalAllBtn');
  const totalCountEl = document.getElementById('rotalTotalCount');
  const searchInput = document.getElementById('rotalSearchInput');
  const filterFallo = document.getElementById('rotalFilterFallo');
  const resetBtn = document.getElementById('rotalResetBtn');
  const quickChips = document.querySelectorAll('[data-quick-cap]');
  const activeContextBar = document.getElementById('rotalActiveContext');
  const activeContextText = document.getElementById('rotalActiveContextText');
  const clearCanonBtn = document.getElementById('rotalClearCanonFilter');
  const detailCard = document.getElementById('rotalDetailCard');
  const listTitle = document.getElementById('rotalListTitle');
  const listSubtitle = document.getElementById('rotalListSubtitle');
  const cardsList = document.getElementById('rotalCardsList');

  // --- State ---
  let db = null;
  const capMap = new Map();
  // --- Reader Language Mode (persisted in localStorage: 'es' | 'la' | 'dual') ---
  const ROTAL_LANG_KEY = 'gracianus_rotal_lang_mode';
  function getRotalLangMode() {
    try {
      const v = localStorage.getItem(ROTAL_LANG_KEY);
      if (v === 'es' || v === 'la' || v === 'dual') return v;
    } catch (e) {}
    return 'es';
  }
  function saveRotalLangMode(mode) {
    try { localStorage.setItem(ROTAL_LANG_KEY, mode); } catch (e) {}
  }

  let state = {
    capitulo: '',
    canon: null,
    query: '',
    fallo: '',
    selectedId: null,
    langMode: getRotalLangMode()
  };

  function normalizeStr(str) {
    if (!str) return '';
    return String(str).toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function falloMeta(fallo) {
    switch (fallo) {
      case 'pro_nullitate':
        return { label: 'Pro nullitate', cls: 'rotal-fallo-badge--null' };
      case 'pro_vinculo':
        return { label: 'Pro vinculo', cls: 'rotal-fallo-badge--vinc' };
      case 'mixto':
        return { label: 'Mixto', cls: 'rotal-fallo-badge--mixto' };
      default:
        return { label: 'Interlocutoria / Otros', cls: 'rotal-fallo-badge--otro' };
    }
  }

  function buildSearchIndex(data) {
    // Índice enfocado en el capítulo de nulidad (principal) y metadatos clave (secundario),
    // evitando el ruido de coincidencias incidentales dentro de textos largos.
    data.sentencias.forEach((s) => {
      const capLabels = (s.capitulos || []).map(cid => {
        const c = capMap.get(cid);
        return c ? `${c.titulo} ${c.latin} ${c.grupo} ${c.canon_label}` : cid;
      }).join(' ');
      const canonsStr = (s.canones || []).map(n => `c. ${n} canon ${n} ${n}`).join(' ');
      s._qCapitulo = normalizeStr(`${capLabels} ${canonsStr}`);
      s._qMeta = normalizeStr(`${s.ponens} ${s.diocesis_lat} ${s.diocesis_es} ${s.anio} ${s.volumen}`);
    });
  }

  function getFilteredSentencias() {
    if (!db) return [];
    const rawQ = normalizeStr(state.query.trim());
    const tokens = rawQ ? rawQ.split(/\s+/).filter(Boolean) : [];

    const matched = [];
    for (const s of db.sentencias) {
      if (state.capitulo && !(s.capitulos || []).includes(state.capitulo)) continue;
      if (state.canon && !(s.canones || []).includes(state.canon)) continue;
      if (state.fallo && s.fallo !== state.fallo) continue;

      if (tokens.length > 0) {
        const capMatch = tokens.every(t => s._qCapitulo.includes(t));
        const metaMatch = !capMatch && tokens.every(t => (s._qCapitulo + ' ' + s._qMeta).includes(t));
        if (!capMatch && !metaMatch) continue;
        matched.push({ s, priority: capMatch ? 1 : 2 });
      } else {
        matched.push({ s, priority: 1 });
      }
    }

    if (tokens.length > 0) {
      matched.sort((a, b) => a.priority - b.priority || b.s.anio - a.s.anio);
    }
    return matched.map(m => m.s);
  }

  function syncQuickChips() {
    quickChips.forEach(chip => {
      chip.classList.toggle('active', chip.dataset.quickCap === state.capitulo);
    });
    if (treeMobileLabel) {
      if (state.capitulo && capMap.has(state.capitulo)) {
        const c = capMap.get(state.capitulo);
        treeMobileLabel.textContent = `Filtro: ${c.titulo} (${c.canon_label})`;
      } else if (state.canon) {
        treeMobileLabel.textContent = `Filtro: Canon ${state.canon}`;
      } else {
        treeMobileLabel.textContent = 'Mostrando: Todas las sentencias';
      }
    }
  }

  function closeMobileTreeAndScrollToList() {
    if (window.innerWidth <= 920) {
      if (treePanel) treePanel.classList.remove('is-mobile-open');
      if (treeMobileToggle) treeMobileToggle.setAttribute('aria-expanded', 'false');
      if (listHeader) {
        setTimeout(() => {
          listHeader.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 60);
      }
    }
  }

  if (treeMobileToggle && treePanel) {
    treeMobileToggle.addEventListener('click', () => {
      const open = treePanel.classList.toggle('is-mobile-open');
      treeMobileToggle.setAttribute('aria-expanded', String(open));
    });
  }

  function renderTree() {
    if (!db || !treeContainer) return;

    const counts = new Map();
    db.sentencias.forEach((s) => {
      (s.capitulos || []).forEach((cid) => {
        counts.set(cid, (counts.get(cid) || 0) + 1);
      });
    });

    if (totalCountEl) totalCountEl.textContent = String(db.sentencias.length);
    if (allBtn) allBtn.classList.toggle('active', !state.capitulo);

    // Group capítulos preserving catalog order
    const groups = [];
    const groupIdx = new Map();
    db.capitulos.forEach((c) => {
      if (!groupIdx.has(c.grupo)) {
        groupIdx.set(c.grupo, groups.length);
        groups.push({ name: c.grupo, items: [] });
      }
      groups[groupIdx.get(c.grupo)].items.push(c);
    });

    treeContainer.innerHTML = groups.map((g, idx) => {
      const hasActive = g.items.some(it => it.id === state.capitulo);
      const isOpen = idx < 3 || hasActive;
      const itemsHtml = g.items.map((c) => {
        const cnt = counts.get(c.id) || 0;
        const isActive = state.capitulo === c.id;
        return `
          <li>
            <button type="button"
              class="rotal-cap-btn${isActive ? ' active' : ''}${cnt === 0 ? ' is-empty' : ''}"
              data-cap="${escapeHtml(c.id)}">
              <span>
                ${escapeHtml(c.titulo)}
                <span class="rotal-cap-meta">${escapeHtml(c.canon_label)}</span>
              </span>
              <span class="rotal-count-pill">${cnt}</span>
            </button>
          </li>
        `;
      }).join('');

      return `
        <details class="rotal-tree-group"${isOpen ? ' open' : ''}>
          <summary>
            <span>${escapeHtml(g.name)}</span>
          </summary>
          <ul class="rotal-tree-list">${itemsHtml}</ul>
        </details>
      `;
    }).join('');

    treeContainer.querySelectorAll('.rotal-cap-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.capitulo = btn.dataset.cap || '';
        state.canon = null;
        syncActiveContext();
        syncQuickChips();
        renderTree();
        renderList();
        closeMobileTreeAndScrollToList();
      });
    });
  }

  function syncActiveContext() {
    if (!activeContextBar || !activeContextText) return;
    if (state.canon) {
      activeContextText.innerHTML = `Filtrando sentencias relacionadas con el <strong>Canon ${state.canon}</strong> (<a href="./index.html?canon=${state.canon}" style="color: var(--color-navy); font-weight: 600;">ver c. ${state.canon} en el Código</a>).`;
      activeContextBar.classList.add('visible');
    } else {
      activeContextBar.classList.remove('visible');
    }
  }

  function renderDetail(sentId, shouldScrollTop = true) {
    if (!detailCard || !db) return;
    const s = db.sentencias.find(x => x.id === sentId);
    if (!s) {
      detailCard.classList.remove('visible');
      detailCard.innerHTML = '';
      if (rotalPage) rotalPage.classList.remove('is-reading-sentence');
      state.selectedId = null;
      return;
    }

    state.selectedId = s.id;
    if (rotalPage) rotalPage.classList.add('is-reading-sentence');
    const fm = falloMeta(s.fallo);

    const canonesHtml = (s.canones || []).map(num => `
      <a href="./index.html?canon=${num}" class="rotal-canon-link" title="Abrir Canon ${num} en el Código de Derecho Canónico">
        ⚖ c. ${num}
      </a>
    `).join('');

    const capTagsHtml = (s.capitulos || []).map(cid => {
      const c = capMap.get(cid);
      const label = c ? `${c.titulo} (${c.canon_label})` : cid;
      return `<button type="button" class="rotal-cap-tag" data-cap-jump="${escapeHtml(cid)}">${escapeHtml(label)}</button>`;
    }).join('');

    const hasEs = Array.isArray(s.texto_completo_parrafos_es) && s.texto_completo_parrafos_es.length > 0;
    const effectiveMode = hasEs ? state.langMode : 'la';

    const fullParasLat = Array.isArray(s.texto_completo_parrafos) ? s.texto_completo_parrafos : [];
    const fullParasEs = hasEs ? s.texto_completo_parrafos_es : [];
    const headingRe = /^(?:Sententia\b|Sentencia\b|Decretum\b|Decreto\b|In\s+Nomine\s+Domini\b|En\s+el\s+nombre\s+del\s+Señor\b|SPECIES\s+FACTI\b|IN\s+IURE\b|IN\s+FACTO\b|EN\s+DERECHO\b|EN\s+HECHO\b)/i;

    const formatParaInner = (p) => {
      const mNum = p.match(/^(\d{1,2})\.\s*([-–—])?\s+(.*)$/);
      if (mNum) {
        const prefix = mNum[2] ? `${mNum[1]}. ${mNum[2]}` : `${mNum[1]}.`;
        return { numInt: parseInt(mNum[1], 10), html: `<span class="rotal-para-num">${escapeHtml(prefix)}</span> ${escapeHtml(mNum[3])}` };
      }
      return { numInt: null, html: escapeHtml(p) };
    };

    const assignedAnchors = new Set();
    let fullTextHtml = '';

    if (effectiveMode === 'dual') {
      const maxLen = Math.max(fullParasLat.length, fullParasEs.length);
      const rows = [];
      for (let i = 0; i < maxLen; i++) {
        const pLat = fullParasLat[i] || '';
        const pEs = fullParasEs[i] || '';
        const fLat = formatParaInner(pLat);
        const fEs = formatParaInner(pEs);
        const numInt = fLat.numInt !== null ? fLat.numInt : fEs.numInt;
        const anchorAttr = (numInt !== null && !assignedAnchors.has(numInt)) ? ` id="rotal-p-${numInt}"` : '';
        if (numInt !== null) assignedAnchors.add(numInt);
        const isH = (headingRe.test(pLat) && pLat.length < 110) || (headingRe.test(pEs) && pEs.length < 110);
        const clsPara = isH ? 'rotal-fulltext-para is-heading' : 'rotal-fulltext-para';
        rows.push(`
          <div class="rotal-dual-row"${anchorAttr}>
            <div class="rotal-dual-col rotal-dual-col--lat">
              <span class="rotal-dual-mobile-badge">LAT</span>
              <p class="${clsPara}" style="margin-bottom:0; padding:0;">${fLat.html}</p>
            </div>
            <div class="rotal-dual-col rotal-dual-col--es">
              <span class="rotal-dual-mobile-badge">ES</span>
              <p class="${clsPara}" style="margin-bottom:0; padding:0;">${fEs.html}</p>
            </div>
          </div>
        `);
      }
      fullTextHtml = `
        <div class="rotal-dual-header">
          <span>Latín (Texto oficial RRDec)</span>
          <span>Español (Traducción orientativa)</span>
        </div>
        ${rows.join('')}
      `;
    } else {
      const activeParas = effectiveMode === 'es' ? fullParasEs : fullParasLat;
      fullTextHtml = activeParas.map(p => {
        const isH = headingRe.test(p) && p.length < 110;
        if (isH) {
          return `<p class="rotal-fulltext-para is-heading">${escapeHtml(p)}</p>`;
        }
        const f = formatParaInner(p);
        const anchorAttr = (f.numInt !== null && !assignedAnchors.has(f.numInt)) ? ` id="rotal-p-${f.numInt}"` : '';
        if (f.numInt !== null) assignedAnchors.add(f.numInt);
        return `<p class="rotal-fulltext-para"${anchorAttr}>${f.html}</p>`;
      }).join('');
    }

    const useSumEs = (effectiveMode === 'es' || effectiveMode === 'dual') &&
      Array.isArray(s.summarium_items_es) && s.summarium_items_es.length > 0;
    const items = useSumEs
      ? s.summarium_items_es
      : (Array.isArray(s.summarium_items) && s.summarium_items.length > 0
        ? s.summarium_items
        : [{ num: '', texto: s.summarium_lat }]);

    // Build editorial inline hyperlink SUMMARIUM pointing to #rotal-p-<firstNum>
    const sumarioLinksHtml = items.map(it => {
      const mFirst = String(it.num || '').match(/\d+/);
      const targetNum = mFirst ? parseInt(mFirst[0], 10) : null;
      const numLabel = it.num ? `<span class="rotal-sumario-link-num">${escapeHtml(it.num)}.</span>` : '';
      if (targetNum !== null && assignedAnchors.has(targetNum)) {
        return `<a href="#rotal-p-${targetNum}" class="rotal-sumario-link" data-jump-para="rotal-p-${targetNum}">${numLabel}${escapeHtml(it.texto)}</a>`;
      }
      return `<span class="rotal-sumario-link" style="cursor: default;">${numLabel}${escapeHtml(it.texto)}</span>`;
    }).join('');

    const numPagsLabel = s.num_paginas ? ` · ${s.num_paginas} págs.` : '';
    const langSwitcherHtml = hasEs ? `
      <div class="rotal-lang-switcher" role="group" aria-label="Idioma de lectura">
        <button type="button" class="rotal-lang-btn${effectiveMode === 'es' ? ' active' : ''}" data-lang-mode="es">ES</button>
        <button type="button" class="rotal-lang-btn${effectiveMode === 'la' ? ' active' : ''}" data-lang-mode="la">LAT</button>
        <button type="button" class="rotal-lang-btn${effectiveMode === 'dual' ? ' active' : ''}" data-lang-mode="dual">Dual</button>
      </div>
    ` : '';

    detailCard.innerHTML = `
      <div class="rotal-detail-topbar">
        <button type="button" class="rotal-detail-close" id="rotalDetailCloseBtn">← Volver al índice de sentencias</button>
        <div class="rotal-cita-actions">
          ${langSwitcherHtml}
          <span class="rotal-fallo-badge ${fm.cls}">${escapeHtml(fm.label)}</span>
        </div>
      </div>

      <h3 class="rotal-detail-title">${escapeHtml(s.diocesis_lat || 'ROTA ROMANA')}</h3>
      <div class="rotal-ponens-pill">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
          <circle cx="12" cy="7" r="4"/>
        </svg>
        <span><em>coram</em> ${escapeHtml(s.ponens)}</span>
      </div>
      ${s.diocesis_es ? `<p class="rotal-detail-dioc-es">${escapeHtml(s.diocesis_es)}</p>` : ''}

      <div class="rotal-detail-meta-grid">
        <span class="rotal-meta-chip">📅 ${escapeHtml(s.fecha_lat)}</span>
        <span class="rotal-meta-chip">📚 RRDec ${escapeHtml(s.volumen)} (${s.anio}), p. ${s.pagina}${numPagsLabel}</span>
        <span class="rotal-meta-chip">⚖ ${escapeHtml(s.causa)}</span>
      </div>

      <div class="rotal-cita-box">
        <span class="rotal-cita-text">${escapeHtml(s.cita_rotal)}</span>
        <button type="button" class="rotal-copy-btn" id="rotalCopyCitaBtn">📋 Copiar cita rotal</button>
      </div>

      <div class="rotal-card-tags" style="margin-bottom: 10px;">${capTagsHtml}</div>
      <div class="rotal-canones-bar">${canonesHtml}</div>

      <nav class="rotal-sumario-box" id="rotalSumarioBox" aria-label="Sumario de la sentencia">
        <div class="rotal-sumario-heading">${useSumEs ? 'SUMARIO' : 'SUMMARIUM'}</div>
        <div class="rotal-sumario-links">${sumarioLinksHtml}</div>
      </nav>

      <div class="rotal-fulltext-article" id="rotalFulltextArticle">
        ${fullTextHtml}
      </div>

      <div class="rotal-back-sumario-row">
        <a href="#rotalSumarioBox" class="rotal-back-sumario-link" id="rotalBackToSumario">↑ Volver al Sumario</a>
      </div>

      <p class="rotal-lev-note">
        <strong>Nota editorial:</strong> Sentencia procedente de <em>Rotae Romanae Tribunal, Decisiones seu Sententiae</em> (Vol. ${escapeHtml(s.volumen)}, ${s.anio}, p. ${s.pagina}). Los textos oficiales en latín están sujetos a los derechos editoriales de la <em>Libreria Editrice Vaticana</em> (LEV); la traducción al español es orientativa para el estudio canónico.
      </p>
    `;

    // Bind native ES / LAT / Dual switcher
    detailCard.querySelectorAll('[data-lang-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextMode = btn.dataset.langMode;
        if (nextMode && nextMode !== state.langMode) {
          state.langMode = nextMode;
          saveRotalLangMode(nextMode);
          renderDetail(s.id, false);
        }
      });
    });

    // Bind smooth anchor jumps from SUMMARIUM to numbered paragraphs
    detailCard.querySelectorAll('[data-jump-para]').forEach(link => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        const targetId = link.dataset.jumpPara;
        const targetEl = document.getElementById(targetId);
        if (targetEl) {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
          targetEl.classList.add('is-jump-highlight');
          setTimeout(() => targetEl.classList.remove('is-jump-highlight'), 1800);
        }
      });
    });

    const backSumario = document.getElementById('rotalBackToSumario');
    if (backSumario) {
      backSumario.addEventListener('click', (e) => {
        e.preventDefault();
        const box = document.getElementById('rotalSumarioBox');
        if (box) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }

    detailCard.classList.add('visible');

    const closeBtn = document.getElementById('rotalDetailCloseBtn');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        renderDetail(null);
        highlightSelectedCard();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }

    const copyBtn = document.getElementById('rotalCopyCitaBtn');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(s.cita_rotal).then(() => {
            copyBtn.textContent = '✓ Cita copiada';
            copyBtn.classList.add('copied');
            setTimeout(() => {
              copyBtn.textContent = '📋 Copiar cita rotal';
              copyBtn.classList.remove('copied');
            }, 2000);
          });
        }
      });
    }

    detailCard.querySelectorAll('[data-cap-jump]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.capitulo = btn.dataset.capJump || '';
        state.canon = null;
        renderDetail(null);
        syncActiveContext();
        syncQuickChips();
        renderTree();
        renderList();
      });
    });

    highlightSelectedCard();
    if (shouldScrollTop) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function highlightSelectedCard() {
    if (!cardsList) return;
    cardsList.querySelectorAll('.rotal-card').forEach(card => {
      card.classList.toggle('is-selected', card.dataset.id === state.selectedId);
    });
  }

  function renderList() {
    if (!cardsList || !db) return;
    const filtered = getFilteredSentencias();

    // Update header title
    if (state.capitulo && capMap.has(state.capitulo)) {
      const cap = capMap.get(state.capitulo);
      listTitle.textContent = `${cap.titulo} (${cap.canon_label})`;
    } else if (state.canon) {
      listTitle.textContent = `Jurisprudencia sobre el Canon ${state.canon}`;
    } else {
      listTitle.textContent = 'Todas las sentencias';
    }
    listSubtitle.textContent = `${filtered.length} sentencia${filtered.length === 1 ? '' : 's'} encontrada${filtered.length === 1 ? '' : 's'} · RRDec CIV–CVIII (2012–2016)`;

    if (filtered.length === 0) {
      cardsList.innerHTML = `
        <div class="rotal-empty">
          No se encontraron sentencias con los filtros actuales. Prueba a limpiar el buscador o seleccionar otro capítulo de nulidad.
        </div>
      `;
      return;
    }

    cardsList.innerHTML = filtered.map((s) => {
      const fm = falloMeta(s.fallo);
      const capTags = (s.capitulos || []).map(cid => {
        const c = capMap.get(cid);
        return `<button type="button" class="rotal-cap-tag" data-cap-jump="${escapeHtml(cid)}">${escapeHtml(c ? c.titulo : cid)}</button>`;
      }).join('');

      return `
        <article class="rotal-card${state.selectedId === s.id ? ' is-selected' : ''}" data-id="${escapeHtml(s.id)}">
          <div class="rotal-card-top">
            <h4 class="rotal-card-title">${escapeHtml(s.diocesis_lat || 'Rota Romana')} · <em>coram</em> ${escapeHtml(s.ponens)}</h4>
            <span class="rotal-fallo-badge ${fm.cls}">${escapeHtml(fm.label)}</span>
          </div>
          <div class="rotal-card-meta">
            ${s.diocesis_es ? `${escapeHtml(s.diocesis_es)} · ` : ''}${escapeHtml(s.fecha_lat)} · <strong>RRDec ${escapeHtml(s.volumen)} (${s.anio}), p. ${s.pagina}</strong>
          </div>
          <p class="rotal-card-excerpt">${escapeHtml(s.summarium_es || s.summarium_lat)}</p>
          <div class="rotal-card-tags">${capTags}</div>
          <div class="rotal-card-actions">
            <button type="button" class="rotal-open-btn" data-open-id="${escapeHtml(s.id)}">Leer sentencia completa</button>
            <button type="button" class="rotal-reset-btn" data-copy-cita="${escapeHtml(s.cita_rotal)}">📋 Copiar cita</button>
          </div>
        </article>
      `;
    }).join('');

    cardsList.querySelectorAll('.rotal-card').forEach(card => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('button, a')) return;
        renderDetail(card.dataset.id);
      });
    });

    cardsList.querySelectorAll('[data-open-id]').forEach(btn => {
      btn.addEventListener('click', () => renderDetail(btn.dataset.openId));
    });

    cardsList.querySelectorAll('[data-copy-cita]').forEach(btn => {
      btn.addEventListener('click', () => {
        const cita = btn.dataset.copyCita;
        if (cita && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(cita).then(() => {
            const orig = btn.textContent;
            btn.textContent = '✓ Copiada';
            setTimeout(() => { btn.textContent = orig; }, 1800);
          });
        }
      });
    });

    cardsList.querySelectorAll('[data-cap-jump]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.capitulo = btn.dataset.capJump || '';
        state.canon = null;
        syncActiveContext();
        syncQuickChips();
        renderTree();
        renderList();
      });
    });
  }

  // --- Controls Binding ---
  if (allBtn) {
    allBtn.addEventListener('click', () => {
      state.capitulo = '';
      syncQuickChips();
      renderTree();
      renderList();
      closeMobileTreeAndScrollToList();
    });
  }

  quickChips.forEach(chip => {
    chip.addEventListener('click', () => {
      const targetCap = chip.dataset.quickCap || '';
      state.capitulo = state.capitulo === targetCap ? '' : targetCap;
      state.canon = null;
      syncActiveContext();
      syncQuickChips();
      renderTree();
      renderList();
      closeMobileTreeAndScrollToList();
    });
  });

  let searchTimer = null;
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        state.query = searchInput.value;
        renderList();
      }, 120);
    });
  }

  if (filterFallo) {
    filterFallo.addEventListener('change', () => {
      state.fallo = filterFallo.value;
      renderList();
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      state = { capitulo: '', canon: null, query: '', fallo: '', selectedId: state.selectedId };
      if (searchInput) searchInput.value = '';
      if (filterFallo) filterFallo.value = '';
      syncActiveContext();
      syncQuickChips();
      renderTree();
      renderList();
    });
  }

  if (clearCanonBtn) {
    clearCanonBtn.addEventListener('click', () => {
      state.canon = null;
      syncActiveContext();
      renderList();
    });
  }

  // --- Data Loader (fetch JSON + window fallback for file://) ---
  async function loadRotalData() {
    let loaded = null;
    if (window.location.protocol !== 'file:') {
      try {
        const res = await fetch('./assets/data/jurisprudencia_rotal.json');
        if (res.ok) loaded = await res.json();
      } catch (err) {
        // Fallback below
      }
    }
    if (!loaded && window.JURISPRUDENCIA_ROTAL_DATA) {
      loaded = window.JURISPRUDENCIA_ROTAL_DATA;
    }
    if (!loaded || !Array.isArray(loaded.sentencias)) {
      if (listSubtitle) listSubtitle.textContent = 'No se pudo cargar la base de jurisprudencia rotal.';
      return;
    }

    db = loaded;
    capMap.clear();
    (db.capitulos || []).forEach(c => capMap.set(c.id, c));
    buildSearchIndex(db);

    // Parse URL params (?canon=1095, ?capitulo=c1095-2, ?id=rrdec-2012-01)
    const params = new URLSearchParams(window.location.search);
    const paramCanon = parseInt(params.get('canon') || '', 10);
    const paramCap = params.get('capitulo');
    const paramId = params.get('id');

    if (!Number.isNaN(paramCanon) && paramCanon > 0) {
      state.canon = paramCanon;
    }
    if (paramCap && capMap.has(paramCap)) {
      state.capitulo = paramCap;
    }

    syncActiveContext();
    syncQuickChips();
    renderTree();
    renderList();

    if (paramId) {
      renderDetail(paramId);
    }
  }

  loadRotalData();
});
