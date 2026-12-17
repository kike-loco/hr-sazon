"use client";

import type { TypedDocumentNode } from "@graphql-typed-document-node/core";
import { print } from "graphql";

export type GraphqlPayload<T> = {
  data?: T;
  errors?: { message: string }[];
};

export async function graphqlRequest<TData, TVariables extends Record<string, unknown> = Record<string, never>>(
  document: TypedDocumentNode<TData, TVariables> | string,
  variables?: TVariables,
): Promise<GraphqlPayload<TData>> {
  const query = typeof document === "string" ? document : print(document);
  const response = await fetch("/graphql", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  return (await response.json()) as GraphqlPayload<TData>;
}

/** Atom-driven subscription: NDJSON stream of GraphQL query results. */
export function openGraphqlSubscription<TData, TVariables extends Record<string, unknown>>(
  document: TypedDocumentNode<TData, TVariables> | string,
  variables: TVariables | undefined,
  onPayload: (payload: GraphqlPayload<TData>) => void,
  onError?: (message: string) => void,
): () => void {
  const query = typeof document === "string" ? document : print(document);
  const controller = new AbortController();
  void (async () => {
    try {
      const response = await fetch("/graphql/subscribe", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ query, variables, pollMs: 1500 }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        onError?.(`subscribe ${response.status}`);
        return;
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const msg = JSON.parse(line) as {
              type: string;
              payload?: GraphqlPayload<TData>;
              message?: string;
            };
            if (msg.type === "next" && msg.payload) onPayload(msg.payload);
            if (msg.type === "error" && msg.message) onError?.(msg.message);
          } catch {
            // ignore partial JSON
          }
        }
      }
    } catch (error) {
      if ((error as { name?: string })?.name === "AbortError") return;
      onError?.(error instanceof Error ? error.message : String(error));
    }
  })();
  return () => controller.abort();
}
