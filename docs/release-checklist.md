# Checklist de Publicacion

Usa esta lista antes de hacer publico el repositorio o sacar una release.

## GitHub

- Crear el repositorio definitivo y actualizar `repository`, `bugs` y `homepage` en `package.json`.
- Revisar nombre, descripcion corta y topics del repo en GitHub.
- Activar `Issues`, `Discussions` y `Private vulnerability reporting` si quieres recibir reportes de seguridad.
- Subir logo/capturas si vas a usar la ficha del repo como landing.

## Calidad

- Ejecutar `pnpm test`.
- Ejecutar `pnpm lint`.
- Ejecutar `pnpm check`.
- Ejecutar `pnpm build`.
- Revisar `pnpm audit` antes de etiquetar la release.

## Release

- Actualizar `CHANGELOG.md`.
- Revisar `README.md` y comprobar que las capturas siguen representando la UI actual.
- Confirmar que `manifest.json` y `package.json` tienen version coherente.
- Crear tag `v0.1.0` o la version correspondiente.
- Copiar la plantilla de `docs/releases/v0.1.0.md` y adaptarla al estado real.

## Validacion Manual

- Cargar `dist/` como extension unpacked en Chrome/Edge.
- Verificar popup, options y overlay en al menos un directo de Twitch y otro de YouTube.
- Probar descarga del modelo, arranque/parada del analisis y exportacion de sesion.
- Comprobar que no hay errores rojos en consola durante un flujo normal.
