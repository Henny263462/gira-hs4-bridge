import type { WsEvent } from "@gira-hs/api-contract";

export function connectEvents(onEvent: (event: WsEvent) => void): () => void {
  const protocol = location.protocol === "https:" ? "wss" : "ws";
  const socket = new WebSocket(`${protocol}://${location.host}/api/v1/ws`);
  socket.onmessage = (message) => {
    try {
      onEvent(JSON.parse(String(message.data)) as WsEvent);
    } catch {
      // ignore malformed events
    }
  };
  return () => socket.close();
}
