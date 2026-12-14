/* ============================================================================
   CUADROS: resumen de importación, error de importación e histórico (ADR 0102)
   ============================================================================
   Tres ventanas, todas creadas bajo demanda (no hay HTML fijo en index.html):

   - `open(summary, opts)`: el cuadro de resumen de lo importado (nuevas, estables,
     desaparecidas, subidas/bajadas, familias…). Sale al terminar una importación y también
     al pulsar "Resumen" en el histórico — es el mismo `summary` guardado en Neon.
   - `openError(info)`: el fichero NO se ha entendido por completo, no se ha guardado nada.
   - `openHistory(brandId)`: lista de todas las importaciones por marca y fecha (pantalla Tarifas).
*/
const ImportSummary = (() => {
  const GAMA_LABELS = {
    normal: 'Normal', standard: 'Standard', sportcar: 'Sport Car', quimico: 'Químicos', default: 'General', grasas: 'Grasas',
    automocion: 'Automoción', industria: 'Industria', 'productos-de-mantenimiento': 'Productos de Mantenimiento',
    marinos: 'Marinos', alimentarios: 'Alimentarios', other: 'Otros', crb: 'CRB', edge: 'EDGE', gtx: 'GTX', 'gtx-5w': 'GTX 5W',
    magnatec: 'Magnatec', 'castrol-on': 'Castrol ON', transmax: 'Transmax', vecton: 'Vecton',
    'i-sint': 'i-Sint', 'i-sigma': 'i-Sigma', rotra: 'Rotra', 'i-ride': 'i-Ride', 'food-line': 'Food-Line', forestal: 'Forestal',
    anticongelantes: 'Anticongelantes', 'v-ligero': 'V. Ligero', 'v-pesado': 'V. Pesado', agricola: 'Agrícola',
    transmision: 'Transmisión', hidraulicos: 'Hidráulicos', grasa: 'Grasa', moto: 'Moto', classic: 'Classic', marina: 'Marina',
    anticogelante: 'Anticongelante', aditivos: 'Aditivos'
  };
  const KIND_LABELS = { factura: 'Tarifa (factura)', neto_neto: 'Neto-neto', triple_neto: 'Triple-neto' };

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n0 = (v) => Number(v || 0).toLocaleString('es-ES');
  const eur = (v) => (typeof v === 'number' && isFinite(v)) ? v.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €' : '—';
  const pct = (v, signed) => {
    if (typeof v !== 'number' || !isFinite(v)) return '—';
    const s = v.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return (signed && v > 0 ? '+' : '') + s + ' %';
  };
  function fmtDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    return m ? `${m[3]}/${m[2]}/${m[1]}` : (iso || '—');
  }
  const gamaLabel = (g) => GAMA_LABELS[g] || (g ? g.charAt(0).toUpperCase() + g.slice(1) : '—');

  /* ----- ventana base ----- */
  function ensureModal(id, wide) {
    let el = document.getElementById(id);
    if (el) return el;
    el = document.createElement('div');
    el.id = id;
    el.className = 'modal-backdrop hidden';
    el.innerHTML = `<div class="modal import-modal${wide ? ' import-modal-wide' : ''}"><div class="import-modal-body"></div></div>`;
    el.addEventListener('click', (e) => {
      if (e.target === el || e.target.closest('[data-import-close]')) el.classList.add('hidden');
    });
    document.body.appendChild(el);
    return el;
  }
  function show(id, html, wide) {
    const el = ensureModal(id, wide);
    el.querySelector('.import-modal-body').innerHTML = html;
    el.classList.remove('hidden');
    const modal = el.querySelector('.modal');
    if (modal) modal.scrollTop = 0;
    return el;
  }

  /* ----- piezas ----- */
  function kpi(label, value, extra, cls) {
    return `<div class="kpi ${cls || ''}"><div class="label">${esc(label)}</div><div class="value">${value}${extra ? `<small>${extra}</small>` : ''}</div></div>`;
  }

  function refTable(list, cols) {
    if (!list || !list.length) return '<p class="muted" style="font-size:0.82rem;">Ninguna.</p>';
    const head = cols.map(c => `<th class="${c.num ? 'num' : ''}">${esc(c.h)}</th>`).join('');
    const body = list.map(r => `<tr>${cols.map(c => `<td class="${c.num ? 'num' : ''}">${c.f(r)}</td>`).join('')}</tr>`).join('');
    return `<div class="import-list-wrap"><table class="preview import-list"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  }
  const COL_REF = { h: 'Referencia', f: r => `<strong>${esc(r.ref)}</strong>` };
  const COL_DESC = { h: 'Producto', f: r => esc(Parser.upperOut(r.description || '')) };
  const COL_COST = { h: 'Coste', num: true, f: r => eur(r.cost) };
  const COL_CHANGE = [
    COL_REF, COL_DESC,
    { h: 'Antes', num: true, f: r => eur(r.prev) },
    { h: 'Ahora', num: true, f: r => eur(r.curr) },
    { h: 'Variación', num: true, f: r => `<span class="${r.pct > 0 ? 'delta-up' : 'delta-down'}">${pct(r.pct, true)}</span>` }
  ];

  function detailBlock(title, count, list, cols, note, truncated) {
    if (!count) return '';
    const more = truncated && count > list.length ? `<p class="muted" style="font-size:0.78rem;">Se muestran las primeras ${list.length} de ${n0(count)}.</p>` : '';
    return `<details class="import-details"><summary>${esc(title)} <span class="muted">(${n0(count)})</span></summary>${note ? `<p class="muted" style="font-size:0.78rem;margin:0.3rem 0;">${esc(note)}</p>` : ''}${refTable(list, cols)}${more}</details>`;
  }

  /* ----- resumen ----- */
  function summaryHtml(s, opts) {
    const o = opts || {};
    const brand = esc(s.brandLabel || s.brandId);
    const kind = KIND_LABELS[s.kind] || s.kind;
    const metaBits = [kind, s.fileName ? `fichero «${esc(s.fileName)}»` : null, `fecha ${fmtDate(s.tariffDate)}`, s.monthLabel ? `mes ${esc(s.monthLabel)}` : null].filter(Boolean);

    if (s.reconstructed) {
      const g = (s.gamas || []).map(x => `<tr><td>${esc(gamaLabel(x.gama))}</td><td class="num">${n0(x.rows)}</td></tr>`).join('');
      return `
        <h3>Importación de ${brand}</h3>
        <p class="muted import-meta">${metaBits.join(' · ')}</p>
        <div class="import-box import-box-note">
          <strong>Histórico reconstruido.</strong> ${esc(s.note || '')}
        </div>
        <div class="kpis" style="grid-template-columns:repeat(2,minmax(0,1fr));">
          ${kpi('Referencias con el coste de esa fecha', n0(s.totals && s.totals.rows))}
          ${kpi('Gamas', n0(s.totals && s.totals.gamas))}
        </div>
        <details class="import-details" open><summary>Por gama</summary>
          <div class="import-list-wrap"><table class="preview import-list"><thead><tr><th>Gama</th><th class="num">Referencias</th></tr></thead><tbody>${g}</tbody></table></div>
        </details>
        <div class="actions"><button type="button" class="primary-btn" data-import-close>Cerrar</button></div>`;
    }

    const c = s.counts || {};
    const t = s.totals || {};
    const isTriple = s.kind === 'triple_neto';
    const f = s.format || {};
    const cov = f.coverage && f.coverage.candidates
      ? ` · cobertura ${Math.round(Math.min(1, f.coverage.read / f.coverage.candidates) * 100)} % de las filas de la hoja` : '';
    const formatLine = `✓ Formato reconocido: <strong>${esc(f.profile || s.profileId)}</strong>${f.sheet ? `, hoja «${esc(f.sheet)}»` : ''}. `
      + (isTriple
        ? `<strong>${n0(t.rows)}</strong> referencias leídas${cov}.`
        : `<strong>${n0(f.rows != null ? f.rows : t.rows)}</strong> referencias leídas${cov}. Ninguna fila a medias.`);

    const famText = isTriple
      ? `Se han actualizado <strong>${n0(t.updated)}</strong> referencias de <strong>${n0(t.gamas)}</strong> gama${t.gamas === 1 ? '' : 's'}${t.unmatched ? `; <strong>${n0(t.unmatched)}</strong> no están en el maestro y se han ignorado` : ''}.`
      : `Las <strong>${n0(t.rows)}</strong> referencias pertenecen a <strong>${n0(t.families && t.families.count)}</strong> ${t.families && t.families.kind === 'gamas' ? (t.families.count === 1 ? 'gama' : 'gamas') : (t.families && t.families.count === 1 ? 'familia' : 'familias')}.`;

    const warn = (s.warnings && s.warnings.length)
      ? `<div class="import-box import-box-warn"><strong>Avisos</strong><ul>${s.warnings.map(w => `<li>${esc(w.message)}${w.refs && w.refs.length ? ` <span class="muted">(${esc(w.refs.slice(0, 5).join(', '))}${w.refs.length > 5 ? '…' : ''})</span>` : ''}</li>`).join('')}</ul></div>` : '';

    const dirKpis = s.hasPrevious
      ? `<div class="kpis">
          ${kpi('Suben', n0(c.up), s.avgUpPct ? `media ${pct(s.avgUpPct, true)}` : '', 'kpi-up')}
          ${kpi('Bajan', n0(c.down), s.avgDownPct ? `media ${pct(s.avgDownPct)}` : '', 'kpi-down')}
          ${kpi('Sin cambio de precio', n0(c.unchanged))}
          ${kpi('Variación media', pct(s.avgChangePct, true), `sobre ${n0(c.stable)} estables`)}
        </div>` : '';

    const gamaRows = (s.gamas || []).map(x => isTriple
      ? `<tr><td>${esc(gamaLabel(x.gama))}</td><td class="num">${n0(x.rows)}</td></tr>`
      : `<tr><td>${esc(gamaLabel(x.gama))}</td><td class="num">${n0(x.rows)}</td><td class="num">${n0(x.new)}</td><td class="num">${n0(x.stable)}</td><td class="num">${n0(x.disappeared)}</td></tr>`).join('');
    const gamaTable = gamaRows
      ? `<details class="import-details"><summary>Por gama <span class="muted">(${(s.gamas || []).length})</span></summary><div class="import-list-wrap"><table class="preview import-list"><thead><tr><th>Gama</th><th class="num">Referencias</th>${isTriple ? '' : '<th class="num">Nuevas</th><th class="num">Estables</th><th class="num">Desaparecidas</th>'}</tr></thead><tbody>${gamaRows}</tbody></table></div></details>` : '';

    const trunc = !!s.truncated;
    const newTitle = isTriple ? 'Referencias sin triple-neto anterior' : 'Referencias nuevas';
    const details = [
      // Si todo es nuevo (primera importación de la marca, sin tarifa anterior) listar todas las
      // referencias no aporta nada: basta el contador.
      (!s.hasPrevious || (t.rows && c.new >= t.rows)) ? '' : detailBlock(newTitle, c.new, s.newRefs, [COL_REF, COL_DESC, COL_COST], null, trunc),
      isTriple ? '' : detailBlock('Referencias desaparecidas', c.disappeared, s.disappearedRefs, [COL_REF, COL_DESC, COL_COST], 'Estaban en la tarifa anterior y no vienen en esta. Siguen guardadas en el maestro.', trunc),
      detailBlock('Mayores subidas', c.up, s.topUp, COL_CHANGE, null, trunc),
      detailBlock('Mayores bajadas', c.down, s.topDown, COL_CHANGE, null, trunc),
      isTriple && s.unmatchedRefs && s.unmatchedRefs.length
        ? `<details class="import-details"><summary>Sin emparejar <span class="muted">(${n0(s.unmatchedRefs.length)})</span></summary><p class="import-refs">${esc(s.unmatchedRefs.join(', '))}</p></details>` : '',
      gamaTable
    ].join('');

    const buttons = `<div class="actions">
        ${o.goToTarifas ? '<button type="button" class="secondary-btn" data-import-close>Cerrar</button><button type="button" class="primary-btn" data-import-goto>Ver en Tarifas</button>' : '<button type="button" class="primary-btn" data-import-close>Cerrar</button>'}
      </div>`;

    if (o.bodyOnly) {
      return `
      <h4 class="import-sub">Lo que se importaría</h4>
      <p class="muted import-meta"><em>${esc(s.referenceLabel || '')}</em></p>
      <div class="kpis">
        ${kpi(isTriple ? 'Referencias actualizadas' : 'Referencias leídas', n0(isTriple ? t.updated : t.rows))}
        ${kpi(isTriple ? 'Sin triple-neto anterior' : 'Nuevas', n0(c.new), t.rows && !isTriple ? Math.round(c.new / t.rows * 100) + '%' : '', 'new')}
        ${kpi('Estables', n0(c.stable), t.rows && !isTriple ? Math.round(c.stable / t.rows * 100) + '%' : '', 'stable')}
        ${isTriple ? kpi('Sin emparejar', n0(t.unmatched), '', 'obsolete') : kpi('Desaparecidas', n0(c.disappeared), '', 'obsolete')}
      </div>
      ${dirKpis}
      <p class="import-fam">${famText}</p>
      ${warn}
      ${details}`;
    }
    return `
      <h3>${o.justImported ? 'Importación terminada · ' : 'Resumen de importación · '}${brand}</h3>
      <p class="muted import-meta">${metaBits.join(' · ')}</p>
      <div class="import-box import-box-ok">${formatLine}</div>
      <p class="muted import-meta"><em>${esc(s.referenceLabel || '')}</em></p>
      <div class="kpis">
        ${kpi(isTriple ? 'Referencias actualizadas' : 'Referencias leídas', n0(isTriple ? t.updated : t.rows))}
        ${kpi(isTriple ? 'Sin triple-neto anterior' : 'Nuevas', n0(c.new), t.rows && !isTriple ? Math.round(c.new / t.rows * 100) + '%' : '', 'new')}
        ${kpi('Estables', n0(c.stable), t.rows && !isTriple ? Math.round(c.stable / t.rows * 100) + '%' : '', 'stable')}
        ${isTriple ? kpi('Sin emparejar', n0(t.unmatched), '', 'obsolete') : kpi('Desaparecidas', n0(c.disappeared), '', 'obsolete')}
      </div>
      ${dirKpis}
      <p class="import-fam">${famText}</p>
      ${warn}
      ${details}
      ${buttons}`;
  }

  function open(summary, opts) {
    const o = opts || {};
    const el = show('modalImportSummary', summaryHtml(summary, o), true);
    const go = el.querySelector('[data-import-goto]');
    if (go) go.addEventListener('click', () => { el.classList.add('hidden'); if (typeof o.onGoToTarifas === 'function') o.onGoToTarifas(); });
  }

  /* ----- fase 1: análisis antes de importar (ADR 0103) ----- */
  const CHECK_ICON = { ok: '✓', warn: '⚠', err: '✕', info: 'ℹ' };

  function checklistHtml(checks) {
    return `<ul class="import-checks">${checks.map(c => `<li class="import-check import-check-${c.status}${c.flash ? ' import-check-flash' : ''}">
      <span class="import-check-icon">${CHECK_ICON[c.status] || '•'}</span>
      <span><strong>${esc(c.title)}</strong>${c.detail ? `<br><span class="import-check-detail">${esc(c.detail)}</span>` : ''}</span></li>`).join('')}</ul>`;
  }

  /** Cuadro "Revisar antes de importar": diagnóstico del fichero + lo que se importaría.
   *  `a` = { fileName, brandLabel, checks:[{status,title,detail}], summary|null, canImport, duplicate,
   *          confirmLabel }; `onConfirm` se llama al pulsar Importar (el cuadro se cierra antes). */
  function openAnalysis(a, onConfirm) {
    const hasErr = a.checks.some(c => c.status === 'err');
    const body = a.summary ? summaryHtml(a.summary, { bodyOnly: true }) : '';
    const confirmBtn = a.canImport
      ? `<button type="button" class="${a.duplicate ? 'secondary-btn' : 'primary-btn'}" data-import-confirm>${esc(a.confirmLabel || 'Importar')}</button>`
      : '';
    const el = show('modalImportAnalysis', `
      <h3>${hasErr ? '❌ No se puede importar' : 'Revisar antes de importar'}</h3>
      <p class="muted import-meta">Fichero «${esc(a.fileName)}»${a.brandLabel ? ' · ' + esc(a.brandLabel) : ''} · <strong>todavía no se ha guardado nada</strong></p>
      ${checklistHtml(a.checks)}
      ${body}
      <div class="actions">
        <button type="button" class="${a.canImport ? 'secondary-btn' : 'primary-btn'}" data-import-close>${a.canImport ? 'Cancelar' : 'Cerrar'}</button>
        ${confirmBtn}
      </div>`, true);
    const ok = el.querySelector('[data-import-confirm]');
    if (ok) ok.addEventListener('click', () => { ok.disabled = true; el.classList.add('hidden'); if (typeof onConfirm === 'function') onConfirm(); });
  }

  /** Cuadro inmediato mientras se analiza (así siempre hay respuesta visible al soltar un fichero). */
  function openLoading(fileName) {
    show('modalImportAnalysis', `<h3>Analizando el fichero…</h3><p class="muted import-meta">«${esc(fileName)}» · todavía no se ha guardado nada</p><p class="muted">Un momento, se está leyendo y comparando con lo que ya hay.</p>`, true);
  }

  /* ----- error de importación ----- */
  function openError(info) {
    const errors = info.errors || [], warnings = info.warnings || [];
    const li = (e) => `<li>${esc(e.message)}${e.refs && e.refs.length ? ` <span class="muted">(${esc(e.refs.slice(0, 6).join(', '))}${e.refs.length > 6 ? '…' : ''})</span>` : ''}</li>`;
    show('modalImportError', `
      <h3>❌ Importación cancelada</h3>
      <p class="muted import-meta">${info.fileName ? `Fichero «${esc(info.fileName)}»` : ''}${info.brandLabel ? ` · ${esc(info.brandLabel)}` : ''}</p>
      <div class="import-box import-box-err"><strong>No se ha importado nada.</strong> El fichero no se ha entendido por completo y,
        para no dejar datos a medias, se descarta entero.</div>
      <h4 class="import-sub">Qué ha fallado</h4>
      <ul class="import-errors">${errors.map(li).join('')}</ul>
      ${warnings.length ? `<h4 class="import-sub">Otros avisos</h4><ul class="import-errors">${warnings.map(li).join('')}</ul>` : ''}
      <p class="muted" style="font-size:0.82rem;">Comprueba que es el fichero correcto y que no se ha cambiado el formato (columnas, hojas, cabeceras).
        Si el formato es nuevo y es correcto, hay que ajustar el lector de esta marca: avísame con el fichero.</p>
      <div class="actions"><button type="button" class="primary-btn" data-import-close>Cerrar</button></div>`);
  }

  /* ----- histórico ----- */
  let historyRows = [];

  function historyTable(brandId) {
    const list = historyRows.filter(r => !brandId || r.brand_id === brandId);
    if (!list.length) return '<p class="muted">Todavía no hay importaciones registradas para esta marca.</p>';
    const brandLabel = (id) => { const b = (typeof findBrand === 'function') ? findBrand(id) : null; return b ? b.label : id; };
    const body = list.map(r => {
      const s = r.summary || {};
      const c = s.counts;
      const rec = r.reconstructed;
      const cell = (v) => rec ? '<span class="muted">—</span>' : n0(v);
      return `<tr>
        <td>${fmtDate(r.tariff_date)}</td>
        <td>${esc(brandLabel(r.brand_id))}</td>
        <td>${esc(KIND_LABELS[r.kind] || r.kind)}${rec ? ' <span class="status-chip stable" title="Reconstruido a posteriori: sin comparación con la tarifa anterior">reconstruido</span>' : ''}</td>
        <td title="${esc(r.file_name || '')}">${esc(r.file_name ? (r.file_name.length > 22 ? r.file_name.slice(0, 21) + '…' : r.file_name) : '—')}</td>
        <td class="num">${n0(r.rows_total)}</td>
        <td class="num">${c ? cell(c.new) : cell(0)}</td>
        <td class="num">${c ? cell(c.disappeared) : cell(0)}</td>
        <td class="num">${c && !rec && s.hasPrevious ? `<span class="${s.avgChangePct > 0 ? 'delta-up' : s.avgChangePct < 0 ? 'delta-down' : ''}">${pct(s.avgChangePct, true)}</span>` : '<span class="muted">—</span>'}</td>
        <td><button type="button" class="secondary-btn" data-history-open="${r.id}">Resumen</button></td>
      </tr>`;
    }).join('');
    return `<div class="import-list-wrap import-history-wrap"><table class="preview import-list">
      <thead><tr><th>Fecha tarifa</th><th>Marca</th><th>Tipo</th><th>Fichero</th><th class="num">Refs</th><th class="num">Nuevas</th><th class="num">Desaparec.</th><th class="num">Var. media</th><th></th></tr></thead>
      <tbody>${body}</tbody></table></div>`;
  }

  async function openHistory(brandId) {
    const brands = (typeof BRANDS !== 'undefined' ? BRANDS : []).filter(b => !b.pending);
    const el = show('modalImportHistory', '<h3>Histórico de importaciones</h3><p class="muted">Cargando…</p>', true);
    const render = () => {
      const sel = brands.map(b => `<option value="${esc(b.id)}" ${b.id === brandId ? 'selected' : ''}>${esc(b.label)}</option>`).join('');
      el.querySelector('.import-modal-body').innerHTML = `
        <h3>Histórico de importaciones</h3>
        <p class="muted import-meta">Todas las tarifas importadas, por marca y fecha. «Resumen» abre el cuadro que salió al importar.
          Las marcadas como <em>reconstruidas</em> son anteriores a esta función y solo conservan la fecha y el número de referencias.</p>
        <div class="field import-history-filter"><label for="importHistoryBrand">Marca</label>
          <select id="importHistoryBrand"><option value="">Todas las marcas</option>${sel}</select></div>
        <div id="importHistoryTable">${historyTable(brandId)}</div>
        <div class="actions"><button type="button" class="primary-btn" data-import-close>Cerrar</button></div>`;
      el.querySelector('#importHistoryBrand').addEventListener('change', (e) => {
        brandId = e.target.value;
        el.querySelector('#importHistoryTable').innerHTML = historyTable(brandId);
      });
      el.querySelector('#importHistoryTable').addEventListener('click', onHistoryClick);
    };
    const onHistoryClick = (e) => {
      const btn = e.target.closest('[data-history-open]');
      if (!btn) return;
      const row = historyRows.find(r => String(r.id) === btn.dataset.historyOpen);
      if (!row) return;
      const s = Object.assign({}, row.summary || {}, { reconstructed: row.reconstructed || (row.summary && row.summary.reconstructed) });
      if (!s.brandId) s.brandId = row.brand_id;
      if (!s.kind) s.kind = row.kind;
      if (!s.tariffDate) s.tariffDate = row.tariff_date;
      if (!s.fileName) s.fileName = row.file_name;
      open(s, {});
    };
    try {
      historyRows = await TariffImportLog.fetchAll(true);
      render();
    } catch (err) {
      console.error(err);
      el.querySelector('.import-modal-body').innerHTML = `<h3>Histórico de importaciones</h3><p style="color: var(--pico-del-color);">❌ ${esc(err.message)}</p>
        <div class="actions"><button type="button" class="primary-btn" data-import-close>Cerrar</button></div>`;
    }
  }

  return { open, openError, openHistory, openAnalysis, openLoading, summaryHtml };
})();
