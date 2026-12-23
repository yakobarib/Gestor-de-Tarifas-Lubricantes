/* ============================================================================
   MÓDULO: PriceAdvisor  (acercador de precios entre marcas equivalentes)
   ============================================================================
   Cálculo puro, sin DOM: recibe las filas del ranking y propone PVP nuevos. No
   guarda nada (ver ADR 0106). Por orden:
   1. Una marca (no AD) más de un 10 % por debajo de la mediana de sus equivalentes
      sube hasta la mediana.
   2. AD Parts se coloca entre un 5 % y un 10 % por debajo de la más barata de las
      demás, sin bajar nunca de su margen mínimo.
   3. Si AD no puede bajar más, suben las otras.
   Las marcas distintas de AD solo suben. Nadie queda por debajo del margen mínimo.
*/
const PriceAdvisor = (() => {
  const AD = 'ad_parts_aceite';
  const RACING = 'racing_oil';          // va por debajo de AD: sin reglas de subida
  const { MIN_GAP, MAX_GAP } = PriceCheck;
  const CHEAP_GAP = 0.10;               // «muy barata»: este % bajo la mediana
  const MIN_CHANGE = 0.005;             // cambios menores del 0,5 % no se proponen
  const BIG_CHANGE = 0.20;

  /** Beneficio mínimo: 25 % hasta 50 L, 20 % bidones, 15 % cubas. Grasas, 20 %. */
  function minMargin(item) {
    if (item.category === 'grasas' || item.gama === 'grasas') return 20;
    return item.liters <= 50 ? 25 : item.liters <= 300 ? 20 : 15;
  }

  /** Multiplicador sobre el paso 1 del PVP (ver Pricing.compute). */
  const step2 = (mode) => mode === '1x2' ? 3 : mode === 'pvp_neto' ? 1 : 2;

  const ceil2 = (v) => Math.ceil(v * 100 - 1e-7) / 100;
  const floor2 = (v) => Math.floor(v * 100 + 1e-7) / 100;

  const floorPvp = (item) => ceil2(item.cost * step2(item.mode) / (1 - minMargin(item) / 100));
  const marginAt = (item, pvp) => (1 - item.cost * step2(item.mode) / pvp) * 100;

  const keyOf = (it) => `${it.brandId}|${it.gama}|${it.ref}`;

  function median(values) {
    const v = [...values].sort((a, b) => a - b);
    const m = Math.floor(v.length / 2);
    return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
  }

  /** Una vuelta de las reglas: Map clave → { item, description, target, reasons }. */
  function pass(rows, basis) {
    const factor = (it) => 1 / (it.liters / PriceCheck.price(it.brandId, { pvp: 1, mode: it.mode }, basis));
    const unit = (it, pvp) => pvp * factor(it);        // precio por litro/kilo
    const atUnit = (it, u) => u / factor(it);          // PVP que da ese precio por litro

    const entries = new Map();
    const data = rows.map(row => {
      const items = row.items
        .filter(i => i.pvp > 0 && i.cost > 0 && i.liters > 0)
        .map(i => Object.assign({ category: row.category }, i));
      for (const it of items) {
        if (!entries.has(keyOf(it))) entries.set(keyOf(it), { item: it, description: row.description, target: it.pvp, reasons: new Map() });
      }
      const ads = items.filter(i => i.brandId === AD);
      const ref = ads[0] || items[0];
      const others = items.filter(i => i.brandId !== AD && i.brandId !== RACING && PriceCheck.sameSize(i, ref));
      return { ads, others };
    });
    const entry = (it) => entries.get(keyOf(it));
    const raise = (it, pvp, why, text) => {
      const e = entry(it);
      if (pvp > e.target + 1e-9) { e.target = pvp; e.reasons.set(why, text); }
    };

    // 1. Muy baratas frente a sus equivalentes.
    for (const { others } of data) {
      if (others.length < 2) continue;
      const m = median(others.map(o => unit(o, o.pvp)));
      for (const o of others) {
        if (unit(o, o.pvp) < m * (1 - CHEAP_GAP) - 1e-9) {
          raise(o, ceil2(atUnit(o, m)), 'barata', 'Muy barata frente a sus equivalentes');
        }
      }
    }

    // 2. AD frente a la más barata de todas las filas en las que aparece.
    const cheapest = new Map();   // clave AD → { u, label }
    for (const { ads, others } of data) {
      for (const ad of ads) {
        for (const o of others.filter(o => PriceCheck.sameSize(o, ad))) {
          const u = unit(o, entry(o).target);
          const prev = cheapest.get(keyOf(ad));
          if (!prev || u < prev.u) cheapest.set(keyOf(ad), { u, label: o.label });
        }
      }
    }
    const adFloored = new Set();
    for (const [key, e] of entries) {
      const it = e.item;
      if (it.brandId !== AD) continue;
      const floor = floorPvp(it);
      const c = cheapest.get(key);
      if (c) {
        const u = unit(it, it.pvp);
        if (u > c.u * (1 - MIN_GAP) + 1e-9) {
          e.target = floor2(atUnit(it, c.u * (1 - MIN_GAP)));
          e.reasons.set('ad', `AD no queda bastante por debajo de ${c.label}`);
          if (e.target < floor) {
            adFloored.add(key);
            e.reasons.set('tope', 'Baja solo hasta el margen mínimo');
          }
        } else if (u < c.u * (1 - MAX_GAP) - 1e-9) {
          e.target = ceil2(atUnit(it, c.u * (1 - MAX_GAP)));
          e.reasons.set('ad', `AD demasiado barata frente a ${c.label}`);
        }
      }
      if (e.target < floor) {
        e.target = floor;
        if (it.pvp < floor - 1e-9) e.reasons.set('margen', `${it.isManual ? 'Precio manual' : 'Precio'} por debajo del margen mínimo`);
      }
    }

    // 3. Las demás, por encima de AD y de su propio margen mínimo.
    for (const { ads, others } of data) {
      for (const ad of ads) {
        const need = unit(ad, entry(ad).target) / (1 - MIN_GAP);
        for (const o of others.filter(o => PriceCheck.sameSize(o, ad))) {
          if (unit(o, o.pvp) < need - 1e-9) {
            raise(o, ceil2(atUnit(o, need)), 'sobre_ad',
              adFloored.has(keyOf(ad)) ? 'Sube para que AD quede por debajo (AD no puede bajar más)' : 'Sube para que AD quede por debajo');
          }
        }
      }
    }
    for (const e of entries.values()) {
      if (e.item.brandId === AD || e.item.brandId === RACING) continue;
      raise(e.item, floorPvp(e.item), 'margen', `${e.item.isManual ? 'Precio manual' : 'Precio'} por debajo del margen mínimo`);
    }

    return entries;
  }

  /** `rows`: [{ description, category, items:[{ brandId, label, ref, gama, liters, mode,
   *  pvp, cost, isManual }] }]. `basis`: 'pvp' | 'c2555'.
   *  Devuelve [{ key, item, description, current, proposed, floor, reasons, change, big }].
   *  Subir unas marcas mueve la mediana y la más barata: se repite la vuelta hasta que no
   *  cambia nada, y así no salen propuestas nuevas después de guardar. */
  function propose(rows, basis) {
    const entries = pass(rows, basis);
    for (let n = 0; n < 4; n++) {
      const next = pass(rows.map(row => Object.assign({}, row, {
        items: row.items.map(i => {
          const e = entries.get(keyOf(i));
          return e && e.target !== i.pvp ? Object.assign({}, i, { pvp: e.target }) : i;
        })
      })), basis);
      let moved = false;
      for (const [key, e] of next) {
        const acc = entries.get(key);
        if (Math.abs(e.target / acc.target - 1) < MIN_CHANGE) continue;
        moved = true;
        acc.target = e.target;
        for (const [why, text] of e.reasons) if (!acc.reasons.has(why)) acc.reasons.set(why, text);
      }
      if (!moved) break;
    }

    const out = [];
    for (const [key, e] of entries) {
      const current = e.item.pvp;
      const change = e.target / current - 1;
      if (Math.abs(change) < MIN_CHANGE || !e.reasons.size) continue;
      out.push({ key, item: e.item, description: e.description, current, proposed: e.target, floor: floorPvp(e.item),
        reasons: [...e.reasons.values()], change, big: Math.abs(change) > BIG_CHANGE });
    }
    return out;
  }

  return { propose, floorPvp, marginAt, minMargin };
})();
