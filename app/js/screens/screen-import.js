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
      const icon = `<div class="brand-icon" style="background:${escapeHtml(b.color || '#94a3b8')}">${escapeHtml(b.abbr || '')}</div>`;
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
  /** Fichero dedicado de Triple-Neto de AD Parts (ver ADR 0030): no es una tarifa
   *  completa — solo trae ref + coste triple-neto del mes más reciente, sin gama (el
   *  fichero mezcla normal/standard sin indicarlo). Se resuelve cruzando cada ref
   *  contra el maestro ya existente (cualquiera de sus gamas); las refs que todavía no
   *  se hayan importado con su tarifa de factura no tienen dónde guardarse y se
   *  reportan como "sin emparejar". No navega a Tarifas — no hay una tarifa nueva que
   *  revisar ahí, es solo una actualización de coste en segundo plano. */
  async function handleAdPartsTripleNeto(workbook, brandId, fileName) {
    const parsed = AdPartsTripleNeto.parse(workbook);
    const brand = findBrand(brandId);
    const existing = await MasterDB.getByBrand(brandId, null);
    const rowByRef = new Map(existing.map(r => [r.ref, r]));
    const matched = [];            // { row, gama, prev }
    const unmatchedRefs = [];
    for (const row of parsed.rows) {
      const ex = rowByRef.get(row.ref);
      if (!ex) { unmatchedRefs.push(row.ref); continue; }
      matched.push({ row, gama: ex.gama, prev: ex.costTripleNeto });
    }
    // Comprobación ANTES de guardar nada (ADR 0102): si el fichero no se entiende del todo,
    // no se actualiza ni una referencia.
    const check = ImportCheck.validateTripleNeto(parsed, { matched: matched.length, unmatched: unmatchedRefs.length, unmatchedRefs });
    if (!check.ok) {
      $('loadStatus').innerHTML = `<small style="color: var(--pico-del-color);">❌ Importación cancelada: ${escapeHtml(check.errors[0].message)} Se ha descartado el fichero entero.</small>`;
      ImportSummary.openError({ fileName, brandLabel: brand ? brand.label + ' · Triple-neto' : '', errors: check.errors, warnings: check.warnings });
      return;
    }
    const tariffDate = todayLocalISO();
    const summary = ImportCheck.summarizeTripleNeto({ brand, parsed, fileName, tariffDate, matched, unmatchedRefs, check });
    const byGama = new Map();
    for (const m of matched) {
      if (!byGama.has(m.gama)) byGama.set(m.gama, []);
      byGama.get(m.gama).push(m.row);
    }
    for (const [gama, rows] of byGama) {
      await MasterDB.putRows(brandId, gama, rows, 'factura');
    }
    $('loadStatus').innerHTML = `<small class="muted">✓ Triple-neto (<strong>${escapeHtml(String(parsed.monthLabel))}</strong>): ` +
      `<strong>${matched.length}</strong> referencias actualizadas` +
      (unmatchedRefs.length ? `, <strong>${unmatchedRefs.length}</strong> sin emparejar (todavía sin importar con su tarifa de factura).` : '.') +
      `</small>`;
    recordInHistory(summary);
    ImportSummary.open(summary, { justImported: true });
  }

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

  /** Carga una tarifa de proveedor soltada/elegida en la tarjeta de una marca concreta.
   *  Si el proveedor detectado no coincide con la tarjeta donde se soltó, se avisa antes
   *  de continuar (fichero equivocado en la marca equivocada) — se carga igualmente bajo
   *  el proveedor real detectado, no bajo la marca de la tarjeta. */
  function handleBrandFiles(files, brandId) {
    if (!files || files.length === 0) return;
    const file = files[0];
    const targetBrand = findBrand(brandId);
    $('loadStatus').classList.remove('hidden');
    $('loadStatus').innerHTML = `<small class="muted">Leyendo <strong>${escapeHtml(file.name)}</strong>…</small>`;
    const reader = new FileReader();
    reader.onload = async (e) => {
      const fail = (err, errors) => {
        console.error(err);
        const list = errors || [{ message: err.message }];
        $('loadStatus').innerHTML = `<small style="color: var(--pico-del-color);">❌ ${escapeHtml(list[0].message)} No se ha importado nada.</small>`;
        ImportSummary.openError({ fileName: file.name, brandLabel: targetBrand ? targetBrand.label : '', errors: list, warnings: [] });
      };
      try {
        // AD Parts manda el triple-neto en un fichero aparte, sin tarifa completa
        // (ver arriba) — se detecta y desvía ANTES del pipeline normal de perfiles.
        if (brandId === 'ad_parts_aceite') {
          const workbook = XLSX.read(e.target.result, { type: 'array' });
          if (AdPartsTripleNeto.detect(workbook)) {
            handleAdPartsTripleNeto(workbook, brandId, file.name).catch(err => fail(err));
            return;
          }
        }
        const result = ExcelReader.read(e.target.result, file.name);
        if (result.id && result.id !== brandId) {
          const detectedBrand = findBrand(result.id);
          const detectedLabel = detectedBrand ? detectedBrand.label : result.supplier;
          const targetLabel = targetBrand ? targetBrand.label : brandId;
          const proceed = confirm(`El fichero parece ser de ${detectedLabel}, no de ${targetLabel}. ¿Continuar de todos modos?`);
          if (!proceed) {
            $('loadStatus').innerHTML = `<small class="muted">Importación cancelada.</small>`;
            return;
          }
        }
        const brand = findBrand(result.id) || targetBrand;

        // Comprobación ANTES de guardar nada (ADR 0102): el fichero se entiende del todo o no
        // se importa nada — así un formato "híbrido" no deja datos a medias.
        const check = ImportCheck.validateTariff(result, brand);
        if (!check.ok) {
          $('loadStatus').innerHTML = `<small style="color: var(--pico-del-color);">❌ Importación cancelada: ${escapeHtml(check.errors[0].message)} No se ha importado nada.</small>`;
          ImportSummary.openError({ fileName: file.name, brandLabel: brand ? brand.label : result.supplier, errors: check.errors, warnings: check.warnings });
          return;
        }

        const gamas = (result.gamas && result.gamas.length) ? result.gamas : ['default'];
        const tariffDate = todayLocalISO();
        // Lo anterior hay que leerlo ANTES de persistir (después ya estaría pisado).
        const previousByGama = await collectPrevious(brand, gamas, tariffDate);
        const pendingValidation = result.rows.filter(r => !MasterCache.isInvalid(result.id, r.ref) && !MasterCache.get(result.id, r.ref)
          && !(r._aliasOf && MasterCache.get(result.id, r._aliasOf))).length;
        const invalidSkipped = result.rows.filter(r => MasterCache.isInvalid(result.id, r.ref)).length;
        const summary = ImportCheck.summarizeTariff({
          brand, result, fileName: file.name, tariffDate, previousByGama,
          rebrandPairs: RebrandMap.load(result.id), pendingValidation, invalidSkipped, check
        });

        $('loadStatus').innerHTML = `<small class="muted">✓ <strong>${result.rows.length}</strong> referencias cargadas de <strong>${escapeHtml(result.supplier)}</strong> (hoja <code>${escapeHtml(result.sheetUsed)}</code>).</small>`;
        persistToMaster(result.id, gamas, result.rows, tariffDate);
        LoadedTariff.set({
          supplier: result.supplier,
          supplierId: result.id,
          gamas,
          allRows: result.rows,
          tariffDate,
          sheetUsed: result.sheetUsed
        });
        recordInHistory(summary);
        // Antes saltaba directo a Tarifas; ahora primero el resumen, y desde él se salta.
        ImportSummary.open(summary, { justImported: true, goToTarifas: true, onGoToTarifas: () => Router.show('tarifas') });
      } catch (err) {
        fail(err);
      }
    };
    reader.readAsArrayBuffer(file);
  }

  /** Zona central: reservada solo para el Excel de cruce de rebranding (SIRDI antigua ↔
   *  nueva, ver ADR 0009) — las tarifas de proveedor se cargan desde la tarjeta de su
   *  marca (ver handleBrandFiles). */
  function handleFiles(files) {
    if (!files || files.length === 0) return;
    const file = files[0];
    $('loadStatus').classList.remove('hidden');
    $('loadStatus').innerHTML = `<small class="muted">Leyendo <strong>${escapeHtml(file.name)}</strong>…</small>`;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const testWb = XLSX.read(e.target.result, { type: 'array' });
        const bySupplier = RebrandMap.readRebrandExcel(testWb, null);
        if (Object.keys(bySupplier).length) {
          applyRebrandMap(bySupplier, file.name);
        } else {
          $('loadStatus').innerHTML = `<small style="color: var(--pico-del-color);">❌ No se han encontrado columnas de cruce de rebranding reconocibles en <strong>${escapeHtml(file.name)}</strong>. Para cargar una tarifa de proveedor, usa la zona de la tarjeta de esa marca.</small>`;
        }
      } catch (err) {
        console.error(err);
        $('loadStatus').innerHTML = `<small style="color: var(--pico-del-color);">❌ ${escapeHtml(err.message)}</small>`;
      }
    };
    reader.readAsArrayBuffer(file);
  }

  function setupDropZone() {
    const dz = $('dropZone');
    const input = $('fileInput');
    dz.addEventListener('click', () => input.click());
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
      el.innerHTML = `<span class="status-ok">Base de conocimiento cargada: ${idx.groups.length} grupos (actualizada ${escapeHtml(idx.builtAt)}).</span>`;
    } else {
      el.innerHTML = `<span class="status-none">Base de conocimiento no cargada — necesaria para la pestaña Comparación.</span>`;
    }
  }

  async function handleEquivFiles(files) {
    if (!files || !files.length) return;
    $('equivStatus').innerHTML = '<small class="muted">Leyendo ficheros de equivalencias…</small>';
    try {
      const categories = [];
      for (const file of files) {
        const buf = await file.arrayBuffer();
        const workbook = XLSX.read(buf, { type: 'array' });
        categories.push(EquivalenceReader.readKnownFile(file.name, workbook));
      }
      EquivalenceIndex.build(categories);
      renderEquivStatus();
    } catch (err) {
      console.error(err);
      $('equivStatus').innerHTML = `<small style="color: var(--pico-del-color);">❌ ${escapeHtml(err.message)}</small>`;
    }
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
    dz.addEventListener('click', () => input.click());
    input.addEventListener('change', (e) => { handleEquivFiles(e.target.files); input.value = ''; });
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
    grid.addEventListener('dragover', (e) => {
      const drop = e.target.closest('.brand-drop');
      if (!drop) return;
      e.preventDefault();
      drop.classList.add('hover');
    });
    grid.addEventListener('dragleave', (e) => {
      const drop = e.target.closest('.brand-drop');
      if (!drop) return;
      drop.classList.remove('hover');
    });
    grid.addEventListener('drop', (e) => {
      const drop = e.target.closest('.brand-drop');
      if (!drop) return;
      e.preventDefault();
      drop.classList.remove('hover');
      handleBrandFiles(e.dataTransfer.files, drop.dataset.brandDrop);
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
