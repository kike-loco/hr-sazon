/**
 * Server-side GraphQL client for Dgraph Alpha (/graphql) with ACL.
 */
import { dgraphConfigured, dgraphFetch } from "@/lib/dgraph";

export type GraphqlResponse<T> = {
  data?: T;
  errors?: { message: string }[];
};

export async function dgraphGraphql<T>(
  query: string,
  variables?: Record<string, unknown>,
): Promise<GraphqlResponse<T>> {
  if (!dgraphConfigured()) throw new Error("dgraph url");
  const response = await dgraphFetch("/graphql", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const body = (await response.json()) as GraphqlResponse<T>;
  if (!response.ok) {
    throw new Error(`dgraph graphql ${response.status}: ${JSON.stringify(body.errors ?? body).slice(0, 200)}`);
  }
  return body;
}

export function graphqlErrorMessage(body: GraphqlResponse<unknown>): string | null {
  const first = body.errors?.[0]?.message;
  return first ? String(first) : null;
}
