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
    why: string;
  }>;
  closestStreamer?: {
    name: string;
    score: number; // 0..100
    why: string;
  };
};

export type AudienceInsights = {
  activeUsers: number;
  topUsers: Array<{ user: string; messages: number }>;
  topMentionTargets: Array<{ name: string; count: number }>;
  topInteractions: Array<{ from: string; to: string; count: number }>;
};

export type ChatState = {
  summary: string;
  topic: string;
  opinion: string;
  mentions: string[];
  /**
   * Etiquetas "persistentes" del chat (top 3-4), con puntuación 0-100.
   * Se suavizan en el tiempo para que no cambien cada pocos segundos.
   */
  tags: Array<{ tag: string; score: number }>;
  /**
   * Comparación segura y determinista: arquetipos + (opcional) streamer de referencia
   * SOLO dentro de una allowlist (para evitar ofensas / alucinaciones).
   */
  styleMatch?: StyleMatch;
  /**
   * Insights deterministas útiles para el streamer (sin LLM):
   * actividad de usuarios, menciones e interacciones @.
   */
  audience?: AudienceInsights;
  toxicityLevel: number; // 0 to 100
  hypeLevel: number; // 0 to 100
  sentiment: 'positive' | 'neutral' | 'negative' | 'mixed';
  category:
    | 'calmado'
    | 'participativo'
    | 'hype'
    | 'caótico'
    | 'tóxico'
    | 'spam intenso'
    | 'dividido'
    | 'aburrido'
    | 'muy implicado';
};

export type BotFilterConfig = {
  enabled: boolean;
  /** Bloquea autores conocidos (nightbot, streamelements, etc.) */
  blockKnownBots: boolean;
  /** Bloquea nombres que acaben en "bot" si además parecen promo/anuncio */
  blockBotLikeNames: boolean;
  /** Bloquea mensajes con enlaces */
  blockLinks: boolean;
  /** Bloquea keywords tipo promo/giveaway */
  blockPromoKeywords: boolean;
  /** Keywords extra de promo (minúsculas) */
  promoKeywords: string[];
  /** Denylist de autores (case-insensitive) */
  authorDenylist: string[];
  /** Allowlist de autores (si está aquí, NO se filtra aunque cumpla reglas) */
  authorAllowlist: string[];
  /** Regex (strings) para filtrar mensajes (se evalúan de forma segura) */
  messageRegexDenylist: string[];
};

export type UserConfig = {
  version: 1;
  botFilter: BotFilterConfig;
};

export type AppState = {
  isAnalyzing: boolean;
  isModelLoaded: boolean;
  modelLoadingProgress: number;
  modelLoadingText: string;
  chatState: ChatState | null;
  selectedModel: string;
  messageStats: MessageStats;
  error?: string | null;
};

export type ChatMessage = {
  id: string;
  author: string;
  text: string;
  timestamp: number;
};

export type InitModelPayload = {
  model?: string;
};

export type ModelProgressPayload = {
  progress: number;
  text: string;
};

export type MessageStats = {
  receivedTotal: number;
  acceptedTotal: number;
  droppedTotal: number;
  botFilteredTotal: number;
  deduplicatedTotal: number;
  buffered: number;
  lastMessageAt: number | null;
  lastMessagePreview: string;
  lastAnalysisAt: number | null;
  lastBatchSize: number;
};

export type WebLLMMessage = {
  type:
    | 'INIT_MODEL'
    | 'NEW_CHAT_MESSAGE'
    | 'START_ANALYSIS'
    | 'STOP_ANALYSIS'
    | 'GET_STATE'
    | 'RESET_SESSION'
    | 'GET_RAG_CONTEXT'
    | 'GET_CONFIG'
    | 'SET_CONFIG'
    | 'GET_OVERLAY_STATUS'
    | 'ENABLE_OVERLAY'
    | 'DISABLE_OVERLAY'
    | 'OPEN_OPTIONS_PAGE'
    | 'EXPORT_SESSION'
    | 'PING';
  payload?: unknown;
  target?: 'offscreen';
};

export type WebLLMResponse = {
  type: 'STATE_UPDATE' | 'MODEL_PROGRESS' | 'ANALYSIS_RESULT' | 'ERROR';
  payload?: unknown;
};
