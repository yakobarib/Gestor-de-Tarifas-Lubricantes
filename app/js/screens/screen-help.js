/* ============================================================================
   PANTALLA: AYUDA (modal, ver ADR 0031)
   ============================================================================
   Manual fijo, una pestaña por pantalla real de la app. Contenido en HTML
   dentro de este mismo fichero — no depende de datos, es texto estático que
   hay que mantener a mano si cambia el comportamiento de alguna pantalla.
   ============================================================================ */
const ScreenHelp = (() => {
  const $ = (id) => document.getElementById(id);

  const TABS = [
    {
      key: 'import', label: 'Importación', html: `
      <h4>Qué hace esta pantalla</h4>
      <p>Es la única que lee ficheros Excel y los guarda en el maestro (una base de datos
      compartida en la nube con el resto del equipo, con copia en este navegador). Cada marca tiene su propia tarjeta (con su logo) y una zona de
      arrastre — suelta ahí el Excel que envía ese proveedor, o pulsa para elegirlo. La
      app detecta sola de qué proveedor es el fichero; si no coincide con la tarjeta
      donde lo soltaste, avisa antes de continuar.</p>
      <h4>Qué pasa al importar</h4>
      <ul>
        <li>Las referencias se guardan fusionando por referencia: si ya existía, se
        actualiza su coste; si es nueva, se añade. Importar una tarifa nunca borra lo que
        ya había.</li>
        <li>Cada tarjeta muestra cuántas referencias tiene y la fecha de la última
        importación.</li>
        <li>La importación es <strong>en dos fases</strong>: al soltar el fichero se analiza
        sin guardar nada y sale "Revisar antes de importar", con un diagnóstico: si es un Excel
        válido (una foto o un PDF se rechazan), si se reconoce el formato, si está completo
        (referencias y precios completos, gamas conocidas, ninguna fila a medias) y si es
        nuevo o ya se importó (mismo contenido aunque cambie el nombre, o sin cambios respecto
        al maestro). Si algo no cuadra, <strong>no se puede importar</strong>; si no, pulsas
        "Importar" para guardarlo (o "Cancelar" y no pasa nada).</li>
        <li>Antes de confirmar y al terminar sale un <strong>resumen de la importación</strong>:
        referencias leídas, nuevas, estables y desaparecidas, cuántas suben y cuántas bajan
        de precio (con la variación media), a cuántas familias pertenecen, y avisos (por
        ejemplo, referencias sin descripción verificada). Desde ahí puedes pasar a Tarifas.</li>
        <li>El resumen se guarda en el histórico: en Tarifas, el botón "Histórico de
        importaciones" lista todas las tarifas importadas por marca y fecha.</li>
      </ul>
      <h4>Tarjetas especiales (debajo de las marcas)</h4>
      <p>Son cuatro tarjetas en una fila. Cada una trae un texto corto y un botón "Más info" que despliega los detalles.</p>
      <ul>
        <li><strong>Cruce de rebranding</strong> (Repsol): cuando un producto cambia de
        referencia por un cambio de imagen, este Excel dice "la ref antigua X ahora es la
        Y" — así el histórico de Tarifas no lo trata como un producto nuevo sin
        relación.</li>
        <li><strong>Equivalencias entre marcas</strong>: los Excel de
        "Equivalencias" (Vehículo Ligero, Pesado, Agrícola, Eléctrico, Transmisión
        Automática, Transmisión Manual y Ejes, Industria Hidráulicos y Grasas) que dicen qué
        producto de una marca es el mismo que en otra. Alimentan la pantalla Comparación —
        cárgalos aquí (se comparten con el equipo, no hace falta repetirlo cada sesión). Puedes
        soltar uno solo o varios a la vez.</li>
        <li><strong>Base de conocimiento</strong>: muestra cuántos grupos de equivalencias
        hay cargados y la fecha de la última actualización.</li>
        <li><strong>Vaciar equivalencias</strong>: borra todas las equivalencias cargadas
        para volver a empezar (después hay que volver a cargar los Excel).</li>
      </ul>
      <h4>Casos especiales por proveedor</h4>
      <ul>
        <li><strong>AD Parts</strong>: a veces llega, aparte de la tarifa normal, un
        fichero de "Triple-Neto" (con dos columnas de mes para comparar variación).
        Suéltalo en la misma tarjeta — se detecta solo, elige el mes más reciente de las
        dos columnas, y actualiza el coste triple-neto de las referencias que ya tengas
        importadas (no crea una tarifa nueva ni cambia la fecha de la tarjeta). También
        saca su resumen: referencias actualizadas, sin emparejar y variación media.</li>
        <li><strong>AD Parts · nombres de los aceites</strong>: la tarifa trae el nombre una
        sola vez por familia (por ejemplo el de 741xxx vale para todas las referencias 741005,
        741020…) y nunca los litros. La app reparte el nombre a toda la familia, saca los litros de
        la referencia y deja el nombre como «PRODUCTO 5L». Si la tarifa trae «AD» delante (unas
        veces sí y otras no) o los litros escritos de otra forma («5LT», «1000L.»), lo quita; en
        Sport Car garantiza «SPORT CAR» delante y en Standard «STANDARD». Las descripciones que ya
        están validadas en el maestro mandan sobre esto.</li>
        <li><strong>Castrol</strong>: vale tanto el fichero que manda AD Parts (columna MARCA) como
        el de Castrol, aunque se llame «TARIFA AD … CASTROL»: trae factura, neto-neto y
        triple-neto, y las grasas se calculan por kilo.</li>
        <li><strong>Grasas</strong>: el formato son los kilos reales del envase (18, 25, 180 o 185
        según el fabricante), no su equivalente en litros.</li>
        <li><strong>Repsol</strong>: la variante "con aportaciones" rellena a la vez
        factura, neto-neto y triple-neto en la misma importación.</li>
      </ul>
      <h4>Flujo recomendado</h4>
      <ol>
        <li>Cuando llegue una tarifa nueva de un proveedor, suéltala en su tarjeta.</li>
        <li>Si Repsol trae rebranding ese mes, carga también el Excel de cruce.</li>
        <li>La primera vez (o cuando actualices alguno) carga los Excel de equivalencias entre
        marcas.</li>
        <li>Repite por cada proveedor — no hace falta seguir ningún orden entre
        marcas.</li>
      </ol>
    ` },
    {
      key: 'tarifas', label: 'Tarifas', html: `
      <h4>Qué hace esta pantalla</h4>
      <p>Muestra la tarifa importada tal cual está en el maestro, sin ningún cálculo de
      margen — solo para revisar qué se ha importado. Elige marca y gama (o "Todas las
      gamas" para verlas todas juntas) arriba. La pantalla se organiza en dos tarjetas: la de
      selección de marca y la de la tabla.</p>
      <h4>Columnas</h4>
      <ul>
        <li><strong>Estado</strong>: NUEVA (no estaba en la importación anterior),
        REBRAND (viene de un cruce de rebranding) o sin marca (ya existía, sin cambios
        relevantes de referencia).</li>
        <li><strong>Referencia, Producto, Litros, Coste Envase</strong>: tal cual vienen
        del Excel importado.</li>
      </ul>
      <p>Aquí no se ve el PVP ni el margen — eso se configura en Reglas y se revisa en
      Exportación.</p>
      <h4>Histórico de importaciones</h4>
      <p>El botón "Histórico de importaciones" (junto a Marca) lista todas las
      tarifas importadas, por marca y fecha, con sus referencias, nuevas, desaparecidas y
      variación media. "Resumen" abre el mismo cuadro que salió al importar. Las filas
      marcadas como <em>reconstruidas</em> son importaciones anteriores a que existiera este
      histórico: se han recreado a partir de lo que había guardado y solo conservan la fecha
      y el número de referencias (no hay comparación con la tarifa anterior).</p>
      <h4>Fecha de la tarifa</h4>
      <p>Bajo el nombre de la marca aparece la fecha de la última tarifa importada. Para ver
      qué tarifas llegaron en cada fecha, usa el histórico.</p>
      <h4>Filtros</h4>
      <p>Busca por referencia o producto, filtra por formato (litraje) o por estado (solo
      nuevas / solo estables).</p>
      <h4>Flujo recomendado</h4>
      <p>Después de importar una tarifa, échale un vistazo aquí para confirmar que las
      referencias nuevas o los cambios de coste son los esperados, antes de tocar nada en
      Reglas.</p>
    ` },
    {
      key: 'rules', label: 'Reglas', html: `
      <h4>Qué hace esta pantalla</h4>
      <p>Es la única pantalla donde se configura el margen. Se divide en dos tarjetas:
      "Niveles de precio" (margen) y "Políticas de precio" (ver abajo). Para el margen, elige marca y gama (o "Todas
      las gamas" — al guardar, difunde la misma configuración a todas las gamas de esa
      marca de golpe, sobrescribiendo cualquier diferencia que hubiera entre ellas). Hay
      siempre exactamente tres niveles fijos, que no se pueden eliminar — el selector
      "Nivel de precio" muestra uno a la vez, para no ocupar toda la pantalla con los tres
      a golpe de vista.</p>
      <h4>PVP (la que va a Skrit)</h4>
      <ul>
        <li><strong>Base de coste</strong>: factura, neto-neto o triple-neto — solo se
        ofrecen las que esa marca/gama tenga de verdad auditadas.</li>
        <li><strong>Modo de margen</strong>: sobre venta o sobre compra.</li>
        <li><strong>Margen por defecto</strong>: se aplica a cualquier formato sin un
        margen propio fijado.</li>
        <li><strong>Margen por formato</strong>: fija un % distinto para un litraje
        concreto (ej. bidones de 20L a otro margen que las botellas de 1L).</li>
        <li><strong>"1+2" y "PVP Neto"</strong>: dos botones encendido/apagado por
        formato, en la misma tabla de margen. Al activar uno, sustituye el margen normal
        de ESE formato por una fórmula fija — "1+2" (83,33% sobre venta, solo formatos de
        hasta 5L) o "PVP Neto" (20% bidones / 15% cubas, solo formatos grandes). Son
        mutuamente excluyentes: activar uno apaga el otro para ese mismo formato.</li>
        <li><strong>¿Va a Skrit?</strong>: si esta marca/gama debe subirse a Skrit (casi
        siempre sí).</li>
      </ul>
      <h4>Netos Bonus / Netos Gasolineras</h4>
      <p>Dos tarifas completamente aparte de PVP, para hojas impresas de uso interno —
      nunca van a Skrit. Cada una tiene su propio coste (siempre el más bajo disponible:
      triple-neto, si no neto-neto, si no factura) y su propio margen por formato. Qué
      formatos se imprimen se elige al exportar, con "Formatos a exportar" en Exportación. Netos Gasolineras sigue exactamente el mismo patrón que Netos Bonus.</p>
      <h4>Políticas de precio</h4>
      <ul>
        <li><strong>Ver políticas vigentes</strong>: elige una marca (o todas) y pulsa
        "Ver" para abrir el PDF de políticas en una pestaña nueva, sin descargarlo.</li>
        <li><strong>Política a exportar</strong> y <strong>Exportar Políticas de Precios</strong>:
        descarga el PDF de una marca o de todas.</li>
        <li><strong>Plantillas</strong>: cada gama tiene su propia plantilla. "Establecer como
        plantilla por defecto" guarda la configuración actual de la gama elegida (con "Todas las
        gamas", la de cada una por separado); "Volver a la plantilla por defecto" la restaura.</li>
      </ul>
      <h4>Flujo recomendado</h4>
      <ol>
        <li>Configura el margen por defecto de cada marca la primera vez.</li>
        <li>Ajusta el margen por formato solo donde de verdad haga falta un % distinto.</li>
        <li>Activa "1+2"/"PVP Neto" solo en los formatos donde de verdad se vaya a hacer
        esa promoción — se puede encender y apagar en cualquier momento, según lo que se
        decida vender ese mes.</li>
        <li>Los cambios aquí se reflejan al instante en Comparación y Exportación, no hace
        falta hacer nada más.</li>
      </ol>
    ` },
    {
      key: 'compare', label: 'Comparación', html: `
      <h4>Qué hace esta pantalla</h4>
      <p>Compara el mismo producto entre las distintas marcas — para ver a qué coste
      compras y a qué PVP vendes ese mismo producto según el proveedor.</p>
      <h4>Antes de usarla</h4>
      <p>Hace falta haber cargado, desde Importación, los Excel de "Equivalencias" que
      dicen qué referencia de una marca es el mismo producto que en otra. Sin eso, la
      búsqueda avisa y no puede continuar.</p>
      <p>Tiene dos modos: <strong>Individual</strong> (una referencia) y <strong>Ranking completo</strong>
      (todas las equivalencias, con verde el más barato y rojo el más caro, por litro o kilo).</p>
      <h4>Avisos del ranking</h4>
      <p>Solo informan, no cambian ningún precio. La referencia es: Racing Oil por debajo de AD Parts,
      las demás por encima, y AD entre un 5 % y un 10 % más barata que la más barata de ellas.</p>
      <ul>
        <li><strong>AD más cara</strong>, <strong>AD menos de un 5 %</strong> o <strong>más de un 10 %
        más barata</strong>, y <strong>Racing Oil no baja de AD</strong>. Pulsa un aviso para ver solo esos.</li>
        <li><strong>Comparar por</strong>: el PVP, o lo que paga un cliente 2555 (40 % de descuento en AD,
        30 % en las demás; los netos de bidones y cubas sin descuento).</li>
        <li>Racing Oil solo se compara si los Excel de equivalencias tienen una columna «RACING OIL».</li>
      </ul>
      <h4>Acercador de precios</h4>
      <p>Propone PVP nuevos a partir de las equivalencias. No guarda nada hasta que marques filas y
      pulses <strong>Guardar marcadas</strong>: quedan como <strong>PVP manual</strong> (también para Skrit).</p>
      <ul>
        <li>AD Parts se coloca entre un 5 % y un 10 % por debajo de la más barata de las demás, sin bajar
        de su margen mínimo (25 % hasta 50 L, 20 % bidones y grasas, 15 % cubas). Si no puede bajar más,
        suben las otras.</li>
        <li>Una marca más de un 10 % por debajo de la mediana de sus equivalentes sube hasta la mediana.</li>
        <li>Puedes escribir otro precio; por debajo del margen mínimo no se guarda. Los cambios de más
        del 20 % salen resaltados: revisa que el cruce de referencias sea correcto.</li>
        <li>Un PVP manual no cambia al importar una tarifa nueva. Si deja de llegar al margen mínimo,
        el acercador lo avisa (en referencias con equivalencia). Para quitarlo, borra la casilla de PVP manual en Exportación, o quítalos todos desde
        Reglas: cuando una marca o gama tiene precios a mano aparece un aviso con el botón para volver a las reglas.</li>
      </ul>
      <h4>Cómo buscar</h4>
      <ul>
        <li><strong>Referencia directa</strong>: busca en todo el maestro, con o sin el
        prefijo de la marca (ej. "32005" o "ADP32005"), y pulsa Buscar.</li>
        <li><strong>O elige a mano</strong>: si no sabes la referencia exacta, elige
        Marca → Gama → Referencia (el desplegable de Referencia muestra también los
        litros de cada una).</li>
      </ul>
      <h4>Qué se muestra</h4>
      <p>Una tarjeta por cada marca que tenga (o pueda tener) el mismo producto, con todos
      los costes auditados que existan (factura, neto-neto, triple-neto) y el PVP
      calculado con la configuración actual de Reglas de esa marca. Si el producto existe
      en otro formato distinto al buscado, se avisa como "en otros formatos" en vez de
      decir que no hay nada.</p>
      <h4>Flujo recomendado</h4>
      <p>Úsala cuando quieras saber si conviene más comprar un producto a un proveedor u
      otro, o para revisar que los PVPs de un mismo producto entre marcas no queden muy
      descolgados entre sí.</p>
    ` },
    {
      key: 'profit', label: 'Beneficio', html: `
      <h4>Qué hace esta pantalla</h4>
      <p>Informe interno de lo que se gana con cada referencia según el cliente. No cambia precios ni
      exportaciones.</p>
      <ul>
        <li><strong>Cliente</strong>: uno solo (con lo que paga por envase) o todos a la vez.</li>
        <li><strong>Si hiciera un % de dto.</strong>: añade columnas con lo que ganarías con ese descuento,
        en cualquier marca, al lado del cliente elegido. No se guarda; los netos siguen sin descuento.</li>
        <li><strong>1+2</strong>: paga una caja a PVP y se lleva tres; solo de tres en tres. El resto de
        cajas y los envases sueltos, con su descuento. Los netos no tienen descuento.</li>
        <li>En rojo, lo que queda bajo el margen mínimo. Se puede hacer igualmente.</li>
        <li><strong>Por producto</strong>: de cada referencia ves juntas la venta normal de cada
        cliente (por 1 unidad), el 1+2 y el 1+1+regalo (por 3 cajas). Arranca con todas las marcas;
        filtra por marca, gama, formato, forma de venta, cliente o producto. El regalo vale lo que
        cuesta una caja, así que se gana lo mismo que con el 1+2.</li>
        <li><strong>Editar descuentos</strong>: cuadro por marca y cliente, compartido por el equipo.
        Pide confirmación antes de cambiar.</li>
        <li><strong>Descargar Excel</strong>: lo que ves (todas las filas), marcado como INTERNO.</li>
      </ul>
    ` },
    {
      key: 'diagnostics', label: 'Diagnóstico', html: `
      <h4>Qué hace esta pantalla</h4>
      <p>Revisa los datos y cuenta lo que conviene mirar. No cambia nada. Pulsa un aviso para ver
      sus referencias y descárgalas en Excel.</p>
      <ul>
        <li><strong>Sin coste o sin PVP</strong>. Con «No se vende» una referencia deja de avisar mientras
        no tenga precio; sigue en tus tarifas y puedes deshacerlo en «Ver «No se vende»».</li>
        <li><strong>Bajo el mínimo</strong>, separado entre reglas y precios puestos a mano.</li>
        <li><strong>1+2 sin unidades por caja</strong>.</li>
        <li><strong>Equivalencias sospechosas</strong>: el coste por litro de una es al menos 1,8 veces
        el de otra. <strong>Sin tarifa</strong>: cruzadas pero no importadas.</li>
        <li><strong>No válidas</strong> y <strong>fecha de las tarifas</strong> (en rojo, más de un año).</li>
      </ul>
    ` },
    {
      key: 'export', label: 'Exportación', html: `
      <h4>Qué hace esta pantalla</h4>
      <p>Genera el fichero final a partir de lo configurado en Reglas — Excel para Skrit,
      o listados/PDF para otros usos. Elige marca, gama (o "Todas") y tipo de
      exportación; la tabla de previsualización muestra siempre exactamente lo que va a
      salir en el fichero.</p>
      <h4>Tipos de exportación</h4>
      <p>Al elegir un tipo, una tarjeta bajo los filtros resume qué ofrece y cómo se calcula.</p>
      <ul>
        <li><strong>PVP (Datos)</strong>: la tabla completa, de solo lectura — margen,
        PVP calculado, ganancia y margen real. «Coste/envase» es el coste real del que sale
        el PVP (factura, neto-neto o triple-neto; la etiqueta y el aviso al pasar el ratón lo
        indican) y ganancia y margen real se calculan con él. «Margen Skrit» es ese mismo
        PVP sobre el coste de factura, que es lo que recibe Skrit. Úsala para revisar antes
        de exportar; el PVP manual se edita desde PVP (Skrit), no desde aquí.</li>
        <li><strong>PVP (Skrit)</strong>: el Excel mínimo tal cual se sube a Skrit —
        Marca, Referencia, Descripción, Litros, Coste factura (siempre el de factura, aunque
        el PVP salga del triple-neto — así lo necesita Skrit), PVP y PVP manual (para
        forzar un precio distinto en una ref concreta — bórralo y pulsa Tab o Intro para
        volver al cálculo automático).</li>
        <li><strong>PVP (Imprimir)</strong>: un PDF sin ningún coste (solo Referencia,
        Producto, Litros y PVP) — para entregar a un cliente o comercial.</li>
        <li><strong>Netos Bonus / Netos Gasolineras</strong>: un PDF sin coste (Marca,
        Referencia, Producto, Litros y "PVP Bonus"/"Netos Gasolineras"; esta última con
        una columna extra "% Dto. s/ PVP"), con los formatos que elijas en "Formatos a
        exportar". Se puede sacar también en Excel. Si una marca no muestra "Netos
        Gasolineras" todavía en el desplegable, abre esa marca en Reglas una vez (con
        "Todas las gamas") para que se cree.</li>
        <li><strong>Neto Factura / Neto Neto / Neto Triple</strong>: listados simples con
        el coste tal cual, sin ningún margen — para consulta o auditoría.</li>
        <li><strong>Valor Regalo 1+1</strong>: solo aparece si algún formato tiene
        activado "1+2" en Reglas — el coste de la caja que se regala en esa promoción,
        para saber cuánto "cuesta" cada 1+1. Solo salen (en pantalla y en el fichero) las
        referencias de esos formatos; las demás no se muestran ni cuentan como error.</li>
      </ul>
      <h4>Filtros</h4>
      <p>Busca por referencia/producto, filtra por formato o por estado (nueva/estable) —
      lo que se ve filtrado en pantalla es exactamente lo que se exporta, tanto en Excel
      como en PDF.</p>
      <h4>Flujo recomendado</h4>
      <ol>
        <li>Revisa y ajusta en "PVP (Skrit)" si hace falta tocar algún PVP manual.</li>
        <li>Exporta desde ahí el Excel para subir a Skrit ("PVP (Datos)" saca los mismos precios en un listado de datos).</li>
        <li>Si hace falta una hoja para un comercial o cliente, usa "PVP (Imprimir)".</li>
      </ol>
    ` }
  ];

  let current = 'import';

  function render() {
    $('helpTabs').innerHTML = TABS.map(t =>
      `<div class="help-tab ${t.key === current ? 'active' : ''}" data-tab="${t.key}">${t.label}</div>`
    ).join('');
    const tab = TABS.find(t => t.key === current) || TABS[0];
    $('helpBody').innerHTML = tab.html;
  }

  function open(tabKey) {
    current = TABS.some(t => t.key === tabKey) ? tabKey : 'import';
    render();
    $('helpModal').classList.remove('hidden');
  }

  function close() {
    $('helpModal').classList.add('hidden');
  }

  function init() {
    $('helpTabs').addEventListener('click', (e) => {
      const tab = e.target.closest('[data-tab]');
      if (!tab) return;
      current = tab.dataset.tab;
      render();
    });
    $('btnHelpClose').addEventListener('click', close);
    $('helpModal').addEventListener('click', (e) => { if (e.target.id === 'helpModal') close(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !$('helpModal').classList.contains('hidden')) close();
    });
  }

  return { init, open, close };
})();
