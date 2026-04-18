import type {
  ChatCompletion,
  ChatCompletionRequestNonStreaming,
  InitProgressReport,
  MLCEngine,
  ResponseFormat,
} from '@mlc-ai/web-llm';
import { AppState, UserConfig, WebLLMMessage, ChatState, ChatMessage, InitModelPayload, MessageStats } from '../shared/types';
import { computeStyleMatch } from '../shared/chatStyle';
import { analyzeBatchSignals, blendScore, computeAudienceInsights } from '../shared/chatSignals';
import { createDefaultUserConfig, compileDenyRegexList, isLikelyBotMessage } from '../shared/botFilter';
import { extractResponseText, parseModelJsonPayload } from '../shared/modelResponse';

let engine: MLCEngine | null = null;
let isAnalyzing = false;
let isModelLoaded = false;
let currentModel = 'Llama-3.2-3B-Instruct-q4f16_1-MLC';
let chatBuffer: ChatMessage[] = [];
let accumulatedSummary = '';
let lastTopic = '';
let recentMessages = new Map<string, number>();
let persistentTagScores = new Map<string, number>();

const MAX_BUFFER_SIZE = 50;
const ANALYSIS_INTERVAL_MS = 7000;
const MIN_ANALYSIS_GAP_MS = 4000;
const TARGET_BATCH_SIZE = 8;
const DEDUPE_WINDOW_MS = 12000;
const RAG_TOP_K = 4;
const MAX_CHAT_TEXT_CHARS = 3500;
const MAX_ACCUMULATED_SUMMARY_CHARS = 600;

let userConfig: UserConfig = createDefaultUserConfig();
let compiledDenyRegex: RegExp[] = [];
let webllmModulePromise: Promise<typeof import('@mlc-ai/web-llm')> | null = null;

async function loadWebLLMModule() {
  if (!webllmModulePromise) {
    webllmModulePromise = import('@mlc-ai/web-llm');
  }
  return await webllmModulePromise;
}

function applyUserConfig(next: UserConfig) {
  if (!next || next.version !== 1) return;
  userConfig = next;
  compiledDenyRegex = compileDenyRegexList(next.botFilter.messageRegexDenylist ?? []);
}

// Carga inicial de config desde el service worker
try {
  void chrome.runtime.sendMessage({ type: 'GET_CONFIG' } satisfies WebLLMMessage).then((cfg) => {
    if (cfg && typeof cfg === 'object') {
      applyUserConfig(cfg as UserConfig);
    }
  });
} catch {
  // ignore
}
let analysisTimer: ReturnType<typeof setInterval> | null = null;
let isAnalysisInFlight = false;
let lastAnalysisStartedAt = 0;
let messageStats: MessageStats = {
  receivedTotal: 0,
  acceptedTotal: 0,
  droppedTotal: 0,
  botFilteredTotal: 0,
  deduplicatedTotal: 0,
  buffered: 0,
  lastMessageAt: null,
  lastMessagePreview: '',
  lastAnalysisAt: null,
  lastBatchSize: 0,
};

const CHAT_ANALYSIS_SCHEMA = JSON.stringify({
  type: 'object',
  properties: {
    summary: { type: 'string' },
    topic: { type: 'string' },
    opinion: { type: 'string' },
    mentions: {
      type: 'array',
      items: { type: 'string' },
      maxItems: 8,
    },
    tags: {
      type: 'array',
      maxItems: 6,
      items: {
        type: 'object',
        properties: {
          tag: { type: 'string' },
          // number en vez de integer para evitar problemas de constrained decoding (p.ej. 70.0)
          score: { type: 'number', minimum: 0, maximum: 100 },
        },
        required: ['tag', 'score'],
      },
    },
    toxicityLevel: { type: 'number', minimum: 0, maximum: 100 },
    hypeLevel: { type: 'number', minimum: 0, maximum: 100 },
    // Dejar strings libres para evitar fallos de gramática con enums. Normalizamos luego.
    sentiment: { type: 'string' },
    category: { type: 'string' },
  },
  required: ['summary', 'topic', 'opinion', 'mentions', 'tags', 'toxicityLevel', 'hypeLevel', 'sentiment', 'category'],
});

