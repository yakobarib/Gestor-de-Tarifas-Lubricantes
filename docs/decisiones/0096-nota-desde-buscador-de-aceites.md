# ADR 0096 — Nota desde el Buscador de Aceites: pendientes de equivalencias y discrepancias

**Fecha:** 2026-11-02
**Estado:** Nota informativa (no cambia código del Gestor)
**Decidido por:** Yako, trabajando en el proyecto Buscador Aceites

## Contexto

Al revisar con el Buscador de Aceites los dos Excel de pendientes del 2026-09-30 y las equivalencias,
se comprobó que son trabajo del Gestor (sistema nuevo de equivalencias por tipo de uso final, ADR 0085).

## Qué conviene saber

1. **Pendientes de completar.** Los Excel `Referencias a completar en el nuevo sistema.xlsx` (188 refs) y
   `Grupos de equivalencia a restaurar.xlsx` (340 filas) ya están en parte desactualizados: 151 de las 336 referencias
   que listan están ya en los ficheros nuevos (copia de 2026-10-30). Quedan unas 185.
   El Buscador ha preparado `Propuesta equivalencias nuevo sistema.xlsx` (100 filas agrupadas, en el formato de los ficheros
   nuevos, con viscosidad/ACEA/litros tomados del Buscador cuando existe la referencia). Los tres Excel están en
   `Base de Conocimiento/Equivalencias/Pendientes de completar/`. Estados de la propuesta: grupo recuperado del sistema
   antiguo, completar (parte ya está), sin otras marcas, ya en el sistema nuevo. Hay que revisarla antes de pasar nada a
   los ficheros definitivos; los cruces del sistema antiguo se restauran tal cual, sin validar su fondo técnico.
2. **Vehículo Ligero.** La matriz del Buscador (`Equivalencias Aceites por Marcas.xlsx`, 1003 filas) es mucho más completa
   que `Equivalencias Vehiculo Ligero.xlsx` (83 filas): le faltan unas 458 referencias. Coinciden 64 de 69 filas comparables.
   Las diferencias eran 4 referencias Repsol del 10W40 MDX+/MDXS+ desplazadas una fila en la matriz del Buscador (el
   Gestor estaba bien, ya corregido allí) y la 61005 (0W20, 5 L), donde vale la del Buscador (RPP0100DGB) y no RPP0002DFB,
   que figura en el Ligero del Gestor. **Conviene corregir esa celda en `Equivalencias Vehiculo Ligero.xlsx`.**
3. **Castrol 16xxxx.** El Buscador ha adoptado las referencias nuevas de Castrol del sistema actual para AD XTD (161D4D),
   AD SDX+ (161D6A) y AD ZTD (sin 5 L: «otros formatos»; 161E1C/E/F para 1000/200/20 L), en lugar de 15F43B, 15F3D1 y 15F3CF.
4. **Sin equivalencia de Shell en 7 productos AD** (ATF Dex, ATF Dex III, DS3 30/40, HTO 10, STB, AGR STOU): el Buscador los
   marca «otros formatos». AGR STOU lleva además Eni 130487 (5 L).

## Qué no se ha hecho

No se han tocado los Excel del Gestor ni sus ficheros nuevos de equivalencias. La tabla sigue en actualización continua por Yako;
el Buscador la leerá cuando se copie a `Buscador Aceites/BASE DE CONOCIMIENTO/SISTEMA ACTUAL DE EQUIVALENCIAS`.
