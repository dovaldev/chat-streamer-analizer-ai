import { describe, expect, it } from 'vitest';
import { computeStyleMatch } from './chatStyle';

describe('chatStyle', () => {
  it('prioriza arquetipos coherentes con tags y niveles', () => {
    const result = computeStyleMatch({
      tags: [
        { tag: 'hype', score: 95 },
        { tag: 'spam', score: 85 },
        { tag: 'emotes', score: 70 },
      ],
      hypeLevel: 92,
      toxicityLevel: 18,
    });

    expect(result.archetypes[0]?.id).toBe('modo_estadio');
    expect(result.archetypes.map((item) => item.id)).toContain('spam_caos');
  });

  it('solo sugiere streamer si el match supera el umbral', () => {
    const weakMatch = computeStyleMatch({
      tags: [{ tag: 'analisis', score: 30 }],
      hypeLevel: 10,
      toxicityLevel: 5,
      allowedStreamers: [{ name: 'Tester', archetypes: ['modo_estadio'], vibe: 'test' }],
    });

    const strongMatch = computeStyleMatch({
      tags: [
        { tag: 'analisis', score: 92 },
        { tag: 'debate', score: 88 },
        { tag: 'critica', score: 85 },
      ],
      hypeLevel: 22,
      toxicityLevel: 28,
      allowedStreamers: [{ name: 'Tester', archetypes: ['critica_analitico', 'debate_encendido'], vibe: 'test' }],
    });

    expect(weakMatch.closestStreamer).toBeUndefined();
    expect(strongMatch.closestStreamer?.name).toBe('Tester');
  });
});