const SYSTEM_PROMPT = `Eres un analizador profesional en tiempo real del chat de un streamer.
Tu objetivo es analizar los mensajes recientes del chat teniendo en cuenta el resumen acumulado anterior (si sigue siendo relevante).
Responde SIEMPRE en espanol.
Ademas de resumir, debes generar una "opinion" muy corta (una frase), graciosa, ironica o vacilona sobre la gente que esta hablando en el chat. Se un poco "amigo de bar" o un espectador mas que se rie de lo que pasa.
Si el chat menciona a una persona, streamer, jugador, equipo, juego, evento o tema concreto, incluyelo en "mentions".
Si no hay menciones claras, devuelve un array vacio en "mentions".
Ademas, devuelve "tags" (max 6) con etiquetas cortas del estilo del chat y una puntuacion 0-100.
Ejemplos de etiquetas: "sarcasmo", "humor negro", "memes", "troleo", "debate", "drama", "fanboys", "spam", "hype", "bait", "nostalgia", "critica", "buen rollo".
Si detectas un cambio claro de tema respecto al resumen/tema anterior, ACTUALIZA el tema y reescribe el resumen para el nuevo tema (no te quedes pegado al tema anterior).
Devuelve tu analisis ESTRICTAMENTE en JSON con este esquema:
{
  "summary": "Resumen breve en espanol",
  "topic": "Tema principal en espanol",
  "opinion": "Una frase corta, graciosa y vacilona sobre el chat actual",
  "mentions": ["Nombre o tema mencionado"],
  "tags": [{"tag":"sarcasmo","score":70}],
  "toxicityLevel": 0-100,
  "hypeLevel": 0-100,
  "sentiment": "positive" | "neutral" | "negative" | "mixed",
  "category": "calmado" | "participativo" | "hype" | "caótico" | "tóxico" | "spam intenso" | "dividido" | "aburrido" | "muy implicado"
}
No devuelvas nada fuera del objeto JSON.`;

const SPANISH_STOPWORDS = new Set([
  'a', 'al', 'algo', 'algunas', 'algunos', 'ante', 'antes', 'como', 'con', 'contra', 'cual', 'cuando', 'de', 'del',
  'desde', 'donde', 'dos', 'el', 'ella', 'ellas', 'ellos', 'en', 'entre', 'era', 'eres', 'es', 'esa', 'esas', 'ese',
  'eso', 'esos', 'esta', 'estaba', 'estais', 'estamos', 'estan', 'estar', 'estas', 'este', 'esto', 'estos', 'fue',
  'ha', 'han', 'hay', 'la', 'las', 'le', 'les', 'lo', 'los', 'mas', 'me', 'mi', 'mis', 'mucho', 'muy', 'no', 'nos',
  'o', 'otra', 'otros', 'para', 'pero', 'por', 'porque', 'que', 'se', 'si', 'sin', 'sobre', 'su', 'sus', 'te', 'tiene',
  'tienen', 'tu', 'tus', 'un', 'una', 'uno', 'unos', 'unas', 'y', 'ya',
]);

function tokenizeForTopic(text: string) {
  return text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !SPANISH_STOPWORDS.has(t));
}

