export type ChatArchetypeId =
  | 'modo_estadio'
  | 'memes_internos'
  | 'debate_encendido'
  | 'sarcasmo_ironia'
  | 'humor_negro_pg13'
  | 'roleo_lore'
  | 'critica_analitico'
  | 'spam_caos'
  | 'buen_rollo'
  | 'drama_bait';

export type StyleMatch = {
  archetypes: Array<{
    id: ChatArchetypeId;
    name: string;
    score: number; // 0..100
    why: string; // frase segura
  }>;
  closestStreamer?: {
    name: string;
    score: number; // 0..100
    why: string; // frase segura
  };
};

type ArchetypeProfile = {
  id: ChatArchetypeId;
  name: string;
  // tags esperadas (minúsculas)
  tagWeights: Record<string, number>;
  target?: {
    hype?: [number, number];
    toxicity?: [number, number];
  };
};

type StreamerProfile = {
  name: string;
  archetypes: ChatArchetypeId[];
  tagBias?: Record<string, number>;
  // frase segura (no insultos) para usar como explicación base
  vibe: string;
};

const ARCHETYPES: ArchetypeProfile[] = [
  {
    id: 'modo_estadio',
    name: 'Modo estadio',
    tagWeights: { hype: 1.0, 'vamos': 0.6, emotes: 0.5, spam: 0.4, 'buen rollo': 0.2 },
    target: { hype: [55, 100], toxicity: [0, 55] },
  },
  {
    id: 'memes_internos',
    name: 'Memes internos',
    tagWeights: { memes: 1.0, 'memes internos': 1.0, copypasta: 0.7, nostalgia: 0.4, sarcasmo: 0.2 },
    target: { hype: [20, 85], toxicity: [0, 70] },
  },
  {
    id: 'debate_encendido',
    name: 'Debate encendido',
    tagWeights: { debate: 1.0, 'opinión': 0.6, critica: 0.4, drama: 0.3 },
    target: { hype: [15, 70], toxicity: [10, 75] },
  },
  {
    id: 'sarcasmo_ironia',
    name: 'Sarcasmo / ironía',
    tagWeights: { sarcasmo: 1.0, ironia: 0.9, 'doble sentido': 0.5, troleo: 0.3, memes: 0.2 },
    target: { hype: [10, 75], toxicity: [0, 70] },
  },
  {
    id: 'humor_negro_pg13',
    name: 'Humor negro (PG-13)',
    tagWeights: { 'humor negro': 1.0, humor: 0.4, sarcasmo: 0.3, edgy: 0.3 },
    target: { hype: [10, 75], toxicity: [0, 70] },
  },
  {
    id: 'roleo_lore',
    name: 'Roleo / lore',
    tagWeights: { roleo: 1.0, lore: 1.0, historia: 0.5, personajes: 0.4, memes: 0.2 },
    target: { hype: [10, 70], toxicity: [0, 60] },
  },
  {
    id: 'critica_analitico',
    name: 'Crítica / analítico',
    tagWeights: { critica: 1.0, analisis: 0.8, 'datos': 0.4, debate: 0.3 },
    target: { hype: [0, 55], toxicity: [0, 65] },
  },
  {
    id: 'spam_caos',
    name: 'Spam / caos',
    tagWeights: { spam: 1.0, caos: 0.9, flood: 0.7, emotes: 0.4, bait: 0.3 },
    target: { hype: [40, 100], toxicity: [0, 85] },
  },
  {
    id: 'buen_rollo',
    name: 'Buen rollo',
    tagWeights: { 'buen rollo': 1.0, apoyo: 0.6, wholesome: 0.6, hype: 0.3 },
    target: { hype: [10, 80], toxicity: [0, 35] },
  },
  {
    id: 'drama_bait',
    name: 'Drama / bait',
    tagWeights: { drama: 1.0, bait: 0.8, salseo: 0.7, debate: 0.3 },
    target: { hype: [20, 90], toxicity: [10, 90] },
  },
];

