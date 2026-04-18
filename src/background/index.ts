import { AppState, ChatMessage, ChatState, InitModelPayload, ModelProgressPayload, UserConfig, WebLLMMessage, WebLLMResponse } from '../shared/types';
import { createDefaultUserConfig } from '../shared/botFilter';

const OFFSCREEN_DOCUMENT_PATH = 'offscreen.html';
const APP_STATE_STORAGE_KEY = 'appStateCache';
const SESSION_LOG_STORAGE_KEY = 'sessionLogV1';
const USER_CONFIG_STORAGE_KEY = 'userConfigV1';
// Acceso seguro al storage de la extensión. En MV3, preferimos session para estados temporales,
// pero volvemos a local si session no está disponible (o si el entorno no es de extensión).
const extensionStorage = typeof chrome !== 'undefined' && chrome.storage
  ? (chrome.storage.session ?? chrome.storage.local)
  : null;
const configStorage = typeof chrome !== 'undefined' && chrome.storage ? chrome.storage.local : null;

let creatingPromise: Promise<void> | null = null;
let appStateCache: AppState = {
  isAnalyzing: false,
  isModelLoaded: false,
  modelLoadingProgress: 0,
  modelLoadingText: '',
  chatState: null,
  selectedModel: 'Llama-3.2-3B-Instruct-q4f16_1-MLC',
  messageStats: {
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
  },
  error: null,
};

void restorePersistedState();
void restoreSessionLog();
void restoreUserConfig();

let userConfig: UserConfig = createDefaultUserConfig();

type SessionAnalysisRun = {
  id: string;
  at: number;
  batchSize: number;
  messages: ChatMessage[];
  ai: ChatState;
  statsSnapshot: AppState['messageStats'];
};

type SessionLog = {
  version: 1;
  id: string;
  startedAt: number;
  lastEventAt: number;
  source: { url?: string; platform: 'twitch' | 'youtube' | 'unknown' };
  model: string;
  messages: ChatMessage[];
  pendingMessages: ChatMessage[];
  analysisRuns: SessionAnalysisRun[];
};

let sessionLog: SessionLog = createEmptySession();
let lastLoggedAnalysisAt: number | null = null;
let persistSessionTimer: ReturnType<typeof setTimeout> | null = null;

const SPANISH_STOPWORDS = new Set([
  'a', 'al', 'algo', 'algunas', 'algunos', 'ante', 'antes', 'como', 'con', 'contra', 'cual', 'cuando', 'de', 'del',
  'desde', 'donde', 'dos', 'el', 'ella', 'ellas', 'ellos', 'en', 'entre', 'era', 'eres', 'es', 'esa', 'esas', 'ese',
  'eso', 'esos', 'esta', 'estaba', 'estais', 'estamos', 'estan', 'estar', 'estas', 'este', 'esto', 'estos', 'fue',
  'ha', 'han', 'hay', 'la', 'las', 'le', 'les', 'lo', 'los', 'mas', 'me', 'mi', 'mis', 'mucho', 'muy', 'no', 'nos',
  'o', 'otra', 'otros', 'para', 'pero', 'por', 'porque', 'que', 'se', 'si', 'sin', 'sobre', 'su', 'sus', 'te', 'tiene',
  'tienen', 'tu', 'tus', 'un', 'una', 'uno', 'unos', 'unas', 'y', 'ya',
]);

function tokenizeSpanish(text: string) {
  return text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !SPANISH_STOPWORDS.has(t));
}

function formatAgeMs(ageMs: number) {
  const minutes = Math.round(ageMs / 60000);
  if (minutes < 1) return 'hace <1m';
  if (minutes < 60) return `hace ${minutes}m`;
  const hours = Math.round(minutes / 60);
  return `hace ${hours}h`;
}