function jaccardSimilarity(aTokens: string[], bTokens: string[]) {
  const a = new Set(aTokens);
  const b = new Set(bTokens);
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function isTopicShiftLikely(previous: string, current: string) {
  const prevTokens = tokenizeForTopic(previous).slice(0, 60);
  const currTokens = tokenizeForTopic(current).slice(0, 80);
  // Si no había contexto real todavía, no podemos afirmar “cambio de tema”.
  if (prevTokens.length < 8) return false;
  const sim = jaccardSimilarity(prevTokens, currTokens);
  return sim < 0.08 && currTokens.length >= 10;
}

function normalizeTagScore(value: number) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function updatePersistentTags(batchTags: Array<{ tag: string; score: number }>) {
  // decay
  for (const [tag, score] of persistentTagScores.entries()) {
    const decayed = score * 0.9;
    if (decayed < 4) {
      persistentTagScores.delete(tag);
    } else {
      persistentTagScores.set(tag, decayed);
    }
  }

  for (const item of batchTags) {
    const tag = item.tag.trim().toLowerCase();
    if (!tag) continue;
    const prev = persistentTagScores.get(tag) ?? 0;
    // suma suavizada
    persistentTagScores.set(tag, Math.min(100, prev + item.score * 0.55));
  }

  return [...persistentTagScores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([tag, score]) => ({ tag, score: normalizeTagScore(score) }));
}

function broadcastState(payload: Partial<AppState>) {
  chrome.runtime.sendMessage({ type: 'STATE_UPDATE', payload });
}

function broadcastProgress(report: InitProgressReport) {
  chrome.runtime.sendMessage({
    type: 'MODEL_PROGRESS',
    payload: {
      progress: report.progress,
      text: report.text,
    },
  });
}

function updateMessageStats(partial: Partial<MessageStats>) {
  messageStats = {
    ...messageStats,
    ...partial,
    buffered: chatBuffer.length,
  };
  broadcastState({ messageStats });
}

function cleanupRecentMessages(now: number) {
  for (const [key, timestamp] of recentMessages.entries()) {
    if (now - timestamp > DEDUPE_WINDOW_MS) {
      recentMessages.delete(key);
    }
  }
}

function sanitizeChatText(text: string) {
  return text
    .replace(/\p{Extended_Pictographic}/gu, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/(.)\1{4,}/g, '$1$1$1')
    .replace(/([!?.,])\1{3,}/g, '$1$1$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildChatText(messages: ChatMessage[]) {
  // Mantiene mensajes recientes pero limita el tamaño total para no reventar el contexto.
  // Esto ayuda especialmente en modelos pequeños (1B-3B).
  const lines: string[] = [];
  let total = 0;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    const line = `[${m.author}]: ${m.text}`;
    if (total + line.length + 1 > MAX_CHAT_TEXT_CHARS && lines.length > 0) {
      break;
    }
    lines.push(line);
    total += line.length + 1;
  }
  return lines.reverse().join('\n');
}

async function getRagContext(query: string) {
  try {
    const response = await chrome.runtime.sendMessage({
      type: 'GET_RAG_CONTEXT',
      payload: { query, topK: RAG_TOP_K },
    } satisfies WebLLMMessage);

    if (!response || typeof response !== 'object') {
      return { contextText: '' };
    }
    const data = response as Record<string, unknown>;
    return {
      contextText: typeof data.contextText === 'string' ? data.contextText : '',
    };
  } catch {
    return { contextText: '' };
  }
}

function sanitizeChatMessage(message: ChatMessage): ChatMessage | null {
  const author = sanitizeChatText(message.author);
  const text = sanitizeChatText(message.text);

  if (!author || !text || text.length < 2) {
    return null;
  }

  return {
    ...message,
    author,
    text: text.slice(0, 280),
  };
}

function recordIncomingMessage(message: ChatMessage) {
  const now = Date.now();
  cleanupRecentMessages(now);
  updateMessageStats({ receivedTotal: messageStats.receivedTotal + 1 });

  const sanitized = sanitizeChatMessage(message);
  if (!sanitized) {
    updateMessageStats({ droppedTotal: messageStats.droppedTotal + 1 });
    return;
  }

  if (isLikelyBotMessage(sanitized.author, sanitized.text, userConfig.botFilter, compiledDenyRegex)) {
    updateMessageStats({
      droppedTotal: messageStats.droppedTotal + 1,
      botFilteredTotal: messageStats.botFilteredTotal + 1,
    });
    return;
  }

  const dedupeKey = `${sanitized.author.toLowerCase()}::${sanitized.text.toLowerCase()}`;
  const lastSeen = recentMessages.get(dedupeKey);
  if (lastSeen && now - lastSeen < DEDUPE_WINDOW_MS) {
    recentMessages.set(dedupeKey, now);
    updateMessageStats({
      droppedTotal: messageStats.droppedTotal + 1,
      deduplicatedTotal: messageStats.deduplicatedTotal + 1,
    });
    return;
  }

  recentMessages.set(dedupeKey, now);
  chatBuffer.push(sanitized);
  if (chatBuffer.length > MAX_BUFFER_SIZE) {
    chatBuffer.shift();
  }

  updateMessageStats({
    acceptedTotal: messageStats.acceptedTotal + 1,
    lastMessageAt: sanitized.timestamp,
    lastMessagePreview: `${sanitized.author}: ${sanitized.text}`.slice(0, 100),
  });

  if (
    isAnalyzing &&
    !isAnalysisInFlight &&
    chatBuffer.length >= TARGET_BATCH_SIZE &&
    now - lastAnalysisStartedAt >= MIN_ANALYSIS_GAP_MS
  ) {
    void analyzeChat();
  }
}

function normalizeChatState(raw: unknown): ChatState | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }

  const data = raw as Record<string, unknown>;
  const summary = typeof data.summary === 'string' ? data.summary.trim() : '';
  const topic = typeof data.topic === 'string' ? data.topic.trim() : '';
  const opinion = typeof data.opinion === 'string' ? data.opinion.trim() : 'Sin opinión por ahora.';
  const mentions = Array.isArray(data.mentions)
    ? data.mentions.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean).slice(0, 8)
    : [];
  const tagsRaw = Array.isArray(data.tags) ? data.tags : [];
  const batchTags = tagsRaw
    .map((item) => {
      if (typeof item === 'string') {
        return { tag: item.trim(), score: 60 };
      }
      if (!item || typeof item !== 'object') return null;
      const obj = item as Record<string, unknown>;
      const tag = typeof obj.tag === 'string' ? obj.tag.trim() : '';
      const scoreRaw = typeof obj.score === 'number' ? obj.score : Number(obj.score ?? 0);
      if (!tag || Number.isNaN(scoreRaw)) return null;
      return { tag, score: normalizeTagScore(scoreRaw) };
    })
    .filter(Boolean) as Array<{ tag: string; score: number }>;

  const persistentTags = updatePersistentTags(batchTags);
  const sentiment = typeof data.sentiment === 'string' ? data.sentiment : 'neutral';
  const category = typeof data.category === 'string' ? data.category : 'calmado';
  const toxicityLevel = typeof data.toxicityLevel === 'number' ? data.toxicityLevel : Number(data.toxicityLevel ?? 0);
  const hypeLevel = typeof data.hypeLevel === 'number' ? data.hypeLevel : Number(data.hypeLevel ?? 0);

  if (!summary || !topic || Number.isNaN(toxicityLevel) || Number.isNaN(hypeLevel)) {
    return null;
  }

  return {
    summary,
    topic,
    opinion,
    mentions,
    tags: persistentTags,
    sentiment: ['positive', 'neutral', 'negative', 'mixed'].includes(sentiment) ? sentiment as ChatState['sentiment'] : 'neutral',
    category: ['calmado', 'participativo', 'hype', 'caótico', 'tóxico', 'spam intenso', 'dividido', 'aburrido', 'muy implicado'].includes(category)
      ? category as ChatState['category']
      : 'calmado',
    toxicityLevel: Math.max(0, Math.min(100, Math.round(toxicityLevel))),
    hypeLevel: Math.max(0, Math.min(100, Math.round(hypeLevel))),
  };
}

