/* ============================================================================
   MÓDULO: Router  (navegación hash entre las 4 pantallas — ver ADR 0008)
   ============================================================================
   Hash routing (no path routing): GitHub Pages es hosting estático y las
   rutas no-fichero devuelven 404 al refrescar, el hash no toca el servidor.
*/
const Router = (() => {
  const SCREENS = ['import', 'tarifas', 'rules', 'compare', 'export', 'profit', 'diagnostics'];
  const TITLES = { import: 'Importación', tarifas: 'Tarifas', rules: 'Reglas', compare: 'Comparación', export: 'Exportación', profit: 'Beneficio', diagnostics: 'Diagnóstico' };

  let shownScreen = null;

  function show(screen) {
    // Se anota ANTES de tocar el hash: asignar `location.hash` dispara `hashchange`, que
    // vuelve a llamar a `show()` — sin esta marca, cada navegación programática emitía
    // `screen:changed` dos veces y las pantallas se reiniciaban/recargaban por duplicado
    // (ADR 0091).
    shownScreen = screen;
    for (const s of SCREENS) {
      const el = document.getElementById('screen-' + s);
      if (el) el.classList.toggle('hidden', s !== screen);
    }
    document.querySelectorAll('#mainNav [data-screen]').forEach(a => {
      a.classList.toggle('active', a.dataset.screen === screen);
    });
    const titleEl = document.getElementById('screenTitle');
    if (titleEl) titleEl.textContent = TITLES[screen] || '';
    if (location.hash.slice(1) !== screen) location.hash = screen;
    Store.emit('screen:changed', screen);
  }

  function current() {
    const s = location.hash.slice(1);
    return SCREENS.includes(s) ? s : 'import';
  }

  function init() {
    window.addEventListener('hashchange', () => { if (current() !== shownScreen) show(current()); });
    // Siempre se arranca en Importación, aunque la URL traiga el hash de la última pantalla
    // (al recargar estando en Comparación, la app arrancaba en Importación mientras
    // esperaba a la red y luego saltaba sola a Comparación — ver ADR 0089). La navegación
    // dentro de la sesión (menú, atrás/adelante) sigue usando el hash con normalidad.
    show('import');
  }

  return { show, init, current, SCREENS };
})();
