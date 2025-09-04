import { useEffect, useMemo, useRef, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { MessageBubble } from "./components/chat/MessageBubble";
import { ToolCard, type ToolUI } from "./components/chat/ToolCard"
import { Button } from "./components/ui/button";
import { SuggestionChips } from "./components/chat/SuggestionChips";
import { useTheme } from "./theme/useTheme";
import type { ModelId } from "./components/chat/ModelPicker";
import { ChatInput } from "./components/chat/ChatInput";
import { AgentClient, type AgentState } from "./agent/wsClient";

export type ChatMessage =
  | { id: string; role: "user" | "assistant"; content: string }
  | { id: string; role: "tool"; toolUI: ToolUI };


export default function App() {
  const hydratedRef = useRef(false);
  const { theme, setTheme } = useTheme();
  const [model, setModel] = useState<ModelId>("@cf/meta/llama-4-scout-17b-16e-instruct");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pending, setPending] = useState(false);
  const clientRef = useRef<AgentClient | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

// Autoscroll on update
useEffect(() => {
  scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
}, [messages, pending]);

// Connect once
useEffect(() => {
  // 1) create once
  if (!clientRef.current) {
    clientRef.current = new AgentClient();
  }
  const client = clientRef.current;

  // 2) (re)attach handlers — safe to do on every mount
  client.onReady = (s: AgentState) => {
    console.log("[ui] ready", s);
    setModel(s.model as ModelId);
  
    // Hydrate chat from server state exactly once per page load
    if (!hydratedRef.current) {
      const msgs = Array.isArray(s.messages) ? s.messages : [];
      if (msgs.length) {
        setMessages(
          msgs.map((m) => ({
            id: crypto.randomUUID(),
            role: m.role,        // "user" | "assistant"
            content: m.content,
          }))
        );
      }
      hydratedRef.current = true;
    }
  };
  client.onDelta = (t) => {
    setPending(true);
    setMessages((m) => {
      const last = m[m.length - 1];
      if (!last || last.role !== "assistant") {
        return [...m, { id: crypto.randomUUID(), role: "assistant", content: t }];
      }
      const updated = [...m];
      updated[updated.length - 1] = { ...last, content: last.content + t };
      return updated;
    });
  };
  client.onDone = () => setPending(false);
  client.onCleared = () => {
    hydratedRef.current = false;  // allow hydration again after a reset
    setMessages([]);
  };

  // 3) connect only if not already open/connecting
  //    (implement these tiny helpers in AgentClient if you haven't)
  //    isOpen(): readyState === OPEN, isConnecting(): readyState === CONNECTING
  const maybeConnect = async () => {
    // @ts-expect-error allow calling if you didn't type these yet
    if (client.isOpen?.() || client.isConnecting?.()) return;
    try {
      await client.connect();
      // 4) send initial model only once per page lifetime
      //    use a flag on the instance to avoid duplicate “model set”
      // @ts-expect-error stash a private flag on the instance
      if (!client._initialModelSent) {
        client.setModel(model);
        // @ts-expect-error private flag
        client._initialModelSent = true;
      }
    } catch (e) {
      console.log("[ws] connect suppressed (dev)", e);
    }
  };

  void maybeConnect();

  // 5) IMPORTANT: no close() in dev StrictMode cleanup
  // The real close will happen when the tab unloads.
  return () => { /* no-op to avoid StrictMode double-close */ };
// eslint-disable-next-line react-hooks/exhaustive-deps
}, []);


  function send(text: string) {
    setMessages((m) => [...m, { id: crypto.randomUUID(), role: "user", content: text }]);
    setPending(true);
    clientRef.current?.chat(text);
  }

  function changeModel(next: ModelId) {
    setModel(next);
    clientRef.current?.setModel(next);
  }

  function resetChat() {
    clientRef.current?.reset();
    setMessages([]);
  }

  const canReset = useMemo(() => messages.length > 0, [messages]);

  return (
    <div className="bg-app min-h-svh">
      <div className="mx-auto grid min-h-svh w-full place-items-center p-4">
        <div className="w-full max-w-3xl">
          <header className="mb-3 flex items-center justify-between gap-3">
            <div className="text-lg font-semibold">AI Agent Template</div>
            <div className="flex items-center gap-2">
              <Button variant="ghost" aria-label="toggle theme"
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")} title="Toggle theme">
                {theme === "dark" ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
              </Button>
              <Button variant="outline" onClick={resetChat} disabled={!canReset} title="Reset chat">Reset</Button>
            </div>
          </header>

          <section className="card-surface h-[min(84svh,900px)] p-3">
            <div className="flex h-full flex-col">
              <div ref={scrollRef} className="chat-scroll flex-1 overflow-y-auto px-1 py-2">
                {messages.length === 0 ? (
                  <div className="grid h-full place-items-center">
                    <div className="max-w-md text-center">
                      <h2 className="mb-2 text-2xl font-medium">Hello there! 👋</h2>
                      <p className="mb-4 text-neutral-600 dark:text-neutral-300">
                        This AI Agent template is fully hackable. Swap models, add tools, and theme the UI.
                      </p>
                      <div className="mb-6 text-sm text-neutral-600 dark:text-neutral-300">
                        <div className="mb-1 font-semibold text-neutral-800 dark:text-neutral-200">Available tools (v1):</div>
                        <ul className="list-disc pl-5 text-left">
                          <li>Weather (pretty card UI)</li>
                          <li>Browse/Screenshot (preview + download)</li>
                          <li>Schedule reminders</li>
                        </ul>
                      </div>
                      <SuggestionChips onPick={send} />
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {messages.map((m) =>
                      m.role === "tool" ? (
                        <div key={m.id} className="px-1"><ToolCard ui={m.toolUI} /></div>
                      ) : (
                        <div key={m.id} className="px-1"><MessageBubble role={m.role}>{m.content}</MessageBubble></div>
                      )
                    )}
                    {pending && <MessageBubble role="assistant" pending />}
                  </div>
                )}
              </div>

              <div className="mt-2">
                <ChatInput onSend={send} disabled={pending} model={model} onModelChange={changeModel} />
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}