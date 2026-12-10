# ADR 0103 — Importación en dos fases (analizar y confirmar)

**Fecha:** 2026-12-10
**Estado:** Aceptada
**Decidido por:** Yako ("que arrastres un archivo y te diga si es válido, si es nuevo o ya fue importado, lo
que se va a importar, y si tras eso quieres importarlo")

## Decisión

Soltar un fichero en la tarjeta de una marca ya no importa: abre el cuadro **"Revisar antes de importar"**
(`ScreenImport.analyzeFile` + `ImportSummary.openAnalysis`) sin guardar nada. Solo al pulsar **Importar**
se ejecuta la fase 2 (`commit`: guardar en el maestro, anotar en el histórico y mostrar el resumen final).

Diagnóstico, en este orden (cada línea con ✓ / ⚠ / ✕ / ℹ):

1. **¿Es un Excel válido?** Se mira el contenido (`ImportCheck.sniffFile`: primeros bytes), no solo la
   extensión: una imagen, un PDF, un Word o un CSV se rechazan con un mensaje claro; un Excel dañado o con
   contraseña también; más de 40 MB, también.
2. **¿Se reconoce el formato?** Perfil de proveedor o fichero de triple-neto de AD Parts. Si el fichero parece
   de otra marca que la de la tarjeta, es un aviso en el cuadro (antes, una ventana `confirm`); al importar se
   guarda como la marca detectada.
3. **¿Está completo?** La comprobación todo-o-nada del ADR 0102 (sin ella no hay botón Importar).
4. **¿Es nuevo o ya se importó?**
   - ⚠ mismo fichero: coincide la huella SHA-256 con una importación anterior del histórico (aunque cambie el
     nombre). Las importaciones anteriores a esta versión no tienen huella.
   - ⚠ sin cambios: todo lo que trae ya está en el maestro con el mismo precio (`tariffUnchanged` /
     `tripleUnchanged`; funciona también con importaciones anteriores al histórico).
   - ℹ mismo nombre pero contenido distinto: versión actualizada.
   - ✓ nuevo.
5. **Qué se importaría**: el mismo resumen del ADR 0102 (nuevas, estables, desaparecidas, suben/bajan, familias,
   avisos, listados desplegables).

Si el fichero es un duplicado o no cambia nada, el botón pasa a **"Importar de todos modos"** (secundario).
Si hay algún ✕, solo queda "Cerrar".

## Detalles

- `crypto.subtle` (huella) solo existe en HTTPS/localhost; sin él se compara solo con el maestro.
- La huella se guarda en `summary.fileHash` del histórico (`tariff_import_log`); no hace falta cambiar la tabla.
- La zona central (Excel de cruce de rebranding) y los ficheros de equivalencias siguen importando directamente.

## Limitaciones

- El histórico necesita conexión: sin ella, "ya se importó" se decide solo comparando con el maestro.
- Un fichero que solo cambia de formato (mismos datos, otra estructura) con la misma huella nunca coincide; en ese
  caso lo detecta "sin cambios".
