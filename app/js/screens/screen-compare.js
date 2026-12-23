/* ============================================================================
   PANTALLA: COMPARACIÓN
   ============================================================================
   Carga (una vez, se cachea) los Excel de equivalencias de BASE DE
   CONOCIMIENTO/Equivalencias/Sistema actual de equivalencias (ver ADR 0085 —
   8 ficheros por tipo de uso final: Vehículo Ligero/Pesado/Agrícola/Eléctrico,
   Transmisión Automática + Manual y Ejes, Hidráulicos, Grasas) y permite, dada
   una ref importada de una marca, encontrar su grupo de equivalencia y
   comparar coste(s) y PVP(s) calculados de cada marca miembro que ya tenga
   tarifa en el maestro. Dos formas de buscar: una casilla libre (busca la ref
   tal cual, sin prefijo de marca — ver ADR 0056) en TODO el maestro, o el
   cascada Marca/Gama/Referencia de siempre. Reacciona en vivo a cambios de
   márgenes en la pantalla REGLAS vía Store. Ver ADR 0024.

   Segundo modo, "Ranking completo" (ver ADR 0083): en vez de una equivalencia
   a la vez, recorre TODOS los grupos de `EquivalenceIndex` y pinta una tabla
   con una fila por producto y una columna por marca (PVP + coste de factura),
   resaltando el más barato/caro de cada fila (por litro/kilo) y avisando cuando
   AD Parts o Racing Oil no están donde deben (ver PriceCheck, ADR 0105).
*/
const ScreenCompare = (() => {
  const $ = (id) => document.getElementById(id);
  let currentBrandId = null;
  let currentGama = 'default';
  let currentRef = null;
  let lastShown = null; // { brand, gama, ref } — para refrescar en vivo con Store.on('rules:changed')

  let compareMode = 'individual';
  let rankingRows = null; // null = aún no calculado en esta visita a la pantalla
  let rankingFilter = { text: '', category: '', alert: '' };
  let rankingBasis = 'pvp';   // 'pvp' | 'c2555' — qué precio se compara

  const RANK_BRAND_COLUMNS = [
    { id: 'ad_parts_aceite', label: 'AD Parts' },
    { id: 'racing_oil', label: 'Racing Oil' },
    { id: 'repsol', label: 'Repsol' },
    { id: 'castrol', label: 'Castrol' },
    { id: 'eni', label: 'Eni Live' },
    { id: 'shell', label: 'Shell' }
  ];
  // Qué tan "resuelta" está una celda del ranking — ver el reparto de miembros por columna en
  // `buildRankingRows`: un precio calculado pesa más que un marcador sin referencia.
  const STATE_RANK = { sin_equivalencia: -1, otros_formatos: 0, pendiente_de_cruce: 0, sin_tarifa: 1, sin_nivel: 2, ok: 3 };
  const RANK_CATEGORY_LABELS = {
    vehiculo_ligero: 'Vehículo Ligero', vehiculo_pesado: 'Vehículo Pesado',
    vehiculo_agricola: 'Vehículo Agrícola', vehiculo_electrico: 'Vehículo Eléctrico',
    transmision: 'Transmisión', hidraulicos: 'Hidráulicos', grasas: 'Grasas',
    desconocida: 'Otros'
  };

  function escapeHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function formatEur(v) {
    if (v == null || !isFinite(v)) return '—';
    return v.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
  }

  /** Las filas del maestro usan costFactura/costNetoNeto, no costPerPack (ver ADR 0008) —
   *  se remapea baseCostField a partir de baseCost antes de pasarlo a Pricing.compute. */
  function forMaster(level) {
    const baseCostField = level.baseCost === 'tripleNeto' ? 'costTripleNeto'
                        : level.baseCost === 'netoNeto' ? 'costNetoNeto'
                        : 'costFactura';
    return Object.assign({}, level, { baseCostField });
  }

  /** Todos los niveles que van a Skrit (PVP, Bidones y Cubas Neto, Netos Bonus…) — antes
   *  solo se mostraba "pvp"; ahora se comparan todos los que esa marca/gama tenga
   *  configurados, con su propia etiqueta. */
  function loadLevelsFor(brandId, gama) {
    const cfg = RulesStore.load(brandId, gama);
    const raw = (cfg && cfg.priceLevels && cfg.priceLevels.length)
      ? cfg.priceLevels
      : [Migration.synthesizePvpLevel(cfg || { defaultMargin: 30, byFormat: {}, rounding: '2dec', marginMode: 'sale', manualPvp: {} })];
    return raw.filter(l => l.goesToSkrit).map(forMaster);
  }

  /** Todas las entradas de EQUIV_BRAND_ALIASES para un brandId, con su gama declarada. Un
   *  brandId puede tener más de una (AD Parts: "AD PARTS" para Normal, "AD STANDARD" para
   *  Standard — el resto solo tiene una, la gama declarada ahí es orientativa, no una
   *  restricción real: los ficheros de equivalencias no distinguen gama salvo para AD Parts). */
  function brandKeysFor(brandId) {
    return Object.entries(EQUIV_BRAND_ALIASES)
      .filter(([, idKey]) => idKey.split(':')[0] === brandId)
      .map(([brandKey, idKey]) => ({ brandKey, declaredGama: idKey.split(':')[1] }));
  }
  function brandKeyForRow(brandId, gama) {
    const candidates = brandKeysFor(brandId);
    if (!candidates.length) return null;
    const exact = candidates.find(c => c.declaredGama === gama);
    return (exact || candidates[0]).brandKey;
  }

  /** AD Parts tiene DOS alias por gama (ej. normal → "AD PARTS" en el fichero de Aceites,
   *  "ADP" en los 4 ficheros "block") — `brandKeyForRow` solo probaba uno (el primero
   *  declarado), así que buscar desde el lado de AD Parts un producto de Grasas/
   *  Hidráulicos/Motor VI/Transmisión no encontraba nada aunque el grupo existiera. Se
   *  prueban TODOS los alias de esa marca/gama (la gama exacta primero) hasta que uno
   *  encuentre grupo. */
  function findEquivalentsForRow(brandId, gama, ref) {
    const candidates = brandKeysFor(brandId);
    const ordered = [...candidates].sort((a, b) => (a.declaredGama === gama ? 0 : 1) - (b.declaredGama === gama ? 0 : 1));
    for (const c of ordered) {
      const group = EquivalenceIndex.findEquivalents(c.brandKey, ref);
      if (group) return group;
    }
    return null;
  }

  /** Busca una ref en TODO el maestro (todas las marcas, todas las gamas) — ninguna marca
   *  lleva prefijo interno (ver ADR 0056), así que basta con comparar tal cual. */
  async function resolveRefAcrossBrands(typed) {
    const clean = typed.trim();
    if (!clean) return null;
    const upper = clean.toUpperCase();
    const brands = BRANDS.filter(b => !b.pending);
    for (const b of brands) {
      const rows = await MasterDB.getByBrandCurrentGamas(b.id);
      const hit = rows.find(r => r.ref.toUpperCase() === upper);
      if (hit) return { brand: b, row: hit };
    }
    return null;
  }

  /** Busca la fila de un miembro del grupo en TODAS las gamas de su marca — el alias de
   *  EQUIV_BRAND_ALIASES declara una gama "representativa", pero casi ninguna marca
   *  distingue de verdad por gama en los ficheros de equivalencias (solo AD Parts) — sin
   *  este fallback, un miembro real se reportaba "sin tarifa importada" solo porque su
   *  ref vivía en otra gama de la misma marca. */
  async function findMemberRow(mBrandId, declaredGama, prefixedRef) {
    const direct = await MasterDB.getByRef(mBrandId, declaredGama, prefixedRef);
    if (direct) return direct;
    const all = await MasterDB.getByBrandCurrentGamas(mBrandId);
    return all.find(r => r.ref === prefixedRef) || null;
  }

  function costChipsHtml(row) {
    const chips = [];
    if (row.costFactura != null) chips.push(`<span class="chip">Factura: ${formatEur(row.costFactura)}</span>`);
    if (row.costNetoNeto != null) chips.push(`<span class="chip">Neto-Neto: ${formatEur(row.costNetoNeto)}</span>`);
    if (row.costTripleNeto != null) chips.push(`<span class="chip">Triple Neto: ${formatEur(row.costTripleNeto)}</span>`);
    return chips.join('') || '<span class="muted">sin coste auditado</span>';
  }

  function memberRowHtml(brandLabel, ref, bodyHtml) {
    return `
      <div class="compare-member">
        <div class="compare-member-head"><strong>${escapeHtml(brandLabel)}</strong>${ref ? `<span class="muted">${escapeHtml(ref)}</span>` : ''}</div>
        ${bodyHtml}
      </div>
    `;
  }

  /** El fichero "spec" (aceites) no trae descripción por marca, solo columnas de spec
   *  técnica compartidas (VISCO/ACEA/ILSAC/LITROS, ver EquivalenceReader) — cuando ninguna
   *  marca del ranking tiene esa ref en el maestro, es la única pista real que queda para
   *  titular la fila con algo mejor que "categoría — ref". "SIN ACEA"/"SIN ILSAC" se
   *  descarta (no aporta nada, es la forma de marcar "no aplica" en el Excel). */
  function specLabelFor(specs) {
    if (!specs) return null;
    const visco = specs.VISCO || specs.SAE || null;
    const grade = [...new Set([specs.ACEA, specs.ILSAC, specs.API, specs.NLGI, specs.DIN].filter(v => v && !/^SIN\b/i.test(String(v))))].join(' / ');
    const size = specs.LITROS != null ? `${specs.LITROS} L` : (specs.KG != null ? `${specs.KG} kg` : null);
    const parts = [visco, grade || null, size].filter(Boolean);
    return parts.length ? parts.join(' ') : null;
  }

  /** Envase del grupo ("5 kg", "20 L", "500 ml") a partir de las specs del Excel, o del tamaño
   *  de algún miembro. Las filas de un mismo producto en varios envases (GLMO 5/45/185 kg) se
   *  titulaban igual y no se distinguían (ADR 0095). */
  function groupSizeLabel(group) {
    const specs = group.specs || {};
    const num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) && n > 0 ? n : null; };
    const fmt = (n) => String(n).replace('.', ',');
    let l = num(specs.LITROS);
    if (l != null) return l < 1 ? `${Math.round(l * 1000)} ml` : `${fmt(l)} L`;
    let k = num(specs.KG);
    if (k == null) { const m = group.members.find(x => num(x.size) != null); if (m) k = num(m.size); }
    return k != null ? `${fmt(k)} kg` : null;
  }

  /** Añade el envase a la descripción SOLO si esta no dice ya ninguno (las de tarifa suelen
   *  traerlo: "… 20L"); así nunca se contradice con lo que ya trae. */
  function withSize(description, group) {
    const size = groupSizeLabel(group);
    if (!size || !description) return description;
    const hasSize = /(^|[^0-9a-z])[0-9]+([.,][0-9]+)?[ ]*(kgs?|kilos?|litros?|lts?|ml|cc|grs?|l|k)([^a-z]|$)/i.test(description);
    return hasSize ? description : `${description} ${size.replace(' ', '')}`;
  }

  /** A qué columna del ranking corresponde un brandKey de los ficheros de equivalencias
   *  (ej. "AD STANDARD" → misma columna que "AD PARTS") — -1 si es una marca que no
   *  entra en el ranking (Racing Oil, o una marca sin mapear). */
  function rankColumnIndexForBrandKey(brandKey) {
    const idKey = EQUIV_BRAND_ALIASES[(brandKey || '').toUpperCase()];
    if (!idKey) return -1;
    const brandId = idKey.split(':')[0];
    return RANK_BRAND_COLUMNS.findIndex(c => c.id === brandId);
  }

  /** Recorre TODOS los grupos de equivalencia y calcula, por marca del ranking, el PVP y
   *  el coste de factura — una sola pasada por marca (`MasterDB.getByBrand` + `Map` por
   *  ref) en vez de repetir el escaneo completo por cada miembro de cada grupo, que es
   *  lo que hace `findMemberRow` (pensado para una comparación a la vez, no para cientos
   *  de grupos de golpe). */
  async function buildRankingRows() {
    if (!EquivalenceIndex.isLoaded()) return null;
    const { groups } = EquivalenceIndex.load();

    const rowsByBrand = {};
    for (const col of RANK_BRAND_COLUMNS) {
      const all = await MasterDB.getByBrandCurrentGamas(col.id);
      const map = new Map();
      for (const r of all) map.set(String(r.ref).toUpperCase(), r);
      rowsByBrand[col.id] = map;
    }

    const levelCache = {}; // `${brandId}:${gama}` → nivel PVP (o null si esa gama no tiene)
    function pvpLevelFor(brandId, gama) {
      const key = `${brandId}:${gama}`;
      if (key in levelCache) return levelCache[key];
      const level = loadLevelsFor(brandId, gama).find(l => l.id === 'pvp') || null;
      levelCache[key] = level;
      return level;
    }

    const rows = [];
    for (const group of groups) {
      const cols = RANK_BRAND_COLUMNS.map(() => ({ state: 'sin_equivalencia' }));
      const adCells = [];   // AD Parts y AD Standard del mismo producto (ver ADR 0106)
      for (const m of group.members) {
        const colIdx = rankColumnIndexForBrandKey(m.brandKey);
        if (colIdx < 0) continue; // marca fuera del ranking (Racing Oil, sin alias…)
        let cell;
        if (m.note === 'otros_formatos') cell = { state: 'otros_formatos', description: m.description || null };
        else if (m.note === 'pendiente_de_cruce') cell = { state: 'pendiente_de_cruce', description: m.description || null };
        else {
          const brandId = RANK_BRAND_COLUMNS[colIdx].id;
          const row = rowsByBrand[brandId].get(String(m.ref).toUpperCase());
          // El fichero "block" (Grasas, ver EquivalenceReader) trae su propia descripción por
          // miembro — se conserva aquí en TODOS los estados, no solo "ok", para poder titular
          // la fila aunque ninguna marca tenga tarifa importada todavía.
          if (!row) cell = { state: 'sin_tarifa', ref: m.ref, description: m.description || null };
          else {
            const level = pvpLevelFor(brandId, row.gama);
            const computed = level ? Pricing.compute(row, level) : null;
            cell = (!computed || computed.pvp == null)
              ? { state: 'sin_nivel', ref: m.ref, description: row.description || m.description || null }
              : { state: 'ok', ref: m.ref, description: row.description || m.description || null, pvp: computed.pvp, costFactura: row.costFactura,
                  gama: row.gama, cost: Pricing.resolveCost(row, level), isManual: computed.isManual,
                  liters: row.liters, mode: (level.formatModes || {})[row.formatKey] || null };
          }
        }
        // Una columna puede recibir más de un miembro (AD Parts: "AD PARTS" y "AD STANDARD";
        // 30 grupos reales traen los dos). Antes mandaba el primero en llegar, y si era un
        // marcador ("otro formato") se perdía el precio del segundo, que sí tenía ref real.
        // Ahora gana el miembro más resuelto; a igualdad, el primero (ADR 0091).
        if (RANK_BRAND_COLUMNS[colIdx].id === 'ad_parts_aceite' && cell.state === 'ok') adCells.push(cell);
        if (STATE_RANK[cell.state] > STATE_RANK[cols[colIdx].state]) cols[colIdx] = cell;
      }

      const anyMatched = cols.some(c => c.state !== 'sin_equivalencia');
      if (!anyMatched) continue; // grupo solo con marcas fuera del ranking (ej. únicamente Racing Oil)

      let description = cols.map(c => c.description).find(Boolean) || null;
      if (!description) {
        const specLabel = specLabelFor(group.specs);
        const anyRef = cols.map(c => c.ref).find(Boolean);
        if (specLabel && anyRef) description = `${specLabel} (${anyRef})`;
        else if (specLabel) description = specLabel;
        else if (anyRef) description = `${RANK_CATEGORY_LABELS[group.category] || group.category} — ${anyRef}`;
        else description = RANK_CATEGORY_LABELS[group.category] || group.category;
      }
      description = withSize(description, group).toUpperCase();   // todo en mayúsculas (ADR 0095)
      const extraAd = adCells.filter(c => c.ref !== cols[0].ref);   // columna 0 = AD
      rows.push({ groupId: group.groupId, category: group.category, description, cols, extraAd });
    }
    return rows;
  }

  /** Más barato/caro (por litro o kilo) y avisos de cada fila, según el precio elegido. */
  function analyzeRows() {
    for (const row of rankingRows) {
      const items = row.cols
        .map((cell, i) => ({ brandId: RANK_BRAND_COLUMNS[i].id, label: RANK_BRAND_COLUMNS[i].label, cell, i }))
        .filter(x => x.cell.state === 'ok');
      row.check = PriceCheck.analyze(items, rankingBasis);
      row.cheapestIdx = row.priciestIdx = -1;
      let min = Infinity, max = -Infinity;
      for (const x of items) {
        const u = PriceCheck.perUnit(x.brandId, x.cell, rankingBasis);
        if (u == null) continue;
        if (u < min) { min = u; row.cheapestIdx = x.i; }
        if (u > max) { max = u; row.priciestIdx = x.i; }
      }
      if (row.cheapestIdx === row.priciestIdx) row.cheapestIdx = row.priciestIdx = -1; // nada que resaltar
    }
  }

  function renderRankingSummary() {
    const count = (type) => rankingRows.filter(r => r.check.alerts.some(a => a.type === type)).length;
    // Sin ningún cruce de Racing Oil, un «0» daría a entender que está todo bien.
    const col = RANK_BRAND_COLUMNS.findIndex(c => c.id === 'racing_oil');
    const hayRacing = rankingRows.some(r => r.cols[col].state !== 'sin_equivalencia');
    $('compareRankingSummary').innerHTML = Object.entries(PriceCheck.TYPES).map(([type, label]) =>
      (type === 'racing_cara' && !hayRacing)
        ? '<span class="muted alert-note">Racing Oil: sin comparar, no tiene columna en los ficheros de equivalencias.</span>'
        : `<button type="button" class="alert-chip ${type}${rankingFilter.alert === type ? ' active' : ''}" data-alert="${type}">${escapeHtml(label)}: <b>${count(type)}</b></button>`
    ).join('');
  }

  function rankingRowMatchesFilter(row) {
    if (rankingFilter.alert === 'any' && !row.check.alerts.length) return false;
    if (rankingFilter.alert && rankingFilter.alert !== 'any' && !row.check.alerts.some(a => a.type === rankingFilter.alert)) return false;
    if (rankingFilter.category && row.category !== rankingFilter.category) return false;
    if (!rankingFilter.text) return true;
    const needle = rankingFilter.text.toLowerCase();
    if (row.description && row.description.toLowerCase().includes(needle)) return true;
    return row.cols.some(c => c.ref && String(c.ref).toLowerCase().includes(needle));
  }

  function rankingCellHtml(cell, cls, brandId, diff, adLiters) {
    if (cell.state === 'ok') {
      const tags = [];
      if (cell.mode === '1x2') tags.push('1+2');
      if (cell.mode === 'pvp_neto') tags.push('neto');
      if (cell.liters != null && cell.liters !== adLiters) tags.push(`${String(Number(cell.liters)).replace('.', ',')} L/kg`);
      if (diff != null) tags.push(`${PriceCheck.pct(diff)} vs AD`);
      return `<td class="ranking-cell ${cls}" title="Ref ${escapeHtml(cell.ref)}"><div class="pvp">${formatEur(PriceCheck.price(brandId, cell, rankingBasis))}</div>`
        + `<div class="cost muted">${formatEur(cell.costFactura)}</div><div class="cost ref">${escapeHtml(cell.ref)}${cell.isManual ? ' · manual' : ''}</div><div class="cost muted">${escapeHtml(tags.join(' · '))}</div></td>`;
    }
    if (cell.state === 'otros_formatos') return `<td class="ranking-cell"><span class="no-tarifa" title="Esta marca tiene el producto, pero no en este tamaño">otro formato</span></td>`;
    if (cell.state === 'pendiente_de_cruce') return `<td class="ranking-cell"><span class="pendiente-cruce" title="Puede que esta marca sí tenga el producto — todavía no se ha buscado/confirmado el cruce">pendiente</span></td>`;
    if (cell.state === 'sin_tarifa') return `<td class="ranking-cell"><span class="no-tarifa" title="Ref ${escapeHtml(cell.ref)} sin tarifa importada">sin tarifa</span></td>`;
    if (cell.state === 'sin_nivel') return `<td class="ranking-cell"><span class="no-tarifa" title="Sin nivel PVP configurado en Reglas">sin PVP</span></td>`;
    return `<td class="ranking-cell"><span class="muted">—</span></td>`;
  }

  function renderRankingCategorySelect(rows) {
    const sel = $('compareRankingCategory');
    const cats = [...new Set(rows.map(r => r.category))]
      .sort((a, b) => (RANK_CATEGORY_LABELS[a] || a).localeCompare(RANK_CATEGORY_LABELS[b] || b, 'es'));
    const keep = cats.includes(rankingFilter.category) ? rankingFilter.category : '';
    sel.innerHTML = '<option value="">Todas las categorías</option>'
      + cats.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(RANK_CATEGORY_LABELS[c] || c)}</option>`).join('');
    sel.value = keep;
    rankingFilter.category = keep;
  }

  function renderRankingTable() {
    if (!rankingRows) return;
    analyzeRows();
    renderRankingSummary();
    const visible = rankingRows.filter(rankingRowMatchesFilter);
    $('compareRankingBody').innerHTML = visible.map(row => `
      <tr>
        <td class="prod" title="${escapeHtml(row.description || '')}">${escapeHtml(row.description || '(sin descripción)')}</td>
        <td class="alerts">${row.check.alerts.map(a => `<div class="alert-tag ${a.type}">${escapeHtml(a.text)}</div>`).join('') || '<span class="muted">—</span>'}</td>
        ${row.cols.map((c, i) => rankingCellHtml(c, i === row.cheapestIdx ? 'cheapest' : i === row.priciestIdx ? 'priciest' : '',
          RANK_BRAND_COLUMNS[i].id, row.check.diffs[RANK_BRAND_COLUMNS[i].id], row.cols[0].liters)).join('')}
      </tr>
    `).join('');
    $('compareRankingCount').textContent = `Mostrando ${visible.length} de ${rankingRows.length} productos`;
  }

  /** Filas en la forma que usa el acercador (ver PriceAdvisor). */
  function advisorRows() {
    return (rankingRows || []).map(row => ({
      description: row.description, category: row.category,
      items: row.cols
        .map((cell, i) => Object.assign({ brandId: RANK_BRAND_COLUMNS[i].id, label: RANK_BRAND_COLUMNS[i].label }, cell))
        .concat(row.extraAd.map(cell => Object.assign({ brandId: 'ad_parts_aceite', label: 'AD Parts' }, cell)))
        .filter(x => x.state === 'ok')
        .map(x => x.brandId === 'ad_parts_aceite' && x.gama === 'standard' ? Object.assign(x, { label: 'AD Standard' }) : x)
    }));
  }

  async function renderAdvisorView(forceRebuild) {
    if (!rankingRows || forceRebuild) {
      rankingRows = await buildRankingRows();
      renderRankingCategorySelect(rankingRows || []);
    }
    ScreenAdvisor.render(rankingRows ? advisorRows() : null);
  }

  async function renderRankingView(forceRebuild) {
    if (!EquivalenceIndex.isLoaded()) {
      $('compareRankingBody').innerHTML = '<tr><td colspan="8" class="muted">Carga primero los Excel de cruces de referencias entre marcas, desde Importación.</td></tr>';
      $('compareRankingCount').textContent = '';
      return;
    }
    if (!rankingRows || forceRebuild) {
      $('compareRankingCount').textContent = 'Calculando…';
      rankingRows = await buildRankingRows();
      renderRankingCategorySelect(rankingRows || []);
    }
    renderRankingTable();
  }

  function setCompareMode(mode) {
    compareMode = mode;
    document.querySelectorAll('.mode-btn[data-compare-mode]').forEach(b => {
      b.classList.toggle('active', b.dataset.compareMode === mode);
    });
    $('compareIndividualView').classList.toggle('hidden', mode !== 'individual');
    $('compareRankingView').classList.toggle('hidden', mode !== 'ranking');
    $('compareAdvisorView').classList.toggle('hidden', mode !== 'advisor');
    $('screen-compare').classList.toggle('ranking-mode', mode !== 'individual');
    if (mode === 'ranking') renderRankingView();
    if (mode === 'advisor') renderAdvisorView();
  }

  function renderBrandSelect() {
    const sel = $('compareBrandSelect');
    sel.innerHTML = '<option value="">Ninguna</option>'
      + BRANDS.filter(b => !b.pending).map(b => `<option value="${b.id}">${escapeHtml(b.label)}</option>`).join('');
    sel.value = currentBrandId || '';
    renderGamaSelect();
  }

  function renderGamaSelect() {
    const brand = findBrand(currentBrandId);
    const sel = $('compareGamaSelect');
    // Sin marca elegida ("Ninguna"): ni gama ni referencia tienen sentido todavía.
    if (!currentBrandId) {
      sel.innerHTML = `<option value="">—</option>`;
      sel.disabled = true;
      $('compareRefSelect').innerHTML = '<option value="">Elige una marca primero</option>';
      $('compareRefSelect').disabled = true;
      return;
    }
    $('compareRefSelect').disabled = false;
    if (!brand || brand.gamas.length <= 1) {
      sel.innerHTML = `<option value="default">General</option>`;
      sel.disabled = true;
      currentGama = 'default';
    } else {
      sel.disabled = false;
      const labels = { normal: 'Normal', standard: 'Standard', sportcar: 'Sport Car', quimico: 'Químicos', default: 'General', automocion: 'Automoción', industria: 'Industria', 'productos-de-mantenimiento': 'Productos de Mantenimiento', marinos: 'Marinos', grasas: 'Grasas', alimentarios: 'Alimentarios', 'v-ligero': 'V. Ligero', 'v-pesado': 'V. Pesado', agricola: 'Agrícola', transmision: 'Transmisión', hidraulicos: 'Hidráulicos', grasa: 'Grasa', moto: 'Moto', classic: 'Classic', marina: 'Marina', anticogelante: 'Anticongelante', aditivos: 'Aditivos', advance: 'Advance', 'air-tool': 'Air Tool', corena: 'Corena', diala: 'Diala', gadinia: 'Gadinia', gadus: 'Gadus', 'heat-transfer': 'Heat Transfer', helix: 'Helix', hydraulic: 'Hydraulic', morlina: 'Morlina', omala: 'Omala', ondina: 'Ondina', 'paper-mach': 'Paper Mach', refrigeration: 'Refrigeration', rimula: 'Rimula', sirius: 'Sirius', spirax: 'Spirax', tegula: 'Tegula', tellus: 'Tellus', tonna: 'Tonna', transmission: 'Transmission', turbo: 'Turbo', 'vacuum-pump': 'Vacuum Pump', other: 'Other', crb: 'CRB', edge: 'EDGE', gtx: 'GTX', 'gtx-5w': 'GTX 5W', magnatec: 'Magnatec', 'castrol-on': 'Castrol ON', transmax: 'Transmax', vecton: 'Vecton', 'i-sint': 'i-Sint', 'i-sigma': 'i-Sigma', rotra: 'Rotra', 'i-ride': 'i-Ride', 'food-line': 'Food-Line', forestal: 'Forestal', anticongelantes: 'Anticongelantes' };
      sel.innerHTML = brand.gamas.map(g => `<option value="${g}">${escapeHtml(labels[g] || g)}</option>`).join('');
      currentGama = brand.gamas[0];
      sel.value = currentGama;
    }
    renderRefOptions();
  }

  async function renderRefOptions() {
    const sel = $('compareRefSelect');
    sel.innerHTML = '<option value="">Cargando…</option>';
    try {
      const rows = await MasterDB.getByBrand(currentBrandId, currentGama);
      if (!rows.length) {
        sel.innerHTML = '<option value="">Sin tarifa importada para esta marca/gama</option>';
        $('compareResult').innerHTML = '';
        return;
      }
      sel.innerHTML = '<option value="">Elige una referencia…</option>'
        + rows.map(r => `<option value="${escapeHtml(r.ref)}">${escapeHtml(r.ref)} — ${escapeHtml(r.description || '')} (${escapeHtml(Parser.formatLabel(r.liters))})</option>`).join('');
    } catch (e) {
      sel.innerHTML = '<option value="">Error leyendo el maestro</option>';
      console.error(e);
    }
  }

  /** Núcleo de la comparación — usado tanto por la casilla libre como por el cascada de
   *  selects, para que ambas formas de buscar den exactamente el mismo resultado. */
  async function renderGroupFor(brand, gama, ref) {
    lastShown = { brand, gama, ref };
    const el = $('compareResult');
    if (!EquivalenceIndex.isLoaded()) {
      el.innerHTML = '<p class="muted">Carga primero los Excel de cruces de referencias entre marcas, desde Importación.</p>';
      return;
    }
    const brandKey = brandKeyForRow(brand.id, gama);
    if (!brandKey) {
      el.innerHTML = `<p class="muted">Esta marca todavía no está mapeada en los ficheros de equivalencias (ver EQUIV_BRAND_ALIASES).</p>`;
      return;
    }
    const group = findEquivalentsForRow(brand.id, gama, ref);
    if (!group) {
      el.innerHTML = `<p class="muted">Sin equivalencia encontrada para <strong>${escapeHtml(ref)}</strong> en la base de conocimiento.</p>`;
      return;
    }

    const rowsHtml = [];
    for (const m of group.members) {
      if (m.note === 'otros_formatos') {
        rowsHtml.push(memberRowHtml(m.brandKey, null, '<span class="no-tarifa">en otros formatos</span>'));
        continue;
      }
      if (m.note === 'pendiente_de_cruce') {
        rowsHtml.push(memberRowHtml(m.brandKey, null, '<span class="pendiente-cruce">pendiente de cruzar</span>'));
        continue;
      }
      const memberIdKey = EQUIV_BRAND_ALIASES[(m.brandKey || '').toUpperCase()];
      if (!memberIdKey) {
        rowsHtml.push(memberRowHtml(m.brandKey, null, '<span class="no-tarifa">marca no mapeada</span>'));
        continue;
      }
      const [mBrandId, mGama] = memberIdKey.split(':');
      const mBrand = findBrand(mBrandId);
      const prefixedRef = m.ref;
      const masterRow = await findMemberRow(mBrandId, mGama, prefixedRef);
      if (!masterRow) {
        rowsHtml.push(memberRowHtml(mBrand ? mBrand.label : mBrandId, prefixedRef, '<span class="no-tarifa">sin tarifa importada</span>'));
        continue;
      }
      const levels = loadLevelsFor(mBrandId, masterRow.gama);
      const computed = levels.map(l => ({ level: l, c: Pricing.compute(masterRow, l) })).filter(x => x.c.pvp != null);
      const pvpsHtml = computed.length
        ? computed.map(({ level, c }) => `<span class="chip pvp">${escapeHtml(level.label)}: <strong>${formatEur(c.pvp)}</strong></span>`).join('')
        : '<span class="muted">sin niveles configurados</span>';
      // Beneficio en € según la regla vigente en Reglas para esa marca/gama (ver ADR
      // 0066) — mismo `gain` que ya calcula Pricing.compute, no un cálculo aparte.
      const gainsHtml = computed.length
        ? computed.map(({ level, c }) => `<span class="chip gain">${escapeHtml(level.label)} beneficio: <strong>${formatEur(c.gain)}</strong></span>`).join('')
        : '';
      rowsHtml.push(memberRowHtml(mBrand ? mBrand.label : mBrandId, prefixedRef, `
        <div>${escapeHtml(masterRow.description || '')}</div>
        <div class="compare-member-costs">${costChipsHtml(masterRow)}</div>
        <div class="compare-member-pvps">${pvpsHtml}</div>
        ${gainsHtml ? `<div class="compare-member-gains">${gainsHtml}</div>` : ''}
      `));
    }

    el.innerHTML = `<h4>Equivalencias de ${escapeHtml(ref)}</h4><div class="compare-members-grid">${rowsHtml.join('')}</div>`;
  }

  async function handleFreeSearch() {
    const input = $('compareRefInput');
    const typed = input.value;
    if (!typed.trim()) return;
    $('compareResult').innerHTML = '<p class="muted">Buscando…</p>';
    const found = await resolveRefAcrossBrands(typed);
    if (!found) {
      $('compareResult').innerHTML = `<p class="muted">No se ha encontrado ninguna referencia <strong>${escapeHtml(typed)}</strong> importada en el maestro (probado tal cual y con el prefijo de cada marca).</p>`;
      return;
    }
    await renderGroupFor(found.brand, found.row.gama, found.row.ref);
  }

  function setupListeners() {
    $('btnCompareSearch').addEventListener('click', handleFreeSearch);
    $('compareRefInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); handleFreeSearch(); } });
    $('compareBrandSelect').addEventListener('change', (e) => { currentBrandId = e.target.value; renderGamaSelect(); });
    $('compareGamaSelect').addEventListener('change', (e) => { currentGama = e.target.value; renderRefOptions(); });
    $('compareRefSelect').addEventListener('change', (e) => {
      currentRef = e.target.value || null;
      if (currentRef) renderGroupFor(findBrand(currentBrandId), currentGama, currentRef);
      else $('compareResult').innerHTML = '';
    });
    document.querySelectorAll('.mode-btn[data-compare-mode]').forEach(b => {
      b.addEventListener('click', () => setCompareMode(b.dataset.compareMode));
    });
    $('compareRankingSearch').addEventListener('input', (e) => { rankingFilter.text = e.target.value.trim(); renderRankingTable(); });
    $('compareRankingCategory').addEventListener('change', (e) => { rankingFilter.category = e.target.value; renderRankingTable(); });
    $('compareRankingBasis').addEventListener('change', (e) => { rankingBasis = e.target.value; renderRankingTable(); });
    $('compareRankingAlert').addEventListener('change', (e) => { rankingFilter.alert = e.target.value; renderRankingTable(); });
    $('compareRankingSummary').addEventListener('click', (e) => {
      const chip = e.target.closest('.alert-chip');
      if (!chip) return;
      rankingFilter.alert = rankingFilter.alert === chip.dataset.alert ? '' : chip.dataset.alert;
      $('compareRankingAlert').value = rankingFilter.alert;
      renderRankingTable();
    });
    Store.on('rules:changed', () => {
      if (lastShown) renderGroupFor(lastShown.brand, lastShown.gama, lastShown.ref);
      if (compareMode === 'ranking') renderRankingView(true);
      else if (compareMode === 'advisor') renderAdvisorView(true);
      else rankingRows = null;
    });
    // Reinicio completo al volver a Comparación (pedido por Yako): antes la marca
    // sobrevivía entre visitas pero gama/referencia se reseteaban y las tarjetas de la
    // búsqueda anterior se quedaban en pantalla — daba la impresión de que ese resultado
    // correspondía a los selects recién reseteados, cuando en realidad era de la
    // búsqueda de antes. Mejor pedir marca/gama/ref cada vez que dejar un estado a
    // medias que no coincide con lo que se ve.
    Store.on('screen:changed', (screen) => {
      if (screen !== 'compare') return;
      currentBrandId = null;
      currentGama = 'default';
      currentRef = null;
      lastShown = null;
      $('compareRefInput').value = '';
      $('compareResult').innerHTML = '';
      renderBrandSelect();
      // El ranking también se recalcula desde cero en cada visita — es una tabla
      // completa, no un filtro de sesión, y así nunca muestra datos de una maestro/
      // reglas que hayan cambiado mientras tanto en otra pestaña (mismo motivo que el
      // reinicio completo de arriba).
      rankingRows = null;
      rankingFilter = { text: '', category: '', alert: '' };
      $('compareRankingSearch').value = '';
      $('compareRankingAlert').value = '';
      ScreenAdvisor.reset();
      setCompareMode('individual');
    });
  }

  function init() {
    renderBrandSelect();
    setupListeners();
    ScreenAdvisor.init();
  }

  return { init };
})();
