/* ============================================================================
   MÓDULO: ImportCheck  (comprobar un fichero ANTES de importarlo + resumen DESPUÉS — ADR 0102)
   ============================================================================
   Dos cosas, ambas funciones puras (sin DOM; se prueban con Node):

   1. `validateTariff` / `validateTripleNeto`: ¿el lector ha entendido el fichero DE VERDAD?
      Un formato "híbrido" (parecido a uno conocido pero distinto) puede dar lugar a que el
      lector entienda una parte y se salte el resto sin avisar. Aquí se comprueba que lo leído
      está completo y es coherente; si algo falla, el import se CANCELA ENTERO (no se guarda
      nada) y se explica qué pasa. Los `errors` bloquean; los `warnings` no, pero salen en el
      resumen.

   2. `summarizeTariff` / `summarizeTripleNeto`: el cuadro de resumen de lo importado (nuevas,
      estables, desaparecidas, subidas y bajadas de precio, familias…). Se guarda tal cual
      en el histórico de importaciones (`tariff_import_log`, ver TariffImportLog).

   La comparación de la tarifa de factura se hace con `History.diff` (misma lógica que los
   KPIs de la pantalla Tarifas, incluidos los rebrandings), contra la tarifa "vigente" de
   cada gama si existe y, si no, contra lo que ya había en el maestro antes de importar.
*/
const ImportCheck = (() => {
  const isNum = (v) => typeof v === 'number' && isFinite(v);
  const MAX_LIST = 400;            // tope de filas por lista que se guarda en el histórico
  const COVERAGE_ERROR = 0.85;     // por debajo, el lector se ha dejado demasiadas filas
  const COVERAGE_WARN = 0.97;

  /* ------------------------------------------------------------------------------------
     Cobertura: cuántas filas de la hoja "parecen un producto" (texto + algún número > 0)
     frente a cuántas ha entendido el lector. Se mide en ExcelReader.read (que tiene el
     workbook); aquí solo se interpreta. Solo vale si el perfil lee UNA hoja con nombre real.
     ------------------------------------------------------------------------------------ */
  function countCandidateRows(workbook, sheetName) {
    const sheet = workbook && workbook.Sheets && workbook.Sheets[sheetName];
    if (!sheet || typeof XLSX === 'undefined') return null;
    const raw = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, blankrows: false });
    let n = 0;
    for (const r of raw) {
      if (!r) continue;
      let hasText = false, hasPositive = false;
      for (const c of r) {
        if (typeof c === 'string' && c.trim()) hasText = true;
        else if (isNum(c) && c > 0) hasPositive = true;
        if (hasText && hasPositive) { n++; break; }
      }
    }
    return { sheet: sheetName, candidates: n };
  }

  function sample(list, n) { return list.slice(0, n || 6); }

  /** Comprobación estricta de lo que ha leído un perfil de tarifa de factura.
   *  `result`: lo que devuelve ExcelReader.read (rows, gamas, id, sheetUsed, coverage).
   *  Devuelve { ok, errors:[{code,message,refs?}], warnings:[...], stats }. */
  function validateTariff(result, brand) {
    const errors = [], warnings = [];
    const rows = (result && result.rows) || [];
    const stats = { rows: rows.length };

    if (!rows.length) {
      errors.push({ code: 'empty', message: 'No se ha encontrado ninguna referencia con precio en el fichero.' });
      return { ok: false, errors, warnings, stats };
    }

    // Referencias vacías / precios no numéricos: una fila a medias significa que el lector
    // no entendió la estructura de esa parte del fichero.
    const noRef = rows.filter(r => typeof r.ref !== 'string' || !r.ref.trim());
    if (noRef.length) errors.push({ code: 'no-ref', message: `${noRef.length} fila(s) sin referencia.` });

    const noCost = rows.filter(r => !isNum(r.costPerPack));
    if (noCost.length) errors.push({ code: 'no-cost', message: `${noCost.length} referencia(s) sin precio numérico.`, refs: sample(noCost.map(r => r.ref)) });

    const zeroCost = rows.filter(r => isNum(r.costPerPack) && r.costPerPack <= 0);
    if (zeroCost.length) {
      const msg = `${zeroCost.length} referencia(s) con precio 0 o negativo.`;
      if (zeroCost.length / rows.length > 0.1) errors.push({ code: 'zero-cost', message: msg + ' Son demasiadas: el precio se ha leído de la columna equivocada.', refs: sample(zeroCost.map(r => r.ref)) });
      else warnings.push({ code: 'zero-cost', message: msg + ' Se importan, pero salen en rojo y no se exportan.', refs: sample(zeroCost.map(r => r.ref)) });
    }

    // Duplicados dentro del mismo fichero (misma gama + referencia).
    const seen = new Map();
    const conflicting = [], harmless = [];
    for (const r of rows) {
      const k = `${r.gama}|${r.ref}`;
      if (!seen.has(k)) { seen.set(k, r); continue; }
      const first = seen.get(k);
      if (Math.abs((first.costPerPack || 0) - (r.costPerPack || 0)) > 0.005) conflicting.push(r.ref); else harmless.push(r.ref);
    }
    if (conflicting.length) errors.push({ code: 'dup-conflict', message: `${conflicting.length} referencia(s) repetida(s) con precios distintos — el fichero no es inequívoco.`, refs: sample(conflicting) });
    if (harmless.length) warnings.push({ code: 'dup', message: `${harmless.length} referencia(s) repetida(s) con el mismo precio (se cuentan una vez).`, refs: sample(harmless) });

    // Gamas: todas deben ser gamas conocidas de la marca — una gama nueva o rara suele ser
    // una cabecera de sección mal interpretada.
    if (brand && Array.isArray(brand.gamas) && brand.gamas.length) {
      const unknown = [...new Set(rows.map(r => r.gama))].filter(g => !brand.gamas.includes(g));
      if (unknown.length) errors.push({ code: 'gama', message: `Gama(s) no reconocida(s) para ${brand.label}: ${unknown.join(', ')}. Puede ser un bloque nuevo en la tarifa o un formato distinto.` });
    }

    // Cobertura frente a las filas "de producto" de la hoja.
    const cov = result && result.coverage;
    if (cov && cov.candidates > 0) {
      const ratio = rows.length / cov.candidates;
      stats.coverage = { sheet: cov.sheet, candidates: cov.candidates, read: rows.length, ratio };
      const missing = cov.candidates - rows.length;
      if (ratio < COVERAGE_ERROR) {
        errors.push({ code: 'coverage', message: `La hoja "${cov.sheet}" tiene unas ${cov.candidates} filas que parecen productos y solo se han entendido ${rows.length}. El formato es distinto del esperado y se leería incompleto.` });
      } else if (ratio < COVERAGE_WARN && missing > 0) {
        warnings.push({ code: 'coverage', message: `${missing} fila(s) de la hoja "${cov.sheet}" parecen productos y no se han leído (puede ser una nota o un total).` });
      }
    }

    // Avisos que no bloquean.
    const noDesc = rows.filter(r => !r.description || !String(r.description).trim());
    if (noDesc.length) warnings.push({ code: 'no-desc', message: `${noDesc.length} referencia(s) sin descripción.`, refs: sample(noDesc.map(r => r.ref)) });

    return { ok: errors.length === 0, errors, warnings, stats };
  }

  /** Igual para el fichero de triple-neto de AD Parts (`AdPartsTripleNeto.parse`). */
  function validateTripleNeto(parsed, matchInfo) {
    const errors = [], warnings = [];
    const rows = (parsed && parsed.rows) || [];
    const st = (parsed && parsed.stats) || {};
    const stats = { rows: rows.length, refRows: st.refRows || rows.length };
    if (!rows.length) {
      errors.push({ code: 'empty', message: 'No se ha encontrado ninguna referencia con coste triple-neto en el fichero.' });
      return { ok: false, errors, warnings, stats };
    }
    if (!parsed.monthLabel) errors.push({ code: 'month', message: 'No se ha podido leer el mes de la columna de coste.' });
    // El fichero real trae algunas referencias a 0 (productos sin triple-neto): es normal, solo
    // se avisa. Si son muchas, la columna de coste está mal leída.
    const bad = rows.filter(r => !isNum(r.costTripleNeto) || r.costTripleNeto <= 0);
    if (bad.length) {
      const m = { code: 'cost', message: `${bad.length} referencia(s) con coste 0, negativo o no numérico.`, refs: sample(bad.map(r => r.ref)) };
      if (bad.length / rows.length > 0.1) errors.push(m); else warnings.push(m);
    }
    if (st.refRows) {
      const lost = st.nonNumeric || 0;
      if (lost / st.refRows > 0.1) errors.push({ code: 'coverage', message: `${lost} de ${st.refRows} filas con referencia no tienen un coste numérico: el formato es distinto del esperado.` });
      else if (lost > 0) warnings.push({ code: 'blank-cost', message: `${lost} fila(s) con referencia y sin coste (se ignoran).`, refs: sample(st.nonNumericRefs || []) });
    }
    if (st.duplicates) warnings.push({ code: 'dup', message: `${st.duplicates} referencia(s) repetida(s) en el fichero (se queda la última).` });
    if (matchInfo) {
      if (matchInfo.matched === 0) errors.push({ code: 'no-match', message: 'Ninguna referencia del fichero está en el maestro de AD Parts. Importa primero la tarifa de factura (o comprueba que es el fichero correcto).' });
      else if (matchInfo.unmatched / rows.length > 0.3) warnings.push({ code: 'unmatched', message: `${matchInfo.unmatched} de ${rows.length} referencias no están todavía en el maestro (se ignoran). ¿Falta importar la tarifa de factura?` });
      else if (matchInfo.unmatched > 0) warnings.push({ code: 'unmatched', message: `${matchInfo.unmatched} referencia(s) sin emparejar con el maestro (se ignoran).`, refs: sample(matchInfo.unmatchedRefs || []) });
    }
    return { ok: errors.length === 0, errors, warnings, stats };
  }

  /* ------------------------------------------------------------------------------------
     Resumen
     ------------------------------------------------------------------------------------ */
  function mean(list) { return list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0; }
  function round2(v) { return Math.round(v * 100) / 100; }
  function round4(v) { return Math.round(v * 10000) / 10000; }

  /** `previous` de History a partir de filas del maestro (cuando no hay tarifa vigente). */
  function previousFromMaster(masterRows, tariffDate) {
    if (!masterRows || !masterRows.length) return null;
    return {
      savedAt: null,
      tariffDate: tariffDate || null,
      fromMaster: true,
      refs: masterRows.map(r => ({ ref: r.ref, cost: r.costFactura, liters: r.liters, description: r.description }))
    };
  }

  /** Resumen de una importación de tarifa de factura.
   *  ctx = { brand, result, fileName, tariffDate, previousByGama: Map(gama → previous|null),
   *          rebrandPairs, pendingValidation, invalidSkipped, check } */
  function summarizeTariff(ctx) {
    const { brand, result } = ctx;
    const rows = result.rows;
    const gamas = (result.gamas && result.gamas.length) ? result.gamas : ['default'];
    const perGama = [];
    const newList = [], goneList = [], changes = [];
    let nNew = 0, nStable = 0, nGone = 0, anyPrevious = false, allFromMaster = true, anyVigente = false;
    const vigenteDates = [];

    for (const g of gamas) {
      // Copias de las filas: History.diff las anota con `_status` y no queremos tocar las originales.
      const gRows = rows.filter(r => r.gama === g).map(r => Object.assign({}, r));
      if (!gRows.length) continue;
      const previous = ctx.previousByGama ? ctx.previousByGama.get(g) : null;
      const d = History.diff(gRows, previous, ctx.rebrandPairs);
      if (d.hasPrevious) {
        anyPrevious = true;
        if (previous.fromMaster) { /* comparado con el maestro */ } else { allFromMaster = false; anyVigente = true; if (previous.tariffDate || previous.savedAt) vigenteDates.push(previous.tariffDate || previous.savedAt); }
      }
      nNew += d.new; nStable += d.stable; nGone += d.obsolete;
      perGama.push({ gama: g, rows: gRows.length, new: d.new, stable: d.stable, disappeared: d.obsolete, hasPrevious: d.hasPrevious });
      for (const r of gRows) {
        if (r._status === 'new') newList.push({ ref: r.ref, description: r.description || '', cost: r.costPerPack, gama: g });
      }
      for (const o of d.obsoleteRefs) goneList.push({ ref: o.ref, description: o.description || '', cost: o.cost, gama: g });
      for (const p of d.priceDeltas) {
        const row = gRows.find(r => r.ref === p.ref);
        changes.push({ ref: p.ref, description: row ? (row.description || '') : '', prev: p.prev, curr: p.curr, pct: round2(p.deltaPct), gama: g });
      }
    }

    // Subidas y bajadas se miden sobre las referencias "estables" que tienen precio en ambas
    // tarifas; las estables con precio igual cuentan como "sin cambio".
    const comparable = nStable; // referencias presentes en ambas
    const up = changes.filter(c => c.pct > 0), down = changes.filter(c => c.pct < 0);
    const unchanged = Math.max(0, comparable - changes.length);
    const avgAll = comparable ? changes.reduce((s, c) => s + c.pct, 0) / comparable : 0;
    const sortedUp = [...up].sort((a, b) => b.pct - a.pct);
    const sortedDown = [...down].sort((a, b) => a.pct - b.pct);

    const famSet = new Set(rows.map(r => (r.fam != null && String(r.fam).trim()) ? String(r.fam).trim() : null).filter(Boolean));
    const families = famSet.size ? { kind: 'familias', count: famSet.size } : { kind: 'gamas', count: gamas.length };

    let referenceLabel;
    if (!anyPrevious) referenceLabel = 'Primera importación de esta marca: no hay tarifa anterior con la que comparar, así que todas cuentan como nuevas.';
    else if (allFromMaster) referenceLabel = 'Comparado con lo que ya había en el maestro antes de importar (no hay tarifa "vigente" guardada en este ordenador).';
    else if (anyVigente) {
      const d = vigenteDates.sort().slice(-1)[0];
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || '');
      referenceLabel = `Comparado con la tarifa vigente${m ? ' del ' + m[3] + '/' + m[2] + '/' + m[1] : (d ? ' del ' + d : '')}.`;
    }

    const cap = (l) => l.slice(0, MAX_LIST);
    const warnings = ((ctx.check && ctx.check.warnings) || []).map(w => ({ code: w.code, message: w.message, refs: w.refs }));
    const noLiters = rows.filter(r => !r.litersDetected).length;
    if (noLiters) warnings.push({ code: 'no-liters', message: `${noLiters} referencia(s) sin litros detectados.` });
    if (ctx.pendingValidation) warnings.push({ code: 'pending-validation', message: `${ctx.pendingValidation} referencia(s) sin descripción verificada: hay que validarlas en Tarifas.` });
    if (ctx.invalidSkipped) warnings.push({ code: 'invalid-skipped', message: `${ctx.invalidSkipped} referencia(s) del fichero están marcadas como inválidas en el maestro y se han descartado.` });
    if (changes.length && comparable && Math.abs(avgAll) >= 15) warnings.push({ code: 'big-change', message: `La variación media de precio es del ${round2(avgAll)} %: comprueba que los precios son por envase y no por caja.` });

    return {
      kind: 'factura',
      brandId: brand ? brand.id : result.id,
      brandLabel: brand ? brand.label : result.supplier,
      tariffDate: ctx.tariffDate,
      fileName: ctx.fileName || null,
      fileHash: ctx.fileHash || null,
      profileId: result.id,
      sheetUsed: result.sheetUsed || null,
      referenceLabel,
      hasPrevious: anyPrevious,
      format: { profile: result.supplier, sheet: result.sheetUsed || null, rows: rows.length, coverage: ctx.check && ctx.check.stats ? ctx.check.stats.coverage || null : null },
      totals: { rows: rows.length, gamas: perGama.length, families },
      counts: { new: nNew, stable: nStable, disappeared: nGone, up: up.length, down: down.length, unchanged },
      avgChangePct: round2(avgAll),
      avgUpPct: round2(mean(up.map(c => c.pct))),
      avgDownPct: round2(mean(down.map(c => c.pct))),
      maxUp: sortedUp[0] ? { ref: sortedUp[0].ref, pct: sortedUp[0].pct } : null,
      maxDown: sortedDown[0] ? { ref: sortedDown[0].ref, pct: sortedDown[0].pct } : null,
      gamas: perGama,
      warnings,
      newRefs: cap(newList),
      disappearedRefs: cap(goneList),
      topUp: cap(sortedUp),
      topDown: cap(sortedDown),
      truncated: newList.length > MAX_LIST || goneList.length > MAX_LIST || up.length > MAX_LIST || down.length > MAX_LIST
    };
  }

  /** Resumen del fichero de triple-neto de AD Parts.
   *  ctx = { brand, parsed, fileName, tariffDate, matched:[{row, gama, prev}], unmatchedRefs, check } */
  function summarizeTripleNeto(ctx) {
    const { brand, parsed } = ctx;
    const matched = ctx.matched;
    const withPrev = matched.filter(m => isNum(m.prev) && m.prev > 0);
    const changes = withPrev.map(m => ({
      ref: m.row.ref, description: m.row.description || '', prev: m.prev, curr: m.row.costTripleNeto,
      pct: round2((m.row.costTripleNeto - m.prev) / m.prev * 100), gama: m.gama
    })).filter(c => Math.abs(c.pct) >= 0.01);
    const up = changes.filter(c => c.pct > 0), down = changes.filter(c => c.pct < 0);
    const avgAll = withPrev.length ? changes.reduce((s, c) => s + c.pct, 0) / withPrev.length : 0;
    const sortedUp = [...up].sort((a, b) => b.pct - a.pct), sortedDown = [...down].sort((a, b) => a.pct - b.pct);
    const firstTime = matched.filter(m => !(isNum(m.prev) && m.prev > 0)).map(m => ({ ref: m.row.ref, description: m.row.description || '', cost: m.row.costTripleNeto, gama: m.gama }));
    const byGama = new Map();
    for (const m of matched) byGama.set(m.gama, (byGama.get(m.gama) || 0) + 1);
    const cap = (l) => l.slice(0, MAX_LIST);
    const warnings = ((ctx.check && ctx.check.warnings) || []).map(w => ({ code: w.code, message: w.message, refs: w.refs }));
    if (changes.length && withPrev.length && Math.abs(avgAll) >= 15) warnings.push({ code: 'big-change', message: `La variación media del triple-neto es del ${round2(avgAll)} %: revisa que el fichero es el correcto.` });
    return {
      kind: 'triple_neto',
      brandId: brand.id,
      brandLabel: brand.label,
      tariffDate: ctx.tariffDate,
      fileName: ctx.fileName || null,
      fileHash: ctx.fileHash || null,
      profileId: 'ad-parts-triple-neto',
      sheetUsed: parsed.sheetUsed || null,
      monthLabel: parsed.monthLabel || null,
      referenceLabel: 'Comparado con el triple-neto que ya constaba en el maestro.',
      hasPrevious: withPrev.length > 0,
      format: { profile: 'AD Parts · Triple-neto', sheet: parsed.sheetUsed || null, rows: parsed.rows.length },
      totals: { rows: parsed.rows.length, updated: matched.length, unmatched: ctx.unmatchedRefs.length, gamas: byGama.size },
      counts: { new: firstTime.length, stable: withPrev.length, disappeared: 0, up: up.length, down: down.length, unchanged: Math.max(0, withPrev.length - changes.length) },
      avgChangePct: round2(avgAll),
      avgUpPct: round2(mean(up.map(c => c.pct))),
      avgDownPct: round2(mean(down.map(c => c.pct))),
      maxUp: sortedUp[0] ? { ref: sortedUp[0].ref, pct: sortedUp[0].pct } : null,
      maxDown: sortedDown[0] ? { ref: sortedDown[0].ref, pct: sortedDown[0].pct } : null,
      gamas: [...byGama.entries()].map(([gama, rows]) => ({ gama, rows })),
      warnings,
      newRefs: cap(firstTime),
      disappearedRefs: [],
      unmatchedRefs: ctx.unmatchedRefs.slice(0, MAX_LIST),
      topUp: cap(sortedUp),
      topDown: cap(sortedDown),
      truncated: firstTime.length > MAX_LIST || up.length > MAX_LIST || down.length > MAX_LIST
    };
  }

  /* ------------------------------------------------------------------------------------
     Fase 1 de la importación en dos pasos (ADR 0103): ¿qué es este fichero y es nuevo?
     ------------------------------------------------------------------------------------ */

  /** Qué tipo de fichero es, mirando sus primeros bytes (no la extensión, que se puede
   *  cambiar). `type`: 'excel' | 'image' | 'pdf' | 'text' | 'other'. */
  function sniffFile(buffer, fileName) {
    const b = new Uint8Array(buffer, 0, Math.min(8, buffer.byteLength));
    const is = (...sig) => sig.every((v, i) => b[i] === v);
    const ext = (String(fileName || '').split('.').pop() || '').toLowerCase();
    if (!b.length) return { type: 'other', label: 'El fichero está vacío.' };
    if (is(0x50, 0x4B, 0x03, 0x04)) {
      // Cualquier .xlsx/.docx/.pptx/.zip empieza igual: se distingue por la extensión.
      if (['xlsx', 'xlsm', 'xltx'].includes(ext)) return { type: 'excel', label: 'Excel (.' + ext + ')' };
      return { type: 'other', label: ext === 'docx' ? 'Es un documento de Word, no un Excel.' : ext === 'pptx' ? 'Es una presentación de PowerPoint, no un Excel.' : 'Es un fichero comprimido (.' + ext + '), no un Excel.' };
    }
    if (is(0xD0, 0xCF, 0x11, 0xE0)) return ['xls', 'xlt'].includes(ext) ? { type: 'excel', label: 'Excel antiguo (.xls)' } : { type: 'other', label: 'Es un documento de Office antiguo (.' + ext + '), no un Excel.' };
    if (is(0x89, 0x50, 0x4E, 0x47)) return { type: 'image', label: 'Es una imagen (PNG), no un Excel.' };
    if (is(0xFF, 0xD8, 0xFF)) return { type: 'image', label: 'Es una imagen (JPG), no un Excel.' };
    if (is(0x47, 0x49, 0x46, 0x38)) return { type: 'image', label: 'Es una imagen (GIF), no un Excel.' };
    if (is(0x25, 0x50, 0x44, 0x46)) return { type: 'pdf', label: 'Es un PDF, no un Excel.' };
    if (['csv', 'txt', 'tsv'].includes(ext)) return { type: 'text', label: 'Es un fichero de texto (.' + ext + '), no un Excel. Guárdalo como .xlsx.' };
    return { type: 'other', label: 'No es un Excel' + (ext ? ' (.' + ext + ')' : '') + '.' };
  }

  /** Huella SHA-256 del contenido (hex), para saber si ESTE fichero exacto ya se importó.
   *  null si el navegador no ofrece `crypto.subtle` (solo en HTTPS/localhost). */
  async function sha256(buffer) {
    try {
      if (!globalThis.crypto || !globalThis.crypto.subtle) return null;
      const d = await globalThis.crypto.subtle.digest('SHA-256', buffer);
      return Array.from(new Uint8Array(d)).map(x => x.toString(16).padStart(2, '0')).join('');
    } catch { return null; }
  }

  /** ¿Todo lo que trae la tarifa ya está en el maestro con el mismo precio? (nada que importar) */
  function tariffUnchanged(rows, masterRows) {
    if (!rows.length) return false;
    const m = new Map(masterRows.map(r => [`${r.gama}|${r.ref}`, r]));
    return rows.every(r => {
      const e = m.get(`${r.gama}|${r.ref}`);
      return e && isNum(e.costFactura) && isNum(r.costPerPack) && Math.abs(e.costFactura - r.costPerPack) < 0.0005;
    });
  }

  /** Igual para el triple-neto: todas las referencias emparejadas ya tienen ese mismo coste. */
  function tripleUnchanged(matched) {
    return matched.length > 0 && matched.every(m => isNum(m.prev) && Math.abs(m.prev - m.row.costTripleNeto) < 0.0005);
  }

  return { validateTariff, validateTripleNeto, summarizeTariff, summarizeTripleNeto, previousFromMaster, countCandidateRows, sniffFile, sha256, tariffUnchanged, tripleUnchanged, MAX_LIST };
})();
