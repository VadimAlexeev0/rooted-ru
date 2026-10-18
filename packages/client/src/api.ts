import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { RPCLinkOptions } from "@orpc/client/fetch";
import type { InferRouterInputs, InferRouterOutputs } from "@orpc/server";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import type { AppRouter, AppRouterClient } from "@rooted-ru/api/routers/index";

// The one way web and native talk to the API: an oRPC client over the Hono
// Worker's /rpc, plus TanStack Query helpers (query keys, options) for it.

export type ApiInputs = InferRouterInputs<AppRouter>;
export type ApiOutputs = InferRouterOutputs<AppRouter>;
export type { AppRouterClient } from "@rooted-ru/api/routers/index";

export type SessionView = ApiOutputs["study"]["session"];
export type StudyCard = SessionView["cards"][number];
export type CardWord = SessionView["words"][number];
export type AnswerResult = ApiOutputs["study"]["answer"];
export type CardAnswer = ApiInputs["study"]["answer"]["answer"];
export type TodayView = ApiOutputs["study"]["today"];
export type WordDetail = ApiOutputs["words"]["get"];

/** The study calls the round screen makes, on the API or offline. */
export interface StudyApi {
  start: (input: ApiInputs["study"]["start"]) => Promise<SessionView>;
  session: (input: ApiInputs["study"]["session"]) => Promise<SessionView>;
  answer: (input: ApiInputs["study"]["answer"]) => Promise<AnswerResult>;
  undo: (input: ApiInputs["study"]["undo"]) => Promise<SessionView>;
  pause: (input: ApiInputs["study"]["pause"]) => Promise<unknown>;
}

export interface StudyClient {
  study: StudyApi;
}

const TRAILING_SLASH = /\/$/u;

export interface ApiClientOptions {
  /** The API origin, e.g. https://api.rootedrussian.com. */
  url: string;
  /** Platform fetch; web adds credentials, native adds the session cookie. */
  fetch?: RPCLinkOptions<object>["fetch"];
  /** Extra headers per request; native sends the session cookie here. */
  headers?: RPCLinkOptions<object>["headers"];
}

export function createApiClient(options: ApiClientOptions) {
  const link = new RPCLink({
    fetch: options.fetch,
    headers: options.headers,
    url: `${options.url.replace(TRAILING_SLASH, "")}/rpc`,
  });
  const client: AppRouterClient = createORPCClient(link);
  return { client, orpc: createTanstackQueryUtils(client) };
}

export type Api = ReturnType<typeof createApiClient>;