function buildRagContext(queryText: string, topK = 4) {
  const runs = sessionLog.analysisRuns.slice(-200);
  if (runs.length === 0) {
    return { items: [], contextText: '' };
  }

  const docs = runs.map((run) => {
    const mentions = (run.ai.mentions ?? []).join(' ');
    const tags = (run.ai.tags ?? []).map((t) => t.tag).join(' ');
    const text = `${run.ai.topic} ${run.ai.summary} ${mentions} ${tags}`.trim();
    const tokens = tokenizeSpanish(text);
    return { run, tokenSet: new Set(tokens) };
  });

  const df = new Map<string, number>();
  for (const doc of docs) {
    for (const t of doc.tokenSet) {
      df.set(t, (df.get(t) ?? 0) + 1);
    }
  }

  const queryTokens = tokenizeSpanish(queryText);
  const queryUnique = [...new Set(queryTokens)].slice(0, 40);
  const N = docs.length;
  const now = Date.now();

  const scored = docs
    .map((doc) => {
      let score = 0;
      for (const qt of queryUnique) {
        if (!doc.tokenSet.has(qt)) continue;
        const dft = df.get(qt) ?? 0;
        // BM25-ish idf (suave)
        const idf = Math.log(1 + (N - dft + 0.5) / (dft + 0.5));
        score += idf;
      }
      const ageMin = (now - doc.run.at) / 60000;
      // un pequeño empuje a lo reciente (sin dominar)
      const recencyBoost = 1 + 0.35 * Math.exp(-ageMin / 30);
      return { doc, score: score * recencyBoost };
    })
    .filter((item) => item.score > 0.2)
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, Math.min(8, topK)));

  const items = scored.map((item) => {
    const { run } = item.doc;
    const summary = (run.ai.summary ?? '').trim().slice(0, 260);
    const topic = (run.ai.topic ?? '').trim().slice(0, 120);
    const mentions = (run.ai.mentions ?? []).slice(0, 4).join(', ');
    const tags = (run.ai.tags ?? []).slice(0, 4).map((t) => t.tag).join(', ');
    const when = formatAgeMs(Date.now() - run.at);
    return {
      id: run.id,
      at: run.at,
      when,
      topic,
      summary,
      mentions,
      tags,
      score: Math.round(item.score * 100) / 100,
    };
  });

  const contextText = items
    .map((item) => {
      const meta = [
        item.when ? `${item.when}` : '',
        item.topic ? `Tema: ${item.topic}` : '',
      ].filter(Boolean).join(' · ');
      const extra = [
        item.mentions ? `Menciones: ${item.mentions}` : '',
        item.tags ? `Tags: ${item.tags}` : '',
      ].filter(Boolean).join(' · ');
      return `- ${meta}\n  Resumen: ${item.summary}${extra ? `\n  ${extra}` : ''}`;
    })
    .join('\n');

  return { items, contextText };
}

async function restorePersistedState() {
  if (!extensionStorage) return;
  try {
    const stored = await extensionStorage.get(APP_STATE_STORAGE_KEY);
    const savedState = stored[APP_STATE_STORAGE_KEY] as Partial<AppState> | undefined;
    if (savedState) {
      appStateCache = { ...appStateCache, ...savedState };
    }
  } catch (error) {
    console.warn('Failed to restore extension state:', error);
  }
}

async function restoreUserConfig() {
  if (!configStorage) return;
  try {
    const stored = await configStorage.get(USER_CONFIG_STORAGE_KEY);
    const saved = stored[USER_CONFIG_STORAGE_KEY] as UserConfig | undefined;
    if (saved && saved.version === 1) {
      userConfig = saved;
    }
  } catch (error) {
    console.warn('Failed to restore user config:', error);
  }
}

async function persistUserConfig() {
  if (!configStorage) return;
  try {
    await configStorage.set({ [USER_CONFIG_STORAGE_KEY]: userConfig });
  } catch (error) {
    console.warn('Failed to persist user config:', error);
  }
}

function createEmptySession(): SessionLog {
  const id = globalThis.crypto?.randomUUID?.() ?? String(Date.now());
  return {
    version: 1,
    id,
    startedAt: Date.now(),
    lastEventAt: Date.now(),
    source: { platform: 'unknown' },
    model: appStateCache.selectedModel,
    messages: [],
    pendingMessages: [],
    analysisRuns: [],
  };
}

