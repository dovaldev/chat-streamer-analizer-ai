import { v4 as uuidv4 } from 'uuid';
import { WebLLMMessage } from '../shared/types';

let observer: MutationObserver | null = null;
let isObserving = false;
let contextInvalidated = false;

function isExtensionContextValid() {
  try {
    return !contextInvalidated && Boolean(chrome?.runtime?.id);
  } catch {
    return false;
  }
}

function handleContextInvalidation(error: unknown) {
  if (error instanceof Error && error.message?.includes('Extension context invalidated')) {
    contextInvalidated = true;
    console.warn('Chat AI Analyzer: Extension updated. Refresh the page to reconnect the overlay.');
    stopChatObserver();
  }
}

export function startChatObserver() {
  if (isObserving) return;

  const isTwitch = window.location.hostname.includes('twitch.tv');
  const isYouTube = window.location.hostname.includes('youtube.com');

  const handleNewMessage = (node: Element) => {
    let text = '';
    let author = '';

    if (isTwitch) {
      const textNode = node.querySelector('.text-fragment');
      const authorNode = node.querySelector('.chat-author__display-name');
      if (textNode && authorNode) {
        text = textNode.textContent || '';
        author = authorNode.textContent || '';
      }
    } else if (isYouTube) {
      const textNode = node.querySelector('#message');
      const authorNode = node.querySelector('#author-name');
      if (textNode && authorNode) {
        text = textNode.textContent || '';
        author = authorNode.textContent || '';
      }
    }

    if (text && author) {
      const message: WebLLMMessage = {
        type: 'NEW_CHAT_MESSAGE',
        payload: {
          id: uuidv4(),
          author,
          text,
          timestamp: Date.now(),
        },
      };
      
      if (!isExtensionContextValid()) {
        return;
      }

      void chrome.runtime.sendMessage(message).catch((error: unknown) => {
        handleContextInvalidation(error);
      });
    }
  };

  observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type === 'childList') {
        mutation.addedNodes.forEach((node) => {
          if (node.nodeType === Node.ELEMENT_NODE) {
            handleNewMessage(node as Element);
          }
        });
      }
    }
  });

  // Keep trying to find the chat container
  const findContainerAndObserve = () => {
    let container: Element | null = null;
    if (isTwitch) {
      container = document.querySelector('.chat-scrollable-area__message-container');
    } else if (isYouTube) {
      container = document.querySelector('#item-scroller.yt-live-chat-item-list-renderer');
    }

    if (container) {
      observer?.observe(container, { childList: true, subtree: true });
      isObserving = true;
    } else {
      setTimeout(findContainerAndObserve, 2000);
    }
  };

  findContainerAndObserve();
}

export function stopChatObserver() {
  if (observer) {
    observer.disconnect();
    isObserving = false;
  }
}
