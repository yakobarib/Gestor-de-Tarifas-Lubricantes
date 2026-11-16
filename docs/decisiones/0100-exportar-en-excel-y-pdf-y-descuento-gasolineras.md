# ADR 0100 — Todas las exportaciones en Excel y PDF, y Netos Gasolineras

**Fecha:** 2026-11-16
**Estado:** Aceptada
**Decidido por:** Yako

## 1. Cuadro de diálogo de exportación

Hasta ahora cada tipo salía en un solo formato (PVP Skrit, PVP Datos y los listados de compra en Excel;
PVP Imprimir, PVP Bonus y Netos Gasolineras en PDF). Se pidió Excel para Netos Gasolineras y se decidió
que **cualquier exportación pueda salir en los dos formatos**.

- Cada tipo se describe una sola vez como una tabla neutra (`ExcelWriter.tableSkritLean`,
  `tableSkritV2`, `tablePriceList`, `tablePrint`) y de ella salen el Excel (`exportTableExcel`) y el
  PDF (`PdfWriter.exportTablePdf`): mismas columnas y cifras en ambos. Los Excel existentes
  (incluido el de Skrit) conservan exactamente sus columnas.
- El botón Exportar prepara la tabla (avisa si no hay nada) y abre un diálogo con el resumen
  (tipo, marca, gama, fecha, filas) y las casillas Excel / PDF; se pueden marcar las dos (dos
  ficheros). Recuerda la última elección de cada tipo en este navegador; por defecto los tipos
  "de imprimir" proponen PDF y el resto Excel.
- El PDF sale en A4 vertical hasta 6 columnas y apaisado con más.

## 2. Netos Gasolineras

- La columna "PVP Gasolineras" pasa a llamarse **Netos Gasolineras** (es un precio neto de venta, sin
  descuentos posibles), en pantalla, Excel, PDF y nombre de fichero. Netos Bonus no cambia.
- Nueva última columna **% Dto. s/ PVP**: descuento equivalente entre el PVP grabado en Skrit (nivel
  `pvp` con sus márgenes y PVP manuales) y el neto de venta: `100 × (1 − neto / PVP)`, con 2
  decimales. Permite dar de alta en Skrit una línea de descuento al cliente en lugar de los netos
  producto a producto. Solo en Netos Gasolineras (`DISCOUNT_VS_PVP_LEVELS`).

### Actualización (v1.0.66)

La columna «% Dto. s/ PVP» es opcional por formato: el diálogo muestra una casilla bajo Excel y otra bajo
PDF (por defecto sí en Excel — para dar de alta el descuento en Skrit — y no en el PDF, que se imprime y
se lleva en la mano). En pantalla se ve siempre. Mecanismo genérico: las columnas de la tabla con
`optional` se pueden quitar por formato (`withoutOptional`).
