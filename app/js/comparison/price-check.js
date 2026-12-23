/* ============================================================================
   MÓDULO: PriceCheck  (avisos de posición de precio entre marcas equivalentes)
   ============================================================================
   Cálculo puro, sin DOM: recibe los precios de una fila del ranking y devuelve
   los avisos. Solo mira, no cambia ningún precio (ver ADR 0105). Reglas:
   - Racing Oil por debajo de AD Parts, y las demás marcas por encima.
   - AD Parts entre un 5 % y un 10 % más barata que la más barata de las demás.
   Se compara el precio por litro/kilo: los envases no miden igual entre marcas
   (18/20, 200/205/208). Envases de tamaño muy distinto no se comparan.
*/
const PriceCheck = (() => {
  const AD = 'ad_parts_aceite';
  const RACING = 'racing_oil';
  const MIN_GAP = 0.05;   // AD al menos este % más barata
  const MAX_GAP = 0.10;   // y como mucho este
  const SIZE_MIN = 0.75, SIZE_MAX = 1.34;   // 4/5 L o 205/208 L sí; 1/5 L no
  // Descuento del cliente 2555 (cuadro de descuentos de Recambios Ibiza). El neto de
  // bidones y cubas no admite descuento.
  const DTO_2555 = { [AD]: 0.40 };
  const DTO_2555_OTHERS = 0.30;

  const TYPES = {
    ad_cara: 'AD más cara',
    ad_poco: 'AD menos de un 5 % más barata',
    ad_barata: 'AD más de un 10 % más barata',
    racing_cara: 'Racing Oil no es más barata que AD'
  };

  /** Precio que se compara: el PVP, o lo que paga un cliente 2555. */
  function price(brandId, cell, basis) {
    if (basis !== 'c2555' || cell.mode === 'pvp_neto') return cell.pvp;
    const dto = DTO_2555[brandId] != null ? DTO_2555[brandId] : DTO_2555_OTHERS;
    return cell.pvp * (1 - dto);
  }

  function perUnit(brandId, cell, basis) {
    const l = Number(cell.liters);
    return l > 0 ? price(brandId, cell, basis) / l : null;
  }

  function sameSize(a, b) {
    const x = Number(a.liters), y = Number(b.liters);
    if (!(x > 0 && y > 0)) return false;
    const k = x / y;
    return k >= SIZE_MIN && k <= SIZE_MAX;
  }

  /** `items`: [{ brandId, label, cell:{pvp, liters, mode} }] — solo marcas con precio.
   *  Devuelve { alerts: [{type, text}], diffs: {brandId: % frente a AD} }. */
  function analyze(items, basis) {
    const alerts = [], diffs = {};
    const ad = items.find(i => i.brandId === AD);
    if (!ad) return { alerts, diffs };
    const adUnit = perUnit(AD, ad.cell, basis);
    if (!(adUnit > 0)) return { alerts, diffs };

    let cheapest = null;
    for (const it of items) {
      if (it === ad || !sameSize(it.cell, ad.cell)) continue;
      const u = perUnit(it.brandId, it.cell, basis);
      if (!(u > 0)) continue;
      diffs[it.brandId] = u / adUnit - 1;
      if (it.brandId === RACING) {
        if (u <= adUnit + 1e-9) alerts.push({ type: 'racing_cara', text: `Racing Oil no baja de AD (${pct(u / adUnit - 1)})` });
      } else if (!cheapest || u < cheapest.u) cheapest = { u, label: it.label };
    }
    if (cheapest) {
      const d = adUnit / cheapest.u - 1;   // negativo = AD más barata
      let type = null;
      if (d > 1e-9) type = 'ad_cara';
      else if (d > -MIN_GAP + 1e-9) type = 'ad_poco';
      else if (d < -MAX_GAP - 1e-9) type = 'ad_barata';
      if (type) alerts.unshift({ type, text: `AD ${pct(d)} vs ${cheapest.label}` });
    }
    return { alerts, diffs };
  }

  function pct(x) {
    const n = Math.round(x * 100);
    return `${n > 0 ? '+' : ''}${n} %`;
  }

  return { analyze, price, perUnit, sameSize, pct, TYPES, MIN_GAP, MAX_GAP };
})();
