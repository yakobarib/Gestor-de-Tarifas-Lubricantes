# ADR 0107: Informe interno de beneficio por cliente

Fecha: 2026-12-23. Estado: aceptado.

## Decisión

Pantalla «Beneficio», aparte de las exportaciones (que no cambian). Parte del PVP y del coste que
usa Reglas y calcula lo que se gana según el tipo de cliente.

Criterios confirmados por el usuario:

- El 1+2 vale para todos los clientes, solo en cajas: paga una caja a PVP y se lleva tres. Solo en
  3 cajas o múltiplos; las demás, y el envase suelto, con el descuento del cliente.
- Los formatos «PVP neto» no tienen descuento.
- Millennium: el descuento se puede escribir para consultar y no se guarda. Si el beneficio baja
  del mínimo se marca en rojo, sin impedirlo.
- Unidades por caja: manda la tarifa; si no las dice, la tabla (de memoria, a falta de dato;
  Racing Oil usa las de AD). Sin dato no se calcula el importe de la caja, solo el porcentaje.
- El 1+2 sigue activado en Sport Car, Químicos y grasas.

El cuadro de descuentos es editable y se comparte en `pricing_rules` con `brand_id`
`__descuentos__`, para no crear otra tabla.
