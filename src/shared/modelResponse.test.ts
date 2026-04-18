import { describe, expect, it } from 'vitest';
import { extractResponseText, parseModelJsonPayload } from './modelResponse';

describe('modelResponse', () => {
  it('extrae texto desde strings y arrays mixtos', () => {
    const content = [
      { text: '{"summary":"' },
      'hola',
      { text: '"}' },
      { other: 'ignored' },
    ];

    expect(extractResponseText(content)).toBe('{"summary":"hola"}');
  });

  it('parsea json incluso si el modelo mete ruido alrededor', () => {
    const parsed = parseModelJsonPayload('respuesta previa {"topic":"f1","summary":"ok"} texto extra') as Record<string, string>;

    expect(parsed.topic).toBe('f1');
    expect(parsed.summary).toBe('ok');
  });
});