function schedulePersistSession() {
  if (persistSessionTimer) return;
  persistSessionTimer = setTimeout(() => {
    persistSessionTimer = null;
    void persistSessionLog();
  }, 700);
}

async function restoreSessionLog() {
  if (!extensionStorage) return;
  try {
    const stored = await extensionStorage.get(SESSION_LOG_STORAGE_KEY);
    const saved = stored[SESSION_LOG_STORAGE_KEY] as SessionLog | undefined;
    if (saved && saved.version === 1) {
      sessionLog = saved;
      lastLoggedAnalysisAt = saved.analysisRuns.at(-1)?.at ?? null;
    }
  } catch (error) {
    console.warn('Failed to restore session log:', error);
  }
}

async function persistSessionLog() {
  if (!extensionStorage) return;
  try {
    await extensionStorage.set({ [SESSION_LOG_STORAGE_KEY]: sessionLog });
  } catch (error) {
    console.warn('Failed to persist session log:', error);
  }
}

function resetSessionLog() {
  sessionLog = createEmptySession();
  lastLoggedAnalysisAt = null;
  void persistSessionLog();
}

async function persistState() {
  if (!extensionStorage) return;
  try {
    await extensionStorage.set({ [APP_STATE_STORAGE_KEY]: appStateCache });
  } catch (error) {
    console.warn('Failed to persist extension state:', error);
  }
}

function patchState(partial: Partial<AppState>) {
  appStateCache = { ...appStateCache, ...partial };
  void persistState();
}

function detectPlatformFromUrl(url?: string): SessionLog['source']['platform'] {
  if (!url) return 'unknown';
  if (url.includes('twitch.tv')) return 'twitch';
  if (url.includes('youtube.com')) return 'youtube';
  return 'unknown';
}

function appendIncomingMessage(message: ChatMessage, senderUrl?: string) {
  const MAX_MESSAGES = 2500;
  const now = Date.now();
  sessionLog.lastEventAt = now;
  if (senderUrl) {
    sessionLog.source = { url: senderUrl, platform: detectPlatformFromUrl(senderUrl) };
  }
  sessionLog.model = appStateCache.selectedModel;

  sessionLog.messages.push(message);
  sessionLog.pendingMessages.push(message);

  if (sessionLog.messages.length > MAX_MESSAGES) {
    const overflow = sessionLog.messages.length - MAX_MESSAGES;
    sessionLog.messages.splice(0, overflow);
  }
  if (sessionLog.pendingMessages.length > MAX_MESSAGES) {
    const overflow = sessionLog.pendingMessages.length - MAX_MESSAGES;
    sessionLog.pendingMessages.splice(0, overflow);
  }

  schedulePersistSession();
}

function appendAnalysisRun(ai: ChatState) {
  const now = Date.now();
  sessionLog.lastEventAt = now;
  sessionLog.model = appStateCache.selectedModel;

  const analysisAt = appStateCache.messageStats?.lastAnalysisAt ?? now;
  if (lastLoggedAnalysisAt && analysisAt <= lastLoggedAnalysisAt) {
    return;
  }
  lastLoggedAnalysisAt = analysisAt;

  const run: SessionAnalysisRun = {
    id: globalThis.crypto?.randomUUID?.() ?? String(analysisAt),
    at: analysisAt,
    batchSize: sessionLog.pendingMessages.length,
    messages: sessionLog.pendingMessages,
    ai,
    statsSnapshot: appStateCache.messageStats,
  };

  sessionLog.analysisRuns.push(run);
  sessionLog.pendingMessages = [];

  const MAX_RUNS = 300;
  if (sessionLog.analysisRuns.length > MAX_RUNS) {
    sessionLog.analysisRuns.splice(0, sessionLog.analysisRuns.length - MAX_RUNS);
  }

  schedulePersistSession();
}

