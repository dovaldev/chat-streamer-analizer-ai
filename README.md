<p align="center">
  <img src="./public/icons/icon.svg" alt="Streamer Chat Analyzer AI" width="84" />
</p>

<h1 align="center">Streamer Chat Analyzer AI</h1>

<p align="center">
  Extensión MV3 para analizar chats de Twitch y YouTube con IA local, sin enviar mensajes a servidores externos.
</p>

<p align="center">
  <img alt="Manifest V3" src="https://img.shields.io/badge/Chrome_Extension-MV3-4285F4?logo=googlechrome&logoColor=white">
  <img alt="React 18" src="https://img.shields.io/badge/React-18-149ECA?logo=react&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white">
  <img alt="WebLLM" src="https://img.shields.io/badge/WebLLM-Local_AI-6D28D9">
  <img alt="Vitest" src="https://img.shields.io/badge/Tests-Vitest-729B1B?logo=vitest&logoColor=white">
</p>

**Streamer Chat Analyzer AI** analiza en tiempo real el chat de streamers y clasifica el ambiente de la conversación: tono, toxicidad, hype, tema dominante, menciones relevantes e incluso una lectura estilística del chat.  
Todo el pipeline de inferencia está pensado para ejecutarse **100% en local** mediante **WebGPU + WebLLM**.

> Aviso: el proyecto está en evolución. Ver el [changelog](./CHANGELOG.md).

## Qué Hace Bien

- Análisis local: el chat se procesa en tu navegador (privacidad por defecto).
- UI superpuesta (overlay) con React para ver el estado del análisis en vivo.
- Motor de inferencia en segundo plano con **Offscreen Document** (MV3) para mantener WebGPU fuera del tab principal.
- Panel de opciones y popup para controlar el modelo, iniciar/detener análisis y resetear sesión.
- Exportación local de sesiones para iterar prompts, RAG y evaluación manual.
- Filtros de bots/anuncios, etiquetas persistentes y señales heurísticas complementarias al LLM.

## Capturas

| Popup | Ajustes |
| --- | --- |
| ![Popup de la extensión](./docs/screenshots/popup-page-tight.png) | ![Pantalla de ajustes](./docs/screenshots/options-overview.png) |

## Cómo funciona (alto nivel)

1. El **content script** observa el DOM del chat (MutationObserver) y deduplica mensajes.
2. Se envían lotes al **background** (service worker) que crea un **offscreen document**.
3. El offscreen document ejecuta **WebLLM** (WebGPU) y devuelve un estado estructurado.
4. El background hace broadcast del estado a las pestañas y el overlay se actualiza.

Más detalles: [ARCHITECTURE.md](./ARCHITECTURE.md).

## Roadmap

Ver [ROADMAP.md](./ROADMAP.md).

## Publicacion

- Checklist de publicacion: [docs/release-checklist.md](./docs/release-checklist.md)
- Borrador de primera release: [docs/releases/v0.1.0.md](./docs/releases/v0.1.0.md)

## Requisitos

- Node.js (recomendado: la versión LTS actual)
- pnpm (recomendado)
- Un navegador Chromium con WebGPU habilitado (Chrome/Edge recientes)

## Instalación (desarrollo)

```bash
pnpm install
pnpm dev
```

Comandos útiles:

```bash
pnpm test
pnpm lint
pnpm check
pnpm build
```

## Cargar la extensión en Chrome/Edge

1. Compila el proyecto (`pnpm build`).
2. Abre `chrome://extensions` (o `edge://extensions`).
3. Activa **Modo desarrollador**.
4. Pulsa **Cargar descomprimida** y selecciona `dist/`.

> `pnpm dev` y `pnpm build` regeneran automáticamente los iconos PNG requeridos por Chrome.

## Privacidad y datos

- La intención del proyecto es mantener el análisis **local**.  
- Aun así, **revisa el código** y los permisos del `manifest.json` antes de usarlo en producción.

## Desarrollado con ayuda de IA

Este proyecto se construye con la ayuda de herramientas de IA (asistencia en redacción, generación de borradores de código y revisión).  
Las decisiones finales, integración y validación son responsabilidad de los mantenedores y contribuidores.

## Contribuir

Las contribuciones son bienvenidas. Por favor lee [CONTRIBUTING.md](./CONTRIBUTING.md) antes de abrir un PR.

## Licencia

MIT — ver [LICENSE](./LICENSE).
