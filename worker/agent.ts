/// <reference lib="webworker" />
import { Agent, type Connection, type ConnectionContext } from "agents";
import type { Env, ChatMessage } from "../worker-configuration";

/** One chat line stored in SQLite and mirrored in state */
type Msg = { role: "user" | "assistant"; content: string; ts: number };

/** Agent state mirrored to clients on connect */
type State = {
  model: string;
  messages: Msg[];          // chronological
  createdAt: number;
  expiresAt: number;        // not used for alarms; just a soft hint
};

// 24h in ms (used only for soft expiry / pruning on write)
const DAY = 86_400_000;
// Default model
const DEFAULT_MODEL = "@cf/meta/llama-4-scout-17b-16e-instruct";

function isReadableStream(x: unknown): x is ReadableStream<Uint8Array> {
  return typeof x === "object" && x !== null &&
         typeof (x as ReadableStream<Uint8Array>).getReader === "function";
}

export default class AIAgent extends Agent<Env, State> {
  // TS visibility only (runtime provided by Agents)
  declare env: Env;

  initialState: State = {
    model: DEFAULT_MODEL,
    messages: [],
    createdAt: Date.now(),
    expiresAt: Date.now() + DAY,
  };

  async onConnect(conn: Connection, ctx: ConnectionContext) {
    console.log("[agent] connect", { name: this.name, url: ctx.request.url });
    await this.#schema();

    // Re-hydrate last N messages from SQL into state if state is empty
    if (!this.state.messages?.length) {
      const rows = await this.sql<Msg>`SELECT role, content, ts FROM messages ORDER BY ts ASC`;
      this.setState({
        ...this.state,
        messages: rows,
        // refresh soft expiry, but DO NOT schedule anything
        expiresAt: Date.now() + DAY,
      });
    }

    conn.send(JSON.stringify({ type: "ready", state: this.state }));
  }

  async onMessage(conn: Connection, message: string | ArrayBuffer | ArrayBufferView) {
    if (typeof message !== "string") return;
    let data: { type?: "chat" | "reset" | "model"; text?: string; model?: string } | null = null;
    try { data = JSON.parse(message); } catch { /* ignore */ }
    if (!data?.type) return;

    if (data.type === "model" && data.model) {
      this.setState({ ...this.state, model: data.model, expiresAt: Date.now() + DAY });
      console.log("[agent] model set", { model: data.model });
      return;
    }

    if (data.type === "reset") {
      await this.sql`DELETE FROM messages`;
      this.setState({
        model: this.state.model || DEFAULT_MODEL,
        messages: [],
        createdAt: Date.now(),
        expiresAt: Date.now() + DAY,
      });
      conn.send(JSON.stringify({ type: "cleared" }));
      return;
    }

    if (data.type === "chat") {
      const userText = (data.text || "").trim();
      if (!userText) return;

      const now = Date.now();
      // Persist user message
      await this.sql`INSERT INTO messages (role, content, ts) VALUES ('user', ${userText}, ${now})`;
      const userMsg: Msg = { role: "user", content: userText, ts: now };

      // Update state with new user message
      const nextUserState: State = {
        ...this.state,
        messages: [...this.state.messages, userMsg],
        expiresAt: Date.now() + DAY,
      };
      this.setState(nextUserState);

      // Build chat history for the model as ChatMessage[]
      // Keep only the last ~40 lines to avoid overly long prompts
      const history: ChatMessage[] = nextUserState.messages
        .slice(-40)
        .map((m) => ({ role: m.role, content: m.content }));

      // Stream completion
      let full = "";
      try {
        const out = await this.env.AI.run(this.state.model || DEFAULT_MODEL, {
          messages: history,
          stream: true,
          // add your temperature/top_p here if desired
        });

        const stream = this.#asReadableStream(out);
        if (!stream) {
          const fallbackText = typeof out === "string" ? out : "[no response]";
          await this.#saveAssistant(conn, fallbackText);
          return;
        }

        const reader = stream.getReader();
        const decoder = new TextDecoder();

        // Parse SSE frames of Workers AI (lines beginning with "data:")
        let buffer = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          // process full frames separated by blank line
          let idx: number;
          while ((idx = buffer.indexOf("\n\n")) !== -1) {
            const frame = buffer.slice(0, idx);
            buffer = buffer.slice(idx + 2);

            for (const line of frame.replace(/\r\n/g, "\n").split("\n")) {
              if (!line.startsWith("data:")) continue;
              const payload = line.slice(5).trimStart();
              if (!payload || payload === "[DONE]") continue;

              try {
                const json = JSON.parse(payload);
                const piece = typeof json?.response === "string" ? (json.response as string) : "";
                if (piece) {
                  full += piece;
                  conn.send(JSON.stringify({ type: "delta", text: piece }));
                }
              } catch {
                // sometimes the payload is a raw string
                full += payload;
                conn.send(JSON.stringify({ type: "delta", text: payload }));
              }
            }
          }
        }
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        console.log("[agent] stream error:", msg);
        full = full || "_(stream error)_";
      } finally {
        conn.send(JSON.stringify({ type: "done" }));
      }

      // Save assistant reply and update state
      await this.#saveAssistant(conn, full);
    }
  }

  // ----- Helpers -----

  async #saveAssistant(conn: Connection, text: string) {
    const ts = Date.now();
    await this.sql`INSERT INTO messages (role, content, ts) VALUES ('assistant', ${text}, ${ts})`;

    const next: State = {
      ...this.state,
      messages: [...this.state.messages, { role: "assistant", content: text, ts }],
      expiresAt: Date.now() + DAY,
    };
    this.setState(next);
    // (We don't need to send anything here; UI already got stream + "done")
  }

  #asReadableStream(v: unknown): ReadableStream<Uint8Array> | null {
    return isReadableStream(v) ? v : null;
  }

  async #schema() {
    await this.sql`
      CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY,
        role   TEXT    NOT NULL,  -- 'user' | 'assistant'
        content TEXT   NOT NULL,
        ts      INTEGER NOT NULL
      )`;
  }
}
