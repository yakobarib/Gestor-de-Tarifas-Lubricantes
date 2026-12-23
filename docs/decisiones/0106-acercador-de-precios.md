# ADR 0106: Acercador de precios

Fecha: 2026-12-23. Estado: aceptado.

## Contexto

Los avisos del ranking (ADR 0105) muestran dónde AD Parts no está donde debe. Cuando AD ya no
puede bajar más, lo que hay que mover es la otra marca, y las reglas de margen por formato no
sirven para ajustar producto a producto.

## Decisión

Pestaña «Acercador de precios» en Comparación. Propone PVP por referencia; lo aceptado se guarda
como PVP manual (`manualOverride`) del nivel PVP. Cálculo en `comparison/price-advisor.js`:

1. Marca no AD más de un 10 % bajo la mediana de sus equivalentes: sube a la mediana.
2. AD entre un 5 % y un 10 % bajo la más barata de las demás, sin bajar de su margen mínimo.
3. Si AD no puede bajar más, suben las otras. Las marcas distintas de AD solo suben.

Margen mínimo (beneficio de las Reglas, con el mismo paso 2 del PVP): 25 % hasta 50 L, 20 %
bidones y grasas, 15 % cubas. Cambio mínimo que se mueve: 0,5 %.

Una referencia que aparece en varias filas recibe un solo precio. La vuelta se repite hasta que
no cambia nada. Racing Oil no entra en las reglas de subida.

Al copiar Reglas entre gamas («Todas las gamas», plantillas) cada gama conserva sus PVP manuales:
antes se sustituían por los de la gama copiada.

Quitarlos es una acción aparte y explícita en Reglas (aviso con botón, y pregunta al volver a la
plantilla). No se pregunta al editar un margen porque Reglas guarda a cada tecla.

## Límites

- Depende de que las equivalencias crucen productos comparables.
- Solo ve referencias con equivalencia.

## Criterios confirmados por el usuario (2026-12-23)

- Si AD no puede bajar más, las otras suben lo que haga falta, sin tope.
- AD nunca queda más de un 10 % por debajo, suba lo que suba.
- Los formatos 1+2 se comparan por PVP.
- AD Standard sigue la misma regla que AD Parts (desde v1.0.101 entran las dos).
