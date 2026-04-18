# Seguridad

Gracias por ayudar a mantener **Streamer Chat Analyzer AI** seguro.

## Reportar una vulnerabilidad

Por favor **no** abras issues públicos para vulnerabilidades de seguridad.

En su lugar:

1. Usa **GitHub Private Vulnerability Reporting** si el repositorio lo tiene habilitado.
2. Si no está disponible, contacta a los mantenedores por el canal privado que figure en el perfil o en la descripción del repositorio.
3. Incluye:
   - Descripción y severidad estimada
   - Pasos para reproducir / PoC (si aplica)
   - Versión/commit afectado
   - Impacto y escenarios de abuso

Intentaremos responder en un plazo razonable y coordinar una corrección y divulgación responsable.

## Áreas sensibles en este proyecto

- Permisos y `host_permissions` del `manifest.json`
- Comunicación entre content script, background y offscreen document
- Carga/ejecución de modelos (WASM/WebGPU) y CSP
- Cualquier funcionalidad de exportación/almacenamiento de datos
