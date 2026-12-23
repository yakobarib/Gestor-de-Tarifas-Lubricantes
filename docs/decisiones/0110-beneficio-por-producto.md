# ADR 0110: Beneficio por producto

Fecha: 2026-12-23. Estado: aceptado.

## Decisión

Segunda pestaña en Beneficio: las formas de venta de cada referencia. Arranca con todas las marcas
y productos; se filtra por marca, gama, formato, forma de venta, cliente y producto.

- Normal: el cliente elegido (o todos) con su descuento; los netos, sin descuento.
- 1+2: paga una caja a PVP y se lleva tres.
- 1+1+regalo: paga una caja, se lleva dos y un regalo que vale lo que nos cuesta una caja a precio
  de tarifa. Beneficio igual que el 1+2.

La venta normal se calcula por 1 envase y las ofertas por 3 cajas (solo si la referencia tiene la
oferta activada en Reglas y unidades por caja). La primera versión (etiqueta
`copia-beneficio-v1.4.0`) comparaba todo por 3 cajas y obligaba a elegir producto.

Cambiar un descuento del cuadro pide confirmación.
