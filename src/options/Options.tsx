import React, { useState, useEffect } from 'react';
import { AppState, ModelProgressPayload, UserConfig, WebLLMMessage, WebLLMResponse } from '../shared/types';
import { BrainCircuit, Database, Activity, Save } from 'lucide-react';

const MODELS = [
  { id: 'Llama-3.2-3B-Instruct-q4f16_1-MLC', name: 'Llama 3.2 3B (Equilibrado/M1)', profile: 'equilibrado' },
  { id: 'Llama-3-8B-Instruct-q4f32_1-MLC', name: 'Llama 3 8B (Gama Alta)', profile: 'pesado' },
  { id: 'Mistral-7B-Instruct-v0.2-q4f16_1-MLC', name: 'Mistral 7B (Gama Alta)', profile: 'pesado' },
  { id: 'Phi-3.5-mini-instruct-q4f16_1-MLC', name: 'Phi-3.5 Mini (Rápido/Ligero)', profile: 'ligero' },
  { id: 'TinyLlama-1.1B-Chat-v1.0-q4f16_1-MLC', name: 'TinyLlama 1.1B (Ultraligero)', profile: 'ligero' },
];

export const Options: React.FC = () => {
  const [selectedModel, setSelectedModel] = useState(MODELS[0].id);
  const [cacheSize, setCacheSize] = useState('Calculando...');
  const [progress, setProgress] = useState(0);
  const [progressText, setProgressText] = useState('');
  const [isLoaded, setIsLoaded] = useState(false);
  const [exportHint, setExportHint] = useState('');
  const [exportExpectedTopic, setExportExpectedTopic] = useState('');
  const [exportExpectedArchetypes, setExportExpectedArchetypes] = useState('');
  const [exportExpectedStreamer, setExportExpectedStreamer] = useState('');
  const [exportNotes, setExportNotes] = useState('');

  // Filtros (pro)
  const [botFilterEnabled, setBotFilterEnabled] = useState(true);
  const [blockKnownBots, setBlockKnownBots] = useState(true);
  const [blockBotLikeNames, setBlockBotLikeNames] = useState(true);
  const [blockLinks, setBlockLinks] = useState(false);
  const [blockPromoKeywords, setBlockPromoKeywords] = useState(true);
  const [promoKeywords, setPromoKeywords] = useState('discord\ngiveaway\nsorteo\npromo\nfollow\nsuscr\nsubscribe\nenlace\nlink');
  const [authorDenylist, setAuthorDenylist] = useState('');
  const [authorAllowlist, setAuthorAllowlist] = useState('');
  const [messageRegexDenylist, setMessageRegexDenylist] = useState('');

  const hasExtensionRuntime = () =>
    typeof chrome !== 'undefined' &&
    Boolean(chrome.runtime?.id) &&
    typeof chrome.runtime.sendMessage === 'function';

  useEffect(() => {
    calculateCache();
    if (!hasExtensionRuntime()) {
      return;
    }

    chrome.runtime.sendMessage({ type: 'GET_STATE' } as WebLLMMessage).then((res) => {
      const state = res as AppState | undefined;
      if (state) {
        if (state.selectedModel) setSelectedModel(state.selectedModel);
        setProgress(state.modelLoadingProgress || 0);
        setProgressText(state.modelLoadingText || '');
        setIsLoaded(state.isModelLoaded || false);
      }
    }).catch(() => {});

    chrome.runtime.sendMessage({ type: 'GET_CONFIG' } as WebLLMMessage).then((res) => {
      const cfg = res as UserConfig | undefined;
      if (!cfg || cfg.version !== 1) return;

      const { botFilter } = cfg;
      if (!botFilter) return;

      setBotFilterEnabled(Boolean(botFilter.enabled));
      setBlockKnownBots(Boolean(botFilter.blockKnownBots));
      setBlockBotLikeNames(Boolean(botFilter.blockBotLikeNames));
      setBlockLinks(Boolean(botFilter.blockLinks));
      setBlockPromoKeywords(Boolean(botFilter.blockPromoKeywords));
      if (Array.isArray(botFilter.promoKeywords)) setPromoKeywords(botFilter.promoKeywords.join('\n'));
      if (Array.isArray(botFilter.authorDenylist)) setAuthorDenylist(botFilter.authorDenylist.join('\n'));
      if (Array.isArray(botFilter.authorAllowlist)) setAuthorAllowlist(botFilter.authorAllowlist.join('\n'));
      if (Array.isArray(botFilter.messageRegexDenylist)) setMessageRegexDenylist(botFilter.messageRegexDenylist.join('\n'));
    }).catch(() => {});

    const listener = (message: WebLLMResponse) => {
      if (message.type === 'MODEL_PROGRESS') {
        const progressPayload = message.payload as ModelProgressPayload | undefined;
        setProgress(progressPayload?.progress ?? 0);
        setProgressText(progressPayload?.text ?? '');
      } else if (message.type === 'STATE_UPDATE') {
        const statePayload = message.payload as Partial<AppState>;
        if (statePayload.isModelLoaded !== undefined) {
          setIsLoaded(statePayload.isModelLoaded);
        }
      }
    };
    
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, []);

  const saveFilters = async () => {
    if (!hasExtensionRuntime()) {
      alert('Esta vista standalone es solo para demo. Abre la extension para guardar cambios.');
      return;
    }

    const payload = {
      version: 1,
      botFilter: {
        enabled: botFilterEnabled,
        blockKnownBots,
        blockBotLikeNames,
        blockLinks,
        blockPromoKeywords,
        promoKeywords: promoKeywords.split('\n').map((l) => l.trim().toLowerCase()).filter(Boolean),
        authorDenylist: authorDenylist.split('\n').map((l) => l.trim()).filter(Boolean),
        authorAllowlist: authorAllowlist.split('\n').map((l) => l.trim()).filter(Boolean),
        messageRegexDenylist: messageRegexDenylist.split('\n').map((l) => l.trim()).filter(Boolean),
      },
    };

    const res = await chrome.runtime.sendMessage({ type: 'SET_CONFIG', payload } as WebLLMMessage).catch(() => null);
    if (!res) {
      alert('No se pudo guardar la configuración.');
      return;
    }
    alert('Filtros guardados.');
  };

  const calculateCache = async () => {
    if ('storage' in navigator && navigator.storage.estimate) {
      const estimate = await navigator.storage.estimate();
      if (estimate.usage) {
        setCacheSize((estimate.usage / 1024 / 1024 / 1024).toFixed(2) + ' GB');
      }
    }
  };

  const clearCache = async () => {
    if (confirm('¿Estás seguro de que quieres borrar todos los modelos descargados?')) {
      const keys = await caches.keys();
      for (const key of keys) {
        if (key.includes('webllm')) {
          await caches.delete(key);
        }
      }
      calculateCache();
      alert('Caché de modelos borrada con éxito.');
    }
  };

  const handleSave = () => {
    if (!hasExtensionRuntime()) {
      setProgress(0.42);
      setProgressText('Demo local: esta accion solo funciona dentro de la extension.');
      setIsLoaded(false);
      return;
    }

    setProgress(0.01);
    setProgressText('Conectando con el motor...');
    setIsLoaded(false);
    chrome.runtime.sendMessage({
      type: 'INIT_MODEL',
      payload: { model: selectedModel }
    } as WebLLMMessage);
  };

  const downloadJson = (filename: string, data: unknown) => {
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const exportSession = async () => {
    if (!hasExtensionRuntime()) {
      alert('La exportacion de sesion solo esta disponible dentro de la extension.');
      return;
    }

    const payload = {
      ragHint: exportHint,
      expectedTopic: exportExpectedTopic,
      expectedArchetypes: exportExpectedArchetypes
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      expectedStreamer: exportExpectedStreamer.trim(),
      notes: exportNotes,
    };

    const response = await chrome.runtime.sendMessage({
      type: 'EXPORT_SESSION',
      payload,
    } as WebLLMMessage).catch(() => null);

    if (!response) {
      alert('No se pudo exportar la sesión (¿extensión recargada?).');
      return;
    }

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    downloadJson(`chat-session-${stamp}.json`, response);
  };

  return (
    <div className="max-w-4xl mx-auto p-8 space-y-8">
      <header className="flex items-center gap-4 pb-6 border-b border-zinc-800">
        <div className="bg-indigo-500/10 p-3 rounded-xl border border-indigo-500/20">
          <BrainCircuit className="w-8 h-8 text-indigo-400" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-zinc-100">Ajustes Profesionales</h1>
          <p className="text-zinc-400 text-sm">Streamer Chat Analyzer AI</p>
        </div>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* IA Engine Settings */}
        <section className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-6">
          <div className="flex items-center gap-2 text-lg font-semibold text-zinc-200">
            <Activity className="w-5 h-5 text-emerald-400" />
            <h2>Motor de IA (WebLLM)</h2>
          </div>
          
          <div className="space-y-3">
            <label className="block text-sm font-medium text-zinc-400">Modelo Seleccionado</label>
            <select 
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-3 text-zinc-200 focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all"
            >
              {MODELS.map(m => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
            <p className="text-xs text-zinc-500">
              Los modelos más ligeros usan menos VRAM y batería. Los equilibrados ofrecen mejor razonamiento.
            </p>
          </div>

          <div className="bg-zinc-950/50 p-4 rounded-xl border border-zinc-800">
            <div className="flex justify-between items-center mb-2">
              <span className="text-sm font-medium text-zinc-300">Estado del Motor</span>
              <span className={`text-sm font-bold ${isLoaded ? 'text-emerald-400' : 'text-amber-400'}`}>
                {isLoaded ? 'Listo para usar' : (progress > 0 ? 'Descargando...' : 'En espera')}
              </span>
            </div>
            
            {!isLoaded && progress > 0 && (
              <div className="mt-3 space-y-2">
                <div className="w-full bg-zinc-800 rounded-full h-2.5 overflow-hidden">
                  <div 
                    className="bg-indigo-500 h-full rounded-full transition-all duration-300 ease-out" 
                    style={{ width: `${progress * 100}%` }}
                  ></div>
                </div>
                <div className="flex justify-between text-xs font-mono text-zinc-400">
                  <span className="truncate pr-2" title={progressText}>{progressText}</span>
                  <span className="text-indigo-400 font-bold">{Math.round(progress * 100)}%</span>
                </div>
              </div>
            )}
            
            <button 
              onClick={handleSave}
              className="mt-4 w-full flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2.5 rounded-lg font-medium transition-colors shadow-lg shadow-indigo-500/20"
            >
              <Save className="w-4 h-4" />
              Descargar y Activar Modelo
            </button>
          </div>
        </section>

        {/* Storage & Data */}
        <section className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-6">
          <div className="flex items-center gap-2 text-lg font-semibold text-zinc-200">
            <Database className="w-5 h-5 text-amber-400" />
            <h2>Almacenamiento Local</h2>
          </div>

          <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-4 flex justify-between items-center">
            <div>
              <p className="text-sm font-medium text-zinc-300">Uso de Caché de Modelos</p>
              <p className="text-xs text-zinc-500 mt-1">Espacio ocupado por los LLMs descargados</p>
            </div>
            <span className="text-lg font-mono text-indigo-400">{cacheSize}</span>
          </div>

          <button 
            onClick={clearCache}
            className="w-full bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/20 transition-colors py-3 rounded-lg font-medium text-sm"
          >
            Limpiar Caché de Modelos
          </button>
        </section>

        {/* Dataset export */}
        <section className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-6">
          <div className="flex items-center gap-2 text-lg font-semibold text-zinc-200">
            <Database className="w-5 h-5 text-indigo-400" />
            <h2>Exportar Dataset (JSON)</h2>
          </div>

          <p className="text-sm text-zinc-400">
            Exporta los mensajes + la conclusión de la IA por “batch”, con un bloque “human” para que puedas corregir y mejorar tu RAG.
          </p>

          <div className="space-y-3">
            <label className="block text-sm font-medium text-zinc-400">Pista para RAG (campo libre)</label>
            <input
              value={exportHint}
              onChange={(e) => setExportHint(e.target.value)}
              placeholder="Ej: aquí cambió de película a trabajo del streamer, ignora la película"
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-3 text-zinc-200 focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all"
            />
          </div>

          <div className="space-y-3">
            <label className="block text-sm font-medium text-zinc-400">Tema correcto (opcional)</label>
            <input
              value={exportExpectedTopic}
              onChange={(e) => setExportExpectedTopic(e.target.value)}
              placeholder="Ej: trabajo del streamer / horarios / 4 días"
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-3 text-zinc-200 focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all"
            />
          </div>

          <div className="space-y-3">
            <label className="block text-sm font-medium text-zinc-400">Arquetipos correctos (opcional)</label>
            <input
              value={exportExpectedArchetypes}
              onChange={(e) => setExportExpectedArchetypes(e.target.value)}
              placeholder="Ej: sarcasmo_ironia, memes_internos"
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-3 text-zinc-200 focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all"
            />
            <p className="text-xs text-zinc-500">
              Lista separada por comas (IDs). Esto se guarda en el bloque <span className="font-mono">human.expectedArchetypes</span>.
            </p>
          </div>

          <div className="space-y-3">
            <label className="block text-sm font-medium text-zinc-400">Streamer de referencia (opcional)</label>
            <input
              value={exportExpectedStreamer}
              onChange={(e) => setExportExpectedStreamer(e.target.value)}
              placeholder="Ej: ElXokas"
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-3 text-zinc-200 focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all"
            />
          </div>

          <div className="space-y-3">
            <label className="block text-sm font-medium text-zinc-400">Notas (opcional)</label>
            <textarea
              value={exportNotes}
              onChange={(e) => setExportNotes(e.target.value)}
              placeholder="Correcciones, por qué falló, etc."
              rows={3}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-3 text-zinc-200 focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all resize-y"
            />
          </div>

          <button
            onClick={exportSession}
            className="w-full flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2.5 rounded-lg font-medium transition-colors shadow-lg shadow-indigo-500/20"
          >
            <Save className="w-4 h-4" />
            Exportar JSON de la sesión
          </button>
        </section>

        {/* Filtros pro */}
        <section className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-6">
          <div className="flex items-center gap-2 text-lg font-semibold text-zinc-200">
            <Database className="w-5 h-5 text-emerald-400" />
            <h2>Filtros y Moderación (Pro)</h2>
          </div>

          <div className="space-y-3 text-sm text-zinc-400">
            <label className="flex items-center justify-between gap-3">
              <span>Filtrar bots/anuncios</span>
              <input type="checkbox" checked={botFilterEnabled} onChange={(e) => setBotFilterEnabled(e.target.checked)} />
            </label>
            <label className="flex items-center justify-between gap-3">
              <span>Bloquear bots conocidos (Nightbot, StreamElements…)</span>
              <input type="checkbox" checked={blockKnownBots} onChange={(e) => setBlockKnownBots(e.target.checked)} />
            </label>
            <label className="flex items-center justify-between gap-3">
              <span>Bloquear nombres tipo “*bot”</span>
              <input type="checkbox" checked={blockBotLikeNames} onChange={(e) => setBlockBotLikeNames(e.target.checked)} />
            </label>
            <label className="flex items-center justify-between gap-3">
              <span>Bloquear enlaces (https/www)</span>
              <input type="checkbox" checked={blockLinks} onChange={(e) => setBlockLinks(e.target.checked)} />
            </label>
            <label className="flex items-center justify-between gap-3">
              <span>Bloquear palabras de promo</span>
              <input type="checkbox" checked={blockPromoKeywords} onChange={(e) => setBlockPromoKeywords(e.target.checked)} />
            </label>
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-zinc-400">Keywords promo (una por línea)</label>
            <textarea
              value={promoKeywords}
              onChange={(e) => setPromoKeywords(e.target.value)}
              rows={4}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-3 text-zinc-200 focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all resize-y font-mono text-xs"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-zinc-400">Denylist de autores (una por línea)</label>
            <textarea
              value={authorDenylist}
              onChange={(e) => setAuthorDenylist(e.target.value)}
              rows={3}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-3 text-zinc-200 focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all resize-y font-mono text-xs"
              placeholder="Ej: usuario_spammer"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-zinc-400">Allowlist de autores (no se filtran aunque cumplan reglas)</label>
            <textarea
              value={authorAllowlist}
              onChange={(e) => setAuthorAllowlist(e.target.value)}
              rows={3}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-3 text-zinc-200 focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all resize-y font-mono text-xs"
              placeholder="Ej: nightbot (si quieres permitirlo)"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-zinc-400">Regex para filtrar mensajes (una por línea)</label>
            <textarea
              value={messageRegexDenylist}
              onChange={(e) => setMessageRegexDenylist(e.target.value)}
              rows={3}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-3 text-zinc-200 focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all resize-y font-mono text-xs"
              placeholder="Ej: \\bcrypto\\b"
            />
            <p className="text-xs text-zinc-500">
              Si una regex es inválida, se ignora (para no romper la extensión).
            </p>
          </div>

          <button
            onClick={saveFilters}
            className="w-full flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2.5 rounded-lg font-medium transition-colors shadow-lg shadow-emerald-500/20"
          >
            <Save className="w-4 h-4" />
            Guardar filtros
          </button>
        </section>
      </div>
    </div>
  );
};
