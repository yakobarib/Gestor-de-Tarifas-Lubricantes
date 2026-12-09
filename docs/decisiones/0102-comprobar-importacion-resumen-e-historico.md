# ADR 0102 — Comprobar el fichero antes de importar, resumen e histórico de importaciones

**Fecha:** 2026-12-09
**Estado:** Aceptada
**Decidido por:** Yako (a raíz de importar el triple-neto de diciembre de AD Parts: "siempre tengo la duda de si
la app la entiende o no")

## Problema

Los lectores de cada proveedor (perfiles) entienden un formato concreto. Un fichero "híbrido" (parecido a uno
conocido, pero distinto) puede leerse a medias: el lector se salta lo que no entiende sin avisar y se importa
algo incompleto o con el precio de otra columna. Además, tras importar solo se veían la fecha y el número de
referencias en la tarjeta de la marca: no había forma de saber qué había cambiado ni de volver a verlo.

## Decisión

1. **Comprobación previa, todo o nada** (`ImportCheck.validateTariff` / `validateTripleNeto`). Antes de guardar
   nada se valida lo que ha leído el perfil. Si hay algún error, se descarta el fichero entero y sale un cuadro
   con el motivo. Errores que bloquean:
   - ninguna referencia leída;
   - referencias sin código o sin precio numérico;
   - más de un 10 % de precios a 0 o negativos (menos: aviso);
   - la misma referencia (misma gama) repetida con precios distintos;
   - una gama que no es una gama conocida de la marca;
   - cobertura: el lector ha entendido menos del 85 % de las filas de la hoja que parecen productos
     (solo para perfiles que leen una hoja con nombre real; `ExcelReader.read` calcula `result.coverage`);
   - triple-neto: más de un 10 % de filas con referencia y sin coste, o ninguna referencia emparejada con el
     maestro.
   Lo que no bloquea sale como aviso en el resumen (duplicados idénticos, referencias sin descripción, filas
   sin leer por debajo del 15 %, etc.).
2. **Resumen al importar** (`ImportCheck.summarizeTariff` / `summarizeTripleNeto`, cuadro en
   `screens/import-summary.js`): referencias leídas, nuevas, estables, desaparecidas, cuántas suben y bajan
   con la variación media, a cuántas familias (o gamas) pertenecen, avisos y listados desplegables. La
   comparación usa `History.diff` (la misma lógica y los mismos rebrandings que los KPI de Tarifas), contra la
   tarifa "vigente" de cada gama si existe en ese ordenador y, si no, contra lo que había en el maestro antes de
   importar. Tras importar ya no se salta solo a Tarifas: se ve el resumen y desde él se pasa a Tarifas.
3. **Histórico** en la tabla compartida `tariff_import_log` (Neon): una fila por importación, con el resumen
   completo en `summary` (jsonb; listas limitadas a 400 filas). Solo de añadir (select + insert, RLS por lista
   blanca), como `pricing_rules_log`. SQL en `docs/sql/0102-tariff-import-log.sql` (ya aplicado). Pantalla
   Tarifas → "Histórico de importaciones": todas las importaciones por marca y fecha, con acceso al resumen.

## Histórico reconstruido

Las importaciones anteriores no guardaron su resumen. Se han reconstruido 21 entradas (`reconstructed = true`)
a partir de `imported_tariff_rows`: por marca, tipo (factura / neto-neto / triple-neto) y fecha de importación,
cuántas referencias conservan el coste de esa fecha. Es solo un mínimo: las referencias reimportadas después
llevan la fecha posterior, así que las cifras antiguas son parciales, y no hay comparación (nuevas, precios) porque
los precios anteriores no se conservaron.

## Limitaciones conocidas

- La cobertura es una heurística (filas con texto y algún número > 0). No se mide en los perfiles que juntan
  varias hojas (AD Parts, Eni, Racing Oil).
- "Desaparecidas" cuenta las que estaban en la tarifa de referencia y no vienen ahora; la app nunca las borra
  del maestro.
- La tarifa "vigente" vive en `localStorage` (por ordenador): en otro PC, sin vigente guardada, la comparación
  es contra el maestro.
- Si guardar en el histórico falla (sin conexión), la importación ya está hecha y el resumen sale igualmente; se
  avisa de que no quedó en el histórico.
- Un fichero con la misma referencia repetida a precios distintos (por ejemplo, el de Racing Oil de agosto de
  2025, 27 referencias) se rechaza: antes se importaba quedándose con la última fila, sin avisar.
