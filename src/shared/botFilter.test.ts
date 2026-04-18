import { describe, expect, it } from 'vitest';
import { compileDenyRegexList, createDefaultUserConfig, isLikelyBotMessage } from './botFilter';

describe('botFilter', () => {
  it('filtra autores de bots conocidos', () => {
    const config = createDefaultUserConfig();

    expect(isLikelyBotMessage('Nightbot', 'hola chat', config.botFilter)).toBe(true);
  });

  it('respeta la allowlist aunque el autor parezca bot', () => {
    const config = createDefaultUserConfig();
    config.botFilter.authorAllowlist = ['promoBot'];
    config.botFilter.blockLinks = true;

    expect(isLikelyBotMessage('promoBot', 'entra en https://example.com', config.botFilter)).toBe(false);
  });

  it('aplica regex personalizadas sin romperse por patrones invalidos', () => {
    const config = createDefaultUserConfig();
    config.botFilter.messageRegexDenylist = ['free\\s+nitro', '('];
    const compiled = compileDenyRegexList(config.botFilter.messageRegexDenylist);

    expect(compiled).toHaveLength(1);
    expect(isLikelyBotMessage('usuario', 'FREE NITRO para todos', config.botFilter, compiled)).toBe(true);
  });
});
