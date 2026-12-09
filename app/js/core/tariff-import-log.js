/* ============================================================================
   MÓDULO: TariffImportLog  (histórico de importaciones — tabla `tariff_import_log`, ADR 0102)
   ============================================================================
   Una fila por importación con su resumen completo (ver ImportCheck.summarize*). Tabla solo
   de añadir (select + insert, sin update/delete) con RLS por lista blanca, igual que
   `pricing_rules_log`. Escribir NO bloquea la importación (ya se guardó en el maestro): si
   falla se avisa y el resumen se ve igualmente en el cuadro que sale al importar.
*/
const TariffImportLog = (() => {
  const TABLE = 'tariff_import_log';
  let cache = null;

  function neonReady() {
    if (window.__neonClient) return Promise.resolve(window.__neonClient);
    return new Promise((resolve) => {
      window.addEventListener('neon:ready', () => resolve(window.__neonClient), { once: true });
    });
  }

  /** Guarda el resumen de una importación. Devuelve la fila insertada (con `id`). */
  async function record(summary) {
    const client = await neonReady();
    const email = (typeof Auth !== 'undefined' && Auth.currentUserEmail()) || null;
    const payload = {
      brand_id: summary.brandId,
      kind: summary.kind || 'factura',
      tariff_date: summary.tariffDate || null,
      file_name: summary.fileName || null,
      profile_id: summary.profileId || null,
      rows_total: summary.kind === 'triple_neto' ? (summary.totals && summary.totals.updated) || 0 : (summary.totals && summary.totals.rows) || 0,
      imported_by_email: email,
      reconstructed: false,
      summary
    };
    const { data, error } = await client.from(TABLE).insert(payload).select('id, imported_at');
    if (error) throw new Error(error.message || 'No se pudo guardar el histórico de importaciones.');
    cache = null;
    return data && data[0] ? data[0] : null;
  }

  /** Todas las importaciones, la más reciente primero. Con `force` ignora la caché. */
  async function fetchAll(force) {
    if (cache && !force) return cache;
    const client = await neonReady();
    const rows = [];
    let offset = 0;
    const PAGE = 500;
    while (true) {
      const { data, error } = await client.from(TABLE).select('*')
        .order('tariff_date', { ascending: false }).order('imported_at', { ascending: false }).order('id', { ascending: false })
        .range(offset, offset + PAGE - 1);
      if (error) throw new Error(error.message || 'No se pudo leer el histórico de importaciones.');
      rows.push(...data);
      if (data.length < PAGE) break;
      offset += PAGE;
    }
    cache = rows;
    return rows;
  }

  return { record, fetchAll };
})();
