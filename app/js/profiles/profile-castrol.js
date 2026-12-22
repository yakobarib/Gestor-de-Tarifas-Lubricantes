/* ============================================================================
   PERFIL: Castrol (formato Castrol — hay también un "formato AD", no cubierto)
   ============================================================================
   Una sola hoja (más una hoja "DATOS" que Yako se crea a mano de apoyo, se
   ignora). Cabecera en la fila 1. Descuentos en cascada, a diferencia del
   resto de proveedores auditados hasta ahora — los nombres exactos de columna
   cambian de una tarifa a otra (p.ej. "Precio Unitario" → "PRECIO UNITARIO
   NUEVO SEPT"), por eso se buscan por contenido, no por texto exacto:

     Tarifa referencia → (Pronto Pago + Dto Logístico = Dto total) →
     "Precio Unitario..." (esto YA es "tarifa", por litro) → costFactura →
     (Rapel fin de año) → "Precio neto litro" (por litro) → costNetoNeto →
     (aportaciones en céntimos/L: Turfview, AD 360, Objetivo CV, Marketing) →
     "Precio neto litro con aportaciones" (por litro) → costTripleNeto.

   Los tres niveles de coste se calculan igual: precio-por-litro de la
   columna correspondiente × litros del envase (confirmado por Yako — antes
   se leía un "Precio Neto Neto envase con todas aportaciones" ya multiplicado
   que él añadía a mano; esa columna no viene en las tarifas oficiales, así
   que se calcula aquí en vez de depender de que la añada él).

   Litros: la tarifa no trae una columna de envase real (la columna "volumen
   unidad de venta" es por unidad de compra — coincide con el envase en
   bidones/cubas, pero no en cajas). Por eso se prioriza el litraje ya
   verificado del maestro compartido (MasterCache, por ref) cuando existe;
   solo se deriva de la descripción (patrón "NxM<unidad>", igual que Repsol)
   para referencias nuevas aún sin verificar. kg/g se convierten con la tabla
   de equivalencias de Castrol (18kg=20L, 180kg=208L —los bidones de esta
   marca son de 208L, no 205L—, 0,4kg=400ML, 25kg=25L —envase de grasa,
   confirmado por Yako—).

   Descripción: se limpia quitando el paréntesis final tipo "(C)" y la
   unidad de compra (todo lo que va después de la primera coma), y se le
   añade el sufijo de litros propio — igual criterio que Repsol/Racing Oil.

   "Sustituye a": cuando una ref sustituye a una antigua, Yako pidió no
   eliminar la antigua — se duplica la fila bajo la ref antigua además de la
   nueva, para no romper el stock/Turfview a fin de mes.
   ============================================================================ */
