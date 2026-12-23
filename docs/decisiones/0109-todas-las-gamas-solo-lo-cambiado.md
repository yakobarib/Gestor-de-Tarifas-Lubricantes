# ADR 0109: «Todas las gamas» aplica solo lo cambiado

Fecha: 2026-12-23. Estado: aceptado.

## Contexto

Al editar con «Todas las gamas» se copiaba la configuración entera de la primera gama sobre las
demás. El 23/12 eso dejó las cinco gamas de AD Parts con las reglas de «Normal» sin que se
quisiera; los márgenes se recuperaron desde `pricing_rules_log`.

## Decisión

Se calcula qué campos han cambiado y se aplican solo esos a cada gama. Si las gamas difieren,
Reglas lo avisa, porque los valores que se ven son los de la primera. Para igualar gamas enteras
ya no hay atajo: se cambia cada casilla.
