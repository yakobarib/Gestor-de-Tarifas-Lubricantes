# ADR 0108: Pantalla de diagnóstico

Fecha: 2026-12-23. Estado: aceptado.

## Decisión

Pantalla «Diagnóstico», solo lectura, con un contador y una lista descargable por aviso: sin coste
o PVP; bajo el margen mínimo (por reglas y a mano); 1+2 sin unidades por caja; equivalencias
sospechosas; equivalencias sin tarifa; referencias no válidas; fecha de la tarifa de cada marca.

«Sospechosa»: entre envases de tamaño parecido, el coste de factura por litro/kilo del más caro
es al menos 1,8 veces el del más barato. Se usa el coste y no el PVP para no depender de las
reglas. Es un indicio para revisar el cruce, no un error seguro.

Tarifa «anticuada»: más de 365 días.

## Globo en el menú (v1.6.0)

Cuenta sin coste/PVP, bajo mínimo (reglas y a mano), 1+2 sin caja, equivalencias sospechosas y
tarifas de más de un año. No cuenta las referencias sin tarifa ni las no válidas: son informativas
y lo dejarían siempre encendido.

## «No se vende» (v1.7.0)

Silencia una referencia sin precio sin descartarla del maestro: si la tarifa le pone precio, se
trata como cualquier otra. Se guarda en `pricing_rules`, marca reservada `__no_se_vende__`.