async function broadcastToTabs(message: WebLLMResponse) {
  const tabs = await chrome.tabs.query({});

  await Promise.allSettled(
    tabs
      .map((tab) => tab.id)
      .filter((tabId): tabId is number => typeof tabId === 'number')
      .map((tabId) => chrome.tabs.sendMessage(tabId, message).catch(() => undefined)),
  );
}

async function setupOffscreenDocument(path: string) {
  if (await hasDocument()) return;
  if (creatingPromise) {
    await creatingPromise;
    return;
  }

  creatingPromise = (async () => {
    await chrome.offscreen.createDocument({
      url: path,
      reasons: ['WORKERS'],
      justification: 'Running WebLLM inference in background via WebGPU',
    });

    // Esperar a que el script de offscreen esté realmente listo
    let ready = false;
    let attempts = 0;
    while (!ready && attempts < 10) {
      try {
        const response = await chrome.runtime.sendMessage({ type: 'PING', target: 'offscreen' });
        if (response && response.status === 'PONG') {
          ready = true;
        }
      } catch {
        // Ignorar errores de conexión mientras arranca
      }
      if (!ready) {
        attempts++;
        await new Promise(resolve => setTimeout(resolve, 150));
      }
    }

    if (!ready) {
      console.warn('Offscreen document created but did not respond to PING in time');
    }
  })();

  await creatingPromise;
  creatingPromise = null;
}

async function hasDocument() {
  const offscreenUrl = chrome.runtime.getURL(OFFSCREEN_DOCUMENT_PATH);

  if ('getContexts' in chrome.runtime) {
    const contexts = await chrome.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT'],
      documentUrls: [offscreenUrl],
    });
    return contexts.length > 0;
  }

  if ('hasDocument' in chrome.offscreen) {
    return await chrome.offscreen.hasDocument();
  }

  return false;
}

async function forwardMessageToOffscreen(message: WebLLMMessage) {
  try {
    await setupOffscreenDocument(OFFSCREEN_DOCUMENT_PATH);
    await chrome.runtime.sendMessage({ ...message, target: 'offscreen' });
  } catch (error) {
    // Si falla el primer intento, reintentamos una vez tras un pequeño delay
    console.warn('First attempt to forward message failed, retrying...', error);
    await new Promise(resolve => setTimeout(resolve, 300));
    await setupOffscreenDocument(OFFSCREEN_DOCUMENT_PATH);
    await chrome.runtime.sendMessage({ ...message, target: 'offscreen' });
  }
}

