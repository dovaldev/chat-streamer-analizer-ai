import type { AudienceInsights, ChatMessage } from './types';

function countRegexMatches(text: string, regex: RegExp) {
  const matches = text.match(regex);
  return matches ? matches.length : 0;
}

function normalizeScore(value: number) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function blendScore(modelScore: number, heuristicScore: number) {
  return normalizeScore(modelScore * 0.65 + heuristicScore * 0.35);
}

export function analyzeBatchSignals(messages: ChatMessage[]) {
  const joined = messages.map((message) => message.text).join(' ');
  const joinedLower = joined.toLowerCase();
  const uniqueAuthors = new Set(messages.map((message) => message.author.toLowerCase())).size;
  const exclamationCount = countRegexMatches(joined, /!/g);
  const questionCount = countRegexMatches(joined, /\?/g);
  const uppercaseWords = countRegexMatches(joined, /\b[A-ZÁÉÍÓÚÑ]{3,}\b/g);
  const laughterCount = countRegexMatches(joinedLower, /\b(jaj+a+|xd+|lmao|lol|omg|uff|goool|gol)\b/g);
  const toxicityHits = countRegexMatches(
    joinedLower,
    /\b(hdp|puta|puto|mierda|gilipollas|idiota|imbecil|subnormal|retard|asco|tonto|payaso)\b/g,
  );
  const hypeHits = countRegexMatches(joinedLower, /\b(vamos|goool|gol|epico|épico|locura|brutal|god|gg|lets go|let's go|vamosss|uf)\b/g);

  const activityBase = Math.min(30, messages.length * 2.5 + uniqueAuthors * 1.5);
  const hypeScore = normalizeScore(
    activityBase + exclamationCount * 2 + uppercaseWords * 3 + laughterCount * 4 + hypeHits * 10 + questionCount * 1,
  );
  const toxicityScore = normalizeScore(
    toxicityHits * 12 + uppercaseWords * 1.5 + exclamationCount * 1 + Math.max(0, uniqueAuthors - 3) * 1,
  );

  return { hypeScore, toxicityScore };
}

export function computeAudienceInsights(messages: ChatMessage[]): AudienceInsights {
  const authorCounts = new Map<string, number>();
  const mentionCounts = new Map<string, number>();
  const interactionCounts = new Map<string, number>();
  const mentionRegex = /@([\p{L}\p{N}_]{2,25})/gu;

  for (const message of messages) {
    const author = message.author.trim();
    authorCounts.set(author, (authorCounts.get(author) ?? 0) + 1);

    const targets = new Set<string>();
    for (const match of message.text.matchAll(mentionRegex)) {
      const target = (match[1] ?? '').trim();
      if (!target) continue;
      targets.add(target);
    }

    for (const target of targets) {
      mentionCounts.set(target, (mentionCounts.get(target) ?? 0) + 1);
      const key = `${author}||${target}`;
      interactionCounts.set(key, (interactionCounts.get(key) ?? 0) + 1);
    }
  }

  const activeUsers = new Set([...authorCounts.keys()].map((user) => user.toLowerCase())).size;

  const topUsers = [...authorCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([user, count]) => ({ user, messages: count }));

  const topMentionTargets = [...mentionCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, count]) => ({ name, count }));

  const topInteractions = [...interactionCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([key, count]) => {
      const [from, to] = key.split('||');
      return { from, to, count };
    });

  return { activeUsers, topUsers, topMentionTargets, topInteractions };
}
