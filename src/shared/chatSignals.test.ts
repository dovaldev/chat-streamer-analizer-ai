import { describe, expect, it } from 'vitest';
import { analyzeBatchSignals, blendScore, computeAudienceInsights } from './chatSignals';

describe('chatSignals', () => {
  it('sube hype y toxicidad con señales evidentes del chat', () => {
    const signals = analyzeBatchSignals([
      { id: '1', author: 'Ana', text: 'VAMOS!!! GOOOL brutal jajaja', timestamp: 1 },
      { id: '2', author: 'Luis', text: 'IDIOTA que locura!!!', timestamp: 2 },
      { id: '3', author: 'Pepe', text: 'LETS GO chat!!!', timestamp: 3 },
    ]);

    expect(signals.hypeScore).toBeGreaterThan(60);
    expect(signals.toxicityScore).toBeGreaterThan(10);
  });

  it('agrega audiencia, menciones e interacciones sin duplicar menciones por mensaje', () => {
    const insights = computeAudienceInsights([
      { id: '1', author: 'Ana', text: '@Luis mira esto @Luis', timestamp: 1 },
      { id: '2', author: 'Pepe', text: '@Luis y @Marta aparecen', timestamp: 2 },
      { id: '3', author: 'ana', text: 'sin menciones', timestamp: 3 },
    ]);

    expect(insights.activeUsers).toBe(2);
    expect(insights.topMentionTargets[0]).toEqual({ name: 'Luis', count: 2 });
    expect(insights.topInteractions).toContainEqual({ from: 'Ana', to: 'Luis', count: 1 });
  });

  it('mezcla heuristica y modelo en una puntuacion acotada', () => {
    expect(blendScore(90, 80)).toBe(87);
    expect(blendScore(200, 200)).toBe(100);
  });
});
