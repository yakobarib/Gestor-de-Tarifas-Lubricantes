/* ============================================================================
   MÓDULO: Diagnostics  (revisión de datos, solo lectura — ADR 0108)
   ============================================================================
   Cálculo puro: recibe las filas ya preparadas y devuelve una lista por aviso.
*/
const Diagnostics = (() => {
  const SUSPICIOUS = 1.8;   // coste por litro/kilo: el caro cuesta al menos esto × el barato
  const PROMO_MAX_LITERS = 5;

  /** `items`: [{ brandId, gama, ref, description, liters, mode, cost, pvp, isManual, units }] */
  function priceChecks(items) {
    const out = { sin_precio: [], bajo_regla: [], bajo_manual: [], sin_caja: [] };
    for (const it of items) {
      if (!(it.cost > 0) || !(it.pvp > 0)) {
        out.sin_precio.push(Object.assign({ detail: !(it.cost > 0) ? 'Sin coste' : 'Sin PVP' }, it));
        continue;
      }
      if (it.liters > 0) {
        const floor = PriceAdvisor.floorPvp(it);
        if (it.pvp < floor - 0.011) {
          const real = Math.round(PriceAdvisor.marginAt(it, it.pvp));
          out[it.isManual ? 'bajo_manual' : 'bajo_regla'].push(Object.assign({
            detail: `Margen ${real} %, mínimo ${PriceAdvisor.minMargin(it)} % (PVP mínimo ${floor.toFixed(2).replace('.', ',')} €)` }, it));
        }
      }
      if (it.mode === '1x2' && it.liters <= PROMO_MAX_LITERS && !(it.units > 0)) {
        out.sin_caja.push(Object.assign({ detail: 'Con 1+2 y sin unidades por caja' }, it));
      }
    }
    return out;
  }

  /** `groups`: [{ description, members:[{ brandId, ref, row }] }] con `row` del maestro o null. */
  function equivalenceChecks(groups, isInvalid) {
    const suspicious = [], missing = [], seen = new Set();
    for (const g of groups) {
      const priced = g.members.filter(m => m.row && m.row.costFactura > 0 && m.row.liters > 0)
        .map(m => ({ m, u: m.row.costFactura / m.row.liters }));
      // Solo envases comparables: se toma como referencia el tamaño del primero.
      const same = priced.filter(x => PriceCheck.sameSize(x.m.row, priced[0].m.row));
      if (same.length > 1) {
        same.sort((a, b) => a.u - b.u);
        const lo = same[0], hi = same[same.length - 1];
        if (hi.u / lo.u >= SUSPICIOUS) {
          suspicious.push({ brandId: hi.m.brandId, ref: hi.m.ref, description: hi.m.row.description, liters: hi.m.row.liters,
            brands: same.map(x => x.m.brandId),
            detail: `Cuesta ${(hi.u / lo.u).toFixed(1).replace('.', ',')} veces más por litro que ${lo.m.brandId} ${lo.m.ref} (${lo.m.row.description || 'sin descripción'})` });
        }
      }
      for (const m of g.members) {
        const key = `${m.brandId}|${m.ref}`;
        if (m.row || seen.has(key)) continue;
        seen.add(key);
        missing.push({ brandId: m.brandId, ref: m.ref, description: m.description || g.description || '',
          detail: isInvalid(m.brandId, m.ref) ? 'Marcada como no válida' : 'Sin tarifa importada' });
      }
    }
    return { equiv_sospechosa: suspicious, sin_tarifa: missing };
  }

  return { priceChecks, equivalenceChecks, SUSPICIOUS };
})();