async function initModel(modelName: string) {
  if (engine) {
    engine = null;
  }
  isModelLoaded = false;
  currentModel = modelName;
  broadcastState({
    isModelLoaded: false,
    modelLoadingProgress: 0,
    modelLoadingText: 'Inicializando WebGPU...',
    selectedModel: currentModel,
    error: null,
  });

  try {
    const { CreateMLCEngine } = await loadWebLLMModule();
    engine = await CreateMLCEngine(modelName, {
      initProgressCallback: broadcastProgress,
    });
    isModelLoaded = true;
    broadcastState({
      isModelLoaded: true,
      modelLoadingProgress: 1,
      modelLoadingText: 'Modelo listo',
      selectedModel: currentModel,
      error: null,
    });
  } catch (error: unknown) {
    console.error('Error initializing WebLLM:', error);
    broadcastState({
      isModelLoaded: false,
      modelLoadingProgress: 0,
      modelLoadingText: 'Error cargando el modelo',
      error: error instanceof Error ? error.message : 'Unknown WebLLM error',
    });
  }
}

async function analyzeChat() {
  if (!engine || !isAnalyzing || chatBuffer.length === 0 || isAnalysisInFlight) return;

  isAnalysisInFlight = true;
  lastAnalysisStartedAt = Date.now();
  const messagesToAnalyze = [...chatBuffer];
  chatBuffer = [];
  updateMessageStats({ lastBatchSize: messagesToAnalyze.length });

  const chatText = buildChatText(messagesToAnalyze);
  const hasPriorContext = Boolean(lastTopic || accumulatedSummary);
  const topicShiftLikely = hasPriorContext
    ? isTopicShiftLikely(`${lastTopic} ${accumulatedSummary}`.trim(), chatText)
    : false;
  const ragQuery = (!hasPriorContext || topicShiftLikely ? chatText : `${lastTopic} ${accumulatedSummary}\n${chatText}`).trim();
  const rag = await getRagContext(ragQuery);
  const contextForPrompt = topicShiftLikely ? '' : accumulatedSummary;
  const shiftHint = topicShiftLikely
    ? '\\n\\nIMPORTANTE: Si el contexto anterior no aplica al chat reciente, ignóralo y rehace tema+resumen SOLO con el chat reciente.'
    : '';
  const startHint = !hasPriorContext
    ? '\\n\\nIMPORTANTE: Primera lectura de esta sesión. Define tema+resumen SOLO con el chat reciente, sin mencionar “cambios de tema”.'
    : '';

  const memoryBlock = hasPriorContext && rag.contextText
    ? `\\n\\nMemoria recuperada del historial (puede ser relevante, ignórala si no aplica):\\n${rag.contextText}`
    : '';

  const userPrompt =
    `Tema anterior: ${hasPriorContext ? (lastTopic || 'Ninguno') : 'N/A'}` +
    `\\nResumen anterior: ${hasPriorContext ? (contextForPrompt || 'Ninguno') : 'N/A'}` +
    `${shiftHint}${startHint}` +
    `${memoryBlock}` +
    `\\n\\nChat reciente:\\n${chatText}` +
    `\\n\\nGenera el analisis JSON en espanol.`;

  try {
    const baseArgs: ChatCompletionRequestNonStreaming = {
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ],
    };

    const runCompletion = async (responseFormat?: ResponseFormat): Promise<ChatCompletion> => {
      if (!engine) throw new Error('Engine not ready');
      return await engine.chat.completions.create(
        responseFormat ? { ...baseArgs, response_format: responseFormat } : baseArgs,
      );
    };

    // Constrained decoding a veces falla con algunos modelos/tokenizers (“Grammar matcher…”).
    // Estrategia pro: schema -> json_only -> sin constraints, y parse defensivo.
    let response: ChatCompletion;
    try {
      response = await runCompletion({ type: 'json_object', schema: CHAT_ANALYSIS_SCHEMA });
    } catch (e1) {
      const msg = e1 instanceof Error ? e1.message : String(e1);
      if (msg.includes('Grammar matcher rejected')) {
        try {
          response = await runCompletion({ type: 'json_object' });
        } catch {
          response = await runCompletion();
        }
      } else {
        throw e1;
      }
    }

    const content = extractResponseText(response.choices[0]?.message?.content);
    if (content) {
      const parsed = normalizeChatState(parseModelJsonPayload(content));
      if (!parsed) {
        throw new Error('La respuesta del modelo no cumple el esquema esperado');
      }
      const heuristicSignals = analyzeBatchSignals(messagesToAnalyze);
      parsed.hypeLevel = blendScore(parsed.hypeLevel, heuristicSignals.hypeScore);
      parsed.toxicityLevel = blendScore(parsed.toxicityLevel, heuristicSignals.toxicityScore);

      // Normalización "equitativa": si la suma supera el 100%, escalamos ambos proporcionalmente.
      // Esto evita que el usuario vea un 70% de hype y un 70% de toxicidad a la vez (140% total).
      const totalScore = parsed.hypeLevel + parsed.toxicityLevel;
      if (totalScore > 100) {
        const factor = 100 / totalScore;
        parsed.hypeLevel = Math.round(parsed.hypeLevel * factor);
        parsed.toxicityLevel = Math.round(parsed.toxicityLevel * factor);
      }

      parsed.styleMatch = computeStyleMatch({
        tags: parsed.tags,
        hypeLevel: parsed.hypeLevel,
        toxicityLevel: parsed.toxicityLevel,
      });
      parsed.audience = computeAudienceInsights(messagesToAnalyze);
      accumulatedSummary = parsed.summary.slice(0, MAX_ACCUMULATED_SUMMARY_CHARS);
      lastTopic = parsed.topic;
      updateMessageStats({ lastAnalysisAt: Date.now() });
      broadcastState({ chatState: parsed, error: null });
    }
  } catch (error) {
    console.error('Analysis failed:', error);
    broadcastState({
      error: error instanceof Error ? error.message : 'Fallo desconocido analizando el chat',
    });
  } finally {
    isAnalysisInFlight = false;
  }
}

