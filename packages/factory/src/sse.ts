import type { FactoryEvent } from "./events";

/**
 * SSE bridge (design D2): `event:` carries the type, `data:` the full event
 * JSON. Pure functions so the route handler stays a two-liner and the
 * encode/parse roundtrip is testable without HTTP.
 */
export const encodeSSE = (event: FactoryEvent): string =>
  `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;

export const toSSEStream = (events: AsyncIterable<FactoryEvent>): ReadableStream<Uint8Array> => {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const event of events) controller.enqueue(encoder.encode(encodeSSE(event)));
        controller.close();
      } catch (cause) {
        controller.error(cause);
      }
    },
  });
};

/** Inverse of encodeSSE over a full SSE body — used by tests and the eval harness. */
export const parseSSE = (body: string): FactoryEvent[] =>
  body
    .split("\n\n")
    .filter((block) => block.includes("data: "))
    .map((block) => {
      const dataLine = block.split("\n").find((l) => l.startsWith("data: "))!;
      return JSON.parse(dataLine.slice("data: ".length)) as FactoryEvent;
    });
