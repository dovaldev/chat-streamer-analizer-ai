import React from 'react';
import { createRoot } from 'react-dom/client';
import { Overlay } from './Overlay';
import { startChatObserver, stopChatObserver } from './chatObserver';
import '../index.css';
import { WebLLMMessage } from '../shared/types';

const containerId = 'streamer-chat-analyzer-root';
let isEnabled = true;
let reactRoot: ReturnType<typeof createRoot> | null = null;

function mountOverlay() {
  if (!isEnabled) return;
  if (document.getElementById(containerId)) return;

  const container = document.createElement('div');
  container.id = containerId;
  
  // Contenedor invisible pero que ocupa toda la pantalla para que los hijos fixed funcionen bien
  container.style.position = 'fixed';
  container.style.top = '0';
  container.style.left = '0';
  container.style.width = '100vw';
  container.style.height = '100vh';
  container.style.zIndex = '9999999';
  container.style.pointerEvents = 'none'; // Importante: deja pasar clics a Twitch
  container.style.display = 'block';
  
  document.body.appendChild(container);

  reactRoot = createRoot(container);
  reactRoot.render(<Overlay />);

  startChatObserver();
}

function unmountOverlay() {
  stopChatObserver();
  const container = document.getElementById(containerId);
  if (container) {
    try {
      reactRoot?.unmount();
    } catch {
      // ignore
    }
    reactRoot = null;
    container.remove();
  }
}

function init() {
  mountOverlay();
}

function setupRuntimeControls() {
  try {
    chrome.runtime.onMessage.addListener((message: WebLLMMessage, _sender, sendResponse) => {
      if (!message || typeof message !== 'object' || !('type' in message)) return;

      if (message.type === 'GET_OVERLAY_STATUS') {
        sendResponse?.({ enabled: isEnabled });
        return true;
      }

      if (message.type === 'ENABLE_OVERLAY') {
        isEnabled = true;
        mountOverlay();
        sendResponse?.({ status: 'enabled' });
        return true;
      }

      if (message.type === 'DISABLE_OVERLAY') {
        isEnabled = false;
        unmountOverlay();
        // También paramos el análisis en background (si estaba activo)
        void chrome.runtime.sendMessage({ type: 'STOP_ANALYSIS' } as WebLLMMessage).catch(() => undefined);
        sendResponse?.({ status: 'disabled' });
        return true;
      }
    });
  } catch {
    // ignore
  }
}

setupRuntimeControls();

// Only initialize if we are on a valid stream page
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
