/* ============================================================================
   MÓDULO: Profit  (beneficio real según cliente y forma de venta, ADR 0107)
   ============================================================================
   Cálculo puro más el cuadro de descuentos, compartido por el equipo en
   `pricing_rules` bajo una marca reservada que ninguna otra pantalla recorre.
*/
const Profit = (() => {
  const KEY = '__descuentos__';
  const CLIENTS = [
    { id: '2000', label: '2000' }, { id: '2222', label: '2222' }, { id: '2555', label: '2555' },
    { id: 'mll', label: 'Millennium' }, { id: 'tien', label: 'Tiendas' }, { id: 'nau', label: 'Náuticas' }
  ];
  const row = (...v) => Object.fromEntries(CLIENTS.map((c, i) => [c.id, v[i]]));
  const AD = () => row(20, 30, 40, 50, 50, 50);
  const OTHER = () => row(10, 20, 30, 40, 40, 40);

  /** Cuadro de Recambios Ibiza; Racing Oil usa el que tenía Danker. */
  function defaults() {
    return { ad_parts_aceite: AD(), racing_oil: OTHER(), repsol: OTHER(), castrol: OTHER(), eni: OTHER(), shell: OTHER() };
  }

  function loadTable() {
    const saved = (RulesStore.load(KEY, 'default') || {}).table || {};
    const table = defaults();
    for (const brand of Object.keys(table)) Object.assign(table[brand], saved[brand]);
    return table;
  }

  function saveTable(table) {
    RulesStore.save(KEY, 'default', { table });
  }

  /** Venta de un envase con descuento (%). `pct` = beneficio sobre lo que paga. */
  function sale(cost, pvp, dto) {
    const paga = pvp * (1 - dto / 100);
    const gana = paga - cost;
    return { paga, gana, pct: paga > 0 ? gana / paga * 100 : null };
  }

  /** 1+2: paga una caja a PVP y se lleva tres. Sin unidades por caja solo hay porcentaje. */
  function offer(cost, pvp, units) {
    const pct = pvp > 0 ? (pvp / 3 - cost) / (pvp / 3) * 100 : null;
    if (!(units > 0)) return { paga: null, gana: null, pct };
    return { paga: pvp * units, gana: (pvp - 3 * cost) * units, pct };
  }

  /** Todas las formas de vender un producto, sobre la misma cantidad para poder compararlas:
   *  3 cajas si tiene la oferta (formato pequeño, activada en Reglas y con unidades por caja),
   *  1 envase si no. `dtos`: descuentos de la marca; `clients`: ids a mostrar. */
  function productRows(line, dtos, clients, kind, extra) {
    const hasOffer = line.mode === '1x2' && line.units > 0;
    const qty = hasOffer ? 3 * line.units : 1;
    const out = [];
    const normal = (label, dto) => {
      const d = line.mode === 'pvp_neto' ? 0 : dto;
      const s = sale(line.cost, line.pvp, d);
      out.push({ label, dto: d, paga: s.paga * qty, lleva: qty === 1 ? '1 ud' : `${qty} uds`, regalo: null, gana: s.gana * qty, pct: s.pct, min: line.min });
    };
    if (!kind || kind === 'normal') {
      for (const c of CLIENTS) if (clients.includes(c.id)) normal(`Normal · cliente ${c.label}`, dtos[c.id]);
      if (extra != null) normal(`Normal · si hiciera un ${extra} %`, extra);
    }
    if (hasOffer) {
      const o = offer(line.cost, line.pvp, line.units);
      const base = { dto: null, paga: o.paga, gana: o.gana, pct: o.pct, min: line.min };
      if (!kind || kind === '1x2') out.push(Object.assign({ label: 'Oferta 1+2 (todos)', lleva: `${qty} uds`, regalo: null }, base));
      // El regalo vale lo que nos cuesta una caja: por eso se gana lo mismo que con el 1+2.
      if (!kind || kind === 'regalo') out.push(Object.assign({ label: 'Oferta 1+1+regalo (todos)', lleva: `${2 * line.units} uds + regalo`, regalo: line.cost * line.units }, base));
    }
    return out;
  }

  return { CLIENTS, defaults, loadTable, saveTable, sale, offer, productRows };
})();