chrome.runtime.onMessage.addListener((message: WebLLMMessage | WebLLMResponse, _sender, sendResponse) => {
  if ('target' in message && message.target === 'offscreen') {
    return false;
  }

  if ('type' in message && message.type === 'GET_RAG_CONTEXT') {
    const payload = message.payload && typeof message.payload === 'object'
      ? (message.payload as Record<string, unknown>)
      : {};
    const query = typeof payload.query === 'string' ? payload.query : '';
    const topK = typeof payload.topK === 'number' ? payload.topK : 4;
    const rag = buildRagContext(query, topK);
    sendResponse(rag);
    return false;
  }

  if ('type' in message && message.type === 'GET_CONFIG') {
    sendResponse(userConfig);
    return false;
  }

  if ('type' in message && message.type === 'SET_CONFIG') {
    const payload = message.payload as Partial<UserConfig> | undefined;
    if (payload && payload.version === 1 && payload.botFilter) {
      userConfig = {
        version: 1,
        botFilter: {
          ...userConfig.botFilter,
          ...payload.botFilter,
          promoKeywords: Array.isArray(payload.botFilter.promoKeywords) ? payload.botFilter.promoKeywords : userConfig.botFilter.promoKeywords,
          authorDenylist: Array.isArray(payload.botFilter.authorDenylist) ? payload.botFilter.authorDenylist : userConfig.botFilter.authorDenylist,
          authorAllowlist: Array.isArray(payload.botFilter.authorAllowlist) ? payload.botFilter.authorAllowlist : userConfig.botFilter.authorAllowlist,
          messageRegexDenylist: Array.isArray(payload.botFilter.messageRegexDenylist)
            ? payload.botFilter.messageRegexDenylist
            : userConfig.botFilter.messageRegexDenylist,
        },
      };
      void persistUserConfig();
      void forwardMessageToOffscreen({ type: 'SET_CONFIG', payload: userConfig } as WebLLMMessage).catch(() => {});
    }
    sendResponse({ status: 'ok' });
    return false;
  }

  if (message.type === 'STATE_UPDATE' || message.type === 'MODEL_PROGRESS') {
    if (message.type === 'STATE_UPDATE') {
      patchState(message.payload as Partial<AppState>);
      const payload = message.payload as Partial<AppState>;
      if (payload.chatState) {
        appendAnalysisRun(payload.chatState as ChatState);
      }
    } else {
      const progressPayload = message.payload as ModelProgressPayload | undefined;
      patchState({
        modelLoadingProgress: progressPayload?.progress ?? 0,
        modelLoadingText: progressPayload?.text ?? '',
      });
    }

    void broadcastToTabs(message);
    return false;
  }

  if (
    message.type === 'INIT_MODEL' ||
    message.type === 'NEW_CHAT_MESSAGE' ||
    message.type === 'START_ANALYSIS' ||
    message.type === 'STOP_ANALYSIS' ||
    message.type === 'RESET_SESSION'
  ) {
    if (message.type === 'INIT_MODEL') {
      patchState({
        isModelLoaded: false,
        modelLoadingProgress: 0,
        modelLoadingText: 'Preparando descarga...',
        selectedModel: (message.payload as InitModelPayload | undefined)?.model || appStateCache.selectedModel,
        error: null,
      });
      // Asegura que el offscreen arranca con configuración actual.
      void forwardMessageToOffscreen({ type: 'SET_CONFIG', payload: userConfig } as WebLLMMessage).catch(() => {});
    } else if (message.type === 'RESET_SESSION') {
      patchState({ chatState: null, error: null });
      resetSessionLog();
    } else if (message.type === 'NEW_CHAT_MESSAGE') {
      appendIncomingMessage(message.payload as ChatMessage, _sender?.tab?.url);
    }

    void forwardMessageToOffscreen(message).catch((error) => {
      console.error('Failed to reach offscreen document:', error);
      patchState({
        isModelLoaded: false,
        modelLoadingText: 'No se pudo iniciar el motor en segundo plano',
        error: error instanceof Error ? error.message : 'Unknown offscreen error',
      });
    });

    if (message.type === 'INIT_MODEL') {
      sendResponse({ status: 'initializing' });
      return false;
    }
  } else if (message.type === 'GET_STATE') {
    sendResponse(appStateCache);
    return false;
  } else if (message.type === 'EXPORT_SESSION') {
    // Devuelve un JSON "listo para dataset": mensajes + runs de análisis + campo para correcciones humanas.
    const annotation = (message.payload && typeof message.payload === 'object')
      ? (message.payload as Record<string, unknown>)
      : {};

    const sessionCopy: Partial<SessionLog> = { ...sessionLog };
    delete sessionCopy.pendingMessages;

    sendResponse({
      exportVersion: 1,
      exportedAt: Date.now(),
      config: userConfig,
      session: {
        ...sessionCopy,
        human: {
          // “espacio” para que corrijas/etiquetes luego y alimentes tu RAG
          expectedTopic: annotation.expectedTopic ?? '',
          expectedSummary: annotation.expectedSummary ?? '',
          expectedTags: annotation.expectedTags ?? [],
          expectedArchetypes: annotation.expectedArchetypes ?? [],
          expectedStreamer: annotation.expectedStreamer ?? '',
          notes: annotation.notes ?? '',
          // campo libre para lo que tú quieras (p.ej. "esto era sobre trabajo, no sobre la película")
          ragHint: annotation.ragHint ?? '',
        },
      },
    });
    return false;
  } else if (message.type === 'OPEN_OPTIONS_PAGE') {
    chrome.runtime.openOptionsPage();
    sendResponse({ status: 'opened' });
    return false;
  }

  return false;
});
