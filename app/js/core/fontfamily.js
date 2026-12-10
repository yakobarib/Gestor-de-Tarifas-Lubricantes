/* ============================================================================
   MÓDULO: FontFamily  (tipo de letra de toda la app, ajustable desde Ajustes)
   ============================================================================
   "Moderna" (Inter, por defecto) o "Clásica" (la tipografía de sistema de siempre).
   Mismo patrón que FontSize: `data-font` en <html> + localStorage. Moderna = ausencia
   de atributo o "moderna"; la hoja de estilos solo redefine la fuente cuando NO es
   "clasica" (ver styles.css). Mismo ajuste que Gestor de Rapels y Puntos.
*/
const FontFamily = (() => {
  const KEY = 'fontFamily'; // 'moderna' (por defecto) | 'clasica'

  function current() {
    return Storage.get(KEY, null) === 'clasica' ? 'clasica' : 'moderna';
  }

  function apply(family) {
    document.documentElement.setAttribute('data-font', family);
    document.querySelectorAll('#settingsFontFamily .mode-btn').forEach(btn => {
      const active = btn.dataset.family === family;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  function set(family) {
    const f = family === 'clasica' ? 'clasica' : 'moderna';
    if (f === 'moderna') Storage.delete(KEY);
    else Storage.set(KEY, f);
    apply(f);
  }

  function init() { apply(current()); }

  return { init, set, current };
})();