(() => {
  const sheetRows = ExcelReader.sheetRows;

  function normalizeHeader(h) {
    return String(h || '').toUpperCase().replace(/\s+/g, ' ').trim();
  }

  function slugify(s) {
    return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  }

  // Envases estándar de Castrol en kg/g → litros. Confirmado por Yako (25kg = 25L).
  const KG_TO_L_DESC = { 0.4: 0.4, 18: 20, 25: 25, 180: 208 };

  function formatLitersSuffix(liters) {
    if (liters < 1) return `${Math.round(liters * 1000)}ML`;
    return `${liters}L`;
  }

  /** Limpia "Brake Fluid DOT 4 (C), 12X1L H Q3" → "Brake Fluid DOT 4 1L". */
  function cleanCastrolDescription(raw, liters) {
    let namePart = String(raw).split(',')[0];
    namePart = namePart.replace(/\s*\([^)]*\)\s*$/, ''); // "(C)" y similares al final
    namePart = namePart.replace(/(\d+)W-(\d+)/gi, '$1W$2'); // 0W-20 -> 0W20
    namePart = namePart.replace(/\s+/g, ' ').trim();
    return liters != null ? `${namePart} ${formatLitersSuffix(liters)}` : namePart;
  }

  /** Litros del envase Y unidades por caja a partir de la parte de la descripción tras
   *  la primera coma ("12X1L H Q3" -> {liters:1, units:12}, "208L B7" -> {liters:208,
   *  units:1} — sin "NxM" es un envase suelto, "1X1" conceptualmente — "18K B5" ->
   *  {liters:20, units:1} vía tabla de conversión). `units` alimenta "Valor Regalo 1+1"
   *  (ver ADR 0078) — Yako confirmó que el patrón "NxM" es el único que existe en la
   *  tarifa real para envases en caja (12X1L, 4X4L, 4X5L, 6X.3L, 12X.4K), así que se
   *  reutiliza tal cual, sin tabla ni casos especiales aparte. */
  function parseEnvaseFromDescription(raw) {
    const rest = String(raw).split(',').slice(1).join(',').trim();
    let m = rest.match(/(\d+)\s*[xX]\s*([\d.,]+)\s*(L|KGS?|K)\b/i);
    let num, isKg, units;
    if (m) {
      units = parseInt(m[1], 10);
      num = parseFloat(m[2].replace(',', '.'));
      isKg = /^K/i.test(m[3]);
    } else {
      m = rest.match(/^([\d.,]+)\s*(L|KGS?|K)\b/i);
      if (!m) return { liters: null, units: null };
      units = 1;
      num = parseFloat(m[1].replace(',', '.'));
      isKg = /^K/i.test(m[2]);
    }
    const liters = isKg ? (KG_TO_L_DESC[num] != null ? KG_TO_L_DESC[num] : null) : num;
    return { liters, units: liters != null ? units : null };
  }

  /** Kilos del envase de una grasa ("18K B5" → 18, "12X.4K" → 0,4). Si la descripción no los
   *  dice, se deshace la equivalencia kg→L. Las grasas se tarifan en €/kg: su coste es
   *  precio × KILOS, no × litros (18 kg = 20 L aquí, y multiplicar por 20 lo encarecía un 11 %). */
  function kilosFor(raw, liters) {
    const m = String(raw).split(',').slice(1).join(',').match(/(?:\d+\s*[xX]\s*)?([\d]*[.,]?\d+)\s*(?:KGS?|K)\b/i);
    if (m) return parseFloat(m[1].replace(',', '.'));
    const kg = Object.keys(KG_TO_L_DESC).find(k => KG_TO_L_DESC[k] === liters);
    return kg != null ? Number(kg) : liters;
  }

  /** Envoltorio de compatibilidad — mismo resultado que antes, solo litros. */
  function parseLitersFromDescription(raw) {
    return parseEnvaseFromDescription(raw).liters;
  }

  /** Gama (línea de producto) por la primera palabra de la descripción — el formato nuevo no
   *  trae columna GAMA. Mismas gamas que ya tenían las refs guardadas (edge, vecton, gtx,
   *  gtx-5w, …); lo que no es de una línea conocida (anticongelante, grasas, frenos…) es
   *  `other`, como hasta ahora. GTX se parte en `gtx-5w` (viscosidad 5W-xx) y `gtx` (resto). */
  function gamaFromDescription(raw) {
    const words = String(raw).split(',')[0].trim().split(/\s+/);
    const first = (words[0] || '').toUpperCase();
    if (first === 'GTX') return /^5W/i.test(words[1] || '') ? 'gtx-5w' : 'gtx';
    const MAP = { EDGE: 'edge', MAGNATEC: 'magnatec', VECTON: 'vecton', CRB: 'crb', TRANSMAX: 'transmax', ON: 'castrol-on' };
    return MAP[first] || 'other';
  }

  /** Formato "tarifa maestra" de 42 columnas (desde nov-2026, igual que AD Parts, ver ADR 0099):
   *  PRECIO COMPRA es el precio de la UNIDAD DE VENTA (la caja si UD CAJA > 1: 4X5L, 12X1L…),
   *  así que el coste del envase es PRECIO COMPRA / UD CAJA — a diferencia de AD, donde el precio
   *  ya es por envase. Los litros siguen mandando por el maestro verificado, y no intervienen en
   *  el coste. */
  function readCastrolTarifaMaestra(workbook, sheetName, raw) {
    const h = raw[0].map(normalizeHeader);
    const col = (name) => h.indexOf(name);
    const idxRef = col('REF PROVEEDOR'), idxName = col('DESCRIPCION ARTICULO'), idxPrecio = col('PRECIO COMPRA');
    const idxUd = col('UD CAJA'), idxFam = col('FAMILIA ADGLOBAL'), idxNN = col('NETO NETO');
    const idxSustituye = col('SUSTITUYE A');
    const rows = [];
    for (let i = 1; i < raw.length; i++) {
      const r = raw[i];
      if (!r) continue;
      const ref = r[idxRef], nameRaw = r[idxName], precio = r[idxPrecio];
      if (ref == null || nameRaw == null) continue;
      if (typeof precio !== 'number' || !isFinite(precio) || precio <= 0) continue;
      const refStr = String(ref).replace(/\./g, '').trim();
      const envaseDesc = parseEnvaseFromDescription(nameRaw);
      const verified = MasterCache.get('castrol', refStr);
      const liters = (verified && verified.liters != null) ? verified.liters : envaseDesc.liters;
      const udRaw = idxUd >= 0 ? r[idxUd] : null;
      const units = (typeof udRaw === 'number' && udRaw >= 1) ? udRaw : (envaseDesc.units || 1);
      const row = {
        ref: refStr,
        description: cleanCastrolDescription(nameRaw, liters),
        liters,
        formatKey: Parser.formatKey(liters),
        costPerPack: precio / units,
        gama: gamaFromDescription(nameRaw),
        fam: idxFam >= 0 ? r[idxFam] : null,
        litersDetected: liters != null,
        unitsPerBox: units
      };
      const nn = idxNN >= 0 ? r[idxNN] : null;
      if (typeof nn === 'number' && isFinite(nn) && nn > 0) row.costNetoNeto = nn / units;
      rows.push(row);
      const oldRefRaw = idxSustituye >= 0 ? r[idxSustituye] : null;
      const oldRef = oldRefRaw != null ? String(oldRefRaw).trim() : '';
      if (oldRef !== '' && oldRef.toUpperCase() !== 'NUEVO') rows.push(Object.assign({}, row, { ref: oldRef, _aliasOf: row.ref }));
    }
    const gamas = [...new Set(rows.map(r => r.gama))];
    return { supplier: 'Castrol', gamas, rows, sheetUsed: sheetName };
  }

  function readCastrol(workbook) {
    const sheetName = workbook.SheetNames.find(n => /^TARIFA/i.test(n)) || workbook.SheetNames[0];
    const raw = sheetRows(workbook, sheetName);
    if (!raw || !raw.length) return { supplier: 'Castrol', gamas: [], rows: [], sheetUsed: '' };

    const headers = raw[0].map(normalizeHeader);
    if (headers.includes('REF PROVEEDOR') && headers.includes('PRECIO COMPRA') && !headers.some(h => h.includes('PRECIO UNITARIO'))) {
      return readCastrolTarifaMaestra(workbook, sheetName, raw);
    }
    const idxRef = headers.findIndex(h => h.includes('MATERIAL') || h === 'SKU');
    const idxName = headers.findIndex(h => h.includes('DESCRIP'));
    const idxGama = headers.findIndex(h => h === 'GAMA');
    const idxFamilia = headers.findIndex(h => h.includes('FAMILIA'));
    const idxPrecioUnitario = headers.findIndex(h => h.includes('PRECIO UNITARIO'));
    const idxPrecioNetoLitro = headers.findIndex(h => h.includes('PRECIO NETO LITRO') && !h.includes('APORTACION'));
    const idxPrecioNetoAportaciones = headers.findIndex(h => h.includes('PRECIO NETO LITRO') && h.includes('APORTACION'));
    const idxSustituye = headers.findIndex(h => h.includes('SUSTITUYE'));
    const idxUnidad = headers.indexOf('UNIDAD');   // "L" o "KG": en qué viene el precio
    if (idxRef < 0 || idxName < 0 || idxPrecioUnitario < 0) {
      throw new Error(`Faltan columnas obligatorias en la tarifa Castrol. Cabecera vista: ${headers.filter(Boolean).join(' | ')}`);
    }

    const rows = [];
    for (let i = 1; i < raw.length; i++) {
      const r = raw[i];
      if (!r) continue;
      const ref = r[idxRef];
      const nameRaw = r[idxName];
      const precioLitro = r[idxPrecioUnitario];
      if (ref == null || nameRaw == null) continue;
      if (typeof precioLitro !== 'number' || !isFinite(precioLitro) || precioLitro <= 0) continue;

      const refStr = String(ref).trim();
      // Litraje verificado del maestro compartido manda sobre la descripción cuando
      // existe — la columna de "unidad de venta" de la tarifa no es fiable para cajas
      // (ver cabecera del fichero). Sin verificar todavía, se deriva de la descripción.
      const verified = MasterCache.get('castrol', refStr);
      const envaseDesc = parseEnvaseFromDescription(nameRaw);
      const liters = (verified && verified.liters != null) ? verified.liters : envaseDesc.liters;
      const description = cleanCastrolDescription(nameRaw, liters);
      const porKilo = idxUnidad >= 0 && String(r[idxUnidad] || '').trim().toUpperCase() === 'KG';
      const cantidad = liters == null ? null : (porKilo ? kilosFor(nameRaw, liters) : liters);
      const costPerPack = cantidad != null ? precioLitro * cantidad : null;
      if (costPerPack == null || costPerPack <= 0) continue;
      // Unidades por caja (ver ADR 0078) — siempre de la descripción cruda, la
      // verificación de litros no tiene equivalente para esto (el maestro compartido
      // solo verifica descripción/litros, no unidades por caja).
      const unitsPerBox = envaseDesc.units;

      const precioNetoLitro = idxPrecioNetoLitro >= 0 ? r[idxPrecioNetoLitro] : null;
      const precioNetoAportaciones = idxPrecioNetoAportaciones >= 0 ? r[idxPrecioNetoAportaciones] : null;
      const gama = idxGama >= 0 && r[idxGama] != null ? slugify(r[idxGama]) : 'default';
      const fam = idxFamilia >= 0 ? r[idxFamilia] : null;

      const row = {
        ref: refStr,
        description,
        liters,
        formatKey: Parser.formatKey(liters),
        costPerPack,
        gama,
        fam,
        litersDetected: liters != null,
        unitsPerBox
      };
      if (liters != null && typeof precioNetoLitro === 'number' && isFinite(precioNetoLitro) && precioNetoLitro > 0) {
        row.costNetoNeto = precioNetoLitro * cantidad;
      }
      if (liters != null && typeof precioNetoAportaciones === 'number' && isFinite(precioNetoAportaciones) && precioNetoAportaciones > 0) {
        row.costTripleNeto = precioNetoAportaciones * cantidad;
      }
      rows.push(row);

      // "Sustituye a": no se elimina la referencia antigua, se duplica la fila
      // bajo su código para no romper stock/Turfview a fin de mes (ver Yako).
      // "NUEVO" es un valor de relleno ("producto nuevo, no sustituye nada"),
      // no una referencia real — 26 filas lo usan así y colisionarían todas
      // bajo la misma ref "NUEVO" si no se excluyera.
      const oldRefRaw = idxSustituye >= 0 ? r[idxSustituye] : null;
      const oldRef = oldRefRaw != null ? String(oldRefRaw).trim() : '';
      if (oldRef !== '' && oldRef.toUpperCase() !== 'NUEVO') {
        // `_aliasOf`: el código antiguo nunca va a estar en el maestro de descripciones
        // (está retirado, por definición) — sin esto, MasterDB.putRows() lo marcaba
        // "pendiente de validar" para siempre, aunque el código nuevo (`row.ref`) ya
        // esté verificado. `_aliasOf` le dice que herede la verificación de su gemelo en
        // vez de pedir una validación aparte para lo que es el mismo producto (ver ADR
        // 0049). No se guarda en el maestro — solo lo lee `putRows` al procesar el lote.
        rows.push(Object.assign({}, row, { ref: oldRef, _aliasOf: row.ref }));
      }
    }
    const gamas = [...new Set(rows.map(r => r.gama))];
    return { supplier: 'Castrol', gamas, rows, sheetUsed: sheetName };
  }

  ExcelReader.registerProfile({
    id: 'castrol',
    name: 'Castrol',
    detect(filename, workbook) {
      const f = (filename || '').toLowerCase();
      if (f.includes('castrol')) return true;
      const sheetName = workbook.SheetNames.find(n => /^TARIFA/i.test(n));
      if (!sheetName) return false;
      const sheet = workbook.Sheets[sheetName];
      const raw = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, blankrows: false });
      const header = (raw[0] || []).map(x => String(x || '').toUpperCase());
      if (header.some(h => h.includes('MATERIAL')) && header.some(h => h.includes('PRONTO PAGO'))) return true;
      // Formato nuevo de 42 columnas: la marca va en la columna MARCA.
      const iM = header.indexOf('MARCA');
      return iM >= 0 && header.includes('REF PROVEEDOR') && raw.slice(1, 6).some(r => String(r && r[iM] || '').toUpperCase() === 'CASTROL');
    },
    read: readCastrol
  });
})();
