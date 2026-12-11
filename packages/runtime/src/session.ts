import { ConnectionError } from "@gira-hs/model";
import type { QcSession } from "@gira-hs/model";
import type { QcClient } from "@gira-hs/protocol";

export const MIN_BACKOFF_MS = 3_000;
export const MAX_BACKOFF_MS = 30_000;
const SESSION_TIMEOUT_MS = 10_000;

export interface PendingSession {
  promise: Promise<QcSession>;
  cancel: () => void;
}

export function waitForSession(client: QcClient): PendingSession {
  let sessionTimer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => {
    if (sessionTimer) {
      clearTimeout(sessionTimer);
      sessionTimer = undefined;
    }
  };
  const promise = new Promise<QcSession>((resolve, reject) => {
    sessionTimer = setTimeout(
      () => reject(new ConnectionError("Timed out waiting for type 93")),
      SESSION_TIMEOUT_MS,
    );
    client.once("session", (session) => {
      cancel();
      resolve(session);
    });
  });
  return { promise, cancel };
}
