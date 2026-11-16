# ADR 0101 — Se quita "Salida impresa" de Reglas

**Fecha:** 2026-11-16
**Estado:** Aceptada
**Decidido por:** Yako

## Problema

Netos Bonus y Netos Gasolineras tenían dos filtros de formatos que se pisaban: la fila "Salida impresa" en
Reglas y el selector "Formatos a exportar" en Exportación. Con la fila en "No" en todos los formatos (el
estado por defecto de un nivel nuevo), la exportación salía vacía y no era evidente por qué.

## Decisión

- Se elimina la fila "Salida impresa" de Reglas. Los formatos que se exportan los decide solo el selector
  "Formatos a exportar" de la pantalla Exportación, donde se espera encontrarlo.
- Exportación ya no filtra por `printFormats` (ni en pantalla ni al exportar); el mensaje de "nada que
  exportar" ya no habla de "Salida impresa".
- La política de precios en PDF pierde la columna "Salida impresa" y su línea en "Diferencia con la
  plantilla".
- El campo `printFormats` sigue existiendo en las configuraciones guardadas (inerte, sin borrar nada en
  Neon); el historial de cambios sigue sabiendo describir entradas antiguas que lo mencionan.
