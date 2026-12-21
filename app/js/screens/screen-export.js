/* ============================================================================
   PANTALLA: EXPORTACIÓN
   ============================================================================
   Elegir marca + gama + tipo de exportación, revisar el listado final
   calculado (con las mismas reglas de REGLAS) en una tabla en pantalla, y
   exportar exactamente esas filas — filtradas por los mismos filtros de
   búsqueda/formato/estado que se vean en pantalla (ver ADR 0031). "Tipo de
   exportación" es una lista plana: el nivel PVP en 3 salidas (Venta = tabla
   rica editable; Skrit = Excel mínimo de 6 columnas listo para subir; Imprimir
   = PDF sin coste para cliente/comercial), Netos Bonus (mismo formato Skrit
   de 9 columnas de siempre, pero solo los formatos marcados "Salida impresa",
   ver ADR 0026 v2), y los listados simples sin margen (Neto Factura,
   Neto-Neto, Triple Neto, y "Valor Regalo 1+1" cuando algún formato de PVP
   tiene el modo "1+2" activado). Gama admite "Todas" (por defecto) además de
   cada gama suelta — para niveles, se resuelve fila a fila según la gama real
   de cada fila, porque cada gama puede tener ese mismo nivel configurado con
   un margen distinto (ver ADR 0021/0022).
*/
const ScreenExport = (() => {
  const $ = (id) => document.getElementById(id);
  let currentBrandId = '';
  let currentGama = 'default';
  let currentOption = ''; // 'level:<id>' | 'skrit:pvp' | 'print:pvp' | 'list:neto_factura' | 'list:neto_neto'
  let rows = [];
  let filter = { text: '', format: '', status: '' };
  // Checklist de "Formatos a exportar" (ver ADR 0082) — aparte del filtro de "Formato"
  // de un solo valor (`filter.format`, para MIRAR uno concreto): esto decide qué entra
  // en el fichero exportado, y también en la vista previa (WYSIWYG). `null` = sin
  // inicializar todavía (recién entrado en la pantalla); un `Set` con TODOS los formatos
  // actuales de `rows` es el estado "todo marcado" por defecto.
  let checklistFormats = null;
  let checklistKeysSignature = null; // detecta si el conjunto de formatos cambió de verdad
  let checklistContext = null;       // marca|gama de la última vez que se reinició el checklist

  const GAMA_LABELS = { normal: 'Normal', standard: 'Standard', sportcar: 'Sport Car', quimico: 'Químicos', default: 'General', automocion: 'Automoción', industria: 'Industria', 'productos-de-mantenimiento': 'Productos de Mantenimiento', marinos: 'Marinos', grasas: 'Grasas', alimentarios: 'Alimentarios', 'v-ligero': 'V. Ligero', 'v-pesado': 'V. Pesado', agricola: 'Agrícola', transmision: 'Transmisión', hidraulicos: 'Hidráulicos', grasa: 'Grasa', moto: 'Moto', classic: 'Classic', marina: 'Marina', anticogelante: 'Anticongelante', aditivos: 'Aditivos', advance: 'Advance', 'air-tool': 'Air Tool', corena: 'Corena', diala: 'Diala', gadinia: 'Gadinia', gadus: 'Gadus', 'heat-transfer': 'Heat Transfer', helix: 'Helix', hydraulic: 'Hydraulic', morlina: 'Morlina', omala: 'Omala', ondina: 'Ondina', 'paper-mach': 'Paper Mach', refrigeration: 'Refrigeration', rimula: 'Rimula', sirius: 'Sirius', spirax: 'Spirax', tegula: 'Tegula', tellus: 'Tellus', tonna: 'Tonna', transmission: 'Transmission', turbo: 'Turbo', 'vacuum-pump': 'Vacuum Pump', other: 'Other', crb: 'CRB', edge: 'EDGE', gtx: 'GTX', 'gtx-5w': 'GTX 5W', magnatec: 'Magnatec', 'castrol-on': 'Castrol ON', transmax: 'Transmax', vecton: 'Vecton', 'i-sint': 'i-Sint', 'i-sigma': 'i-Sigma', rotra: 'Rotra', 'i-ride': 'i-Ride', 'food-line': 'Food-Line', forestal: 'Forestal', anticongelantes: 'Anticongelantes' };

  // "Neto Factura" / "Neto-Neto" son listados simples (sin cálculo de margen, ver
  // conversación con Yako 2026-07-31) — no usan `priceLevels`, solo el coste tal cual.
  // `columnHeader` (si difiere de `label`) es el texto de la columna de coste, en
  // pantalla y en el Excel (ahí en mayúsculas) — pedido explícito de Yako para
  // diferenciar el propio coste ("Neto-Neto") de la columna que lo muestra ("Compra
  // Neto-Neto"), ver ADR 0035.
  const PRICE_LIST_TYPES = {
    neto_factura: { costField: 'costFactura', label: 'Neto Factura', columnHeader: 'Compra Factura' },
    neto_neto: { costField: 'costNetoNeto', label: 'Neto Neto', columnHeader: 'Compra Neto-Neto' },
    triple_neto: { costField: 'costTripleNeto', label: 'Neto Triple', columnHeader: 'Compra Triple-Neto' }
  };

  /** Nombre de "tipo" tal como debe aparecer en el fichero exportado — distinto, en
   *  algunos casos, de la etiqueta que se ve en el desplegable o en la cabecera del
   *  Excel (ej. "Triple Neto" en pantalla, "Triple-Neto" en el fichero) — ver ADR 0035.
   *  Clave = valor de `currentOption` ("kind:key"). */
  const EXPORT_FILE_TYPE_LABELS = {
    'level:pvp': 'PVP Venta',
    'skrit:pvp': 'PVP SKRIT',
    'print:pvp': 'PVP Comerciales',
    'print:netos_bonus': 'PVP Bonus',
    'print:netos_gasolineras': 'Netos Gasolineras',
    'list:neto_factura': 'Neto Factura',
    'list:neto_neto': 'Neto Neto',
    'list:triple_neto': 'Neto Triple',
    'list:regalo_1x1': 'Valor Regalo 1+1',
    'list:reserva_bidones': 'Valor Reserva Bidones y Cubas'
  };

  /** Cabecera de la columna de importe de las exportaciones de niveles secundarios. Netos
   *  Gasolineras es un precio neto de venta (no admite descuentos), no un PVP — ADR 0100. */
  const PRINT_VALUE_HEADER = { netos_bonus: 'PVP Bonus', netos_gasolineras: 'Netos Gasolineras' };
  /** Niveles que añaden la columna "% Dto. s/ PVP": el descuento equivalente entre el PVP grabado
   *  en Skrit y este neto, para poder dar de alta una línea de descuento a un cliente en vez de
   *  los netos producto a producto — ADR 0100. */
  const DISCOUNT_VS_PVP_LEVELS = new Set(['netos_gasolineras']);

  /** Formato mínimo de "bidones y cubas" para el Valor Reserva (ADR 0098): 200 L o 180 kg. Los
   *  litros de las grasas ya vienen en kg (1 kg ≈ 1 L en toda la app), así que un solo umbral
   *  vale para las dos. */
  const RESERVA_MIN_LITERS = 180;

  /** Valor Reserva de un bidón/cuba: precio de tarifa (factura) menos el coste neto — el
   *  triple-neto si existe, si no el neto-neto —; es el margen de compra que se puede usar
   *  para vender más barato u obsequiar. null si el formato es menor, o si falta la tarifa o
   *  ningún neto (nunca se inventa un número). */
  function reservaValueFor(row) {
    if (!(typeof row.liters === 'number' && row.liters >= RESERVA_MIN_LITERS)) return null;
    const num = (v) => (typeof v === 'number' && isFinite(v)) ? v : null;
    const tarifa = num(row.costFactura);
    const neto = num(row.costTripleNeto) != null ? num(row.costTripleNeto) : num(row.costNetoNeto);
    if (tarifa == null || neto == null) return null;
    return Math.round((tarifa - neto) * 100) / 100;
  }
  const isBigContainerRow = (r) => typeof r.liters === 'number' && r.liters >= RESERVA_MIN_LITERS;

  function escapeHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function formatEur(v) {
    if (v == null || !isFinite(v)) return '—';
    return v.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
  }
  function truncate(s, n) { return s.length > n ? s.slice(0, n - 1) + '…' : s; }
  /** Descripción renombrada (ej. Repsol, ver ADR 0013) si existe, si no la original —
   *  la que de verdad sale en cualquier tarifa de salida (Skrit, Excel o PDF), en
   *  mayúsculas (ver ADR 0034 — homogeneiza entre marcas que entran en minúsculas). */
  function exportDescription(r) { return Parser.upperOut(r.descriptionExport || r.description || ''); }
  /** Referencia de salida sin el prefijo de marca, mayúsculas y sin espacios (ADR 0034). */
  function exportRef(r, brandAbbr) {
    const upper = Parser.upperRef(r.ref);
    return upper.startsWith(brandAbbr) ? upper.slice(brandAbbr.length) : upper;
  }

  /** Input de "PVP manual" — ver ADR 0066: disponible en cualquier vista previa con
   *  PVP (no solo "PVP (Ventas)"), fijar un precio a mano es la misma acción tenga la
   *  pestaña que tenga el usuario delante. Resaltado (`is-manual`) cuando ya hay un
   *  valor puesto — dinero, no debe pasar desapercibido. */
  function manualPvpInputHtml(ref, gama, levelId, manualVal) {
    return `<input type="number" step="0.01" value="${manualVal ?? ''}" placeholder="auto" data-ref="${escapeHtml(ref)}" data-gama="${escapeHtml(gama)}" data-level="${escapeHtml(levelId)}" data-field="manualPvp" class="manual-pvp-input${manualVal != null ? ' is-manual' : ''}" style="width:74px;text-align:right;padding:0.1rem 0.3rem;margin:0;font-size:0.8rem;">`;
  }

  /** Conecta todos los inputs de "PVP manual" de una tabla ya pintada — mismo mecanismo
   *  para las 3 vistas previas que lo ofrecen (Skrit, Ventas, Netos Bonus). */
  function bindManualPvpInputs(tbody) {
    tbody.querySelectorAll('input[data-field="manualPvp"]').forEach(inp => {
      inp.addEventListener('change', (e) => {
        const ref = e.target.dataset.ref;
        const gama = e.target.dataset.gama;
        const levelId = e.target.dataset.level;
        const raw = e.target.value;
        let v = null;
        if (raw !== '' && raw != null) {
          const parsed = parseFloat(raw);
          if (isFinite(parsed) && parsed > 0) v = parsed;
        }
        saveManualOverride(currentBrandId, gama, levelId, ref, v);
        renderPreviewTable();
      });
    });
  }

  /** Acumula "huecos" de datos (litros/descripción/precio) de las filas visibles del
   *  tipo de exportación activo — ver ADR 0034. Un mismo array de errores se reutiliza
   *  fila a fila en cada rama de `renderPreviewTable`. */
  function newErrorTally() { return { noLiters: 0, noDescription: 0, noPrice: 0 }; }
  function trackRowErrors(tally, r, priceMissing) {
    if (r.liters == null) tally.noLiters++;
    if (!r.description || !String(r.description).trim()) tally.noDescription++;
    if (priceMissing) tally.noPrice++;
  }
  /** Recuento de filas visibles: verde pastel si coincide con el total (sin filtrar),
   *  amarillo pastel si hay un filtro reduciendo lo que se ve — ver ADR 0034. */
  function updateCountBox(visibleLen, totalLen) {
    $('exportVisibleCount').textContent = visibleLen;
    const box = $('exportVisibleCount').closest('.export-count-box');
    if (box) box.classList.toggle('filtered', visibleLen !== totalLen);
  }
  function renderErrorsBox(tally) {
    const el = $('exportErrorsBox');
    if (!el) return;
    const parts = [];
    if (tally.noLiters) parts.push(`${tally.noLiters} sin litros`);
    if (tally.noDescription) parts.push(`${tally.noDescription} sin descripción`);
    if (tally.noPrice) parts.push(`${tally.noPrice} sin precio`);
    const hasErrors = parts.length > 0;
    el.classList.toggle('has-errors', hasErrors);
    el.innerHTML = hasErrors
      ? `⚠ Errores en la tarifa: <strong>${parts.join(', ')}</strong>`
      : 'Sin errores detectados en la tarifa.';
  }

  function historyIdentifierFor(brand, gama) {
    return gama === 'default' ? brand.label : `${brand.label} ${gama}`;
  }

  /** Las filas del maestro usan costFactura/costNetoNeto, no costPerPack (ver ADR 0008) —
   *  se remapea baseCostField a partir de baseCost antes de pasarlo a Pricing.compute. */
  function forMaster(level) {
    const baseCostField = level.baseCost === 'tripleNeto' ? 'costTripleNeto'
                        : level.baseCost === 'netoNeto' ? 'costNetoNeto'
                        : 'costFactura';
    return Object.assign({}, level, { baseCostField });
  }

  /** Nivel SIN remapear (mismo shape que persiste Reglas) — usar para leer/escribir el
   *  override manual; envolver con `forMaster()` antes de pasarlo a Pricing.compute. */
  function loadRawLevel(brandId, gama, levelId) {
    let cfg = RulesStore.load(brandId, gama);
    let isNew = false;
    if (!cfg) { cfg = { defaultMargin: 30, byFormat: {}, rounding: '2dec', marginMode: 'sale', manualPvp: {} }; isNew = true; }
    if (!cfg.priceLevels || !cfg.priceLevels.length) { cfg.priceLevels = [Migration.synthesizePvpLevel(cfg)]; isNew = true; }
    let level = cfg.priceLevels.find(l => l.id === levelId);
    if (!level && levelId === 'pvp') { level = Migration.synthesizePvpLevel(cfg); cfg.priceLevels.unshift(level); isNew = true; }
    if (isNew) RulesStore.save(brandId, gama, cfg, { auto: true });
    return level ? { cfg, level } : null;
  }

  function loadLevels(brandId, gama) {
    const cfg = RulesStore.load(brandId, gama);
    const raw = (cfg && cfg.priceLevels && cfg.priceLevels.length)
      ? cfg.priceLevels
      : [Migration.synthesizePvpLevel(cfg || { defaultMargin: 30, byFormat: {}, rounding: '2dec', marginMode: 'sale', manualPvp: {} })];
    return raw.map(forMaster);
  }

  /** gama -> niveles, para el export "Todas" (cada gama puede tener distinta config). */
  function loadLevelsByGama(brandId, gamas) {
    const map = {};
    for (const g of gamas) map[g] = loadLevels(brandId, g);
    return map;
  }

  /** "Bidones y Cubas" para exportar (ver ADR 0064, adenda): no es una clasificación
   *  aparte — es literalmente el interruptor "PVP Neto en Bidones y Cubas" del nivel PVP
   *  (Yako confirmó que ambos conceptos son el mismo, tras probar una casilla separada).
   *  `{formatKey: true}` para cada formato con ese modo activo en esa marca/gama. */
  function bigContainerFormatsFor(brandId, gama) {
    const pvp = loadLevels(brandId, gama).find(l => l.id === 'pvp');
    const map = {};
    if (pvp && pvp.formatModes) {
      for (const [k, v] of Object.entries(pvp.formatModes)) {
        if (v === 'pvp_neto') map[k] = true;
      }
    }
    return map;
  }

  function bigContainerFormatsByGama(brandId, gamas) {
    const map = {};
    for (const g of gamas) map[g] = bigContainerFormatsFor(brandId, g);
    return map;
  }

  /** El nivel "pvp" de esta marca/gama (siempre existe, ver ADR 0026 v2). */
  function pvpLevelFor(brandId, gama) {
    return loadLevels(brandId, gama).find(l => l.id === 'pvp') || null;
  }

  /** Valor en € del "regalo" de un 1+1 (ver ADR 0078): el coste — factura/neto-neto/
   *  triple neto, el que use el PVP de esa gama, ver `Pricing.resolveCost` — de la CAJA
   *  que se regala, no de una sola unidad. "1+2" da 2 cajas gratis por cada una
   *  comprada (coste asumido: 2 cajas); "1+1+regalo" da solo 1 caja gratis más este
   *  valor en € — el dinero que sale de NO dar la segunda caja, así que el importe es
   *  el coste de UNA caja: coste por unidad × unidades por caja. No se calcula con
   *  Pricing.compute porque eso daría el PVP, no el coste, y el override manual de PVP
   *  no debe afectar a este valor. null si ese formato no tiene el modo "1+2" activado
   *  en PVP para esa gama (ver ADR 0026 v2), o si no hay unidades por caja fiables para
   *  esa fila (de la tarifa, o de `ExcelWriter.unitsPerBoxFallback` si la marca no la
   *  trae) — nunca se inventa un número. */
  function regaloValueFor(row, pvpLevel, brandId) {
    if (!pvpLevel) return null;
    if (!pvpLevel.formatModes || pvpLevel.formatModes[row.formatKey] !== '1x2') return null;
    const costPerUnit = Pricing.resolveCost(row, pvpLevel);
    if (typeof costPerUnit !== 'number' || !isFinite(costPerUnit)) return null;
    const unitsPerBox = row.unitsPerBox != null ? row.unitsPerBox : ExcelWriter.unitsPerBoxFallback(brandId, row.gama, row.liters);
    if (typeof unitsPerBox !== 'number' || !isFinite(unitsPerBox) || unitsPerBox <= 0) return null;
    return costPerUnit * unitsPerBox;
  }

  /** De qué coste sale el PVP de una fila según la regla del nivel (cascada o coste base):
   *  valor, etiqueta corta y texto del aviso. Sin coste válido: value null y aviso de por qué no hay PVP. */
  function costSourceInfo(row, level) {
    const fields = (level.costCascade && level.costCascade.length) ? level.costCascade : [level.baseCostField || 'costPerPack'];
    const names = { costFactura: ['Factura', 'Fact.'], costNetoNeto: ['Neto-neto', 'N-N'], costTripleNeto: ['Triple neto', 'T-N'] };
    for (const f of fields) {
      const v = row[f];
      if (typeof v === 'number' && isFinite(v) && v > 0) {
        const n = names[f] || [f, f];
        return { value: v, tag: n[1], title: `El PVP está calculado sobre el coste ${n[0].toLowerCase()}` };
      }
    }
    const first = names[fields[0]] ? names[fields[0]][0].toLowerCase() : fields[0];
    return { value: null, tag: '', title: `Sin coste ${first} para calcular el PVP (se muestra la factura)` };
  }

  function saveManualOverride(brandId, gama, levelId, ref, value) {
    const found = loadRawLevel(brandId, gama, levelId);
    if (!found) return;
    const { cfg, level } = found;
    if (!level.manualOverride) level.manualOverride = {};
    if (value == null) delete level.manualOverride[ref];
    else level.manualOverride[ref] = value;
    RulesStore.save(brandId, gama, cfg);
    Store.emit('rules:changed', { brandId, gama });
  }

  function renderBrandSelect() {
    const sel = $('exportBrandSelect');
    const options = ['<option value="">Ninguna</option>']
      .concat(BRANDS.filter(b => !b.pending).map(b => `<option value="${b.id}">${escapeHtml(b.label)}</option>`));
    sel.innerHTML = options.join('');
    sel.value = currentBrandId;
    renderGamaSelect();
  }

  function renderGamaSelect() {
    const brand = findBrand(currentBrandId);
    const sel = $('exportGamaSelect');
    if (!brand) {
      sel.innerHTML = `<option value="default">—</option>`;
      sel.disabled = true;
      currentGama = 'default';
    } else if (brand.gamas.length <= 1) {
      sel.innerHTML = `<option value="default">General</option>`;
      sel.disabled = true;
      currentGama = 'default';
    } else {
      sel.disabled = false;
      // "Todas" por defecto — es lo más habitual de exportar (pedido por Yako).
      sel.innerHTML = '<option value="__all__">Todas</option>'
        + brand.gamas.map(g => `<option value="${g}">${escapeHtml(GAMA_LABELS[g] || g)}</option>`).join('');
      currentGama = '__all__';
      sel.value = currentGama;
    }
    renderExportOptions();
  }

  /** Lista plana única: un nivel de precio por opción (PVP, Bidones y Cubas Neto, Netos
   *  Bonus…, "de venta") más los listados fijos sin margen ("de compra"). Cuando la gama
   *  es "Todas" se listan los niveles que existan en AL MENOS una gama de la marca. */
  function renderExportOptions() {
    const sel = $('exportTypeSelect');
    if (!currentBrandId) {
      sel.innerHTML = '<option value="">Elige una marca primero</option>';
      currentOption = '';
      renderPreview();
      return;
    }
    const brand = findBrand(currentBrandId);
    // "pvp" (va a Skrit) y "netos_bonus" (no va a Skrit, uso interno) siempre existen y
    // siempre se ofrecen los dos — a diferencia de antes, ya no hay niveles opcionales
    // que añadir/quitar (ver ADR 0026 v2).
    let levels, has1x2;
    if (currentGama === '__all__') {
      const byGama = loadLevelsByGama(currentBrandId, brand.gamas);
      const seen = new Map();
      for (const g of brand.gamas) {
        for (const l of byGama[g]) if (!seen.has(l.id)) seen.set(l.id, l);
      }
      levels = [...seen.values()];
      has1x2 = brand.gamas.some(g => {
        const pvp = (byGama[g] || []).find(l => l.id === 'pvp');
        return pvp && pvp.formatModes && Object.values(pvp.formatModes).includes('1x2');
      });
    } else {
      levels = loadLevels(currentBrandId, currentGama);
      const pvp = levels.find(l => l.id === 'pvp');
      has1x2 = !!(pvp && pvp.formatModes && Object.values(pvp.formatModes).includes('1x2'));
    }
    // El nivel "pvp" se ofrece en 3 variantes con distinta salida (ver ADR 0031): la
    // vista rica de siempre para revisar/ajustar ("Venta"), un Excel mínimo listo para
    // Skrit sin columnas de auditoría ("Skrit"), y un PDF sin coste para entregar a
    // cliente/comercial ("Imprimir"). Cualquier otro nivel (Netos Bonus, Netos
    // Gasolineras, una futura copia del mismo patrón) ofrece una única opción: un PDF
    // sin coste con columnas Marca/Referencia/Producto/Litros/"PVP {sufijo}", solo con
    // los formatos marcados "Salida impresa" — antes Netos Bonus tenía además una vista
    // Excel "rica" aparte, consolidada aquí en una sola (ver ADR 0072/0073).
    const entries = [];
    for (const l of levels) {
      if (l.id === 'pvp') {
        entries.push({ value: 'skrit:pvp', label: 'PVP (Skrit)' });
        entries.push({ value: 'level:pvp', label: 'PVP (Datos)' });
        entries.push({ value: 'print:pvp', label: 'PVP (Imprimir)' });
      } else {
        entries.push({ value: `print:${l.id}`, label: `${l.label} (uso interno)` });
      }
    }
    for (const [key, spec] of Object.entries(PRICE_LIST_TYPES)) {
      entries.push({ value: `list:${key}`, label: `${spec.label} (Compra)` });
    }
    // "Valor Regalo 1+1" solo se ofrece si algún formato de PVP tiene el modo "1+2"
    // activado en al menos una gama de esta marca (en "Todas") o en la gama elegida.
    if (has1x2) {
      entries.push({ value: 'list:regalo_1x1', label: 'Valor Regalo 1+1 (Venta)' });
    }
    // "Valor Reserva Bidones y Cubas": siempre disponible (no depende del modo 1+2).
    entries.push({ value: 'list:reserva_bidones', label: 'Valor Reserva Bidones y Cubas (Venta)' });
    // Orden alfabético por etiqueta (pedido por Yako) — así el desplegable se reordena
    // solo si en el futuro se añade/renombra algún tipo de exportación, sin tocar aquí.
    entries.sort((a, b) => a.label.localeCompare(b.label, 'es'));
    sel.innerHTML = entries.map(e => `<option value="${e.value}">${escapeHtml(e.label)}</option>`).join('');
    // Reconstruir el <select> pierde la selección si no se restaura a mano — el
    // navegador cae por defecto en la primera opción de la lista (con el orden
    // alfabético, casi siempre "Neto Factura"). Esto se llama en cada `rules:changed`
    // (ver setupListeners), incluida una edición de PVP manual — sin esto, guardar un
    // PVP manual saltaba de vuelta a "Neto Factura" y con él a la vista de arriba,
    // bug real reportado por Yako.
    if (currentOption && entries.some(e => e.value === currentOption)) {
      sel.value = currentOption;
    } else {
      currentOption = sel.value || '';
    }
    renderPreview();
  }

  /** Filas del maestro con `_status`/`_rebrandedFrom` ya anotados por History.diff — para
   *  "Todas" se concatena el diff de cada gama real (cada gama compara contra su propia
   *  tarifa vigente anterior, no existe una única "anterior" combinada). */
  async function loadRowsWithStatus(brand, gama) {
    if (gama === '__all__') {
      const chunks = await Promise.all(brand.gamas.map(g => loadRowsWithStatus(brand, g)));
      return chunks.flat();
    }
    const raw = await MasterDB.getByBrand(brand.id, gama);
    const withAlias = raw.map(r => Object.assign({}, r, { costPerPack: r.costFactura }));
    const previous = History.load(historyIdentifierFor(brand, gama));
    History.diff(withAlias, previous, RebrandMap.load(brand.id)); // anota _status in situ
    return withAlias;
  }

  function visibleRows() {
    const txt = filter.text.toLowerCase().trim();
    return rows.filter(r => {
      if (txt) {
        const hay = (r.ref + ' ' + r.description).toLowerCase();
        if (!hay.includes(txt)) return false;
      }
      if (filter.format && r.formatKey !== filter.format) return false;
      if (filter.status === 'new'    && r._status !== 'new')    return false;
      if (filter.status === 'stable' && r._status !== 'stable') return false;
      if (checklistFormats && !checklistFormats.has(r.formatKey)) return false;
      return true;
    });
  }

  function renderFormatFilter() {
    const sel = $('exportFormatFilter');
    const keys = [...new Set(rows.map(r => r.formatKey))].sort((a, b) => {
      if (a === '?') return 1; if (b === '?') return -1;
      return parseFloat(a) - parseFloat(b);
    });
    sel.innerHTML = '<option value="">Todos los formatos</option>'
      + keys.map(k => {
          const l = k === '?' ? null : parseFloat(k);
          return `<option value="${escapeHtml(k)}">${Parser.formatLabel(l)}</option>`;
        }).join('');
    // Reconstruir el <select> lo deja sin selección visual aunque `filter.format` siga
    // activo — mismo bug que ADR 0073 (Tipo de exportación), aquí sin arreglar hasta
    // ahora: se llama desde `renderPreview()` en cada `rules:changed` (ej. cambiar un
    // margen en Reglas), y sin restaurar el valor, el desplegable mostraba "Todos los
    // formatos" mientras la tabla seguía filtrada — y no había forma de quitar el
    // filtro, porque volver a elegir "Todos los formatos" no cambia nada si el <select>
    // ya lo tiene seleccionado (no dispara "change"). Si el formato ya no existe entre
    // las filas actuales, se limpia también `filter.format` para que ambos coincidan.
    if (filter.format && !keys.includes(filter.format)) filter.format = '';
    sel.value = filter.format || '';
    sel.classList.toggle('filter-active', !!sel.value);
  }

  /** Checklist de "Formatos a exportar" (ver ADR 0082) — decide qué entra en el fichero
   *  Y en la vista previa (`checklistFormats`, usado en `visibleRows()`). Solo se
   *  reinicia a "todo marcado" cuando el conjunto de formatos disponibles cambia de
   *  verdad (cambio de marca/gama/tipo) — no en cada `renderPreview()` (ej. un
   *  `rules:changed` al tocar un margen no debería tirar la selección que ya tenías). */
  function renderFormatChecklist() {
    const counts = {};
    for (const r of rows) counts[r.formatKey] = (counts[r.formatKey] || 0) + 1;
    const keys = Object.keys(counts).sort((a, b) => {
      if (a === '?') return 1; if (b === '?') return -1;
      return parseFloat(a) - parseFloat(b);
    });
    const signature = keys.join(',');
    // Además de la firma de formatos, el contexto marca/gama: dos marcas o gamas distintas
    // pueden tener EXACTAMENTE el mismo conjunto de formatos, y entonces los formatos
    // desmarcados en la anterior se heredaban en silencio y salían fuera del fichero (ADR 0091).
    const context = `${currentBrandId}|${currentGama}`;
    if (context !== checklistContext || signature !== checklistKeysSignature) {
      checklistContext = context;
      checklistKeysSignature = signature;
      checklistFormats = new Set(keys);
    } else if (!checklistFormats) {
      checklistFormats = new Set(keys);
    }
    const list = $('exportFormatChecklistList');
    list.innerHTML = keys.map(k => {
      const l = k === '?' ? null : parseFloat(k);
      const checked = checklistFormats.has(k);
      return `<label><input type="checkbox" value="${escapeHtml(k)}" ${checked ? 'checked' : ''}>${Parser.formatLabel(l)} <span class="muted">(${counts[k]})</span></label>`;
    }).join('');
    updateFormatChecklistButton(keys.length);
  }

  function updateFormatChecklistButton(totalFormats) {
    const btn = $('exportFormatChecklistBtn');
    if (!btn) return;
    const n = checklistFormats ? checklistFormats.size : totalFormats;
    if (n === totalFormats) btn.textContent = 'Todos los formatos';
    else if (n === 0) btn.textContent = 'Ningún formato';
    else btn.textContent = `${n} de ${totalFormats} formatos`;
  }

  /** Carga las filas de la marca/gama/tipo elegidos y las deja listas en `rows` para
   *  pintar la tabla Y para exportar (WYSIWYG: se exporta exactamente lo que se ve aquí). */
  let previewSeq = 0;

  /** Resumen de cada tipo de exportación para la tarjeta bajo los filtros (qué ofrece y cómo
   *  se calcula). Clave = valor de `currentOption` ("kind:key"). Texto corto a propósito. */
  const EXPORT_TYPE_INFO = {
    'skrit:pvp': ['PVP (Skrit)', 'Excel mínimo para subir a Skrit: Marca, Referencia, Descripción, Litros, Coste factura, PVP y PVP manual. El coste que lleva es <b>siempre el de factura</b>, aunque el PVP se haya calculado sobre neto-neto o triple-neto (Skrit calcula sus márgenes con la factura). <b>PVP</b> = coste (la base elegida en Reglas) + el margen del formato; "1+2" y "PVP Neto" sustituyen ese margen por su fórmula fija. Si pones un PVP manual, manda sobre el calculado.'],
    'level:pvp': ['PVP (Datos)', 'Tabla completa de solo lectura para revisar antes de exportar. <b>Coste/envase</b> es el coste real del que sale el PVP (factura, neto-neto o triple-neto, con una etiqueta y aviso al pasar el ratón); ganancia y <b>margen real</b> se calculan con él. <b>Margen Skrit</b> es el mismo PVP sobre el coste de factura, que es lo que recibe Skrit. Mismo PVP que PVP (Skrit).'],
    'print:pvp': ['PVP (Imprimir)', 'PDF sin ningún coste (Referencia, Producto, Litros y PVP) para entregar a un cliente o comercial. Mismo PVP que en Skrit.'],
    'print:netos_bonus': ['Netos Bonus (uso interno)', 'Hoja interna, nunca va a Skrit. <b>Precio</b> = coste más bajo disponible (triple-neto, si no neto-neto, si no factura) + el margen propio de Netos Bonus por formato. Solo los formatos elegidos en «Formatos a exportar».'],
    'print:netos_gasolineras': ['Netos Gasolineras (uso interno)', 'Hoja interna de precio neto de venta para gasolineras (no admite descuentos). Se calcula como Netos Bonus: coste más bajo disponible + su margen por formato. Añade la columna «% Dto. s/ PVP»: el descuento equivalente frente al PVP de Skrit.'],
    'list:neto_factura': ['Neto Factura (Compra)', 'Listado del coste de factura tal cual viene de la tarifa, sin ningún margen. Para consulta o auditoría.'],
    'list:neto_neto': ['Neto Neto (Compra)', 'Listado del coste neto-neto tal cual, sin margen. Para consulta o auditoría.'],
    'list:triple_neto': ['Neto Triple (Compra)', 'Listado del coste triple-neto tal cual, sin margen. Para consulta o auditoría.'],
    'list:regalo_1x1': ['Valor Regalo 1+1 (Venta)', 'Lo que cuesta la caja que se regala en la promoción 1+1. <b>Valor</b> = coste por unidad (la base de coste del PVP de esa gama: factura, neto-neto o triple-neto) × unidades por caja. Solo salen las referencias de los formatos con «1+2» activado en Reglas (el resto ni se muestra ni se exporta); si falta el dato de unidades por caja, no se inventa un valor.'],
    'list:reserva_bidones': ['Valor Reserva Bidones y Cubas (Venta)', 'Solo bidones y cubas (desde 180 L o kg). <b>Valor</b> = precio de tarifa (factura) − coste neto (triple-neto si existe, si no neto-neto). Es el margen de compra que se puede usar para vender más barato u obsequiar. Sin valor si falta la tarifa o el neto.']
  };

  function renderTypeInfo() {
    const box = $('exportTypeInfo');
    if (!box) return;
    const info = currentBrandId && EXPORT_TYPE_INFO[currentOption];
    if (!info) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    box.innerHTML = `<strong>${info[0]}</strong><span>${info[1]}</span>`;
    box.classList.remove('hidden');
  }

  async function renderPreview() {
    renderTypeInfo();
    // Cada llamada se numera y, al volver de la carga asíncrona, solo la ÚLTIMA aplica su
    // resultado: si se cambia de marca/gama mientras una carga está en curso ("Todas" lanza
    // hasta 23 a la vez), la vieja podía terminar la última y dejar en `rows` filas de la
    // marca A con `currentBrandId` = B — y `doExport` las exportaba con los márgenes y la
    // abreviatura de B (ADR 0091).
    const seq = ++previewSeq;
    const brand = findBrand(currentBrandId);
    const wrap = $('exportPreviewWrap');
    if (!brand || !currentOption) {
      rows = [];
      checklistFormats = null;
      checklistKeysSignature = null;
      wrap.classList.add('hidden');
      $('exportPreviewEmpty').classList.remove('hidden');
      $('exportPreviewEmpty').textContent = !brand ? 'Elige una marca para ver el listado.' : 'Elige un tipo de exportación.';
      return;
    }
    const loaded = await loadRowsWithStatus(brand, currentGama);
    if (seq !== previewSeq) return; // llegó tarde: ya se pidió otra marca/gama/tipo
    rows = loaded;
    if (!rows.length) {
      checklistFormats = null;
      checklistKeysSignature = null;
      wrap.classList.add('hidden');
      $('exportPreviewEmpty').classList.remove('hidden');
      $('exportPreviewEmpty').textContent = 'No hay tarifa importada para esta marca/gama en el maestro.';
      return;
    }
    $('exportPreviewEmpty').classList.add('hidden');
    wrap.classList.remove('hidden');
    renderFormatFilter();
    renderFormatChecklist();
    renderPreviewTable();
  }

  function renderPreviewTable() {
    const [kind, key] = currentOption.split(':');
    const brand = findBrand(currentBrandId);
    const thead = $('exportPreviewTable').querySelector('thead');
    const tbody = $('exportPreviewBody');
    let visible = visibleRows();
    $('exportTotalCount').textContent = rows.length;

    if (kind === 'list' && key === 'regalo_1x1') {
      // Sin columna Estado: el Excel exportado tampoco la tiene (ver ADR 0034, WYSIWYG).
      thead.innerHTML = `<tr><th>Marca</th><th>Referencia</th><th class="prod">Producto</th><th class="num liters">Litros</th><th class="num">Valor Regalo 1+1</th></tr>`;
      const levelCache = {};
      const levelFor = (gama) => (gama in levelCache) ? levelCache[gama] : (levelCache[gama] = pvpLevelFor(currentBrandId, gama));
      const tally = newErrorTally();
      const frag = document.createDocumentFragment();
      // El valor se calcula para TODAS las filas visibles, no solo para las 500 que se pintan:
      // `doExport` descarta las filas sin `_regaloValue`, así que antes el Excel salía
      // truncado a 500 filas en silencio con marcas de más de 500 refs visibles (ADR 0091).
      for (const r of visible) {
        const level = levelFor(currentGama === '__all__' ? r.gama : currentGama);
        r._regaloValue = regaloValueFor(r, level, currentBrandId); // se reutiliza tal cual al exportar (WYSIWYG)
      }
      // Solo las filas con valor: el Excel/PDF tampoco lleva las demás (formatos sin «1+2» en Reglas
      // o sin unidades por caja) — ni son un error de la tarifa, así que no se cuentan como «sin precio».
      visible = visible.filter(r => r._regaloValue != null);
      updateCountBox(visible.length, rows.length);
      for (const r of visible.slice(0, 500)) {
        const value = r._regaloValue;
        trackRowErrors(tally, r, value == null);
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td>${escapeHtml(brand.abbr)}</td>
          <td>${escapeHtml(exportRef(r, brand.abbr))}</td>
          <td class="prod" title="${escapeHtml(r.description)}">${escapeHtml(truncate(exportDescription(r), 60))}</td>
          <td class="num liters">${r.liters ?? '—'}</td>
          <td class="num">${formatEur(value)}</td>
        `;
        frag.appendChild(tr);
      }
      tbody.innerHTML = '';
      tbody.appendChild(frag);
      if (!visible.length) tbody.innerHTML = '<tr><td colspan="5" class="muted" style="font-style:italic;">Ninguna referencia visible tiene valor de regalo (formatos con «1+2» activado en Reglas y unidades por caja).</td></tr>';
      renderErrorsBox(tally);
      return;
    }

    if (kind === 'list' && key === 'reserva_bidones') {
      // Solo bidones y cubas (≥ 200 L / 180 kg) — el resto de formatos no tiene este concepto.
      visible = visible.filter(isBigContainerRow);
      thead.innerHTML = `<tr><th>Marca</th><th>Referencia</th><th class="prod">Producto</th><th class="num liters">Litros</th><th class="num">Valor Reserva</th></tr>`;
      updateCountBox(visible.length, rows.length);
      const tally = newErrorTally();
      const frag = document.createDocumentFragment();
      for (const r of visible) r._reservaValue = reservaValueFor(r);   // todas, no solo las 500 pintadas (ADR 0091)
      for (const r of visible.slice(0, 500)) {
        const value = r._reservaValue;
        trackRowErrors(tally, r, value == null);
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td>${escapeHtml(brand.abbr)}</td>
          <td>${escapeHtml(exportRef(r, brand.abbr))}</td>
          <td class="prod" title="${escapeHtml(r.description)}">${escapeHtml(truncate(exportDescription(r), 60))}</td>
          <td class="num liters">${r.liters ?? '—'}</td>
          <td class="num">${formatEur(value)}</td>
        `;
        if (value == null) tr.className = 'warn';
        frag.appendChild(tr);
      }
      tbody.innerHTML = '';
      tbody.appendChild(frag);
      renderErrorsBox(tally);
      return;
    }

    if (kind === 'list') {
      const spec = PRICE_LIST_TYPES[key];
      // Sin columna Estado: el Excel exportado tampoco la tiene (ver ADR 0034, WYSIWYG).
      thead.innerHTML = `<tr><th>Marca</th><th>Referencia</th><th class="prod">Producto</th><th class="num liters">Litros</th><th class="num">${escapeHtml(spec.columnHeader || spec.label)}</th></tr>`;
      updateCountBox(visible.length, rows.length);
      const tally = newErrorTally();
      const frag = document.createDocumentFragment();
      for (const r of visible.slice(0, 500)) {
        const cost = r[spec.costField];
        trackRowErrors(tally, r, cost == null);
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td>${escapeHtml(brand.abbr)}</td>
          <td>${escapeHtml(exportRef(r, brand.abbr))}</td>
          <td class="prod" title="${escapeHtml(r.description)}">${escapeHtml(truncate(exportDescription(r), 60))}</td>
          <td class="num liters">${r.liters ?? '—'}</td>
          <td class="num">${formatEur(cost)}</td>
        `;
        if (cost == null) tr.className = 'warn';
        frag.appendChild(tr);
      }
      tbody.innerHTML = '';
      tbody.appendChild(frag);
      renderErrorsBox(tally);
      return;
    }

    if (kind === 'skrit') {
      thead.innerHTML = `<tr><th>Marca</th><th>Referencia</th><th class="prod">Producto</th><th class="num liters">Litros</th><th>${escapeHtml(ExcelWriter.familiaProveedorLabel(brand.abbr))}</th><th>Familia Skrit</th><th>Bidones y Cubas</th><th class="num">Coste factura</th><th class="num">PVP</th><th class="num">PVP manual</th></tr>`;
      const byGama = currentGama === '__all__' ? loadLevelsByGama(currentBrandId, brand.gamas) : null;
      const levelCache = {};
      const levelFor = (gama) => {
        if (levelCache[gama]) return levelCache[gama];
        const lvl = byGama ? (byGama[gama] || []).find(l => l.id === 'pvp') : loadLevels(currentBrandId, currentGama).find(l => l.id === 'pvp');
        levelCache[gama] = lvl || null;
        return levelCache[gama];
      };
      const bigContainerCache = {};
      const bigContainerFor = (gama) => {
        if (bigContainerCache[gama]) return bigContainerCache[gama];
        return (bigContainerCache[gama] = bigContainerFormatsFor(currentBrandId, currentGama === '__all__' ? gama : currentGama));
      };
      updateCountBox(visible.length, rows.length);
      const tally = newErrorTally();
      const frag = document.createDocumentFragment();
      for (const r of visible.slice(0, 500)) {
        const level = levelFor(r.gama);
        const c = level ? Pricing.compute(r, level) : { pvp: null };
        const cost = r.costFactura != null ? r.costFactura : null;   // Skrit: siempre coste de factura
        const isBigContainer = !!bigContainerFor(r.gama)[r.formatKey];
        trackRowErrors(tally, r, c.pvp == null);
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td>${escapeHtml(brand.abbr)}</td>
          <td>${escapeHtml(exportRef(r, brand.abbr))}</td>
          <td class="prod" title="${escapeHtml(r.description)}">${escapeHtml(truncate(exportDescription(r), 60))}</td>
          <td class="num liters">${r.liters ?? '—'}</td>
          <td>${escapeHtml(Parser.upperOut(r.fam) || '—')}</td>
          <td>${escapeHtml(ExcelWriter.familiaSkritFor(brand.abbr, r.liters)) || '—'}</td>
          <td>${isBigContainer ? 'Sí' : '—'}</td>
          <td class="num">${formatEur(cost)}</td>
          <td class="num"><strong>${formatEur(c.pvp)}</strong></td>
          <td class="num">${manualPvpInputHtml(r.ref, r.gama, 'pvp', level && level.manualOverride ? level.manualOverride[r.ref] : null)}</td>
        `;
        if (c.pvp == null) tr.className = 'warn';
        frag.appendChild(tr);
      }
      tbody.innerHTML = '';
      tbody.appendChild(frag);
      renderErrorsBox(tally);
      bindManualPvpInputs(tbody);
      return;
    }

    if (kind === 'print') {
      // "PVP (Imprimir)" usa siempre el nivel "pvp"; Netos Bonus/Netos Gasolineras (ver
      // ADR 0039/0073) usan su propio nivel. Qué formatos entran lo decide solo el selector
      // "Formatos a exportar" de esta pantalla (ADR 0101). Ambas comparten exactamente el mismo formato de columnas (Marca, Referencia,
      // Producto, Litros, "PVP {sufijo}"), solo cambia el sufijo — a diferencia de PVP
      // (Imprimir), que no lleva Marca (siempre una sola marca en pantalla a la vez, no
      // hace falta repetirla).
      const isSecondary = key !== 'pvp';
      const valueHeader = isSecondary ? PRINT_VALUE_HEADER[key] : 'PVP';
      const withDiscount = DISCOUNT_VS_PVP_LEVELS.has(key);
      thead.innerHTML = isSecondary
        ? `<tr><th>Marca</th><th>Referencia</th><th class="prod">Producto</th><th class="num liters">Litros</th><th class="num">${escapeHtml(valueHeader)}</th>${withDiscount ? '<th class="num">% Dto. s/ PVP</th>' : ''}</tr>`
        : `<tr><th>Referencia</th><th class="prod">Producto</th><th class="num liters">Litros</th><th class="num">PVP</th></tr>`;
      const byGama = currentGama === '__all__' ? loadLevelsByGama(currentBrandId, brand.gamas) : null;
      const levelCache = {};
      const levelFor = (gama) => {
        if (levelCache[gama]) return levelCache[gama];
        const lvl = byGama ? (byGama[gama] || []).find(l => l.id === key) : loadLevels(currentBrandId, currentGama).find(l => l.id === key);
        levelCache[gama] = lvl || null;
        return levelCache[gama];
      };
      updateCountBox(visible.length, rows.length);
      const tally = newErrorTally();
      const frag = document.createDocumentFragment();
      const pvpResolver = withDiscount ? pvpResolverFor(brand) : null;
      for (const r of visible.slice(0, 500)) {
        const level = levelFor(r.gama);
        const c = level ? Pricing.compute(r, level) : { pvp: null };
        r._printPvp = c.pvp; // se reutiliza tal cual al exportar (WYSIWYG)
        const disc = withDiscount ? discountVsPvp(r, c.pvp, pvpResolver) : null;
        trackRowErrors(tally, r, c.pvp == null);
        const tr = document.createElement('tr');
        tr.innerHTML = `
          ${isSecondary ? `<td>${escapeHtml(brand.abbr)}</td>` : ''}
          <td>${escapeHtml(Parser.upperRef(r.ref))}</td>
          <td class="prod" title="${escapeHtml(r.description)}">${escapeHtml(truncate(exportDescription(r), 60))}</td>
          <td class="num liters">${r.liters ?? '—'}</td>
          <td class="num"><strong>${formatEur(c.pvp)}</strong></td>
          ${withDiscount ? `<td class="num">${disc == null ? '—' : disc.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' %'}</td>` : ''}
        `;
        if (c.pvp == null) tr.className = 'warn';
        frag.appendChild(tr);
      }
      tbody.innerHTML = '';
      tbody.appendChild(frag);
      renderErrorsBox(tally);
      return;
    }

    // kind === 'level' && key === 'pvp' — única llave que sigue llegando aquí (ver ADR
    // 0073: Netos Bonus/Netos Gasolineras ya no usan `kind: 'level'`) — vista rica para
    // revisar/ajustar antes de exportar (margen, ganancia y margen real no salen en el
    // Excel — única exención al WYSIWYG estricto, decisión explícita de Yako, ver ADR
    // 0034). Sin "PVP manual" (ver ADR 0073) — Yako lo edita desde PVP (Skrit).
    thead.innerHTML = `
      <tr>
        <th>Ref</th><th>Estado</th><th class="prod">Producto</th><th class="num liters">Litros</th>
        <th class="num">Coste/envase</th><th class="num">% Margen</th><th class="num">PVP envase</th>
        <th class="num">Ganancia €</th><th class="num">Margen real</th><th class="num" title="Margen que calcula Skrit: con el PVP y el coste de FACTURA, que es el que recibe">Margen Skrit</th>
      </tr>`;
    const byGama = currentGama === '__all__' ? loadLevelsByGama(currentBrandId, brand.gamas) : null;
    const levelCache = {};
    const levelFor = (gama) => {
      if (levelCache[gama]) return levelCache[gama];
      const lvl = currentGama === '__all__'
        ? (byGama[gama] || []).find(l => l.id === key)
        : loadLevels(currentBrandId, currentGama).find(l => l.id === key);
      levelCache[gama] = lvl || null;
      return levelCache[gama];
    };
    updateCountBox(visible.length, rows.length);

    const tally = newErrorTally();
    const frag = document.createDocumentFragment();
    for (const r of visible.slice(0, 500)) {
      const level = levelFor(r.gama);
      const tr = document.createElement('tr');
      if (!level) {
        trackRowErrors(tally, r, true);
        tr.innerHTML = `<td>${escapeHtml(Parser.upperRef(r.ref))}</td><td></td><td class="prod" title="${escapeHtml(r.description)}">${escapeHtml(truncate(exportDescription(r), 60))}</td><td class="num liters">${r.liters ?? '—'}</td><td class="num">${formatEur(r.costFactura)}</td><td colspan="5" class="muted" style="font-style:italic;">nivel no configurado en esta gama</td>`;
        frag.appendChild(tr);
        continue;
      }
      const c = Pricing.compute(r, level);
      // Coste/envase = el coste REAL del que sale el PVP (factura, neto-neto o triple-neto, según
      // la regla de la gama); ganancia y margen real ya se calculan con él. "Margen Skrit" es el
      // que verá Skrit: mismo PVP sobre el coste de FACTURA (es lo que recibe).
      const src = costSourceInfo(r, level);
      const skritMargin = (c.pvp != null && c.pvp > 0 && typeof r.costFactura === 'number' && r.costFactura > 0)
        ? Pricing.realMargin(r.costFactura, c.pvp) : null;
      trackRowErrors(tally, r, c.pvp == null);
      const classes = [];
      if (!r.litersDetected) classes.push('warn');
      if (!r.costFactura || r.costFactura <= 0) classes.push('err');
      let statusChip = '';
      if (r._status === 'new') { statusChip = '<span class="status-chip new">NUEVA</span>'; classes.push('status-new'); }
      else if (r._rebrandedFrom) statusChip = `<span class="status-chip stable" title="Antes: ${escapeHtml(r._rebrandedFrom)}">REBRAND</span>`;
      tr.className = classes.join(' ');
      const pvpTitle = c.isManual ? 'PVP fijado manualmente' : '';
      tr.innerHTML = `
        <td>${escapeHtml(Parser.upperRef(r.ref))}</td>
        <td>${statusChip}</td>
        <td class="prod" title="${escapeHtml(r.description)}">${escapeHtml(truncate(exportDescription(r), 60))}</td>
        <td class="num liters">${r.liters ?? '—'}</td>
        <td class="num" title="${escapeHtml(src.title)}">${formatEur(src.value != null ? src.value : r.costFactura)}${src.tag ? ` <span class="cost-src">${escapeHtml(src.tag)}</span>` : ''}</td>
        <td class="num">${c.marginPct != null ? c.marginPct.toFixed(1) + '%' : '—'}</td>
        <td class="num" title="${escapeHtml(pvpTitle)}"><strong${c.isManual ? ' style="color:#1a6bcf;"' : ''}>${formatEur(c.pvp)}</strong></td>
        <td class="num">${formatEur(c.gain)}</td>
        <td class="num">${c.realMarginPct != null ? c.realMarginPct.toFixed(1) + '%' : '—'}</td>
        <td class="num" title="PVP sobre el coste de factura (lo que ve Skrit)">${skritMargin != null ? skritMargin.toFixed(1) + '%' : '—'}</td>
      `;
      frag.appendChild(tr);
    }
    tbody.innerHTML = '';
    tbody.appendChild(frag);
    renderErrorsBox(tally);
  }

  /** Resolutor "gama → nivel PVP" para el % de descuento de Netos Gasolineras (ver ADR 0100):
   *  en "Todas" cada gama puede tener un PVP con márgenes distintos. */
  function pvpResolverFor(brand) {
    const byGama = currentGama === '__all__' ? loadLevelsByGama(currentBrandId, brand.gamas) : null;
    const single = byGama ? null : (loadLevels(currentBrandId, currentGama).find(l => l.id === 'pvp') || null);
    return (gama) => byGama ? ((byGama[gama] || []).find(l => l.id === 'pvp') || null) : single;
  }

  /** Descuento equivalente, en %, entre el PVP que ya está grabado en Skrit (nivel "pvp", con sus
   *  márgenes y PVP manuales) y el neto de venta de esta fila: 100 × (1 − neto / PVP). Se deja con
   *  2 decimales. null si no hay PVP o neto calculables. */
  function discountVsPvp(row, netoValue, pvpLevelResolver) {
    if (typeof netoValue !== 'number' || !isFinite(netoValue)) return null;
    const level = pvpLevelResolver(row.gama);
    if (!level) return null;
    const pvp = Pricing.compute(row, level).pvp;
    if (!(typeof pvp === 'number' && pvp > 0)) return null;
    return Math.round((1 - netoValue / pvp) * 10000) / 100;
  }

  /** Prepara lo que se va a exportar — la tabla neutra (ver ExcelWriter.table*) y los datos para
   *  el cuadro de diálogo —, o `null` si no hay nada que exportar (ya avisado con un alert). Se
   *  exporta lo mismo que se ve filtrado en pantalla (búsqueda/formato/estado/checklist de
   *  formatos, ver ADR 0082 y 0031), no el maestro completo. */
  async function prepareExport() {
    const brand = findBrand(currentBrandId);
    if (!brand) { alert('Elige una marca antes de exportar.'); return null; }
    if (!currentOption) { alert('Elige un tipo de exportación.'); return null; }
    if (!rows.length) { alert('No hay tarifa importada para esta marca/gama en el maestro.'); return null; }
    const tariffDate = $('exportTariffDate').value || todayLocalISO();
    const [kind, key] = currentOption.split(':');
    const filtered = visibleRows();
    if (!filtered.length) { alert('No hay filas visibles con los filtros actuales.'); return null; }
    const typeLabel = EXPORT_FILE_TYPE_LABELS[currentOption];
    const gamaLabel = currentGama === '__all__' ? '' : (GAMA_LABELS[currentGama] || currentGama);
    const prepared = { brand, tariffDate, typeLabel, gamaLabel, title: `Tarifa ${typeLabel}`, visibleCount: filtered.length, table: null };
    const empty = (msg) => { alert(msg); return null; };

    if (kind === 'list' && key === 'regalo_1x1') {
      prepared.table = ExcelWriter.tablePriceList(filtered, brand.abbr, '_regaloValue', 'Valor Regalo 1+1');
      return prepared.table.rows.length ? prepared : empty('Ninguna referencia visible tiene el modo "1+2" activado en PVP y con coste auditado.');
    }

    if (kind === 'list' && key === 'reserva_bidones') {
      const big = filtered.filter(isBigContainerRow);
      big.forEach(r => { r._reservaValue = reservaValueFor(r); });
      prepared.table = ExcelWriter.tablePriceList(big, brand.abbr, '_reservaValue', 'Valor Reserva Bidones y Cubas');
      return prepared.table.rows.length ? prepared : empty('Ninguna referencia visible de 200 L / 180 kg o más tiene a la vez tarifa y coste neto (triple-neto o neto-neto).');
    }

    if (kind === 'list') {
      const spec = PRICE_LIST_TYPES[key];
      prepared.table = ExcelWriter.tablePriceList(filtered, brand.abbr, spec.costField, spec.label, spec.columnHeader);
      return prepared.table.rows.length ? prepared : empty(`Ninguna referencia visible tiene "${spec.label}" auditado todavía.`);
    }

    // 'skrit' y 'print' usan el nivel de `key` ("pvp" para Skrit/Imprimir, "netos_bonus" /
    // "netos_gasolineras" para los niveles secundarios) — en "Todas" se resuelve fila a fila
    // según la gama real de cada fila, igual que 'level'.
    if (kind === 'skrit' || kind === 'print') {
      const byGama = currentGama === '__all__' ? loadLevelsByGama(currentBrandId, brand.gamas) : null;
      const levelForGama = (gama) => byGama ? (byGama[gama] || []).find(l => l.id === key) : loadLevels(currentBrandId, currentGama).find(l => l.id === key);
      const resolver = currentGama === '__all__' ? (row) => levelForGama(row.gama) : levelForGama(currentGama);
      if (kind === 'skrit') {
        const bigContainerByGama = currentGama === '__all__' ? bigContainerFormatsByGama(currentBrandId, brand.gamas) : null;
        const bigContainerResolver = currentGama === '__all__' ? (row) => bigContainerByGama[row.gama] : bigContainerFormatsFor(currentBrandId, currentGama);
        prepared.table = ExcelWriter.tableSkritLean(filtered, brand.abbr, resolver, bigContainerResolver);
        return prepared.table.rows.length ? prepared : empty('Ninguna referencia visible tiene PVP calculado.');
      }
      // 'print': solo las filas con precio calculado (mismo criterio que la previsualización).
      // Se recalcula `_printPvp` aquí en vez de fiarse del último render de la tabla, por si los
      // filtros cambiaron sin repintar. Netos Bonus/Netos Gasolineras comparten formato de columnas
      // (ADR 0073); los formatos los filtra solo el selector de esta pantalla (ADR 0101).
      const resolveLevel = typeof resolver === 'function' ? resolver : () => resolver;
      const isSecondary = key !== 'pvp';
      const secondaryLabel = key === 'netos_bonus' ? 'Netos Bonus' : 'Netos Gasolineras';
      let printable = filtered.filter(r => {
        const level = resolveLevel(r);
        const pvp = level ? Pricing.compute(r, level).pvp : null;
        r._printPvp = pvp;
        return pvp != null;
      });
      if (!printable.length) return empty(isSecondary ? `Ninguna referencia visible tiene precio calculado en ${secondaryLabel}.` : 'Ninguna referencia visible tiene PVP calculado.');
      const withDiscount = DISCOUNT_VS_PVP_LEVELS.has(key);
      if (withDiscount) {
        const pvpResolver = pvpResolverFor(brand);
        for (const r of printable) r._printDiscount = discountVsPvp(r, r._printPvp, pvpResolver);
      }
      prepared.table = ExcelWriter.tablePrint(printable, brand.abbr, {
        includeBrand: isSecondary, valueHeader: isSecondary ? PRINT_VALUE_HEADER[key] : 'PVP', discount: withDiscount
      });
      prepared.title = isSecondary ? `Tarifa ${secondaryLabel}` : 'Tarifa de venta';
      return prepared;
    }

    // kind === 'level' — solo llega aquí "pvp" (PVP Datos). En "Todas" cada gama puede tener ese
    // nivel con un margen distinto, así que se resuelve fila a fila según la gama real.
    const byGama = currentGama === '__all__' ? loadLevelsByGama(currentBrandId, brand.gamas) : null;
    const levelForGama = (gama) => byGama ? (byGama[gama] || []).find(l => l.id === key) : loadLevels(currentBrandId, currentGama).find(l => l.id === key);
    if (currentGama === '__all__') {
      const bigContainerByGama = bigContainerFormatsByGama(currentBrandId, brand.gamas);
      prepared.table = ExcelWriter.tableSkritV2(filtered, brand.abbr, (row) => levelForGama(row.gama), (row) => bigContainerByGama[row.gama]);
    } else {
      const level = levelForGama(currentGama);
      if (!level) return empty('Ese nivel ya no existe para esta marca/gama.');
      prepared.table = ExcelWriter.tableSkritV2(filtered, brand.abbr, level, bigContainerFormatsFor(currentBrandId, currentGama));
    }
    return prepared.table.rows.length ? prepared : empty('Ninguna referencia visible tiene PVP calculado.');
  }

  /* ----- cuadro de diálogo de exportación (ADR 0100) ----- */

  /** Formatos que se ofrecen por defecto según el tipo: las "de imprimir" nacieron en PDF, el
   *  resto en Excel; después se recuerda lo último que eligió cada persona para cada tipo. */
  function defaultFormatsFor(option) {
    const saved = Storage.get('export_formats', {})[option];
    // "% Dto. s/ PVP": en Excel sí por defecto (para dar de alta el descuento en Skrit), en el PDF
    // no (es el que se imprime y se lleva en la mano) — se puede cambiar y se recuerda.
    const disc = saved ? { discXlsx: saved.discXlsx !== false, discPdf: !!saved.discPdf } : { discXlsx: true, discPdf: false };
    if (saved && (saved.xlsx || saved.pdf)) return Object.assign({ xlsx: !!saved.xlsx, pdf: !!saved.pdf }, disc);
    return Object.assign(option.startsWith('print:') ? { xlsx: false, pdf: true } : { xlsx: true, pdf: false }, disc);
  }

  function rememberFormats(option, formats) {
    const all = Storage.get('export_formats', {});
    all[option] = { xlsx: !!formats.xlsx, pdf: !!formats.pdf, discXlsx: !!formats.discXlsx, discPdf: !!formats.discPdf };
    Storage.set('export_formats', all);
  }

  /** Copia de la tabla sin las columnas opcionales (`optional`) que no se quieren en ese formato. */
  function withoutOptional(table, keep) {
    const drop = table.columns.map(c => !!c.optional && !keep);
    if (!drop.some(Boolean)) return table;
    return {
      sheetName: table.sheetName,
      columns: table.columns.filter((c, i) => !drop[i]),
      rows: table.rows.map(row => row.filter((v, i) => !drop[i]))
    };
  }

  let pendingExport = null;

  function updateExportDialogState() {
    const xlsx = $('exportFmtXlsx').checked, pdf = $('exportFmtPdf').checked;
    $('btnExportConfirm').disabled = !xlsx && !pdf;
    // Las casillas del % de descuento solo valen si su formato está marcado.
    $('exportDiscXlsx').disabled = !xlsx;
    $('exportDiscPdf').disabled = !pdf;
    $('exportDialogHint').textContent = (xlsx && pdf)
      ? 'Se descargarán dos ficheros. Si el navegador pregunta, permite las descargas múltiples.'
      : (!xlsx && !pdf ? 'Marca al menos un formato.' : '');
  }

  function openExportDialog(p) {
    pendingExport = p;
    const n = p.table.rows.length;
    $('exportDialogSummary').innerHTML =
      `<strong>${escapeHtml(p.typeLabel)}</strong><br>`
      + `${escapeHtml(p.brand.label)} · ${escapeHtml(p.gamaLabel || 'Todas las gamas')} · vigente a ${escapeHtml(p.tariffDate)}<br>`
      + `<strong>${n}</strong> ${n === 1 ? 'fila' : 'filas'}`
      + (n < p.visibleCount ? ` <span class="muted">(de ${p.visibleCount} visibles; el resto no tiene precio para este tipo)</span>` : '');
    $('exportPdfNote').textContent = p.table.columns.length > 6 ? 'Hoja A4 apaisada (muchas columnas).' : 'Hoja A4 vertical.';
    const f = defaultFormatsFor(currentOption);
    $('exportFmtXlsx').checked = f.xlsx;
    $('exportFmtPdf').checked = f.pdf;
    const hasOptional = p.table.columns.some(c => c.optional === 'discount');
    $('exportDiscXlsxRow').classList.toggle('hidden', !hasOptional);
    $('exportDiscPdfRow').classList.toggle('hidden', !hasOptional);
    $('exportDiscXlsx').checked = f.discXlsx;
    $('exportDiscPdf').checked = f.discPdf;
    updateExportDialogState();
    $('modalExport').classList.remove('hidden');
    $('btnExportConfirm').focus();
  }

  function closeExportDialog() {
    $('modalExport').classList.add('hidden');
    pendingExport = null;
  }

  async function confirmExportDialog() {
    const p = pendingExport;
    if (!p || exporting) return;
    const formats = {
      xlsx: $('exportFmtXlsx').checked, pdf: $('exportFmtPdf').checked,
      discXlsx: $('exportDiscXlsx').checked, discPdf: $('exportDiscPdf').checked
    };
    if (!formats.xlsx && !formats.pdf) return;
    exporting = true;
    $('btnExportConfirm').disabled = true;
    try {
      rememberFormats(currentOption, formats);
      const names = [];
      if (formats.xlsx) names.push(await ExcelWriter.exportTableExcel(withoutOptional(p.table, formats.discXlsx), p.brand.abbr, p.typeLabel, p.tariffDate));
      if (formats.pdf) names.push(PdfWriter.exportTablePdf(withoutOptional(p.table, formats.discPdf), p.brand, p.gamaLabel, p.tariffDate, p.typeLabel, p.title));
      closeExportDialog();
      $('exportStatus').innerHTML = `<small style="color: var(--pico-ins-color);">✓ Exportado: ${names.map(n => `<strong>${escapeHtml(n)}</strong>`).join(' y ')} (${p.table.rows.length} filas).</small>`;
    } catch (err) {
      console.error('export error', err);
      closeExportDialog();
      $('exportStatus').innerHTML = `<small style="color: var(--pico-del-color);">❌ No se pudo exportar: ${escapeHtml((err && err.message) || String(err))}</small>`;
    } finally {
      exporting = false;
    }
  }

  /** Botón "Exportar": prepara los datos (avisa si no hay nada) y abre el diálogo de formato. */
  let exporting = false;
  async function doExport() {
    if (exporting) return;
    try {
      const prepared = await prepareExport();
      if (prepared) openExportDialog(prepared);
    } catch (err) {
      console.error('doExport error', err);
      $('exportStatus').innerHTML = `<small style="color: var(--pico-del-color);">❌ No se pudo exportar: ${escapeHtml((err && err.message) || String(err))}</small>`;
    }
  }

  function setupListeners() {
    $('exportBrandSelect').addEventListener('change', (e) => { currentBrandId = e.target.value; renderGamaSelect(); });
    $('exportGamaSelect').addEventListener('change', (e) => { currentGama = e.target.value; renderExportOptions(); });
    $('exportTypeSelect').addEventListener('change', (e) => { currentOption = e.target.value; renderPreview(); });
    $('exportSearchInput').addEventListener('input', (e) => { filter.text = e.target.value; renderPreviewTable(); });
    $('exportFormatFilter').addEventListener('change', (e) => {
      filter.format = e.target.value;
      e.target.classList.toggle('filter-active', !!e.target.value);
      renderPreviewTable();
    });
    $('exportStatusFilter').addEventListener('change', (e) => {
      filter.status = e.target.value;
      e.target.classList.toggle('filter-active', !!e.target.value);
      renderPreviewTable();
    });
    $('btnDoExport').addEventListener('click', doExport);
    $('btnExportConfirm').addEventListener('click', confirmExportDialog);
    $('btnExportCancel').addEventListener('click', closeExportDialog);
    $('exportFmtXlsx').addEventListener('change', updateExportDialogState);
    $('exportFmtPdf').addEventListener('change', updateExportDialogState);
    $('modalExport').addEventListener('click', (e) => { if (e.target === $('modalExport')) closeExportDialog(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !$('modalExport').classList.contains('hidden')) closeExportDialog();
    });
    Store.on('rules:changed', ({ brandId }) => { if (brandId === currentBrandId) renderExportOptions(); });
    Store.on('screen:changed', (screen) => { if (screen === 'export') renderBrandSelect(); });

    // Checklist de "Formatos a exportar" (ver ADR 0082) — botón que abre/cierra un panel
    // flotante; se cierra solo si se hace clic fuera de él (mismo patrón que cualquier
    // desplegable con panel propio, no hay uno igual todavía en esta app).
    const checklistBtn = $('exportFormatChecklistBtn');
    const checklistPanel = $('exportFormatChecklistPanel');
    checklistBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = checklistPanel.classList.contains('hidden');
      checklistPanel.classList.toggle('hidden');
      checklistBtn.setAttribute('aria-expanded', String(willOpen));
    });
    checklistPanel.addEventListener('click', (e) => {
      const actionBtn = e.target.closest('button[data-action]');
      if (!actionBtn) return;
      const keys = [...checklistPanel.querySelectorAll('input[type="checkbox"]')].map(i => i.value);
      checklistFormats = actionBtn.dataset.action === 'all' ? new Set(keys) : new Set();
      renderFormatChecklist();
      renderPreviewTable();
    });
    checklistPanel.addEventListener('change', (e) => {
      const cb = e.target.closest('input[type="checkbox"]');
      if (!cb) return;
      if (cb.checked) checklistFormats.add(cb.value); else checklistFormats.delete(cb.value);
      updateFormatChecklistButton(new Set(rows.map(r => r.formatKey)).size);
      renderPreviewTable();
    });
    document.addEventListener('click', (e) => {
      if (checklistPanel.classList.contains('hidden')) return;
      if (checklistPanel.contains(e.target) || e.target === checklistBtn) return;
      checklistPanel.classList.add('hidden');
      checklistBtn.setAttribute('aria-expanded', 'false');
    });
  }

  function init() {
    $('exportTariffDate').value = todayLocalISO();
    renderBrandSelect();
    setupListeners();
  }

  return { init };
})();
