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

  return { CLIENTS, defaults, loadTable, saveTable, sale, offer };
})();
