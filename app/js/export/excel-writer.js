/* ============================================================================
   MÓDULO: excelWriter  (export a formato Skrit — ver ADR 0032/0034)
   ============================================================================
   Usa ExcelJS (no XLSX.js) para poder escribir estilo real en el .xlsx —
   XLSX.js (SheetJS, la build community cargada para LEER las tarifas de los
   proveedores) descarta cualquier `cell.s` al escribir, comprobado con un
   round-trip que vuelve `{patternType:"none"}` en vez del estilo puesto.
   XLSX.js sigue siendo el lector de todos los perfiles de Importación — este
   fichero es el único que escribe, y solo con ExcelJS.

   Orden general de columnas en toda tarifa de salida (ver ADR 0034): MARCA,
   REFERENCIA, DESCRIPCION, LITROS, FAMILIA, COSTES, VENTAS — no todas las
   plantillas tienen las 7, pero las que tienen se ordenan así.
   ============================================================================ */
const ExcelWriter = (() => {

  /** "Familia Skrit" (ver ADR 0076) — de "Base de Conocimiento/Familias/Familias
   *  Skrit.xlsx", que Yako va rellenando a mano formato a formato según decide, marca a
   *  marca, qué familia debe salir en Skrit (distinta de la familia real que trae cada
   *  tarifa de proveedor — Skrit tiene su propio sistema). Por ahora solo tiene los
   *  formatos grandes (170/180/185/200/204/205/208/209/500/600/850/1000L); el resto de
   *  litrajes se deja sin entrada a propósito hasta que Yako decida esas también — sin
   *  entrada, "Familia Skrit" sale vacía para esa fila, NO se inventa un valor ni se cae
   *  a la familia real. Clave = `brandAbbr` (ya disponible donde se usa), luego litros
   *  exactos redondeados a 3 decimales (mismo criterio que `Parser.formatKey`). El Excel
   *  de Yako usa "SHE" para Shell — aquí se guarda como `SHL`, el `brandAbbr` real de la
   *  app; ACTUALIZAR ESTA TABLA A MANO cada vez que Yako mande una versión nueva del
   *  fichero, no hay import automático todavía (dataset pequeño y decidido por él a
   *  mano). Última actualización: 2026-09-09 (añadidos 170/180/204/500L). */
  const FAMILIA_SKRIT = {
    ADP: { 170: '07', 180: '07', 185: '07', 200: '07', 204: '07', 205: '07', 208: '07', 209: '07', 500: '07', 600: '07', 850: '07', 1000: '07' },
    CAT: { 170: '03', 180: '03', 185: '03', 200: '03', 204: '03', 205: '03', 208: '03', 209: '03', 500: '03', 600: '03', 850: '03', 1000: '03' },
    REP: { 170: '09', 180: '09', 185: '09', 200: '09', 204: '09', 205: '09', 208: '09', 209: '09', 500: '09', 600: '09', 850: '09', 1000: '09' },
    SHL: { 170: '30', 180: '30', 185: '30', 200: '30', 204: '30', 205: '30', 208: '30', 209: '30', 500: '30', 600: '30', 850: '30', 1000: '30' },
    ENI: { 170: '12', 180: '12', 185: '12', 200: '12', 204: '12', 205: '12', 208: '12', 209: '12', 500: '12', 600: '12', 850: '12', 1000: '12' },
    RAC: { 170: '05', 180: '05', 185: '05', 200: '05', 204: '05', 205: '05', 208: '05', 209: '05', 500: '05', 600: '05', 850: '05', 1000: '05' }
  };

  /** "Familia Skrit" de una fila (o `''` si ese litraje concreto aún no está decidido) —
   *  no toca ni sustituye la familia real, que sigue viniendo tal cual de la tarifa. */
  function familiaSkritFor(brandAbbr, liters) {
    if (liters == null) return '';
    const map = FAMILIA_SKRIT[brandAbbr];
    if (!map) return '';
    const key = Math.round(liters * 1000) / 1000;
    return map[key] || '';
  }

  /** Nombre de la columna "familia de proveedor" con la marca ya incluida (ej. "Familia
   *  AD"), pedido por Yako para distinguirla a simple vista de "Familia Skrit" en el
   *  mismo Excel — no siempre coincide con el `brandAbbr` interno de la app (AD Parts
   *  es "AD" aquí, no "ADP"; Shell es "SHE", como en su propio Excel de familias, no
   *  "SHL"). Si algún día se exportara una marca sin entrada aquí, cae a un genérico en
   *  vez de romper. */
  const FAMILIA_PROVEEDOR_LABEL = { ADP: 'Familia AD', CAT: 'Familia CAT', REP: 'Familia REP', SHL: 'Familia SHE', ENI: 'Familia ENI', RAC: 'Familia RAC' };
  function familiaProveedorLabel(brandAbbr) {
    return FAMILIA_PROVEEDOR_LABEL[brandAbbr] || 'Familia Proveedor';
  }

  /** Unidades por caja para marcas/formatos sin dato fiable en la propia tarifa (ver ADR
   *  0078, "Valor Regalo 1+1") — Repsol/Eni/Racing Oil/Castrol ya traen `row.unitsPerBox`
   *  desde el perfil (de la tarifa o de la descripción), así que esta tabla solo hace
   *  falta para lo que Yako confirmó a mano — misma fuente que "Base de Conocimiento/
   *  Familias/Unidades por Caja.xlsx", transcrita aquí igual que Familias Skrit.xlsx.
   *  Estructura: `brandId` → gama (o `'*'` para "cualquier gama de esta marca") → litros
   *  exactos → unidades. Sin entrada, `null` — nunca se inventa un número. AD Parts
   *  necesita distinguir por gama porque el mismo litraje lleva distinta caja en Aceite
   *  que en Químicos (5L: 5 uds. vs. 4 uds.; 1L: 20 uds. en Aceite, no aplica a
   *  Químicos — Yako no recuerda que exista ese formato ahí). Confirmado por Yako
   *  2026-09-11. */
  const UNITS_PER_BOX_FALLBACK = {
    // Ampliada el 2026-12-23 con el cuadro «unidades marca formato» (ADR 0107). La tarifa manda.
    shell: { '*': { 0.5: 24, 1: 12, 4: 3, 5: 3 } },
    castrol: { '*': { 0.5: 24, 1: 12, 4: 4, 5: 4 } },
    repsol: { '*': { 0.5: 24, 1: 12, 4: 5, 5: 5 } },
    eni: { '*': { 1: 12, 4: 4, 5: 4 } },
    racing_oil: { '*': { 0.5: 30, 1: 20, 4: 5, 5: 5 } },
    ad_parts_aceite: {
      normal: { 0.5: 30, 1: 20, 2: 12, 4: 5, 5: 5 }, standard: { 0.5: 30, 1: 20, 2: 12, 4: 5, 5: 5 }, sportcar: { 0.5: 30, 1: 20, 2: 12, 4: 5, 5: 5 },
      quimico: { 5: 4, 0.5: 30 }, grasas: { 0.45: 24, 1: 12, 5: 4 }
    }
  };

  function unitsPerBoxFallback(brandId, gama, liters) {
    if (liters == null) return null;
    const byBrand = UNITS_PER_BOX_FALLBACK[brandId];
    if (!byBrand) return null;
    const key = Math.round(liters * 1000) / 1000;
    const byGama = byBrand[gama] || byBrand['*'];
    return (byGama && byGama[key] != null) ? byGama[key] : null;
  }

  /** Descripción para cualquier tarifa de salida: usa la renombrada del perfil si
   *  existe (hoy solo Repsol la trae — ver ADR 0013), si no la original tal cual —
   *  en mayúsculas (ver ADR 0034, homogeneiza entre marcas que entran en minúsculas). */
  function exportDescription(r) {
    return Parser.upperOut(r.descriptionExport || r.description || '');
  }

  /** Referencia de salida sin el prefijo de marca — mayúsculas y sin espacios primero
   *  (ver ADR 0034), luego se quita el prefijo ya normalizado (si la ref viniera en
   *  minúsculas, comparar contra `brandAbbr` en mayúsculas sin normalizar antes no la
   *  habría reconocido). */
  function exportRef(ref, brandAbbr) {
    const upper = Parser.upperRef(ref);
    return upper.startsWith(brandAbbr) ? upper.slice(brandAbbr.length) : upper;
  }

  /** Nombre de marca "legible" para el nombre de fichero — distinto del abbr interno
   *  (usado en la columna MARCA y para quitar el prefijo de la referencia). AD Parts se
   *  acorta a "AD" (pedido explícito de Yako); el resto usa su nombre de marca tal cual
   *  (ver ADR 0035). */
  const FILE_BRAND_LABELS = { ADP: 'AD', REP: 'Repsol', CAT: 'Castrol', SHL: 'Shell', ENI: 'Eni Live', RAC: 'Racing Oil' };

  /** dd-mm-aaaa a partir de aaaa-mm-dd (input type=date) — reusado por cualquier nombre
   *  de fichero de salida, ver ADR 0035. */
  function dateSlug(tariffDate) {
    const iso = tariffDate || todayLocalISO();
    const [y, m, d] = iso.split('-');
    return `${d}-${m}-${y}`;
  }

  /** Nombre de marca "legible" para nombre de fichero, expuesto para otros documentos
   *  que no son una tarifa (ej. "Política de Precios", ver ADR 0041). */
  function fileBrandLabel(brandAbbr) {
    return FILE_BRAND_LABELS[brandAbbr] || brandAbbr;
  }

  /** Nombre de fichero homogéneo para toda tarifa de salida: "Tarifa {Marca} {Tipo}
   *  {dd-mm-aaaa}.{ext}" — limpio, sin guiones salvo en la fecha y en los tipos que ya
   *  los llevan de por sí (Neto-Neto, Triple-Neto) (ver ADR 0035). */
  function buildFilename(brandAbbr, typeLabel, tariffDate, ext) {
    return `Tarifa ${fileBrandLabel(brandAbbr)} ${typeLabel} ${dateSlug(tariffDate)}.${ext}`;
  }

  /** Cabecera en negrita y centrada — pedido por Yako para todos los Excel exportados. */
  function styleHeaderRow(ws) {
    const row = ws.getRow(1);
    row.font = { bold: true };
    row.alignment = { horizontal: 'center', vertical: 'middle' };
  }

  function setColumns(ws, columns) {
    // `columns` = [{ header, width, euro? }] — euro:true aplica formato de moneda a
    // toda la columna (los encabezados, al ser texto, ignoran el numFmt sin problema).
    ws.columns = columns.map(c => ({ header: c.header, width: c.width }));
    columns.forEach((c, i) => {
      if (c.euro) ws.getColumn(i + 1).numFmt = '#,##0.00 €';
    });
    styleHeaderRow(ws);
  }

  /** Descarga el workbook — ExcelJS no tiene un `writeFile` de conveniencia en el
   *  navegador (a diferencia de XLSX.js), hay que construir el Blob a mano. */
  async function downloadWorkbook(wb, filename) {
    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return filename;
  }

  /* ------------------------------------------------------------------------------------
     TABLAS DE SALIDA (ADR 0100): cada tipo de exportación se describe UNA vez como una tabla
     neutra `{ sheetName, columns: [{ header, width, fmt }], rows: [[…]] }` y de ella salen
     tanto el Excel (`exportTableExcel`) como el PDF (`PdfWriter.exportTablePdf`) — así los dos
     formatos llevan siempre las mismas columnas y cifras (WYSIWYG con la pantalla).
     `fmt`: 'eur' (importe), 'pct' (porcentaje con 2 decimales), 'liters' (litros del envase);
     sin `fmt` es texto. `pdfHeader` es opcional: cabecera de la versión PDF si difiere de la
     del Excel (que va en mayúsculas). `optional` marca una columna que cada formato puede
     incluir o no (ver `withoutOptional` en screen-export.js).
     ------------------------------------------------------------------------------------ */

  /** Tabla "Export unificado" (PVP Datos): una fila del maestro por línea, con MARCA + REFERENCIA
   *  (sin prefijo), los tres costes que existan y el precio calculado del nivel elegido.
   *  `levelConfig` acepta un nivel fijo o una función `(row) => nivel` para "Todas" — cada
   *  gama puede tener el mismo nivel con márgenes distintos. */
  function tableSkritV2(rows, brandAbbr, levelConfig, bigContainerResolver) {
    const resolveLevel = typeof levelConfig === 'function' ? levelConfig : () => levelConfig;
    const resolveBigContainer = typeof bigContainerResolver === 'function' ? bigContainerResolver : () => bigContainerResolver;
    const body = [];
    for (const r of rows) {
      const c = Pricing.compute(r, resolveLevel(r) || {});
      if (c.pvp == null) continue; // sin coste base para este nivel (ej. netoNeto/tripleNeto aún no auditado)
      const isBigContainer = !!(resolveBigContainer(r) || {})[r.formatKey];
      body.push([
        brandAbbr, exportRef(r.ref, brandAbbr), exportDescription(r), r.liters || null,
        Parser.upperOut(r.fam || ''), isBigContainer ? 'SÍ' : '',
        r.costFactura != null ? r.costFactura : null,
        r.costNetoNeto != null ? r.costNetoNeto : null,
        r.costTripleNeto != null ? r.costTripleNeto : null,
        c.pvp
      ]);
    }
    return {
      sheetName: 'SKRIT',
      columns: [
        { header: 'MARCA', width: 8 }, { header: 'REFERENCIA', width: 14 }, { header: 'DESCRIPCION', width: 50 },
        { header: 'LITROS', width: 8, fmt: 'liters' }, { header: 'FAMILIA', width: 8 }, { header: 'BIDONES Y CUBAS', width: 14 },
        { header: 'COSTE FACTURA', width: 14, fmt: 'eur' }, { header: 'COSTE NETO-NETO', width: 16, fmt: 'eur' },
        { header: 'COSTE TRIPLE NETO', width: 16, fmt: 'eur' }, { header: 'PVP', width: 12, fmt: 'eur' }
      ],
      rows: body
    };
  }

  /** Listado simple de un importe por referencia (Factura / Neto-Neto / Triple Neto / Valor
   *  Regalo 1+1 / Valor Reserva) — para imprimir o auditar, no para Skrit: el propio dato, sin
   *  margen. `valueField` es el nombre del campo en `rows` ('costFactura', 'costNetoNeto',
   *  'costTripleNeto', '_regaloValue', '_reservaValue'). */
  function tablePriceList(rows, brandAbbr, valueField, label, columnHeader) {
    const body = [];
    for (const r of rows) {
      const v = r[valueField];
      if (typeof v !== 'number' || !isFinite(v)) continue; // sin este dato todavía
      body.push([brandAbbr, exportRef(r.ref, brandAbbr), exportDescription(r), r.liters || null, v]);
    }
    return {
      sheetName: label.slice(0, 31),
      columns: [
        { header: 'MARCA', width: 8 }, { header: 'REFERENCIA', width: 14 }, { header: 'DESCRIPCION', width: 50 },
        { header: 'LITROS', width: 8, fmt: 'liters' }, { header: (columnHeader || label).toUpperCase(), width: 14, fmt: 'eur' }
      ],
      rows: body
    };
  }

  /** "PVP (Skrit)" (ver ADR 0031): el listado mínimo tal cual lo pide Yako para subir a Skrit —
   *  MARCA, REFERENCIA, DESCRIPCION (editada), LITROS (por envase), "FAMILIA {marca}", FAMILIA
   *  SKRIT (ADR 0076 — solo aquí), COSTE COMPRA (el que usa el nivel para el PVP) y PVP. */
  function tableSkritLean(rows, brandAbbr, levelConfig, bigContainerResolver) {
    const resolveLevel = typeof levelConfig === 'function' ? levelConfig : () => levelConfig;
    const resolveBigContainer = typeof bigContainerResolver === 'function' ? bigContainerResolver : () => bigContainerResolver;
    const body = [];
    for (const r of rows) {
      const level = resolveLevel(r) || {};
      const c = Pricing.compute(r, level);
      if (c.pvp == null) continue; // sin coste base para este nivel
      // COSTE FACTURA: SIEMPRE el coste de factura, venga el PVP del coste que venga (factura,
      // neto-neto o triple-neto): Skrit calcula sus márgenes con la factura. El PVP no cambia.
      const cost = r.costFactura;
      const isBigContainer = !!(resolveBigContainer(r) || {})[r.formatKey];
      body.push([
        brandAbbr, exportRef(r.ref, brandAbbr), exportDescription(r), r.liters || null,
        Parser.upperOut(r.fam || ''), familiaSkritFor(brandAbbr, r.liters), isBigContainer ? 'SÍ' : '',
        typeof cost === 'number' && isFinite(cost) ? cost : null, c.pvp
      ]);
    }
    return {
      sheetName: 'SKRIT',
      columns: [
        { header: 'MARCA', width: 8 }, { header: 'REFERENCIA', width: 14 }, { header: 'DESCRIPCION', width: 50 },
        { header: 'LITROS', width: 8, fmt: 'liters' }, { header: familiaProveedorLabel(brandAbbr).toUpperCase(), width: 12 },
        { header: 'FAMILIA SKRIT', width: 12 }, { header: 'BIDONES Y CUBAS', width: 14 },
        { header: 'COSTE FACTURA', width: 14, fmt: 'eur' }, { header: 'PVP', width: 12, fmt: 'eur' }
      ],
      rows: body
    };
  }

  /** Tabla de las exportaciones "de imprimir" (PVP Imprimir, PVP Bonus, Netos Gasolineras).
   *  `rows` traen `_printPvp` (y `_printDiscount` si `opts.discount`). `opts.includeBrand`:
   *  antepone MARCA (los niveles secundarios; PVP Imprimir no la lleva). `opts.valueHeader`:
   *  cabecera del importe ("PVP", "PVP Bonus", "Netos Gasolineras"). `opts.discount`: añade al
   *  final "% DTO. S/ PVP" — descuento equivalente entre el PVP de Skrit y este neto. */
  function tablePrint(rows, brandAbbr, opts) {
    const o = opts || {};
    const valueHeader = o.valueHeader || 'PVP';
    const cols = [];
    if (o.includeBrand) cols.push({ header: 'MARCA', pdfHeader: 'Marca', width: 8 });
    cols.push(
      { header: 'REFERENCIA', pdfHeader: 'Referencia', width: 14 },
      { header: 'DESCRIPCION', pdfHeader: 'Producto', width: 50 },
      { header: 'LITROS', pdfHeader: 'Litros', width: 8, fmt: 'liters' },
      { header: valueHeader.toUpperCase(), pdfHeader: valueHeader, width: 18, fmt: 'eur' }
    );
    if (o.discount) cols.push({ header: '% DTO. S/ PVP', pdfHeader: '% Dto. s/ PVP', width: 14, fmt: 'pct', optional: 'discount' });
    const body = rows.map(r => {
      const cells = [Parser.upperRef(r.ref), Parser.upperOut(r.description || ''), r.liters != null ? r.liters : null, r._printPvp];
      if (o.includeBrand) cells.unshift(brandAbbr);
      if (o.discount) cells.push(typeof r._printDiscount === 'number' && isFinite(r._printDiscount) ? r._printDiscount : null);
      return cells;
    });
    return { sheetName: valueHeader.slice(0, 31), columns: cols, rows: body };
  }

  /** Excel de cualquier tabla neutra (ver bloque de arriba). */
  async function exportTableExcel(table, brandAbbr, typeLabel, tariffDate) {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(table.sheetName);
    setColumns(ws, table.columns.map(c => ({ header: c.header, width: c.width, euro: c.fmt === 'eur' })));
    table.columns.forEach((c, i) => { if (c.fmt === 'pct') ws.getColumn(i + 1).numFmt = '0.00" %"'; });
    for (const row of table.rows) ws.addRow(row);
    return downloadWorkbook(wb, buildFilename(brandAbbr, typeLabel, tariffDate, 'xlsx'));
  }

  /** Exporta las referencias pendientes de validar de una marca/gama al mismo formato
   *  que las plantillas "Maestro {Marca}.xlsx" (REFERENCIA/DESCRIPCION/LITROS/NOTAS) —
   *  para que Yako pueda corregirlas en Excel con el flujo ya establecido (ver ADR 0059)
   *  en vez de tener que validarlas una a una en el panel. Se rellena con la descripción
   *  cruda del proveedor y los litros detectados como punto de partida, no como
   *  respuesta ya verificada. */
  async function exportPendingValidation(rows, brandLabel) {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(brandLabel.slice(0, 31));
    setColumns(ws, [
      { header: 'REFERENCIA', width: 18 },
      { header: 'DESCRIPCION', width: 55 },
      { header: 'LITROS', width: 10 },
      { header: 'NOTAS', width: 40 }
    ]);
    for (const r of rows) {
      ws.addRow([r.ref, Parser.upperOut(r.description || ''), r.liters ?? null, null]);
    }
    return downloadWorkbook(wb, `Pendientes de validar ${brandLabel} ${dateSlug()}.xlsx`);
  }

  return { tableSkritV2, tableSkritLean, tablePriceList, tablePrint, exportTableExcel, exportPendingValidation, buildFilename, dateSlug, fileBrandLabel, familiaSkritFor, familiaProveedorLabel, unitsPerBoxFallback };
})();
