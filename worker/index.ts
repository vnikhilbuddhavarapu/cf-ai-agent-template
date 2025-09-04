/// <reference types="@cloudflare/workers-types" />

import type { Env } from "../worker-configuration";
import { routeAgentRequest } from "agents";
import { getOrCreateSession } from "./session";
export { default as AIAgent } from "./agent";

export default {
  async fetch(
    request: globalThis.Request,
    env: Env,
    ctx: ExecutionContext
  ): Promise<globalThis.Response> {
    void ctx;
    const url = new URL(request.url);

    // Let Agents SDK handle HTTP+WS routing
    const routed = await (routeAgentRequest as unknown as (
      req: globalThis.Request,
      env: Env
    ) => Promise<globalThis.Response | null>)(request, env);
    if (routed) return routed;

    // Session cookie endpoint
    if (url.pathname === "/api/session" && request.method === "GET") {
      return (await getOrCreateSession(request, env)) as unknown as globalThis.Response;
    }

    // IMPORTANT: do NOT detach this method; call it on the binding
    return env.ASSETS.fetch(request); // <-- fixes "Illegal invocation"
  },
} satisfies ExportedHandler<Env>;
