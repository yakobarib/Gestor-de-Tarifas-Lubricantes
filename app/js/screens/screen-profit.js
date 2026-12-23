/* ============================================================================
   PANTALLA: BENEFICIO  (informe interno por cliente, ADR 0107)
   ============================================================================
   No toca las exportaciones ni ningún precio: parte del PVP y del coste que usa
   Reglas y enseña lo que se gana según el tipo de cliente.
*/
const ScreenProfit = (() => {
  const $ = (id) => document.getElementById(id);
  const GAMA_LABELS = { normal: 'Normal', standard: 'Standard', sportcar: 'Sport Car', quimico: 'Químicos', default: 'General' };
  const MAX_ON_SCREEN = 400;
  let lines = [];
  let view = 'client';   // 'client' (lista) | 'product' (todas las formas de vender uno)

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v) => v.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const eur = (v) => v == null ? '—' : `${num(v)} €`;
  const pct = (v) => v == null ? '—' : `${Math.round(v)} %`;
  /** Las grasas van en kilos reales (ADR 0104). */
  const formatText = (r) => !/^grasas?$/.test(r.gama) || !(r.liters > 0) ? Parser.formatLabel(r.liters)
    : r.liters < 1 ? `${Math.round(r.liters * 1000)} g` : `${String(r.liters).replace('.', ',')} kg`;
  const gamaLabel = (g) => GAMA_LABELS[g] || g.charAt(0).toUpperCase() + g.slice(1).replace(/-/g, ' ');
  const low = (line, p) => p != null && p < line.min - 0.05;
  const dtoFor = (line, client, table) => line.mode === 'pvp_neto' ? 0 : table[$('profitBrand').value][client];
  /** «Si hiciera un X %»: una simulación que no se guarda. */
  const extraDto = () => { const v = parseFloat($('profitExtra').value); return v >= 0 && v <= 100 ? v : null; };

  async function buildLines() {
    const brandId = $('profitBrand').value;
    const gama = $('profitGama').value;
    const rows = await MasterDB.getByBrandCurrentGamas(brandId);
    const levels = {};
    const levelFor = (g) => {
      if (!(g in levels)) {
        const cfg = RulesStore.load(brandId, g);
        const all = cfg && cfg.priceLevels && cfg.priceLevels.length ? cfg.priceLevels
          : [Migration.synthesizePvpLevel(cfg || { defaultMargin: 30, byFormat: {}, rounding: '2dec', marginMode: 'sale', manualPvp: {} })];
        const l = all.find(x => x.id === 'pvp');
        levels[g] = l && Object.assign({}, l, { baseCostField: l.baseCost === 'tripleNeto' ? 'costTripleNeto' : l.baseCost === 'netoNeto' ? 'costNetoNeto' : 'costFactura' });
      }
      return levels[g];
    };
    return rows.filter(r => !gama || r.gama === gama).map(r => {
      const level = levelFor(r.gama);
      if (!level) return null;
      const pvp = Pricing.compute(r, level).pvp;
      const cost = Pricing.resolveCost(r, level);
      if (!(pvp > 0 && cost > 0)) return null;
      const mode = (level.formatModes || {})[r.formatKey] || null;
      const units = r.unitsPerBox != null ? r.unitsPerBox : ExcelWriter.unitsPerBoxFallback(brandId, r.gama, r.liters);
      return { ref: r.ref, description: Parser.upperOut(r.descriptionExport || r.description || ''), format: formatText(r),
        liters: r.liters, cost, pvp, mode, units: units > 0 ? units : null,
        min: PriceAdvisor.minMargin({ gama: r.gama, liters: r.liters }) };
    }).filter(Boolean).sort((a, b) => a.description.localeCompare(b.description, 'es') || a.liters - b.liters);
  }

  /** Columnas y filas según el cliente elegido; sirve para la pantalla y para el Excel. */
  function table() {
    const client = $('profitClient').value;
    const dtos = Profit.loadTable();
    const cols = [
      { header: 'Ref', width: 16, get: l => l.ref },
      { header: 'Descripción', width: 48, get: l => l.description },
      { header: 'Formato', width: 10, get: l => l.format },
      { header: 'Coste', width: 11, fmt: 'eur', get: l => l.cost },
      { header: 'PVP', width: 11, fmt: 'eur', get: l => l.pvp }
    ];
    const sold = (id, l) => Profit.sale(l.cost, l.pvp, dtoFor(l, id, dtos));
    if (client) {
      cols.push(
        { header: `Cliente ${Profit.CLIENTS.find(c => c.id === client).label}`, width: 18, fmt: 'pct', get: l => dtoFor(l, client, dtos) },
        { header: 'Paga (envase)', width: 13, fmt: 'eur', get: l => sold(client, l).paga },
        { header: 'Ganas', width: 11, fmt: 'eur', get: l => sold(client, l).gana },
        { header: 'Ganas %', width: 10, fmt: 'pct', get: l => sold(client, l).pct, flag: true });
    } else {
      for (const c of Profit.CLIENTS) {
        const name = c.label;
        cols.push(
          { header: `${name}: ganas`, width: 14, fmt: 'eur', get: l => sold(c.id, l).gana },
          { header: `${name}: %`, width: 10, fmt: 'pct', get: l => sold(c.id, l).pct, flag: true });
      }
    }
    const extra = extraDto();
    if (extra != null) {
      const at = (l) => Profit.sale(l.cost, l.pvp, l.mode === 'pvp_neto' ? 0 : extra);
      cols.push(
        { header: `Con ${extra} %: paga`, width: 14, fmt: 'eur', get: l => at(l).paga },
        { header: `Con ${extra} %: ganas`, width: 14, fmt: 'eur', get: l => at(l).gana },
        { header: `Con ${extra} %: %`, width: 11, fmt: 'pct', get: l => at(l).pct, flag: true });
    }
    const offer = (l) => l.mode === '1x2' ? Profit.offer(l.cost, l.pvp, l.units) : null;
    cols.push(
      { header: 'Uds/caja', width: 9, right: true, get: l => l.mode === '1x2' ? l.units : null },
      { header: '1+2: paga', width: 17, fmt: 'eur', get: l => offer(l) && offer(l).paga },
      { header: '1+2: ganas', width: 12, fmt: 'eur', get: l => offer(l) && offer(l).gana },
      { header: '1+2: %', width: 9, fmt: 'pct', get: l => offer(l) && offer(l).pct, flag: true });
    return cols;
  }

  const selectedLine = () => lines.find(l => l.ref === $('profitProduct').value) || null;

  /** Vista por producto: una fila por forma de venta. */
  function productData() {
    const line = selectedLine();
    const client = $('profitClient').value;
    const kind = $('profitSaleKind').value;
    const rows = line ? Profit.productRows(line, Profit.loadTable()[$('profitBrand').value],
      client ? [client] : Profit.CLIENTS.map(c => c.id), kind, extraDto()) : [];
    const cols = [
      { header: 'Forma de venta', width: 36, get: r => r.label },
      { header: 'Dto', width: 8, fmt: 'pct', get: r => r.dto },
      { header: 'El cliente paga', width: 16, fmt: 'eur', get: r => r.paga },
      { header: 'Se lleva', width: 18, get: r => r.lleva }
    ];
    if (rows.some(r => r.regalo != null)) cols.push({ header: 'Valor regalo', width: 14, fmt: 'eur', get: r => r.regalo });
    cols.push(
      { header: 'Ganas', width: 12, fmt: 'eur', get: r => r.gana },
      { header: 'Ganas %', width: 10, fmt: 'pct', get: r => r.pct, flag: true });
    return { cols, list: rows };
  }

  function renderProductInfo() {
    const line = view === 'product' ? selectedLine() : null;
    $('profitProductInfo').classList.toggle('hidden', !line);
    if (!line) return;
    const note = line.mode !== '1x2' ? 'Sin oferta activada en Reglas: las cuentas son por 1 envase.'
      : !line.units ? 'Faltan las unidades por caja: no se puede calcular la oferta.' : `Cajas de ${line.units}: las cuentas son por 3 cajas.`;
    $('profitProductInfo').textContent = `${line.ref} · ${line.description} · Coste ${eur(line.cost)} · PVP ${eur(line.pvp)} · ${note}`;
  }

  function renderProducts() {
    const sel = $('profitProduct');
    const keep = sel.value;
    const list = visibleLines();
    sel.innerHTML = list.map(l => `<option value="${esc(l.ref)}">${esc(l.ref)} — ${esc(l.description)} (${esc(l.format)})</option>`).join('');
    const first = list.find(l => l.mode === '1x2' && l.units) || list[0];
    sel.value = list.some(l => l.ref === keep) ? keep : first ? first.ref : '';
  }

  const tableData = () => view === 'product' ? productData() : { cols: table(), list: visibleLines() };

  function cellHtml(col, l) {
    const v = col.get(l);
    const text = v == null ? '—' : col.fmt === 'eur' ? eur(v) : col.fmt === 'pct' ? pct(v) : v;
    return `<td class="${col.fmt || col.right ? 'num' : ''}${col.flag && low(l, v) ? ' below' : ''}">${esc(text)}</td>`;
  }

  function visibleLines() {
    const text = $('profitSearch').value.trim().toLowerCase();
    const format = $('profitFormat').value;
    return lines.filter(l => !format || l.format === format).filter(l => !text || l.description.toLowerCase().includes(text) || String(l.ref).toLowerCase().includes(text));
  }

  function render() {
    if (view === 'product') renderProducts();
    renderProductInfo();
    const { cols, list } = tableData();
    $('profitHead').innerHTML = `<tr>${cols.map(c => `<th class="${c.fmt || c.right ? 'num' : ''}">${esc(c.header)}</th>`).join('')}</tr>`;
    $('profitBody').innerHTML = list.slice(0, MAX_ON_SCREEN).map(l => `<tr>${cols.map(c => cellHtml(c, l)).join('')}</tr>`).join('')
      || `<tr><td colspan="${cols.length}" class="muted">No hay nada que mostrar con esta selección.</td></tr>`;
    $('profitCount').textContent = list.length > MAX_ON_SCREEN
      ? `Se ven ${MAX_ON_SCREEN} de ${list.length} referencias (el Excel las lleva todas).`
      : `${list.length} ${view === 'product' ? (list.length === 1 ? 'forma de venta' : 'formas de venta') : 'referencias'}`;
  }

  async function rebuild() {
    lines = await buildLines();
    renderFormats();
    render();
  }

  /** Solo los formatos que hay en la marca y gama elegidas; conserva el elegido si sigue. */
  function renderFormats() {
    const sel = $('profitFormat');
    const keep = sel.value;
    const formats = [...new Set([...lines].sort((a, b) => a.liters - b.liters).map(l => l.format))];
    sel.innerHTML = '<option value="">Todos</option>' + formats.map(f => `<option value="${esc(f)}">${esc(f)}</option>`).join('');
    sel.value = formats.includes(keep) ? keep : '';
  }

  function renderGamas() {
    const brand = findBrand($('profitBrand').value);
    $('profitGama').innerHTML = '<option value="">Todas</option>'
      + brand.gamas.map(g => `<option value="${g}">${esc(gamaLabel(g))}</option>`).join('');
  }

  function renderDiscountEditor() {
    const dtos = Profit.loadTable();
    $('profitDiscounts').innerHTML = `<table class="preview"><thead><tr><th>Marca</th>${Profit.CLIENTS.map(c => `<th>${esc(c.label)}</th>`).join('')}</tr></thead><tbody>${
      Object.keys(dtos).map(b => `<tr><th>${esc(findBrand(b).label)}</th>${Profit.CLIENTS.map(c =>
        `<td><input type="number" min="0" max="100" step="0.5" data-brand="${b}" data-client="${c.id}" value="${dtos[b][c.id]}" aria-label="${esc(findBrand(b).label)} ${esc(c.label)}"></td>`).join('')}</tr>`).join('')
    }</tbody></table><p class="muted">Descuento en %. Se guarda para todo el equipo al cambiar cada casilla.</p>`;
  }

  function setView(next) {
    view = next;
    document.querySelectorAll('[data-profit-view]').forEach(b => b.classList.toggle('active', b.dataset.profitView === view));
    document.querySelectorAll('.profit-product-only').forEach(el => el.classList.toggle('hidden', view !== 'product'));
    render();
  }

  async function download() {
    const { cols, list } = tableData();
    const client = Profit.CLIENTS.find(c => c.id === $('profitClient').value);
    const brand = findBrand($('profitBrand').value);
    await ExcelWriter.exportTableExcel({
      sheetName: 'Beneficio', columns: cols,
      rows: list.map(l => cols.map(c => {
        const v = c.get(l);
        return v == null ? null : c.fmt ? Math.round(v * 100) / 100 : v;
      }))
    }, brand.abbr, `Beneficio ${view === 'product' ? $('profitProduct').value : client ? client.label : 'todos'} INTERNO`, new Date().toISOString().slice(0, 10));
  }

  function init() {
    $('profitBrand').innerHTML = BRANDS.filter(b => !b.pending).map(b => `<option value="${b.id}">${esc(b.label)}</option>`).join('');
    $('profitClient').innerHTML = '<option value="">Todos</option>' + Profit.CLIENTS.map(c => `<option value="${c.id}">${esc(c.label)}</option>`).join('');
    renderGamas();
    $('profitBrand').addEventListener('change', () => { renderGamas(); rebuild(); });
    $('profitGama').addEventListener('change', rebuild);
    $('profitFormat').addEventListener('change', render);
    $('profitClient').addEventListener('change', render);
    $('profitSearch').addEventListener('input', render);
    $('profitExtra').addEventListener('input', render);
    $('btnProfitExcel').addEventListener('click', download);
    document.querySelectorAll('[data-profit-view]').forEach(b => b.addEventListener('click', () => setView(b.dataset.profitView)));
    $('profitProduct').addEventListener('change', render);
    $('profitSaleKind').addEventListener('change', render);
    $('btnProfitDiscounts').addEventListener('click', () => {
      $('profitDiscounts').classList.toggle('hidden');
      renderDiscountEditor();
    });
    $('profitDiscounts').addEventListener('change', (e) => {
      const { brand, client } = e.target.dataset;
      const v = parseFloat(e.target.value);
      const dtos = Profit.loadTable();
      const old = dtos[brand][client];
      const who = Profit.CLIENTS.find(c => c.id === client).label;
      if (!(v >= 0 && v <= 100) || v === old || !confirm(`Vas a cambiar el descuento de ${findBrand(brand).label} para el cliente ${who}: ${old} % → ${v} %.\n\nVale para todo el equipo. ¿Cambiarlo?`)) {
        e.target.value = old;
        return;
      }
      dtos[brand][client] = v;
      Profit.saveTable(dtos);
      render();
    });
    Store.on('screen:changed', (screen) => {
      if (screen !== 'profit') return;
      $('profitExtra').value = '';
      $('profitSaleKind').value = '';
      $('profitSearch').value = '';
      $('profitFormat').value = '';
      $('profitDiscounts').classList.add('hidden');
      rebuild();
    });
  }

  return { init };
})();
