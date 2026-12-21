/* ============================================================================
   PANTALLA: IMPORTACIÓN
   ============================================================================
   Solo la cuadrícula de tarjetas por marca (estado de la última tarifa
   importada, leído de los metadatos `import_meta_*` en localStorage) y la
   carga de ficheros: cada tarjeta tiene su propia zona de arrastre para la
   tarifa de esa marca; la zona central es solo para el Excel de cruce de
   rebranding (SIRDI antigua ↔ nueva, ver ADR 0009). La vista de la tarifa ya
   cargada (tabla, filtros, KPIs, margen) vive en la pantalla Tarifas — esta
   pantalla solo lee el fichero, persiste en MasterDB, y entrega el resultado
   a `LoadedTariff` para que Tarifas lo muestre.
*/
const ScreenImport = (() => {

  /* ----- elementos del DOM ----- */
  const $ = (id) => document.getElementById(id);

  /* ----- etiquetas de gama, para las líneas de estado de las tarjetas ----- */
  const GAMA_LABELS = {
    normal: 'Normal', standard: 'Standard', sportcar: 'Sport Car', quimico: 'Químicos', default: 'General',
    'i-sint': 'i-Sint', 'i-sigma': 'i-Sigma', rotra: 'Rotra', industria: 'Industria',
    'i-ride': 'i-Ride', 'food-line': 'Food-Line', grasas: 'Grasas', forestal: 'Forestal',
    anticongelantes: 'Anticongelantes',
    automocion: 'Automoción', 'productos-de-mantenimiento': 'Productos de Mantenimiento',
    marinos: 'Marinos', alimentarios: 'Alimentarios',
    'v-ligero': 'V. Ligero', 'v-pesado': 'V. Pesado', agricola: 'Agrícola', transmision: 'Transmisión',
    hidraulicos: 'Hidráulicos', grasa: 'Grasa', moto: 'Moto', classic: 'Classic',
    marina: 'Marina', anticogelante: 'Anticongelante', aditivos: 'Aditivos',
    advance: 'Advance', 'air-tool': 'Air Tool', corena: 'Corena', diala: 'Diala',
    gadinia: 'Gadinia', gadus: 'Gadus', 'heat-transfer': 'Heat Transfer', helix: 'Helix',
    hydraulic: 'Hydraulic', morlina: 'Morlina', omala: 'Omala', ondina: 'Ondina',
    'paper-mach': 'Paper Mach', refrigeration: 'Refrigeration', rimula: 'Rimula',
    sirius: 'Sirius', spirax: 'Spirax', tegula: 'Tegula', tellus: 'Tellus', tonna: 'Tonna',
    transmission: 'Transmission', turbo: 'Turbo', 'vacuum-pump': 'Vacuum Pump',
    other: 'Other', crb: 'CRB', edge: 'EDGE', gtx: 'GTX', 'gtx-5w': 'GTX 5W',
    magnatec: 'Magnatec', 'castrol-on': 'Castrol ON', transmax: 'Transmax', vecton: 'Vecton'
  };

  function escapeHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /** "2026-08-04" -> "04/08/26" — más corto para que quepa en una línea en la tarjeta de marca. */
  function formatShortDate(iso) {
    if (!iso) return '';
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
    return m ? `${m[3]}/${m[2]}/${m[1].slice(2)}` : iso;
  }

  function importMetaKey(brandId, gama) {
    return `import_meta_${brandId}_${gama}_factura`;
  }

  /* ----- render: cuadrícula de tarjetas por marca ----- */
  function renderBrandCards() {
    const el = $('brandGrid');
    if (!el) return;
    el.innerHTML = BRANDS.map(b => {
      const abbrHtml = escapeHtml(b.abbr || '');
      // Logo real de la marca (app/img/brands/<id>.png) sobre baldosa blanca; si no carga, vuelven las siglas de color.
      const icon = b.pending
        ? `<div class="brand-icon" style="background:${escapeHtml(b.color || '#94a3b8')}">${abbrHtml}</div>`
        : `<div class="brand-icon has-logo" style="background:#fff"><img src="img/brands/${escapeHtml(b.id)}.png" alt="${escapeHtml(b.label)}" onerror="this.parentNode.classList.remove('has-logo');this.parentNode.style.background='${escapeHtml(b.color || '#94a3b8')}';this.parentNode.textContent='${abbrHtml}'"></div>`;
      if (b.pending) {
        return `<div class="brand-card pending"><div class="brand-card-head">${icon}<h4>${escapeHtml(b.label)}</h4></div><div class="line">Próximamente</div></div>`;
      }
      // Cada gama es una fila de mini-tabla alineada: Tarifa | Refs | Fecha. Cabecera
      // común arriba para que las tres columnas se lean de un vistazo en todas las tarjetas.
      const row = (label, meta, importedTitle) => {
        if (!meta) {
          return `<div class="tariff-row none"><span class="t-name">${escapeHtml(label)}</span><span class="t-empty">sin importar</span></div>`;
        }
        const date = formatShortDate(meta.tariffDate || meta.importedAt);
        return `<div class="tariff-row" title="${escapeHtml(importedTitle)}">`
          + `<span class="t-name">${escapeHtml(label)}</span>`
          + `<span class="t-refs">${Number(meta.rowCount || 0).toLocaleString('es-ES')}</span>`
          + `<span class="t-date">${escapeHtml(date || '—')}</span></div>`;
      };
      const importedTip = (m) => m && m.importedAt ? `Importada el ${formatShortDate(m.importedAt)}` : '';
      let rows;
      if (b.separateFiles) {
        rows = b.gamas.map(g => {
          const meta = Storage.get(importMetaKey(b.id, g), null);
          const label = GAMA_LABELS[g] || (g.charAt(0).toUpperCase() + g.slice(1));
          return row(label, meta, importedTip(meta));
        }).join('');
      } else {
        // Todas las gamas llegan juntas en el mismo Excel (una pestaña por gama) — una
        // sola fila resumen en vez de una por gama.
        let totalRows = 0, latestDate = null, importedAt = null, anyImported = false;
        for (const g of b.gamas) {
          const meta = Storage.get(importMetaKey(b.id, g), null);
          if (!meta) continue;
          anyImported = true;
          totalRows += meta.rowCount || 0;
          const d = meta.tariffDate || meta.importedAt;
          if (d && (!latestDate || d > latestDate)) latestDate = d;
          if (meta.importedAt && (!importedAt || meta.importedAt > importedAt)) importedAt = meta.importedAt;
        }
        rows = row('General', anyImported ? { rowCount: totalRows, tariffDate: latestDate } : null,
          importedTip({ importedAt }));
      }
      const gamaLines = `<div class="tariff-table"><div class="tariff-row head"><span class="t-name">Tarifa</span><span class="t-refs">Refs</span><span class="t-date">Fecha</span></div>${rows}</div>`;
      const dropZone = `
        <div class="brand-drop" data-brand-drop="${escapeHtml(b.id)}" title="Arrastra o elige la tarifa de ${escapeHtml(b.label)}">
          Arrastra tarifa o pulsa
          <input type="file" class="brand-drop-input" data-brand-input="${escapeHtml(b.id)}" accept=".xlsx,.xls" hidden>
        </div>`;
      return `<div class="brand-card"><div class="brand-card-head">${icon}<h4>${escapeHtml(b.label)}</h4></div>${gamaLines}${dropZone}</div>`;
    }).join('');
  }

  /** Persiste en el maestro (IndexedDB) las filas de esta importación, gama a gama, y
   *  actualiza los metadatos de la tarjeta de marca. */
  function persistToMaster(supplierId, gamas, allRows, tariffDate) {
    for (const gama of gamas) {
      const gamaRows = allRows.filter(r => r.gama === gama);
      if (!gamaRows.length) continue;
      MasterDB.putRows(supplierId, gama, gamaRows, 'factura')
        .then(() => {
          Storage.set(importMetaKey(supplierId, gama), {
            importedAt: todayLocalISO(),
            tariffDate,
            rowCount: gamaRows.length
          });
          renderBrandCards();
        })
        .catch(err => console.error('MasterDB.putRows error', err));
    }
  }

  /* ----- handlers ----- */
  /** Guarda el resumen en el histórico compartido (Neon). No bloquea ni deshace el import:
   *  si falla, se avisa y el resumen se ve igualmente en el cuadro de al terminar. */
  function recordInHistory(summary) {
    TariffImportLog.record(summary).catch(err => {
      console.error('TariffImportLog.record', err);
      const el = $('loadStatus');
      if (el) el.insertAdjacentHTML('beforeend', `<br><small style="color: var(--pico-del-color);">⚠ La importación está hecha, pero no se pudo guardar en el histórico: ${escapeHtml(err.message)}</small>`);
    });
  }

  /** Lo que había ANTES de importar, para comparar: por cada gama, la tarifa "vigente" si se
   *  guardó una en este ordenador; si no, lo que hubiera ya en el maestro. */
  async function collectPrevious(brand, gamas, tariffDate) {
    const master = await MasterDB.getByBrand(brand.id, null);
    const previousByGama = new Map();
    for (const g of gamas) {
      const ident = g === 'default' ? brand.label : `${brand.label} ${g}`;
      const vigente = History.load(ident);
      if (vigente && Array.isArray(vigente.refs)) { previousByGama.set(g, vigente); continue; }
      previousByGama.set(g, ImportCheck.previousFromMaster(master.filter(r => r.gama === g && typeof r.costFactura === 'number'), tariffDate));
    }
    return previousByGama;
  }

  /* ----- importación en dos fases (ADR 0103) -----
     Fase 1 (`analyzeFile`): se lee el fichero SIN guardar nada y se diagnostica — ¿es un Excel?,
     ¿se reconoce el formato?, ¿está completo?, ¿es nuevo o ya se importó? — y se calcula lo que
     entraría (el resumen). Fase 2 (`commit`, solo si se pulsa Importar): se guarda en el maestro,
     se anota en el histórico y se enseña el resumen final. */

  const MAX_BYTES = 40 * 1024 * 1024;

  /** Importaciones anteriores del mismo fichero (misma huella SHA-256) o con el mismo nombre. */
  async function findPriorImports(brandId, fileHash, fileName) {
    try {
      const all = await Promise.race([TariffImportLog.fetchAll(), new Promise((_, rej) => setTimeout(() => rej(new Error('El histórico no responde (más de 8 s).')), 8000))]);
      const rows = all.filter(r => r.brand_id === brandId && !r.reconstructed);
      const sameFile = fileHash ? rows.find(r => r.summary && r.summary.fileHash === fileHash) : null;
      const sameName = !sameFile ? rows.find(r => r.file_name && r.file_name === fileName) : null;
      return { sameFile: sameFile || null, sameName: sameName || null, unavailable: false };
    } catch (err) {
      console.error('findPriorImports', err);
      return { sameFile: null, sameName: null, unavailable: true };
    }
  }

  /** Línea "¿es nuevo?" del diagnóstico: mismo fichero ya importado > sin cambios respecto al
   *  maestro > mismo nombre con otro contenido > nuevo. Devuelve { check, duplicate }. */
  function noveltyCheck(prior, unchanged, hash) {
    const when = (row) => fmtLongDate(row.tariff_date || (row.imported_at || '').slice(0, 10));
    if (prior.sameFile) {
      return { duplicate: true, check: { status: 'warn', flash: true, title: `⚠ ESTE MISMO FICHERO YA SE IMPORTÓ el ${when(prior.sameFile)}`,
        detail: 'Es idéntico (mismo contenido). Importarlo otra vez no cambiaría nada.' } };
    }
    if (unchanged) {
      return { duplicate: true, check: { status: 'warn', flash: true, title: 'Sin cambios: todo lo que trae ya está en el maestro con el mismo precio',
        detail: 'No aportaría nada nuevo.' + (prior.sameName ? ` Hay una importación con este nombre del ${when(prior.sameName)}.` : '') } };
    }
    if (prior.sameName) {
      return { duplicate: false, check: { status: 'info', title: `Hay una importación con este mismo nombre (${when(prior.sameName)}), pero el contenido es distinto`,
        detail: 'Parece una versión actualizada del mismo fichero.' } };
    }
    return { duplicate: false, check: { status: 'ok', title: 'Es nuevo: no se había importado antes',
      detail: prior.unavailable ? 'No se pudo consultar el histórico; solo se ha comparado con el maestro.' : (hash ? '' : 'No se pudo calcular la huella del fichero; solo se ha comparado con el maestro.') } };
  }

  function fmtLongDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    return m ? `${m[3]}/${m[2]}/${m[1]}` : (iso || '—');
  }

  /** Fase 1 para el fichero de triple-neto de AD Parts. */
  async function analyzeTriple(ctx) {
    const { view, checks, workbook, hash, file, brandId } = ctx;
    const brand = findBrand(brandId);
    let parsed;
    try { parsed = AdPartsTripleNeto.parse(workbook); } catch (err) {
      checks.push({ status: 'err', title: 'No se ha entendido el fichero de triple-neto', detail: err.message });
      return { view };
    }
    checks.push({ status: 'ok', title: 'Formato reconocido: triple-neto de AD Parts', detail: `Hoja «${parsed.sheetUsed}», mes ${parsed.monthLabel}.` });
    step('leyendo el maestro local (triple-neto)');
    const existing = await MasterDB.getByBrand(brandId, null);
    const rowByRef = new Map(existing.map(r => [r.ref, r]));
    const matched = [], unmatchedRefs = [], badCostRefs = [], suspectRefs = [];
    for (const row of parsed.rows) {
      // Coste 0 o negativo = dato roto en el Excel del proveedor: NO se importa (se mantiene el anterior).
      if (!(typeof row.costTripleNeto === 'number' && row.costTripleNeto > 0)) { if (rowByRef.has(row.ref)) badCostRefs.push(row.ref); continue; }
      const ex = rowByRef.get(row.ref);
      if (!ex) { unmatchedRefs.push(row.ref); continue; }
      // Salto absurdo (menos de la mitad o más del doble del triple-neto anterior) = casi seguro fórmula rota en el Excel: no se importa.
      if (typeof ex.costTripleNeto === 'number' && ex.costTripleNeto > 0 && (row.costTripleNeto < ex.costTripleNeto * 0.5 || row.costTripleNeto > ex.costTripleNeto * 2)) { suspectRefs.push(row.ref); continue; }
      matched.push({ row, gama: ex.gama, prev: ex.costTripleNeto });
    }
    const check = ImportCheck.validateTripleNeto(parsed, { matched: matched.length, unmatched: unmatchedRefs.length, unmatchedRefs });
    if (!check.ok) {
      check.errors.forEach(e => checks.push({ status: 'err', title: 'El fichero no se ha entendido por completo', detail: e.message }));
      return { view };
    }
    checks.push({ status: 'ok', title: `Completo: ${parsed.rows.length} referencias leídas`, detail: 'Ninguna fila a medias.' });
    const tariffDate = todayLocalISO();
    const summary = ImportCheck.summarizeTripleNeto({ brand, parsed, fileName: file.name, fileHash: hash, tariffDate, matched, unmatchedRefs, check });
    step('consultando el histórico');
    const prior = await findPriorImports(brandId, hash, file.name);
    const nov = noveltyCheck(prior, ImportCheck.tripleUnchanged(matched), hash);
    checks.push(nov.check);
    if (suspectRefs.length) {
      summary.warnings = (summary.warnings || []).concat([{ code: 'suspect-jump', message: `${suspectRefs.length} referencia(s) con un cambio sospechoso NO se importan: revisa el Excel, parece un error del fichero. Se mantiene su triple-neto anterior.`, refs: suspectRefs }]);
    }
    if (badCostRefs.length) {
      summary.warnings = (summary.warnings || []).concat([{ code: 'skipped-cost', message: `${badCostRefs.length} referencia(s) con coste 0 o negativo NO se importan: se mantiene su triple-neto anterior.`, refs: badCostRefs }]);
    }
    view.summary = summary;
    view.canImport = true;
    view.duplicate = nov.duplicate;
    view.confirmLabel = nov.duplicate ? 'Importar de todos modos' : 'Importar';
    const commit = async () => {
      const byGama = new Map();
      for (const m of matched) {
        if (!byGama.has(m.gama)) byGama.set(m.gama, []);
        // Solo la ref y su triple-neto: la descripción, litros y formato del fichero de triple-neto no
        // son fiables (col. A trae rótulos como «(AD STANDARD)») y pisaban los de la tarifa de factura.
        byGama.get(m.gama).push({ ref: m.row.ref, costTripleNeto: m.row.costTripleNeto });
      }
      for (const [gama, rows] of byGama) await MasterDB.putRows(brandId, gama, rows, 'factura');
      $('loadStatus').innerHTML = `<small class="muted">✓ Triple-neto (<strong>${escapeHtml(String(parsed.monthLabel))}</strong>): ` +
        `<strong>${matched.length}</strong> referencias actualizadas` +
        (unmatchedRefs.length ? `, <strong>${unmatchedRefs.length}</strong> sin emparejar (todavía sin importar con su tarifa de factura).` : '.') + `</small>`;
      recordInHistory(summary);
      ImportSummary.open(summary, { justImported: true });
    };
    return { view, commit };
  }

  /** Fase 1: analiza el fichero sin guardar nada. Devuelve { view, commit? } — `commit` solo
   *  existe si el fichero se puede importar. */
  async function analyzeFile(file, targetBrandId) {
    const targetBrand = findBrand(targetBrandId);
    const checks = [];
    const view = { fileName: file.name, brandLabel: targetBrand ? targetBrand.label : '', checks, summary: null, canImport: false, duplicate: false };

    if (file.size > MAX_BYTES) {
      checks.push({ status: 'err', title: 'El fichero es demasiado grande para ser una tarifa', detail: `${(file.size / 1048576).toFixed(0)} MB.` });
      return { view };
    }
    step('leyendo el fichero');
    const buf = await file.arrayBuffer();
    const sniff = ImportCheck.sniffFile(buf, file.name);
    if (sniff.type !== 'excel') {
      checks.push({ status: 'err', title: 'No es un fichero Excel', detail: sniff.label + ' Arrastra el Excel (.xlsx o .xls) que envía el proveedor.' });
      return { view };
    }
    let workbook;
    try { workbook = XLSX.read(buf, { type: 'array' }); } catch (err) {
      checks.push({ status: 'err', title: 'No se puede abrir el Excel', detail: 'Está dañado o protegido con contraseña.' });
      return { view };
    }
    checks.push({ status: 'ok', title: 'Es un fichero Excel', detail: `${sniff.label}, ${workbook.SheetNames.length} hoja${workbook.SheetNames.length === 1 ? '' : 's'}.` });
    step('calculando la huella del fichero');
    const hash = await ImportCheck.sha256(buf);

    // AD Parts manda el triple-neto aparte, sin tarifa completa: se desvía antes de los perfiles.
    if (targetBrandId === 'ad_parts_aceite' && AdPartsTripleNeto.detect(workbook)) {
      return analyzeTriple({ view, checks, workbook, hash, file, brandId: targetBrandId });
    }

    let result;
    try { result = ExcelReader.read(buf, file.name); } catch (err) {
      checks.push({ status: 'err', title: 'No se reconoce el formato de la tarifa', detail: err.message });
      return { view };
    }
    const brand = findBrand(result.id) || targetBrand;
    view.brandLabel = brand ? brand.label : result.supplier;
    checks.push({ status: 'ok', title: `Formato reconocido: ${result.supplier}`, detail: result.sheetUsed ? `Hoja «${result.sheetUsed}».` : '' });
    if (result.id && result.id !== targetBrandId) {
      checks.push({ status: 'warn', title: `Parece de ${brand ? brand.label : result.supplier}, no de ${targetBrand ? targetBrand.label : targetBrandId}`,
        detail: `Lo soltaste en la tarjeta de ${targetBrand ? targetBrand.label : targetBrandId}. Si lo importas, se guardará como ${brand ? brand.label : result.supplier}.` });
    }

    // Comprobación todo-o-nada (ADR 0102).
    const check = ImportCheck.validateTariff(result, brand);
    if (!check.ok) {
      check.errors.forEach(e => checks.push({ status: 'err', title: 'El fichero no se ha entendido por completo', detail: e.message + (e.refs && e.refs.length ? ` (${e.refs.slice(0, 5).join(', ')}${e.refs.length > 5 ? '…' : ''})` : '') }));
      return { view };
    }
    const cov = check.stats.coverage;
    checks.push({ status: 'ok', title: `Completo: ${result.rows.length} referencias leídas, ninguna fila a medias`,
      detail: cov ? `Cobertura ${Math.round(Math.min(1, cov.read / cov.candidates) * 100)} % de las filas de la hoja.` : '' });

    // Lo anterior hay que leerlo ANTES de importar (después ya estaría pisado).
    const gamas = (result.gamas && result.gamas.length) ? result.gamas : ['default'];
    const tariffDate = todayLocalISO();
    step('leyendo el maestro local');
    const previousByGama = await collectPrevious(brand, gamas, tariffDate);
    const pendingValidation = result.rows.filter(r => !MasterCache.isInvalid(result.id, r.ref) && !MasterCache.get(result.id, r.ref)
      && !(r._aliasOf && MasterCache.get(result.id, r._aliasOf))).length;
    const invalidSkipped = result.rows.filter(r => MasterCache.isInvalid(result.id, r.ref)).length;
    const summary = ImportCheck.summarizeTariff({
      brand, result, fileName: file.name, fileHash: hash, tariffDate, previousByGama,
      rebrandPairs: RebrandMap.load(result.id), pendingValidation, invalidSkipped, check
    });

    const master = (await MasterDB.getByBrand(brand.id, null)).filter(r => gamas.includes(r.gama));
    step('consultando el histórico');
    const prior = await findPriorImports(brand.id, hash, file.name);
    const nov = noveltyCheck(prior, ImportCheck.tariffUnchanged(result.rows.filter(r => !MasterCache.isInvalid(result.id, r.ref)), master), hash);
    checks.push(nov.check);

    view.summary = summary;
    view.canImport = true;
    view.duplicate = nov.duplicate;
    view.confirmLabel = nov.duplicate ? 'Importar de todos modos' : 'Importar';

    // Fase 2: solo si se confirma.
    const commit = async () => {
      $('loadStatus').innerHTML = `<small class="muted">✓ <strong>${result.rows.length}</strong> referencias cargadas de <strong>${escapeHtml(result.supplier)}</strong> (hoja <code>${escapeHtml(result.sheetUsed)}</code>).</small>`;
      persistToMaster(result.id, gamas, result.rows, tariffDate);
      LoadedTariff.set({ supplier: result.supplier, supplierId: result.id, gamas, allRows: result.rows, tariffDate, sheetUsed: result.sheetUsed });
      recordInHistory(summary);
      ImportSummary.open(summary, { justImported: true, goToTarifas: true, onGoToTarifas: () => Router.show('tarifas') });
    };
    return { view, commit };
  }

  /** Fase 1 + cuadro de confirmación + fase 2, común a todas las zonas de carga.
   *  `analyze` devuelve { view, commit? }; `statusEl` es donde se deja el estado en pantalla. */
  let stepNow = '';
  const step = (t) => { stepNow = t; };

  function runTwoPhase(statusEl, fileLabel, analyze) {
    statusEl.classList.remove('hidden');
    statusEl.innerHTML = `<small class="muted">Analizando <strong>${escapeHtml(fileLabel)}</strong>…</small>`;
    ImportSummary.openLoading(fileLabel);
    step('inicio');
    let settled = false;
    const watchdog = setTimeout(() => {
      if (settled) return;
      ImportSummary.openAnalysis({ fileName: fileLabel, brandLabel: '', checks: [{ status: 'err', title: 'El análisis no termina', detail: 'Se quedó esperando en el paso «' + stepNow + '». No se ha guardado nada. Recarga la página (Ctrl+Shift+R) e inténtalo otra vez; si se repite, dime este paso.' }], summary: null, canImport: false });
    }, 30000);
    analyze().then(({ view, commit }) => {
      settled = true; clearTimeout(watchdog);
      if (view.canImport && commit) {
        statusEl.innerHTML = `<small class="muted">Fichero analizado: <strong>${escapeHtml(fileLabel)}</strong>. Revisa el cuadro y confirma para importar.</small>`;
        ImportSummary.openAnalysis(view, () => {
          Promise.resolve().then(commit).catch(err => {
            console.error(err);
            statusEl.innerHTML = `<small style="color: var(--pico-del-color);">❌ ${escapeHtml(err.message)}</small>`;
          });
        });
      } else {
        const why = view.checks.find(c => c.status === 'err');
        statusEl.innerHTML = `<small style="color: var(--pico-del-color);">❌ ${escapeHtml(why ? why.title : 'No se puede importar')}. No se ha importado nada.</small>`;
        ImportSummary.openAnalysis(view);
      }
    }).catch(err => {
      settled = true; clearTimeout(watchdog);
      console.error(err);
      statusEl.innerHTML = `<small style="color: var(--pico-del-color);">❌ ${escapeHtml(err.message)} No se ha importado nada.</small>`;
      ImportSummary.openAnalysis({ fileName: fileLabel, brandLabel: '', checks: [{ status: 'err', title: 'No se ha podido analizar el fichero', detail: err.message }], summary: null, canImport: false });
    });
  }

  /** Comprobaciones comunes (tamaño, tipo real, apertura) de un Excel de apoyo. Devuelve el
   *  workbook o null (con el error ya anotado en `checks`). */
  async function readExcelChecked(file, checks, prefix) {
    const p = prefix || '';
    if (file.size > MAX_BYTES) {
      checks.push({ status: 'err', title: `${p}El fichero es demasiado grande`, detail: `${(file.size / 1048576).toFixed(0)} MB.` });
      return null;
    }
    const buf = await file.arrayBuffer();
    const sniff = ImportCheck.sniffFile(buf, file.name);
    if (sniff.type !== 'excel') {
      checks.push({ status: 'err', title: `${p}No es un fichero Excel`, detail: sniff.label + ' Arrastra un Excel (.xlsx o .xls).' });
      return null;
    }
    try {
      const wb = XLSX.read(buf, { type: 'array' });
      if (!p) checks.push({ status: 'ok', title: 'Es un fichero Excel', detail: `${sniff.label}, ${wb.SheetNames.length} hoja${wb.SheetNames.length === 1 ? '' : 's'}.` });
      return wb;
    } catch (err) {
      checks.push({ status: 'err', title: `${p}No se puede abrir el Excel`, detail: 'Está dañado o protegido con contraseña.' });
      return null;
    }
  }

  /** Cruce de rebranding: valida, compara con el cruce ya guardado y devuelve { view, commit? }. */
  async function analyzeRebrand(file) {
    const checks = [];
    const view = { fileName: file.name, brandLabel: 'Cruce de rebranding', checks, summary: null, canImport: false, duplicate: false };
    const wb = await readExcelChecked(file, checks);
    if (!wb) return { view };
    const bySupplier = RebrandMap.readRebrandExcel(wb, null);
    const brands = Object.keys(bySupplier);
    if (!brands.length) {
      checks.push({ status: 'err', title: 'No se reconoce como cruce de rebranding',
        detail: 'Hacen falta columnas de referencia antigua y nueva (y, si hay varias marcas, una columna MARCA). Para una tarifa de proveedor usa la tarjeta de su marca.' });
      return { view };
    }
    let blocked = false, allSame = true;
    for (const b of brands) {
      const pairs = bySupplier[b];
      const label = b === 'desconocida' ? 'Sin marca (columna MARCA ausente)' : b;
      const conflicts = new Map();
      for (const p of pairs) {
        if (!conflicts.has(p.oldRef)) conflicts.set(p.oldRef, new Set());
        conflicts.get(p.oldRef).add(p.newRef);
      }
      const bad = [...conflicts.entries()].filter(([, s]) => s.size > 1).map(([o]) => o);
      const same = pairs.filter(p => p.oldRef === p.newRef).length;
      if (bad.length) {
        blocked = true;
        checks.push({ status: 'err', title: `${label}: la misma referencia antigua apunta a varias nuevas`, detail: `${bad.length} caso${bad.length === 1 ? '' : 's'} (${bad.slice(0, 5).join(', ')}${bad.length > 5 ? '…' : ''}). No se importa nada.` });
        continue;
      }
      const existing = RebrandMap.load(b) || [];
      const key = (p) => `${p.oldRef}→${p.newRef}`;
      const existingKeys = new Set(existing.map(key));
      const incomingKeys = new Set(pairs.map(key));
      const added = pairs.filter(p => !existingKeys.has(key(p))).length;
      const removed = existing.filter(p => !incomingKeys.has(key(p))).length;
      if (added || removed) allSame = false;
      checks.push({ status: same ? 'warn' : 'ok', title: `${label}: ${pairs.length} cruces leídos`,
        detail: (existing.length
          ? `Frente al cruce guardado: ${added} nuevos, ${pairs.length - added} sin cambios${removed ? `, ${removed} del cruce actual que no vienen (se perderían al sustituirlo)` : ''}.`
          : 'Todavía no había cruce guardado para esta marca.') + (same ? ` ${same} filas tienen la referencia antigua igual a la nueva.` : '') });
    }
    if (blocked) return { view };
    const total = brands.reduce((n, b) => n + bySupplier[b].length, 0);
    if (allSame) checks.push({ status: 'warn', title: 'Parece ya cargado', detail: 'Todos los cruces coinciden con los que ya hay guardados.' });
    else checks.push({ status: 'ok', title: 'Es nuevo o cambia algo', detail: `${total} cruces en ${brands.length} marca${brands.length === 1 ? '' : 's'}.` });
    view.canImport = true;
    view.duplicate = allSame;
    view.confirmLabel = allSame ? 'Cargar de todos modos' : 'Cargar cruce';
    return { view, commit: () => applyRebrandMap(bySupplier, file.name) };
  }

  /** Zona central: reservada solo para el Excel de cruce de rebranding (SIRDI antigua ↔
   *  nueva, ver ADR 0009) — las tarifas de proveedor se cargan desde la tarjeta de su
   *  marca (ver handleBrandFiles). */
  function handleFiles(files) {
    if (!files || files.length === 0) return;
    const file = files[0];
    runTwoPhase($('loadStatus'), file.name, () => analyzeRebrand(file));
  }

  /** Suelta/elige un fichero en la tarjeta de una marca: fase 1 (análisis) y, si se confirma, fase 2. */
  function handleBrandFiles(files, brandId) {
    if (!files || files.length === 0) return;
    const file = files[0];
    runTwoPhase($('loadStatus'), file.name, () => analyzeFile(file, brandId));
  }

  function setupDropZone() {
    const dz = $('dropZone');
    const input = $('fileInput');
    dz.addEventListener('click', (e) => { if (!e.target.closest('.info-toggle, .card-more')) input.click(); });
    input.addEventListener('change', (e) => handleFiles(e.target.files));
    dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('hover'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('hover'));
    dz.addEventListener('drop', (e) => {
      e.preventDefault();
      dz.classList.remove('hover');
      handleFiles(e.dataTransfer.files);
    });
  }

  /** Cruces de referencias ENTRE marcas (base de conocimiento de equivalencias, usada
   *  por Comparación) — se puede recargar aquí en vez de depender de recordar hacerlo
   *  desde esa pantalla cada vez que se actualiza o se abre en otro ordenador. Misma
   *  lógica que `ScreenCompare.handleKbFiles`. */
  function renderEquivStatus() {
    const el = $('equivStatus');
    if (!el) return;
    if (EquivalenceIndex.isLoaded()) {
      const idx = EquivalenceIndex.load();
      el.innerHTML = `<span class="status-ok">Base de conocimiento cargada: ${idx.groups.length} grupos</span><br><small class="muted" style="white-space:nowrap">Actualizada ${escapeHtml(idx.builtAt)}</small>`;
    } else {
      el.innerHTML = `<span class="status-none">Base de conocimiento no cargada — necesaria para la pestaña Comparación.</span>`;
    }
  }

  const EQUIV_LABELS = {
    vehiculo_ligero: 'Vehículo ligero', vehiculo_pesado: 'Vehículo pesado', vehiculo_agricola: 'Vehículo agrícola',
    vehiculo_electrico: 'Vehículo eléctrico', transmision: 'Transmisión', hidraulicos: 'Hidráulicos', grasas: 'Grasas'
  };

  /** Equivalencias: analiza todos los ficheros soltados (todo o nada) y compara con lo cargado. */
  async function analyzeEquiv(files) {
    const checks = [];
    const names = Array.from(files).map(f => f.name);
    const view = { fileName: names.length === 1 ? names[0] : `${names.length} ficheros`, brandLabel: 'Equivalencias entre marcas', checks, summary: null, canImport: false, duplicate: false };
    const current = EquivalenceIndex.isLoaded() ? EquivalenceIndex.load().groups : [];
    const categories = [];
    let failed = false, allSame = true;
    for (const file of files) {
      const prefix = files.length > 1 ? `${file.name}: ` : '';
      const wb = await readExcelChecked(file, checks, prefix);
      if (!wb) { failed = true; continue; }
      let cat;
      try { cat = EquivalenceReader.readKnownFile(file.name, wb); } catch (err) {
        checks.push({ status: 'err', title: `${prefix}No se ha entendido el formato`, detail: err.message });
        failed = true; continue;
      }
      const n = (cat.groups || []).length;
      if (!n) {
        checks.push({ status: 'err', title: `${prefix}No se ha leído ningún grupo de equivalencias`, detail: 'Comprueba que es el Excel de equivalencias correcto (columna GAMA, columnas de marca).' });
        failed = true; continue;
      }
      const label = EQUIV_LABELS[cat.category] || cat.category;
      if (cat.category === 'desconocida') {
        checks.push({ status: 'warn', title: `${prefix}No reconozco la categoría por el nombre del fichero`, detail: 'Se cargaría como «desconocida». Los ficheros habituales se llaman «Equivalencias Vehículo ligero», «…Grasas», etc.' });
      }
      const before = current.filter(g => g.category === cat.category && (!cat.source || g.source === cat.source)).length;
      if (before !== n) allSame = false;
      const members = cat.groups.reduce((s, g) => s + g.members.length, 0);
      checks.push({ status: 'ok', title: `${prefix}${label}: ${n} grupos de equivalencia leídos`,
        detail: `${members} referencias de marca en total. ` + (before ? `Sustituye a los ${before} grupos que había cargados de esta categoría.` : 'Todavía no había nada cargado de esta categoría.') });
      categories.push(cat);
    }
    if (failed || !categories.length) return { view };
    checks.push(allSame
      ? { status: 'warn', title: 'Parece ya cargado', detail: 'El número de grupos coincide con lo que hay cargado.' }
      : { status: 'ok', title: 'Es nuevo o cambia algo', detail: 'Hay diferencias con lo cargado actualmente.' });
    const loaded = new Set(current.map(g => g.category));
    categories.forEach(c => loaded.add(c.category));
    const missing = Object.keys(EQUIV_LABELS).filter(k => !loaded.has(k));
    if (missing.length) checks.push({ status: 'info', title: `Quedarían sin cargar ${missing.length} de las ${Object.keys(EQUIV_LABELS).length} categorías`, detail: missing.map(k => EQUIV_LABELS[k]).join(', ') + '. Si has cambiado cosas, conviene soltar todos los Excel juntos.' });
    view.canImport = true;
    view.duplicate = allSame;
    view.confirmLabel = allSame ? 'Cargar de todos modos' : 'Cargar equivalencias';
    return { view, commit: () => { EquivalenceIndex.build(categories); renderEquivStatus(); } };
  }

  function handleEquivFiles(files) {
    if (!files || !files.length) return;
    runTwoPhase($('equivStatus'), files.length === 1 ? files[0].name : `${files.length} ficheros`, () => analyzeEquiv(Array.from(files)));
  }

  /** Vía de escape para cuando se renombra/reestructura la categorización de los
   *  ficheros de equivalencias (ver ADR 0085) — `build()` fusiona por categoría a
   *  propósito para no borrar otras categorías al reimportar un fichero suelto, pero eso
   *  deja huérfana para siempre una categoría que ya no menciona ningún fichero. */
  async function handleEquivReset(e) {
    e.preventDefault();
    if (!confirm('¿Vaciar por completo la base de conocimiento de equivalencias? Hace falta volver a soltar todos los Excel después.')) return;
    $('equivStatus').innerHTML = '<small class="muted">Vaciando…</small>';
    try {
      await EquivalenceIndex.resetAll();
      renderEquivStatus();
    } catch (err) {
      console.error(err);
      $('equivStatus').innerHTML = `<small style="color: var(--pico-del-color);">❌ ${escapeHtml(err.message)}</small>`;
    }
  }

  function setupEquivDropZone() {
    const dz = $('equivDropZone');
    const input = $('equivFileInput');
    const resetBtn = $('btnEquivReset');
    if (resetBtn) resetBtn.addEventListener('click', handleEquivReset);
    if (!dz || !input) return;
    dz.addEventListener('click', (e) => { if (!e.target.closest('.info-toggle, .card-more')) input.click(); });
    input.addEventListener('change', (e) => { handleEquivFiles(e.target.files); input.value = ''; });
    // "Más info": despliega el texto largo de la tarjeta (delegado, sirve para las 4).
    document.querySelectorAll('.info-toggle').forEach(btn => btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = btn.closest('.info-card').classList.toggle('open');
      btn.setAttribute('aria-expanded', String(open));
      btn.textContent = open ? 'Menos info' : 'Más info';
    }));
    dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('hover'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('hover'));
    dz.addEventListener('drop', (e) => {
      e.preventDefault();
      dz.classList.remove('hover');
      handleEquivFiles(e.dataTransfer.files);
    });
  }

  /** Zonas de carga por tarjeta de marca — event delegation sobre #brandGrid, ya que las
   *  tarjetas se regeneran por completo en cada renderBrandCards(). */
  function setupBrandDropZones() {
    const grid = $('brandGrid');
    if (!grid) return;
    grid.addEventListener('click', (e) => {
      const drop = e.target.closest('.brand-drop');
      if (!drop || e.target.matches('.brand-drop-input')) return;
      const input = drop.querySelector('.brand-drop-input');
      if (input) input.click();
    });
    grid.addEventListener('change', (e) => {
      const input = e.target.closest('.brand-drop-input');
      if (!input) return;
      handleBrandFiles(input.files, input.dataset.brandInput);
      input.value = '';
    });
    const dropOf = (e) => {
      const t = e.target && e.target.closest ? e.target : null;
      if (!t) return null;
      const zone = t.closest('.brand-drop');
      if (zone) return zone;
      const card = t.closest('.brand-card');
      return card ? card.querySelector('.brand-drop') : null; // toda la tarjeta vale como zona de suelta
    };
    grid.addEventListener('dragover', (e) => {
      const drop = dropOf(e);
      if (!drop) return;
      e.preventDefault();
      drop.classList.add('hover');
    });
    grid.addEventListener('dragleave', (e) => {
      const drop = dropOf(e);
      if (!drop) return;
      drop.classList.remove('hover');
    });
    grid.addEventListener('drop', (e) => {
      const drop = dropOf(e);
      if (!drop) return;
      e.preventDefault();
      drop.classList.remove('hover');
      handleBrandFiles(e.dataTransfer.files, drop.dataset.brandDrop);
    });
    // Un fichero soltado fuera de cualquier zona haría que el navegador lo abra/descargue sin avisar:
    // se frena y se dice dónde soltarlo.
    const onScreen = () => { const el = $('brandGrid'); return el && el.offsetParent !== null; };
    window.addEventListener('dragover', (e) => { if (onScreen() && e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) e.preventDefault(); });
    window.addEventListener('drop', (e) => {
      if (!onScreen() || !e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
      if (e.defaultPrevented) return;
      e.preventDefault();
      const st = $('loadStatus');
      st.classList.remove('hidden');
      st.innerHTML = '<small style="color: var(--pico-del-color);">⚠ Soltaste el fichero fuera de una zona de carga y no se ha hecho nada. Suéltalo sobre la tarjeta de su marca.</small>';
      if (typeof st.scrollIntoView === 'function') st.scrollIntoView({ block: 'nearest' });
      alert('Suelta el fichero sobre la tarjeta de su marca (o en la zona de rebranding / equivalencias). Fuera de ellas no se importa nada.');
    });
  }

  /** Guarda un Excel de cruce de rebranding (ver RebrandMap) ya parseado por marca. */
  function applyRebrandMap(bySupplier, filename) {
    const brands = Object.keys(bySupplier);
    for (const brand of brands) {
      RebrandMap.save(brand, bySupplier[brand]);
    }
    $('loadStatus').innerHTML = brands.length
      ? `<small class="muted">✓ Mapa de rebranding cargado de <strong>${escapeHtml(filename)}</strong>: ${escapeHtml(brands.map(b => `${b} (${bySupplier[b].length})`).join(', '))}.</small>`
      : `<small style="color: var(--pico-del-color);">❌ No se han encontrado columnas de cruce reconocibles en <strong>${escapeHtml(filename)}</strong>.</small>`;
    Store.emit('rebrand:loaded', brands);
  }

  function init() {
    renderBrandCards();
    setupDropZone();
    setupBrandDropZones();
    setupEquivDropZone();
    renderEquivStatus();
    Store.on('screen:changed', (screen) => { if (screen === 'import') { renderBrandCards(); renderEquivStatus(); } });
  }

  return { init, renderBrandCards };
})();
