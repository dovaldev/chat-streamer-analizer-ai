import { useCallback, useEffect, useState } from 'react';
import { BrainCircuit, Power, Settings } from 'lucide-react';
import type { WebLLMMessage } from '../shared/types';

export function Popup() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [statusText, setStatusText] = useState<string>('');
  const hasExtensionRuntime = useCallback(() =>
    typeof chrome !== 'undefined' &&
    Boolean(chrome.runtime?.id) &&
    typeof chrome.runtime.sendMessage === 'function', []);

  const getActiveTabId = useCallback(async () => {
    if (!hasExtensionRuntime() || !chrome.tabs?.query) {
      return undefined;
    }
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab?.id;
  }, [hasExtensionRuntime]);

  const refreshStatus = useCallback(async () => {
    const tabId = await getActiveTabId();
    if (typeof tabId !== 'number') {
      setEnabled(null);
      setStatusText('No hay pestaña activa.');
      return;
    }

    try {
      const res = await chrome.tabs.sendMessage(tabId, { type: 'GET_OVERLAY_STATUS' } as WebLLMMessage);
      const isEnabled = Boolean(res?.enabled);
      setEnabled(isEnabled);
      setStatusText(isEnabled ? 'Activo en esta pestaña' : 'Desactivado en esta pestaña');
    } catch {
      setEnabled(null);
      setStatusText('Abre un directo de Twitch/YouTube para controlar el overlay.');
    }
  }, [getActiveTabId]);

  const openOptions = () => {
    if (!hasExtensionRuntime()) {
      setStatusText('Vista de demo: abre la extension real para ir a Ajustes.');
      return;
    }
    if (chrome.runtime.openOptionsPage) {
      chrome.runtime.openOptionsPage();
    } else {
      window.open(chrome.runtime.getURL('src/options/index.html'));
    }
  };

  const toggleOverlay = async () => {
    if (!hasExtensionRuntime()) {
      setEnabled(null);
      setStatusText('Vista de demo: el overlay real se controla desde la extension cargada.');
      return;
    }

    const tabId = await getActiveTabId();
    if (typeof tabId !== 'number') return;

    const nextEnabled = !(enabled ?? true);
    try {
      await chrome.tabs.sendMessage(
        tabId,
        { type: nextEnabled ? 'ENABLE_OVERLAY' : 'DISABLE_OVERLAY' } as WebLLMMessage,
      );
      setEnabled(nextEnabled);
      setStatusText(nextEnabled ? 'Activo en esta pestaña' : 'Desactivado en esta pestaña');
      if (!nextEnabled) {
        // Extra: aseguramos que el motor para análisis aunque el contenido no responda.
        void chrome.runtime.sendMessage({ type: 'STOP_ANALYSIS' } as WebLLMMessage).catch(() => undefined);
      }
    } catch {
      setEnabled(null);
      setStatusText('No se pudo controlar el overlay en esta pestaña.');
    }
  };

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  return (
    <div className="p-4 flex flex-col gap-4 items-center justify-center text-center">
      <div className="bg-indigo-500/10 p-3 rounded-full border border-indigo-500/20">
        <BrainCircuit className="w-8 h-8 text-indigo-400" />
      </div>

      <div>
        <h1 className="text-lg font-bold text-zinc-100">Streamer Chat AI</h1>
        <p className="text-xs text-zinc-400 mt-1">
          La interfaz principal aparece sobre el reproductor de Twitch/YouTube.
        </p>
      </div>

      <div className="w-full text-xs text-zinc-400 border border-zinc-800 rounded-lg p-2 bg-zinc-900/50">
        {statusText || '...'}
      </div>

      <button
        onClick={toggleOverlay}
        className={`flex items-center justify-center gap-2 w-full py-2 rounded-lg font-medium text-sm transition-colors border ${
          enabled === false
            ? 'bg-emerald-500/10 hover:bg-emerald-500/15 text-emerald-200 border-emerald-500/20'
            : 'bg-red-500/10 hover:bg-red-500/15 text-red-200 border-red-500/20'
        }`}
        title="Activa o desactiva el overlay y el análisis en esta pestaña"
      >
        <Power className="w-4 h-4" />
        {enabled === false ? 'Activar overlay' : 'Desactivar overlay'}
      </button>

      <button
        onClick={openOptions}
        className="mt-2 flex items-center justify-center gap-2 w-full bg-zinc-800 hover:bg-zinc-700 text-zinc-200 py-2 rounded-lg font-medium text-sm transition-colors border border-zinc-700"
      >
        <Settings className="w-4 h-4" />
        Abrir Ajustes
      </button>
    </div>
  );
}
