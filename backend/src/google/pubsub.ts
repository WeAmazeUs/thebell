import { GoogleAuth } from "google-auth-library";
import type { Logger } from "../logger.js";

interface PullResponse {
  receivedMessages?: Array<{
    ackId: string;
    message?: { data?: string; messageId?: string };
  }>;
}

export function createPubSubTokenProvider(): () => Promise<string> {
  const auth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/pubsub"] });
  return async () => {
    const client = await auth.getClient();
    const token = await client.getAccessToken();
    if (!token.token) throw new Error("Google Cloud credentials did not return an access token");
    return token.token;
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function startPubSubLoop(options: {
  subscription: string;
  logger: Logger;
  getAccessToken: () => Promise<string>;
  onMessage: (data: unknown) => Promise<void>;
}): () => void {
  let stopped = false;
  const subscription = options.subscription.replace(/^\/+/, "");
  const pullUrl = `https://pubsub.googleapis.com/v1/${subscription}:pull`;
  const ackUrl = `https://pubsub.googleapis.com/v1/${subscription}:acknowledge`;

  const tick = async () => {
    while (!stopped) {
      try {
        const token = await options.getAccessToken();
        const response = await fetch(pullUrl, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ maxMessages: 20 }),
          signal: AbortSignal.timeout(30_000),
        });
        if (!response.ok) {
          options.logger.error({ status: response.status }, "Pub/Sub pull failed");
          await sleep(10_000);
          continue;
        }
        const body = (await response.json()) as PullResponse;
        const messages = body.receivedMessages ?? [];
        const ackIds: string[] = [];
        for (const message of messages) {
          try {
            const raw = message.message?.data
              ? (JSON.parse(Buffer.from(message.message.data, "base64").toString("utf8")) as unknown)
              : {};
            await options.onMessage(raw);
          } catch (error) {
            options.logger.error({ err: error, messageId: message.message?.messageId }, "Dropping Pub/Sub message");
          }
          ackIds.push(message.ackId);
        }
        if (ackIds.length > 0) {
          const ack = await fetch(ackUrl, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ ackIds }),
          });
          if (!ack.ok) options.logger.error({ status: ack.status }, "Pub/Sub ack failed");
        }
        await sleep(messages.length > 0 ? 250 : 2000);
      } catch (error) {
        if (stopped) return;
        options.logger.error({ err: error }, "Pub/Sub loop error");
        await sleep(5000);
      }
    }
  };

  void tick();
  return () => {
    stopped = true;
  };
}
