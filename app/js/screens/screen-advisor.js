/* ============================================================================
   PANTALLA: ACERCADOR DE PRECIOS (pestaña de Comparación, ver ADR 0106)
   ============================================================================
   Pinta las propuestas de PriceAdvisor. Lo que el usuario marca se guarda como
   PVP manual (`manualOverride`) del nivel PVP de cada marca/gama.
*/
const ScreenAdvisor = (() => {
  const $ = (id) => document.getElementById(id);
  let rows = null;
  let proposals = [];
  const checked = new Set();
  const edited = new Map();      // clave → PVP escrito a mano
  const discarded = new Set();   // solo durante la visita

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const eur = (v) => v.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
  const valueOf = (p) => edited.has(p.key) ? edited.get(p.key) : p.proposed;
  const valid = (p) => { const v = valueOf(p); return isFinite(v) && v >= p.floor - 1e-9; };

  function visible() {
    const text = $('advisorSearch').value.trim().toLowerCase();
    const brand = $('advisorBrand').value;
    const dir = $('advisorDirection').value;
    return proposals.filter(p => !discarded.has(p.key)
      && (!brand || p.item.brandId === brand)
      && (!dir || (dir === 'big' ? p.big : (dir === 'up') === (p.change > 0)))
      && (!text || (p.description || '').toLowerCase().includes(text) || String(p.item.ref).toLowerCase().includes(text)));
  }

  function marginText(p) {
    const pct = (v) => { const m = PriceAdvisor.marginAt(p.item, v); return v > 0 && m > -100 ? `${Math.round(m)} %` : '—'; };
    return `${pct(p.current)} → ${pct(valueOf(p))}`;
  }

  const changeText = (p) => isFinite(valueOf(p)) ? PriceCheck.pct(valueOf(p) / p.current - 1) : '—';

  function updateCount() {
    const n = proposals.filter(p => checked.has(p.key) && !discarded.has(p.key)).length;
    $('advisorSave').textContent = `Guardar marcadas (${n})`;
    $('advisorSave').disabled = !n;
    $('advisorCount').textContent = `${visible().length} de ${proposals.length} propuestas`;
  }

  function renderTable() {
    $('advisorBody').innerHTML = visible().map(p => `
      <tr data-key="${esc(p.key)}" class="${p.big ? 'big' : ''}">
        <td><input type="checkbox" aria-label="Aceptar" ${checked.has(p.key) ? 'checked' : ''}></td>
        <td class="prod">${esc(p.description)}</td>
        <td>${esc(p.item.label)}<div class="cost ref">${esc(p.item.ref)}${p.item.isManual ? ' · manual' : ''}</div></td>
        <td class="num">${eur(p.current)}${p.item.mode === '1x2' ? '<div class="cost muted">1+2</div>' : p.item.mode === 'pvp_neto' ? '<div class="cost muted">neto</div>' : ''}</td>
        <td class="num"><input type="number" step="0.01" min="0" class="${valid(p) ? '' : 'below'}" value="${isFinite(valueOf(p)) ? valueOf(p).toFixed(2) : ''}" title="Mínimo ${eur(p.floor)}"></td>
        <td class="num change ${p.change > 0 ? 'up' : 'down'}">${changeText(p)}</td>
        <td class="num margin">${marginText(p)}</td>
        <td>${p.reasons.map(r => `<div class="cost">${esc(r)}</div>`).join('')}</td>
        <td><button type="button" class="secondary outline discard">Descartar</button></td>
      </tr>`).join('') || '<tr><td colspan="9" class="muted">No hay propuestas con estos filtros.</td></tr>';
    updateCount();
  }

  function renderBrandFilter() {
    const sel = $('advisorBrand');
    const keep = sel.value;
    const brands = new Map(proposals.map(p => [p.item.brandId, p.item.label]));
    sel.innerHTML = '<option value="">Todas</option>' + [...brands].map(([id, label]) => `<option value="${esc(id)}">${esc(label)}</option>`).join('');
    sel.value = brands.has(keep) ? keep : '';
  }

  function render(newRows) {
    rows = newRows;
    if (!rows) {
      $('advisorBody').innerHTML = '<tr><td colspan="9" class="muted">Carga primero los Excel de equivalencias, desde Importación.</td></tr>';
      $('advisorCount').textContent = '';
      return;
    }
    proposals = PriceAdvisor.propose(rows, $('advisorBasis').value)
      .sort((a, b) => a.description.localeCompare(b.description, 'es'));
    renderBrandFilter();
    renderTable();
  }

  /** Nivel PVP tal como lo persiste Reglas (se crea si la gama aún no lo tiene). */
  function rawPvpLevel(brandId, gama) {
    const cfg = RulesStore.load(brandId, gama) || { defaultMargin: 30, byFormat: {}, rounding: '2dec', marginMode: 'sale', manualPvp: {} };
    if (!cfg.priceLevels || !cfg.priceLevels.length) cfg.priceLevels = [Migration.synthesizePvpLevel(cfg)];
    let level = cfg.priceLevels.find(l => l.id === 'pvp');
    if (!level) { level = Migration.synthesizePvpLevel(cfg); cfg.priceLevels.unshift(level); }
    if (!level.manualOverride) level.manualOverride = {};
    return { cfg, level };
  }

  function save() {
    const chosen = proposals.filter(p => checked.has(p.key) && !discarded.has(p.key));
    const good = chosen.filter(valid);
    const bad = chosen.length - good.length;
    if (!good.length) { showToast('Ninguna marcada llega al margen mínimo.'); return; }
    const big = good.filter(p => Math.abs(valueOf(p) / p.current - 1) > 0.20).length;
    const grandes = big ? `\n\n${big} cambian más de un 20 %.` : '';
    const aviso = bad ? `\n\n${bad} por debajo del margen mínimo no se guardarán.` : '';
    if (!confirm(`¿Guardar ${good.length} PVP manuales? Se usarán en las exportaciones de todo el equipo.${grandes}${aviso}`)) return;
    const groups = new Map();
    for (const p of good) {
      const k = `${p.item.brandId}|${p.item.gama}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(p);
    }
    let last = null;
    for (const list of groups.values()) {
      const { brandId, gama } = list[0].item;
      const { cfg, level } = rawPvpLevel(brandId, gama);
      for (const p of list) {
        level.manualOverride[p.item.ref] = Math.round(valueOf(p) * 100) / 100;
        checked.delete(p.key);
        edited.delete(p.key);
      }
      RulesStore.save(brandId, gama, cfg);
      last = { brandId, gama };
    }
    showToast(`${good.length} precios guardados.`);
    Store.emit('rules:changed', last);
  }

  function reset() {
    checked.clear(); edited.clear(); discarded.clear();
    $('advisorSearch').value = '';
    $('advisorDirection').value = '';
    $('advisorBrand').value = '';
  }

  function init() {
    $('advisorSearch').addEventListener('input', renderTable);
    $('advisorBrand').addEventListener('change', renderTable);
    $('advisorDirection').addEventListener('change', renderTable);
    $('advisorBasis').addEventListener('change', () => { checked.clear(); edited.clear(); render(rows); });
    $('advisorCheckAll').addEventListener('click', () => { visible().forEach(p => checked.add(p.key)); renderTable(); });
    $('advisorUncheckAll').addEventListener('click', () => { checked.clear(); renderTable(); });
    $('advisorSave').addEventListener('click', save);
    const find = (el) => { const tr = el.closest('tr[data-key]'); return tr && { tr, p: proposals.find(x => x.key === tr.dataset.key) }; };
    $('advisorBody').addEventListener('click', (e) => {
      if (!e.target.classList.contains('discard')) return;
      const f = find(e.target);
      discarded.add(f.p.key);
      renderTable();
    });
    // Se actualiza la fila en el sitio: repintar la tabla quitaría el foco al escribir.
    $('advisorBody').addEventListener('input', (e) => {
      const f = find(e.target);
      if (!f) return;
      const box = f.tr.querySelector('input[type="checkbox"]');
      if (e.target.type === 'number') {
        edited.set(f.p.key, parseFloat(e.target.value));
        e.target.classList.toggle('below', !valid(f.p));
        f.tr.querySelector('.margin').textContent = marginText(f.p);
        f.tr.querySelector('.change').textContent = changeText(f.p);
        box.checked = true;
      }
      if (box.checked) checked.add(f.p.key); else checked.delete(f.p.key);
      updateCount();
    });
  }

  return { init, render, reset };
})();
