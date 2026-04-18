import React, { useCallback, useEffect, useState, useRef } from 'react';
import { AppState, ModelProgressPayload, WebLLMMessage, WebLLMResponse } from '../shared/types';
import { Play, Pause, RefreshCw, Settings, BrainCircuit, GripHorizontal, MessageCircle } from 'lucide-react';

export const Overlay: React.FC = () => {
  const [appState, setAppState] = useState<AppState>({
    isAnalyzing: false,
    isModelLoaded: false,
    modelLoadingProgress: 0,
    modelLoadingText: '',
    chatState: null,
    selectedModel: '',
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
  });
  const [isExpanded, setIsExpanded] = useState(true);

  // Dragging state
  const [position, setPosition] = useState({ x: 20, y: 20 }); // top-right default margin
  const isDragging = useRef(false);
  const dragOffset = useRef({ x: 0, y: 0 });

  const isExtensionContextValid = useCallback(() => {
    try {
      return Boolean(chrome?.runtime?.id);
    } catch {
      return false;
    }
  }, []);

  const sendRuntimeMessage = useCallback(async (message: WebLLMMessage) => {
    if (!isExtensionContextValid()) {
      return null;
    }

    try {
      return await chrome.runtime.sendMessage(message);
    } catch (error) {
      if (error instanceof Error && error.message.includes('Extension context invalidated')) {
        setAppState((prev) => ({
          ...prev,
          isAnalyzing: false,
          error: 'La extensión se recargó. Refresca la pestaña para volver a inyectar el overlay.',
        }));
      }
      return null;
    }
  }, [isExtensionContextValid]);

  useEffect(() => {
    // Initial fetch
    void sendRuntimeMessage({ type: 'GET_STATE' } as WebLLMMessage).then((response) => {
      if (response) {
        setAppState(prev => ({ ...prev, ...(response as Partial<AppState>) }));
      }
    });

    const listener = (message: WebLLMResponse) => {
      if (message.type === 'STATE_UPDATE') {
        setAppState(prev => ({ ...prev, ...(message.payload as Partial<AppState>) }));
      } else if (message.type === 'MODEL_PROGRESS') {
        const progressPayload = message.payload as ModelProgressPayload | undefined;
        setAppState(prev => ({
          ...prev,
          modelLoadingProgress: progressPayload?.progress ?? 0,
          modelLoadingText: progressPayload?.text ?? '',
        }));
      }
    };

    try {
      chrome.runtime.onMessage.addListener(listener);
    } catch (e) {
      console.warn('Chat AI Analyzer: Failed to add listener.', e);
    }

    return () => {
      try {
        chrome.runtime.onMessage.removeListener(listener);
      } catch {
        // ignore
      }
    };
  }, [sendRuntimeMessage]);

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    isDragging.current = true;
    dragOffset.current = {
      x: window.innerWidth - position.x - e.clientX,
      y: position.y - e.clientY
    };
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging.current) return;

      const newX = window.innerWidth - e.clientX - dragOffset.current.x;
      const newY = e.clientY + dragOffset.current.y;

      // Keep within bounds roughly
      setPosition({
        x: Math.max(0, Math.min(newX, window.innerWidth - 460)),
        y: Math.max(0, Math.min(newY, window.innerHeight - 120))
      });
    };

    const handleMouseUp = () => {
      isDragging.current = false;
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, []);

  const toggleAnalysis = () => {
    const type = appState.isAnalyzing ? 'STOP_ANALYSIS' : 'START_ANALYSIS';
    void sendRuntimeMessage({ type } as WebLLMMessage);
  };

  const resetSession = () => {
    void sendRuntimeMessage({ type: 'RESET_SESSION' } as WebLLMMessage);
  };

  const openSettings = () => {
    void sendRuntimeMessage({ type: 'OPEN_OPTIONS_PAGE' } as WebLLMMessage);
    if (!isExtensionContextValid()) {
      return;
    }
    if (chrome.runtime.openOptionsPage) {
      chrome.runtime.openOptionsPage();
    } else {
      window.open(chrome.runtime.getURL('src/options/index.html'));
    }
  };

  if (!isExpanded) {
    return (
      <div
        className="fixed bg-zinc-900 text-white p-3 rounded-full shadow-lg cursor-pointer z-[99999] hover:bg-zinc-800 transition-colors border border-zinc-700 pointer-events-auto"
        style={{ top: position.y, right: position.x }}
        onClick={() => setIsExpanded(true)}
      >
        <BrainCircuit className="w-6 h-6 text-indigo-400" />
      </div>
    );
  }

  // Parse progress out of text if WebLLM sends details
  const progressPercent = Math.round(appState.modelLoadingProgress * 100);
  const lastMessageTimeLabel = appState.messageStats.lastMessageAt
    ? new Date(appState.messageStats.lastMessageAt).toLocaleTimeString()
    : 'Sin mensajes';

  return (
    <div
      className="fixed w-[420px] bg-zinc-900 text-zinc-100 rounded-xl shadow-2xl z-[99999] border border-zinc-800 overflow-hidden font-sans text-sm flex flex-col pointer-events-auto"
      style={{ top: position.y, right: position.x, maxHeight: '95vh' }}
    >
      {/* Header (Draggable) */}
      <div
        className="bg-zinc-950 p-3 flex justify-between items-center border-b border-zinc-800 cursor-move select-none"
        onMouseDown={handleMouseDown}
      >
        <div className="flex items-center gap-2 font-bold text-base">
          <GripHorizontal className="w-4 h-4 text-zinc-600" />
          <BrainCircuit className="w-5 h-5 text-indigo-400" />
          <span>Chat AI Analyzer</span>
        </div>
        <div className="flex gap-1">
          <button onClick={(e) => { e.stopPropagation(); openSettings(); }} className="p-1 hover:bg-zinc-800 rounded text-zinc-400 hover:text-zinc-100 transition-colors cursor-pointer">
            <Settings className="w-4 h-4" />
          </button>
          <button onClick={(e) => { e.stopPropagation(); setIsExpanded(false); }} className="p-1 hover:bg-zinc-800 rounded text-zinc-400 hover:text-zinc-100 transition-colors cursor-pointer">
            <span className="w-4 h-4 flex items-center justify-center font-bold">_</span>
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="p-4 space-y-3 overflow-y-auto custom-scrollbar">
        {/* Model Status & Progress */}
        <div className="flex flex-col gap-2 bg-zinc-950/50 p-3 rounded-lg border border-zinc-800/50">
          <div className="flex justify-between text-sm text-zinc-300 font-semibold">
            <span className="truncate pr-2" title={appState.selectedModel}>Modelo: {appState.selectedModel || 'Ninguno'}</span>
            <span className={appState.isModelLoaded ? 'text-green-400 flex-shrink-0 font-bold' : 'text-amber-400 flex-shrink-0 font-bold'}>
              {appState.isModelLoaded ? 'Listo' : 'Descargando...'}
            </span>
          </div>

          {!appState.isModelLoaded && (
            <div className="mt-1 space-y-2">
              <div className="w-full bg-zinc-800 rounded-full h-2 overflow-hidden">
                <div
                  className="bg-indigo-500 h-full rounded-full transition-all duration-300 ease-out"
                  style={{ width: `${progressPercent}%` }}
                ></div>
              </div>
              <div className="flex justify-between text-[11px] font-mono text-zinc-400">
                <span className="truncate pr-2" title={appState.modelLoadingText}>{appState.modelLoadingText || 'Iniciando WebGPU...'}</span>
                <span className="flex-shrink-0 text-indigo-400 font-bold">{progressPercent}%</span>
              </div>
            </div>
          )}
        </div>

        <div className="bg-zinc-950/50 p-3 rounded-lg border border-zinc-800/50 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-[10px] text-zinc-500 uppercase tracking-wider font-bold">Entrada de Chat</h4>
            <div className="flex items-center gap-3">
              {/* Toggle overlay visibility */}
              <button
                type="button"
                className="flex items-center gap-2 select-none"
                onClick={() => setIsExpanded((prev) => !prev)}
                aria-pressed={isExpanded}
                title={isExpanded ? 'Ocultar overlay' : 'Mostrar overlay'}
              >
                <span className="text-[10px] font-semibold text-zinc-400">Overlay</span>
                <span
                  className={`relative inline-flex h-5 w-9 items-center rounded-full border transition-colors ${
                    isExpanded ? 'bg-indigo-500/30 border-indigo-500/40' : 'bg-zinc-800 border-zinc-700'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                      isExpanded ? 'translate-x-4 bg-indigo-400' : 'translate-x-1 bg-zinc-400'
                    }`}
                  />
                </span>
              </button>

              <span className="text-[10px] font-semibold text-emerald-400">
                {appState.messageStats.lastMessageAt ? 'Recibiendo' : 'Esperando'}
              </span>
            </div>
          </div>
          <div className="grid grid-cols-4 gap-2 text-sm">
            <div className="bg-zinc-800/40 p-2 rounded-lg border border-zinc-700/50 text-center">
              <div className="text-[10px] text-zinc-500 uppercase font-bold">Recib.</div>
              <div className="text-lg font-black text-zinc-100">{appState.messageStats.receivedTotal}</div>
            </div>
            <div className="bg-zinc-800/40 p-2 rounded-lg border border-zinc-700/50 text-center">
              <div className="text-[10px] text-zinc-500 uppercase font-bold">Buffer</div>
              <div className="text-lg font-black text-indigo-300">{appState.messageStats.buffered}</div>
            </div>
            <div className="bg-zinc-800/40 p-2 rounded-lg border border-zinc-700/50 text-center">
              <div className="text-[10px] text-zinc-500 uppercase font-bold">Acept.</div>
              <div className="text-lg font-black text-emerald-300">{appState.messageStats.acceptedTotal}</div>
            </div>
            <div className="bg-zinc-800/40 p-2 rounded-lg border border-zinc-700/50 text-center">
              <div className="text-[10px] text-zinc-500 uppercase font-bold">Filtr.</div>
              <div className="text-lg font-black text-amber-300">
                {appState.messageStats.droppedTotal}
              </div>
            </div>
          </div>
          {appState.messageStats.botFilteredTotal > 0 && (
            <div className="text-[11px] text-zinc-500 mt-2">
              Bots/anuncios filtrados: <span className="text-amber-200 font-bold">{appState.messageStats.botFilteredTotal}</span>
            </div>
          )}
          <div className="text-xs text-zinc-400 border border-zinc-800 rounded-lg p-2 bg-zinc-900/50">
            <div className="flex justify-between opacity-70 mb-1">
              <span>Último mensaje:</span>
              <span>{lastMessageTimeLabel}</span>
            </div>
            <div className="truncate italic" title={appState.messageStats.lastMessagePreview}>
              {appState.messageStats.lastMessagePreview || 'Esperando mensajes...'}
            </div>
          </div>
        </div>

        {appState.error && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
            {appState.error}
          </div>
        )}

        {/* Chat Analysis Results */}
        {appState.chatState ? (
          <div className="space-y-3">
            <div className="bg-zinc-800/40 p-3 rounded-lg border border-zinc-700/50">
              <h4 className="text-[10px] text-zinc-500 mb-1 uppercase tracking-wider font-bold">Análisis Actual</h4>
              <p className="text-base font-bold text-indigo-100 leading-tight mb-1">{appState.chatState.topic}</p>
              <p className="text-sm text-zinc-300 leading-snug">{appState.chatState.summary}</p>
            </div>

            <div className="bg-indigo-500/10 p-3 rounded-lg border border-indigo-500/20 relative overflow-hidden group">
              <div className="absolute top-[-10px] right-[-5px] opacity-10 rotate-12 group-hover:rotate-0 transition-transform duration-500">
                <MessageCircle className="w-16 h-16 text-indigo-400" />
              </div>
              <h4 className="text-[10px] text-indigo-400/80 mb-1 uppercase tracking-wider font-bold flex items-center gap-1.5">
                <MessageCircle className="w-3 h-3" />
                Opinión de la IA
              </h4>
              <p className="text-sm italic text-indigo-100/90 leading-relaxed relative z-10">
                "{appState.chatState.opinion}"
              </p>
            </div>

            {(appState.chatState.mentions.length > 0 || (appState.chatState.tags && appState.chatState.tags.length > 0)) && (
              <div className="bg-zinc-800/40 p-3 rounded-lg border border-zinc-700/50 space-y-3">
                {appState.chatState.mentions.length > 0 && (
                  <div>
                    <h4 className="text-[10px] text-zinc-500 mb-1.5 uppercase tracking-wider font-bold">Menciones</h4>
                    <div className="flex flex-wrap gap-1.5">
                      {appState.chatState.mentions.map((mention) => (
                        <span
                          key={mention}
                          className="px-2 py-0.5 rounded-md bg-indigo-500/15 border border-indigo-500/30 text-indigo-100 text-[11px] font-semibold"
                        >
                          {mention}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {appState.chatState.tags && appState.chatState.tags.length > 0 && (
                  <div>
                    <h4 className="text-[10px] text-zinc-500 mb-1.5 uppercase tracking-wider font-bold">Etiquetas Top</h4>
                    <div className="flex flex-wrap gap-1.5">
                      {appState.chatState.tags.map((item) => (
                        <span
                          key={item.tag}
                          className="px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-emerald-100 text-[11px] font-semibold"
                          title={`${item.score}%`}
                        >
                          {item.tag} <span className="text-[9px] text-emerald-200/60 font-bold">{item.score}%</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {appState.chatState.styleMatch?.archetypes?.length ? (
              <div className="bg-zinc-800/40 p-3 rounded-lg border border-zinc-700/50 space-y-2">
                <h4 className="text-[10px] text-zinc-500 uppercase tracking-wider font-bold">Estilo del chat</h4>
                <div className="flex flex-wrap gap-1.5">
                  {appState.chatState.styleMatch.archetypes.map((a) => (
                    <span
                      key={a.id}
                      className="px-2 py-0.5 rounded-md bg-indigo-500/10 border border-indigo-500/25 text-indigo-100 text-[11px] font-semibold"
                      title={a.why}
                    >
                      {a.name} <span className="text-[9px] text-indigo-200/60 font-bold">{a.score}%</span>
                    </span>
                  ))}
                </div>
                {appState.chatState.styleMatch.closestStreamer ? (
                  <div className="text-[11px] text-zinc-300 border border-zinc-700/40 rounded-md p-2 bg-zinc-900/40">
                    <span className="text-zinc-500">Se parece a:</span>{' '}
                    <span className="font-bold text-zinc-200">{appState.chatState.styleMatch.closestStreamer.name}</span>{' '}
                    <span className="text-indigo-300 font-bold">({appState.chatState.styleMatch.closestStreamer.score}%)</span>
                    <div className="text-zinc-500 mt-0.5">{appState.chatState.styleMatch.closestStreamer.why}</div>
                  </div>
                ) : (
                  <div className="text-[11px] text-zinc-500">
                    Comparación con streamer desactivada si no hay señal suficiente (umbral alto).
                  </div>
                )}
              </div>
            ) : null}

            {appState.chatState.audience ? (
              <div className="bg-zinc-800/40 p-3 rounded-lg border border-zinc-700/50 space-y-2">
                <h4 className="text-[10px] text-zinc-500 uppercase tracking-wider font-bold">Interacciones</h4>
                <div className="text-[11px] text-zinc-400">
                  Usuarios activos: <span className="text-zinc-200 font-bold">{appState.chatState.audience.activeUsers}</span>
                </div>

                {appState.chatState.audience.topUsers.length > 0 && (
                  <div>
                    <div className="text-[10px] text-zinc-500 uppercase tracking-wider font-bold mb-1">Top participantes</div>
                    <div className="flex flex-wrap gap-1.5">
                      {appState.chatState.audience.topUsers.map((u) => (
                        <span
                          key={u.user}
                          className="px-2 py-0.5 rounded-md bg-zinc-900/40 border border-zinc-700/50 text-zinc-200 text-[11px] font-semibold"
                          title={`${u.messages} mensajes`}
                        >
                          {u.user} <span className="text-[9px] text-zinc-400 font-bold">{u.messages}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {appState.chatState.audience.topMentionTargets.length > 0 && (
                  <div>
                    <div className="text-[10px] text-zinc-500 uppercase tracking-wider font-bold mb-1">Top @menciones</div>
                    <div className="flex flex-wrap gap-1.5">
                      {appState.chatState.audience.topMentionTargets.map((m) => (
                        <span
                          key={m.name}
                          className="px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/20 text-amber-100 text-[11px] font-semibold"
                          title={`${m.count} menciones`}
                        >
                          @{m.name} <span className="text-[9px] text-amber-200/60 font-bold">{m.count}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-zinc-800/40 p-3 rounded-lg border border-zinc-700/50 flex flex-col items-center">
                <span className="text-[10px] text-zinc-500 uppercase font-bold mb-1">Hype</span>
                <span className="text-2xl font-black text-indigo-400">{appState.chatState.hypeLevel}%</span>
                <div className="w-full mt-2 bg-zinc-900 rounded-full h-1.5 overflow-hidden">
                  <div className="bg-indigo-500 h-full rounded-full transition-all duration-300" style={{ width: `${appState.chatState.hypeLevel}%` }}></div>
                </div>
              </div>
              <div className="bg-zinc-800/40 p-3 rounded-lg border border-zinc-700/50 flex flex-col items-center">
                <span className="text-[10px] text-zinc-500 uppercase font-bold mb-1">Toxicidad</span>
                <span className={`text-2xl font-black ${appState.chatState.toxicityLevel > 50 ? 'text-red-400' : 'text-emerald-400'}`}>
                  {appState.chatState.toxicityLevel}%
                </span>
                <div className="w-full mt-2 bg-zinc-900 rounded-full h-1.5 overflow-hidden">
                  <div className={`h-full rounded-full transition-all duration-300 ${appState.chatState.toxicityLevel > 50 ? 'bg-red-500' : 'bg-emerald-500'}`} style={{ width: `${appState.chatState.toxicityLevel}%` }}></div>
                </div>
              </div>
              <div className="col-span-2 bg-zinc-800/40 p-2 rounded-lg border border-zinc-700/50 flex justify-between items-center px-4">
                <span className="text-[10px] text-zinc-500 uppercase font-bold">Categoría</span>
                <span className="text-lg font-black capitalize text-zinc-100">{appState.chatState.category}</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center py-8 px-4 text-sm font-medium text-zinc-500 border border-dashed border-zinc-800 rounded-lg bg-zinc-900/50">
            {appState.isAnalyzing ? 'Analizando chat...' : 'Análisis pausado.'}
          </div>
        )}
      </div>

      {/* Footer / Controls */}
      <div className="bg-zinc-950 p-4 flex justify-between items-center border-t border-zinc-800 mt-auto">
        <button
          onClick={toggleAnalysis}
          disabled={!appState.isModelLoaded}
          className={`flex items-center justify-center gap-2 px-4 py-3 rounded-lg font-bold text-sm transition-colors flex-1 mr-3 ${
            !appState.isModelLoaded
              ? 'opacity-50 cursor-not-allowed bg-zinc-800 text-zinc-500'
              : appState.isAnalyzing
                ? 'bg-amber-500/20 text-amber-400 hover:bg-amber-500/30 border border-amber-500/50'
                : 'bg-indigo-500/20 text-indigo-400 hover:bg-indigo-500/30 border border-indigo-500/50'
          }`}
        >
          {appState.isAnalyzing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          {appState.isAnalyzing ? 'Pausar' : 'Iniciar'}
        </button>

        <button
          onClick={resetSession}
          className="flex items-center justify-center p-3 rounded-lg text-zinc-500 hover:text-white hover:bg-zinc-800 transition-colors border border-transparent hover:border-zinc-700"
          title="Reiniciar Sesión"
        >
          <RefreshCw className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};