// Importante: perfiles neutros (sin descalificar).
export const DEFAULT_ALLOWED_STREAMERS: StreamerProfile[] = [
  { name: 'Ibai', archetypes: ['modo_estadio', 'buen_rollo', 'memes_internos'], vibe: 'comunidad masiva y ambiente de evento' },
  { name: 'Rubius', archetypes: ['memes_internos', 'sarcasmo_ironia'], vibe: 'mucho meme y humor rápido' },
  { name: 'Auronplay', archetypes: ['sarcasmo_ironia', 'memes_internos', 'debate_encendido'], vibe: 'humor irónico y charla intensa' },
  { name: 'IlloJuan', archetypes: ['memes_internos', 'sarcasmo_ironia', 'buen_rollo'], vibe: 'memes y complicidad con la comunidad' },
  { name: 'TheGrefg', archetypes: ['modo_estadio', 'spam_caos', 'memes_internos'], vibe: 'energía alta y momentos de hype' },
  { name: 'ElXokas', archetypes: ['debate_encendido', 'critica_analitico'], vibe: 'chat opinador, mucha discusión y análisis' },
  { name: 'Alexelcapo', archetypes: ['critica_analitico', 'memes_internos'], vibe: 'comentario constante y humor de comunidad' },
  { name: 'DjMaRiiO', archetypes: ['modo_estadio', 'spam_caos', 'memes_internos'], vibe: 'ritmo rápido, chat de partido' },
  { name: 'Mixwell', archetypes: ['critica_analitico', 'modo_estadio'], vibe: 'competitivo y análisis en directo' },
  { name: 'BaityBait', archetypes: ['critica_analitico', 'sarcasmo_ironia', 'debate_encendido'], vibe: 'opinión y análisis con ironía' },
  { name: 'Knekro', archetypes: ['modo_estadio', 'spam_caos'], vibe: 'mucho ritmo y participación' },
  { name: 'LUZU_TV', archetypes: ['buen_rollo', 'memes_internos'], vibe: 'tono cercano y comunidad fiel' },
  { name: 'Gerard Romero', archetypes: ['debate_encendido', 'drama_bait'], vibe: 'actualidad y debate continuo' },
  { name: 'ElChiringuitoTV', archetypes: ['modo_estadio', 'debate_encendido', 'spam_caos'], vibe: 'chat de fútbol, debate y espectáculo' },
];

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v));
}

function clamp100(v: number) {
  return Math.max(0, Math.min(100, Math.round(v)));
}

function rangeFit(value: number, range?: [number, number]) {
  if (!range) return 1;
  const [min, max] = range;
  if (value >= min && value <= max) return 1;
  // caída suave fuera del rango
  const dist = value < min ? min - value : value - max;
  return clamp01(1 - dist / 60);
}

function safeWhyFromTags(tagNames: string[]) {
  const safe = tagNames
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 3);
  if (safe.length === 0) return 'por el tono y la dinámica del chat';
  if (safe.length === 1) return `por el toque de “${safe[0]}”`;
  if (safe.length === 2) return `por el combo “${safe[0]}” + “${safe[1]}”`;
  return `por el combo “${safe[0]}” + “${safe[1]}” + “${safe[2]}”`;
}

export function computeStyleMatch(input: {
  tags?: Array<{ tag: string; score: number }>;
  hypeLevel?: number;
  toxicityLevel?: number;
  allowedStreamers?: StreamerProfile[];
}): StyleMatch {
  const tags = (input.tags ?? [])
    .map((t) => ({ tag: t.tag.trim().toLowerCase(), score: clamp100(t.score) }))
    .filter((t) => t.tag.length > 0);
  const hype = clamp100(input.hypeLevel ?? 0);
  const tox = clamp100(input.toxicityLevel ?? 0);
  const allowed = input.allowedStreamers ?? DEFAULT_ALLOWED_STREAMERS;

  const tagScoreByName = new Map<string, number>(tags.map((t) => [t.tag, t.score]));
  const topTagNames = tags.sort((a, b) => b.score - a.score).slice(0, 3).map((t) => t.tag);

  const archetypeScores = ARCHETYPES.map((profile) => {
    let weighted = 0;
    let weightSum = 0;
    for (const [tag, w] of Object.entries(profile.tagWeights)) {
      weightSum += w;
      const v = (tagScoreByName.get(tag) ?? 0) / 100;
      weighted += v * w;
    }
    const tagComponent = weightSum > 0 ? weighted / weightSum : 0;
    const hypeFit = rangeFit(hype, profile.target?.hype);
    const toxFit = rangeFit(tox, profile.target?.toxicity);
    const fit = (hypeFit + toxFit) / 2;
    const score = clamp100((tagComponent * 0.75 + fit * 0.25) * 100);
    return {
      id: profile.id,
      name: profile.name,
      score,
      why: safeWhyFromTags(topTagNames),
    };
  })
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  // Streamer match: determinista, solo allowlist, umbral alto para evitar comparaciones forzadas.
  const bestArchetypeIds = new Set(archetypeScores.map((a) => a.id));
  const streamerCandidates = allowed
    .map((s) => {
      // base: máxima puntuación entre arquetipos del streamer
      const base = Math.max(
        ...s.archetypes.map((id) => archetypeScores.find((a) => a.id === id)?.score ?? 0),
        0,
      );
      // afinidad: cuántos arquetipos top comparte
      const overlap = s.archetypes.filter((a) => bestArchetypeIds.has(a)).length;
      const overlapBonus = overlap * 6;
      const score = clamp100(base + overlapBonus);
      return { name: s.name, score, why: `${s.vibe}; ${safeWhyFromTags(topTagNames)}` };
    })
    .sort((a, b) => b.score - a.score);

  const closest = streamerCandidates[0];
  const closestStreamer =
    closest && closest.score >= 72
      ? { name: closest.name, score: closest.score, why: closest.why }
      : undefined;

  return { archetypes: archetypeScores, closestStreamer };
}
