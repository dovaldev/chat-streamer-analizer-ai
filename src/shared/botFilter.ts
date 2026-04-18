import type { UserConfig } from './types';

export const KNOWN_BOT_AUTHORS = new Set([
  'nightbot',
  'streamelements',
  'moobot',
  'fossabot',
  'wizebot',
  'streamlabs',
  'commanderroot',
  'sery_bot',
]);

export function createDefaultUserConfig(): UserConfig {
  return {
    version: 1,
    botFilter: {
      enabled: true,
      blockKnownBots: true,
      blockBotLikeNames: true,
      blockLinks: false,
      blockPromoKeywords: true,
      promoKeywords: ['discord', 'giveaway', 'sorteo', 'promo', 'follow', 'suscr', 'subscribe', 'enlace', 'link'],
      authorDenylist: [],
      authorAllowlist: [],
      messageRegexDenylist: [],
    },
  };
}

export function compileDenyRegexList(patterns: string[]) {
  const next: RegExp[] = [];
  for (const raw of patterns) {
    const pattern = (raw ?? '').trim();
    if (!pattern) continue;
    try {
      next.push(new RegExp(pattern, 'i'));
    } catch {
      // Ignora regex invalidas para no romper la extension por configuracion del usuario.
    }
  }
  return next.slice(0, 20);
}

export function isLikelyBotMessage(
  author: string,
  text: string,
  botFilter: UserConfig['botFilter'],
  compiledDenyRegex: RegExp[] = compileDenyRegexList(botFilter.messageRegexDenylist ?? []),
) {
  if (!botFilter.enabled) return false;

  const authorLower = author.toLowerCase().trim();
  const textLower = text.toLowerCase();
  const allowlist = new Set((botFilter.authorAllowlist ?? []).map((item) => item.toLowerCase().trim()).filter(Boolean));
  const denylist = new Set((botFilter.authorDenylist ?? []).map((item) => item.toLowerCase().trim()).filter(Boolean));
  const promoKeywords = (botFilter.promoKeywords ?? []).map((item) => item.toLowerCase().trim()).filter(Boolean);

  if (allowlist.has(authorLower)) {
    return false;
  }

  if (denylist.has(authorLower)) {
    return true;
  }

  if (botFilter.blockKnownBots && KNOWN_BOT_AUTHORS.has(authorLower)) {
    return true;
  }

  if (botFilter.blockBotLikeNames && authorLower.endsWith('bot')) {
    if (botFilter.blockPromoKeywords && promoKeywords.some((keyword) => textLower.includes(keyword))) {
      return true;
    }
    if (botFilter.blockLinks && (/(https?:\/\/|www\.)/i.test(textLower))) {
      return true;
    }
  }

  if (botFilter.blockLinks && (/(https?:\/\/|www\.)/i.test(textLower))) {
    return true;
  }

  if (botFilter.blockPromoKeywords) {
    if (promoKeywords.some((keyword) => textLower.includes(keyword))) {
      return true;
    }
    if (/(buy\s+followers|viewers\s+cheap|crypto\s+giveaway)/i.test(textLower)) {
      return true;
    }
  }

  return compiledDenyRegex.some((regex) => regex.test(text));
}