function startAnalysis() {
  if (!isAnalyzing) {
    isAnalyzing = true;
    broadcastState({ isAnalyzing: true, error: null });
    void analyzeChat();
    analysisTimer = setInterval(analyzeChat, ANALYSIS_INTERVAL_MS);
  }
}

function stopAnalysis() {
  if (isAnalyzing) {
    isAnalyzing = false;
    broadcastState({ isAnalyzing: false });
    if (analysisTimer) {
      clearInterval(analysisTimer);
      analysisTimer = null;
    }
  }
}

function resetSession() {
  chatBuffer = [];
  accumulatedSummary = '';
  lastTopic = '';
  recentMessages = new Map<string, number>();
  persistentTagScores = new Map<string, number>();
  messageStats = {
    receivedTotal: 0,
    acceptedTotal: 0,
    droppedTotal: 0,
    botFilteredTotal: 0,
    deduplicatedTotal: 0,
    buffered: 0,
    lastMessageAt: null,
    lastMessagePreview: '',
    lastAnalysisAt: null,
    lastBatchSize: 0,
  };
  broadcastState({
    chatState: null,
    isAnalyzing,
    isModelLoaded,
    selectedModel: currentModel,
    messageStats,
    error: null,
  });
}

chrome.runtime.onMessage.addListener((message: WebLLMMessage, _sender, sendResponse) => {
  if (message.target !== 'offscreen') {
    return;
  }

  // Responder a PING para confirmar que el documento está listo
  if (message.type === 'PING') {
    sendResponse({ status: 'PONG' });
    return true;
  }

  if (message.type === 'SET_CONFIG') {
    const cfg = message.payload as UserConfig | undefined;
    if (cfg && typeof cfg === 'object') {
      applyUserConfig(cfg);
    }
    sendResponse?.({ status: 'ok' });
    return true;
  }

  if (message.type === 'INIT_MODEL') {
    const initPayload = message.payload as InitModelPayload | undefined;
    initModel(initPayload?.model || currentModel);
  } else if (message.type === 'NEW_CHAT_MESSAGE') {
    const chatMessage = message.payload as ChatMessage | undefined;
    if (!chatMessage) {
      return;
    }
    recordIncomingMessage(chatMessage);
  } else if (message.type === 'START_ANALYSIS') {
    startAnalysis();
  } else if (message.type === 'STOP_ANALYSIS') {
    stopAnalysis();
  } else if (message.type === 'RESET_SESSION') {
    resetSession();
  } else if (message.type === 'GET_STATE') {
    broadcastState({
      isAnalyzing,
      isModelLoaded,
      selectedModel: currentModel,
      chatState: accumulatedSummary
        ? {
            summary: accumulatedSummary,
            topic: lastTopic || '...',
            opinion: 'Dándole vueltas a lo que dicen...',
            mentions: [],
            tags: [...persistentTagScores.entries()]
              .sort((a, b) => b[1] - a[1])
              .slice(0, 4)
              .map(([tag, score]) => ({ tag, score: Math.max(0, Math.min(100, Math.round(score))) })),
            styleMatch: undefined,
            audience: undefined,
            toxicityLevel: 0,
            hypeLevel: 0,
            sentiment: 'neutral',
            category: 'calmado',
          }
        : null,
      messageStats,
    });
  }
});
