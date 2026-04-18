# Contribuir

Gracias por contribuir a **Streamer Chat Analyzer AI**. Este repo es open source y buscamos un estándar profesional: cambios pequeños, revisables y con contexto.

## Código de conducta

Al participar aceptas cumplir el [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md).

## Requisitos

- Node.js (recomendado: LTS actual)
- pnpm

## Cómo ejecutar en local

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

## Flujo de trabajo recomendado

1. Crea una rama desde `main`:
   - `feat/<breve-descripcion>`
   - `fix/<breve-descripcion>`
   - `chore/<breve-descripcion>`
2. Mantén los PRs enfocados (idealmente 1 tema por PR).
3. Asegúrate de que `pnpm test`, `pnpm lint`, `pnpm check` y `pnpm build` pasan.
4. Abre un PR describiendo: motivación, solución y cómo probarlo.

## Convenciones

- **TypeScript**: prioriza tipos explícitos en límites (mensajes, estado compartido, storage).
- **Mensajería (chrome.runtime)**: define tipos en `src/shared/types.ts` antes de usarlos.
- **Privacidad**: no añadir telemetría ni envíos externos por defecto.
- **UI**: componentes pequeños y reutilizables en `src/components/`.

## Reportar bugs

Abre un issue usando el template de bug e incluye:

- Navegador + versión
- WebGPU habilitado o no
- Pasos para reproducir
- Logs relevantes (si aplica)

## Seguridad

Si el issue es de seguridad, por favor sigue [SECURITY.md](./SECURITY.md) y evita reportarlo públicamente.
