import { isEnvelope, type Channel, type Envelope } from './protocol';

/** 游戏端：与父窗口（大厅）的通道。只接受来自 window.parent 的消息。 */
export function parentChannel(win: Window, targetOrigin = '*'): Channel {
  return {
    send(msg: Envelope) {
      win.parent.postMessage(msg, targetOrigin);
    },
    onMessage(cb) {
      const handler = (e: MessageEvent) => {
        if (e.source !== win.parent) return;
        if (targetOrigin !== '*' && e.origin !== targetOrigin) return;
        if (isEnvelope(e.data)) cb(e.data);
      };
      win.addEventListener('message', handler);
      return () => win.removeEventListener('message', handler);
    },
  };
}

/** 大厅端：与某个 iframe 里的游戏的通道。只接受来自该 iframe、且 origin 匹配的消息。 */
export function iframeChannel(iframe: HTMLIFrameElement, gameOrigin: string): Channel {
  const win = iframe.ownerDocument.defaultView ?? window;
  return {
    send(msg: Envelope) {
      iframe.contentWindow?.postMessage(msg, gameOrigin);
    },
    onMessage(cb) {
      const handler = (e: MessageEvent) => {
        if (e.source !== iframe.contentWindow) return;
        if (e.origin !== gameOrigin) return;
        if (isEnvelope(e.data)) cb(e.data);
      };
      win.addEventListener('message', handler);
      return () => win.removeEventListener('message', handler);
    },
  };
}

/** 测试用：一对直接相连的内存通道。 */
export function memoryChannelPair(): [Channel, Channel] {
  const listeners: [Set<(m: Envelope) => void>, Set<(m: Envelope) => void>] = [
    new Set(),
    new Set(),
  ];
  const make = (self: 0 | 1): Channel => ({
    send(msg) {
      const other = listeners[self === 0 ? 1 : 0];
      const copy = JSON.parse(JSON.stringify(msg)) as Envelope;
      queueMicrotask(() => other.forEach((cb) => cb(copy)));
    },
    onMessage(cb) {
      listeners[self].add(cb);
      return () => listeners[self].delete(cb);
    },
  });
  return [make(0), make(1)];
}
