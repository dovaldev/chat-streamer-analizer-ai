# Streamer Chat Analyzer AI - Arquitectura del Proyecto

## 1. Visión General del Producto
Una extensión de Chrome profesional que analiza en tiempo real el chat de streamers (ej. Twitch, YouTube) utilizando Inteligencia Artificial ejecutada 100% en local mediante WebGPU y WebLLM. Su objetivo es clasificar el tono, detectar picos de "hype", toxicidad, y generar un resumen dinámico sin comprometer la privacidad del usuario ni requerir servidores externos.

## 2. Arquitectura Completa
El proyecto está construido bajo **Manifest V3** y adopta una arquitectura modular separada en:

- **Content Script (`src/content/`)**: 
  - Se inyecta en las páginas de streaming (ej. `*://*.twitch.tv/*`).
  - **Extractor**: Observa el DOM (MutationObserver) para capturar nuevos mensajes sin duplicados.
  - **Overlay UI**: Inyecta una interfaz React flotante y profesional sobre el reproductor de video o a un lado, comunicándose con el Service Worker para mostrar el análisis en tiempo real.
- **Background Service Worker (`src/background/`)**:
  - Orquesta el ciclo de vida del análisis, el estado compartido y la cola de mensajes entrantes.
  - Crea y coordina el **offscreen document** para que la inferencia WebGPU no viva en la pestaña principal ni en el propio service worker.
- **Offscreen Document (`src/offscreen/`)**:
  - Ejecuta **WebLLM** (`@mlc-ai/web-llm`) y devuelve un estado estructurado al background.
  - Mantiene la inferencia aislada y lista para cargarse bajo demanda.
  - Ejecuta el análisis incremental combinando la ventana corta (últimos mensajes) y la memoria acumulada (resumen de la sesión).
- **Popup / Options (`src/options/` o `src/popup/`)**:
  - Interfaz para ajustes profesionales: selector de modelos, sensibilidad, exportación de métricas, y gestión de caché.
- **Shared (`src/shared/`)**:
  - Tipos TypeScript, utilidades, y constantes compartidas entre el Content Script y el Service Worker.

### 3. Decisiones Técnicas Justificadas
- **Ejecución Local (WebLLM + WebGPU)**: Garantiza cero coste de servidor (Serverless AI), máxima privacidad y funciona offline. 
- **Offscreen Document para IA**: El modelo se carga en un documento offscreen dedicado, que permite usar WebGPU fuera de la pestaña principal y evita depender de APIs DOM en el service worker.
- **React + Tailwind + Zustand**: Para una UI profesional, rápida y modular en el overlay. Zustand se usa para sincronizar el estado global entre el Content Script y el Background (mediante mensajes Chrome).
- **Análisis Incremental**: No se envía todo el chat al modelo. Se procesan lotes de mensajes (ej. cada 15 segundos o 50 mensajes) pidiendo al modelo que actualice un estado JSON predefinido (Resumen, Hype, Tono).

### 4. Mejor Modelo Recomendado
Para este caso de uso de "baja latencia, buen resumen y clasificación", los mejores modelos precompilados en WebLLM (2026) son:
- **Equilibrado (Recomendado)**: `Llama-3-8B-Instruct-q4f32_1-MLC` o `Mistral-7B-Instruct-v0.2-q4f16_1-MLC`. Excelente relación calidad/rendimiento.
- **Rápido/Ligero (Fallback)**: `TinyLlama-1.1B-Chat-v1.0-q4f16_1-MLC` o `Phi-2-q4f16_1-MLC`. Ideal para dispositivos con menos VRAM (menor a 4GB).
- **Gama Alta**: `Llama-3-70B-Instruct-q4f16_1-MLC` (Solo para GPUs muy potentes).

### 5. Flujo de Datos
1. **Content Script** detecta un mensaje y lo envía por `chrome.runtime.sendMessage` al **Background**.
2. El **Background** almacena el mensaje en un buffer.
3. Cada $N$ segundos/mensajes, el **Background** inyecta el buffer junto al *Resumen Anterior* al motor **WebLLM**.
4. **WebLLM** genera un nuevo *Estado JSON* (tono, toxicidad, nuevo resumen).
5. El **Background** actualiza su store y hace un broadcast al **Content Script**.
6. El **Content Script** actualiza el overlay de React en tiempo real.

### 6. Estrategia de Caché
- Los modelos de WebLLM se guardan automáticamente en la `Cache API` del navegador (`CacheStorage`).
- Se provee una opción en `Ajustes` para iterar `caches.keys()` y eliminar cachés específicas (`webllm/model-name`) para liberar espacio.

---
*Este documento se irá actualizando conforme avance el desarrollo.*
