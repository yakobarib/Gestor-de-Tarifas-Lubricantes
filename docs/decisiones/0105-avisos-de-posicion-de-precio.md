# 0105 — Avisos de posición de precio en el ranking

Fecha: 2026-12-23 · Estado: aceptada (Yako)

## Decisión
- Orden buscado: Racing Oil < AD Parts < demás marcas.
- AD entre un 5 % y un 10 % más barata que la más barata de las demás.
- Se compara por litro/kilo; envases de tamaño muy distinto no se comparan.
- «Cliente 2555»: 40 % en AD, 30 % en el resto; los netos sin descuento. Descuentos fijos en
  `price-check.js` hasta que exista el cuadro editable (paso 3).
- Paso 1 de 3: solo avisa. Siguen el acercador de precios y el beneficio por cliente.
  Margen mínimo acordado para el paso 2: 25 % hasta 50 L, 20 % bidones, 15 % cubas.
