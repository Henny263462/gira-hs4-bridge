export function connectEvents(
  onEvent: (event: { type: string; payload: Record<string, unknown> }) => void,
): () => void {
  const protocol = location.protocol === "https:" ? "wss" : "ws";
  const socket = new WebSocket(`${protocol}://${location.host}/api/v1/ws`);
  socket.onmessage = (message) => {
    try {
      onEvent(
        JSON.parse(String(message.data)) as { type: string; payload: Record<string, unknown> },
      );
    } catch {
      // ignore malformed events
    }
  };
  return () => socket.close();
}
