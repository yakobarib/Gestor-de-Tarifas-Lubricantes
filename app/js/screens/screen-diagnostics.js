/* ============================================================================
   PANTALLA: DIAGNÓSTICO  (ADR 0108)
   ============================================================================
   Junta lo que solo se descubría mirando pantalla por pantalla. No cambia nada.
*/
const ScreenDiagnostics = (() => {
  const $ = (id) => document.getElementById(id);
  const OLD_DAYS = 365;
  const MAX_ON_SCREEN = 400;
  const IGNORED_KEY = '__no_se_vende__';   // marca reservada en pricing_rules, como los descuentos
  const CHECKS = {
    sin_precio: ['Sin coste o sin PVP', 'No se pueden vender ni exportar bien.'],
    bajo_regla: ['Bajo el mínimo (reglas)', 'El margen de Reglas queda por debajo del mínimo: 25 % hasta 50 L, 20 % bidones y grasas, 15 % cubas.'],
    bajo_manual: ['Bajo el mínimo (a mano)', 'Precios puestos a mano que ya no llegan al mínimo, por ejemplo tras una tarifa nueva.'],
    sin_caja: ['1+2 sin unidades por caja', 'No se puede calcular lo que paga el cliente por las tres cajas.'],
    equiv_sospechosa: ['Equivalencias sospechosas', 'El coste por litro difiere mucho: suele ser un cruce mal hecho. Revísalo en el Excel de equivalencias.'],
    sin_tarifa: ['Equivalencias sin tarifa', 'Referencias cruzadas que no están en ninguna tarifa importada.'],
    no_validas: ['Marcadas no válidas', 'Referencias descartadas: no se importan ni se exportan.'],
    fechas: ['Fecha de las tarifas', 'Última tarifa importada de cada marca. En rojo, las de más de un año.']
  };
  let results = null;
  let showIgnored = false;
  let current = 'sin_precio';
  let running = 0;
  let badgeTimer = null;
  // Cuentan para el globo del menú los avisos que piden hacer algo; las referencias sin
  // tarifa y las no válidas son informativas y lo tendrían encendido siempre.
  const ACTIONABLE = ['sin_precio', 'bajo_regla', 'bajo_manual', 'sin_caja', 'equiv_sospechosa'];

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const eur = (v) => v > 0 ? v.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €' : '—';
  const brandLabel = (id) => (findBrand(id) || {}).label || id;
  const dmy = (iso) => iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—';

  const ignoredRefs = () => (RulesStore.load(IGNORED_KEY, 'default') || {}).refs || {};
  const refKey = (x) => `${x.brandId}|${x.ref}`;

  /** «No se vende»: deja de avisar mientras no tenga precio. No toca tarifas ni exportaciones. */
  function setIgnored(x, ignore) {
    const refs = Object.assign({}, ignoredRefs());
    if (ignore) refs[refKey(x)] = true; else delete refs[refKey(x)];
    RulesStore.save(IGNORED_KEY, 'default', { refs });
    splitIgnored(results, refs);
    setBadge(results);
    render();
  }

  function splitIgnored(out, refs) {
    const all = out.sin_precio.concat(out.ignoradas || []).sort((a, b) => String(a.ref).localeCompare(String(b.ref), 'es', { numeric: true }));
    out.sin_precio = all.filter(x => !refs[refKey(x)]);
    out.ignoradas = all.filter(x => refs[refKey(x)]);
  }

  const listKey = () => current === 'sin_precio' && showIgnored ? 'ignoradas' : current;

  async function collect() {
    const items = [], byBrand = {};
    for (const brand of BRANDS.filter(b => !b.pending)) {
      const rows = await MasterDB.getByBrandCurrentGamas(brand.id);
      byBrand[brand.id] = new Map(rows.map(r => [String(r.ref).toUpperCase(), r]));
      const levels = {};
      for (const r of rows) {
        if (!(r.gama in levels)) {
          const cfg = RulesStore.load(brand.id, r.gama);
          const all = cfg && cfg.priceLevels && cfg.priceLevels.length ? cfg.priceLevels
            : [Migration.synthesizePvpLevel(cfg || { defaultMargin: 30, byFormat: {}, rounding: '2dec', marginMode: 'sale', manualPvp: {} })];
          const l = all.find(x => x.id === 'pvp');
          levels[r.gama] = l && Object.assign({}, l, { baseCostField: l.baseCost === 'tripleNeto' ? 'costTripleNeto' : l.baseCost === 'netoNeto' ? 'costNetoNeto' : 'costFactura' });
        }
        const level = levels[r.gama];
        const computed = level ? Pricing.compute(r, level) : null;
        const units = r.unitsPerBox != null ? r.unitsPerBox : ExcelWriter.unitsPerBoxFallback(brand.id, r.gama, r.liters);
        items.push({ brandId: brand.id, gama: r.gama, ref: r.ref, description: r.description, liters: r.liters,
          mode: level ? (level.formatModes || {})[r.formatKey] || null : null,
          cost: level ? Pricing.resolveCost(r, level) : null, pvp: computed ? computed.pvp : null,
          isManual: !!(computed && computed.isManual), units });
      }
    }

    const idx = EquivalenceIndex.isLoaded() ? EquivalenceIndex.load() : null;
    const groups = !idx ? [] : idx.groups.map(g => ({
      members: g.members.filter(m => !m.note && m.ref != null).map(m => {
        const idKey = EQUIV_BRAND_ALIASES[(m.brandKey || '').toUpperCase()];
        if (!idKey) return null;
        const brandId = idKey.split(':')[0];
        return { brandId, ref: m.ref, description: m.description, row: byBrand[brandId].get(String(m.ref).toUpperCase()) || null };
      }).filter(Boolean)
    }));

    const out = Object.assign(Diagnostics.priceChecks(items), Diagnostics.equivalenceChecks(groups, MasterCache.isInvalid));
    out.no_validas = MasterCache.invalidList().map(x => ({ brandId: x.brandId, ref: x.ref, description: x.description, detail: 'Marcada como no válida' }));
    out.fechas = await tariffDates();
    splitIgnored(out, ignoredRefs());
    return out;
  }

  /** Fecha de tarifa más reciente por marca: histórico compartido y, si falta, este equipo. */
  async function tariffDates() {
    let log = [];
    try { log = await TariffImportLog.fetchAll(true); }
    catch (err) { console.error('Diagnóstico: histórico', err); showToast('Sin conexión con el histórico: fechas solo de este ordenador.'); }
    return BRANDS.filter(b => !b.pending).map(b => {
      let date = log.filter(r => r.brand_id === b.id && r.tariff_date).map(r => r.tariff_date.slice(0, 10)).sort().pop() || null;
      for (const g of b.gamas) {
        const meta = Storage.get(`import_meta_${b.id}_${g}_factura`, null);
        const d = meta && meta.tariffDate;
        if (d && (!date || d > date)) date = d;
      }
      const days = date ? Math.floor((Date.now() - new Date(date).getTime()) / 86400000) : null;
      return { brandId: b.id, date, days, old: days == null || days > OLD_DAYS,
        detail: days == null ? 'Sin fecha de tarifa' : days < 0 ? 'Entra en vigor más adelante' : `Hace ${days} días` };
    });
  }

  function visible(key) {
    const brand = $('diagBrand').value;
    const text = $('diagSearch').value.trim().toLowerCase();
    return results[key].filter(x => (!brand || x.brandId === brand || (x.brands || []).includes(brand))
      && (!text || String(x.ref || '').toLowerCase().includes(text) || String(x.description || '').toLowerCase().includes(text)));
  }

  /** Columnas del aviso elegido: sirven para la pantalla y para el Excel. */
  function columns() {
    if (current === 'fechas') return [
      { header: 'Marca', width: 16, get: x => brandLabel(x.brandId) },
      { header: 'Última tarifa', width: 14, get: x => dmy(x.date) },
      { header: 'Antigüedad', width: 28, get: x => x.detail }
    ];
    const cols = [
      { header: 'Marca', width: 14, get: x => brandLabel(x.brandId) },
      { header: 'Ref', width: 18, get: x => x.ref },
      { header: 'Descripción', width: 50, get: x => x.description || '' }
    ];
    if (['sin_precio', 'bajo_regla', 'bajo_manual', 'sin_caja'].includes(current)) cols.push(
      { header: 'Coste', width: 11, num: true, get: x => eur(x.cost), raw: x => x.cost > 0 ? x.cost : null },
      { header: 'PVP', width: 11, num: true, get: x => eur(x.pvp), raw: x => x.pvp > 0 ? x.pvp : null });
    cols.push({ header: 'Detalle', width: 70, get: x => x.detail.replace(/\b(ad_parts_aceite|racing_oil|repsol|castrol|eni|shell)\b/, m => brandLabel(m)) });
    return cols;
  }

  function renderSummary() {
    $('diagSummary').innerHTML = Object.entries(CHECKS).map(([key, [label]]) => {
      const n = key === 'fechas' ? results[key].filter(x => x.old).length : visible(key).length;
      return `<button type="button" class="diag-card${key === current ? ' active' : ''}${n ? '' : ' ok'}" data-check="${key}"><b>${n}</b><span>${esc(label)}</span></button>`;
    }).join('');
  }

  function render() {
    if (!results) return;
    renderSummary();
    const cols = columns();
    if (current !== 'sin_precio' || !results.ignoradas.length) showIgnored = false;
    const list = visible(listKey());
    const action = current !== 'sin_precio' ? null : showIgnored ? 'Volver a avisar' : 'No se vende';
    $('diagHint').textContent = showIgnored ? 'Marcadas como «No se vende»: no avisan mientras no tengan precio.' : CHECKS[current][1];
    const toggle = $('btnDiagIgnored');
    toggle.classList.toggle('hidden', current !== 'sin_precio' || !results.ignoradas.length);
    toggle.textContent = showIgnored ? 'Volver a los avisos' : `Ver «No se vende» (${results.ignoradas.length})`;
    $('diagHead').innerHTML = `<tr>${cols.map(c => `<th class="${c.num ? 'num' : ''}">${esc(c.header)}</th>`).join('')}${action ? '<th></th>' : ''}</tr>`;
    $('diagBody').innerHTML = list.slice(0, MAX_ON_SCREEN).map((x, i) => `<tr class="${current === 'fechas' && x.old ? 'old' : ''}">${cols.map(c => `<td class="${c.num ? 'num' : ''}">${esc(c.get(x))}</td>`).join('')}${
      action ? `<td class="num"><button type="button" class="secondary outline diag-ignore" data-row="${i}">${action}</button></td>` : ''}</tr>`).join('')
      || `<tr><td colspan="${cols.length + (action ? 1 : 0)}" class="muted">Nada que revisar.</td></tr>`;
    $('diagCount').textContent = list.length > MAX_ON_SCREEN ? `Se ven ${MAX_ON_SCREEN} de ${list.length} (el Excel las lleva todas).` : `${list.length} filas`;
  }

  function setBadge(out) {
    const n = ACTIONABLE.reduce((sum, key) => sum + out[key].length, 0) + out.fechas.filter(x => x.old).length;
    const badge = $('diagBadge');
    badge.textContent = n > 99 ? '99+' : n;
    badge.title = `${n} avisos por revisar (no cuenta las referencias sin tarifa ni las no válidas)`;
    badge.classList.toggle('hidden', !n);
  }

  /** El globo se calcula solo, sin abrir la pantalla; la espera agrupa cambios seguidos. */
  function scheduleBadge() {
    clearTimeout(badgeTimer);
    badgeTimer = setTimeout(async () => {
      try { setBadge(await collect()); }
      catch (err) { console.error('Diagnóstico: globo', err); }
    }, 800);
  }

  async function refresh() {
    const run = ++running;
    results = null;
    $('diagSummary').innerHTML = '';
    $('diagHead').innerHTML = '';
    $('diagBody').innerHTML = '';
    $('diagCount').textContent = 'Revisando…';
    try {
      const out = await collect();
      if (run !== running) return;
      results = out;
      setBadge(out);
      render();
    } catch (err) {
      console.error('Diagnóstico', err);
      $('diagCount').textContent = 'No se ha podido completar la revisión.';
    }
  }

  async function download() {
    if (!results) return;
    const cols = columns();
    await ExcelWriter.exportTableExcel({
      sheetName: 'Diagnóstico',
      columns: cols.map(c => ({ header: c.header, width: c.width, fmt: c.raw ? 'eur' : undefined })),
      rows: visible(listKey()).map(x => cols.map(c => c.raw ? c.raw(x) : c.get(x)))
    }, $('diagBrand').value ? findBrand($('diagBrand').value).abbr : 'todas', `Diagnóstico ${CHECKS[current][0]}`.replace('1+2', '1y2'), new Date().toISOString().slice(0, 10));
  }

  function init() {
    $('diagBrand').innerHTML = '<option value="">Todas</option>' + BRANDS.filter(b => !b.pending).map(b => `<option value="${b.id}">${esc(b.label)}</option>`).join('');
    $('diagBrand').addEventListener('change', render);
    $('diagSearch').addEventListener('input', render);
    $('btnDiagExcel').addEventListener('click', download);
    $('diagSummary').addEventListener('click', (e) => {
      const card = e.target.closest('[data-check]');
      if (!card) return;
      current = card.dataset.check;
      showIgnored = false;
      render();
    });
    $('btnDiagIgnored').addEventListener('click', () => { showIgnored = !showIgnored; render(); });
    $('diagBody').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-row]');
      if (btn && results) setIgnored(visible(listKey())[+btn.dataset.row], !showIgnored);
    });
    Store.on('rules:changed', scheduleBadge);
    Store.on('screen:changed', (screen) => {
      if (screen !== 'diagnostics') { scheduleBadge(); return; }
      $('diagSearch').value = '';
      $('diagBrand').value = '';
      showIgnored = false;
      refresh();
    });
  }

  return { init };
})();
