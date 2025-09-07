// src/components/chat/ToolCard.tsx
import { Card, CardDescription, CardTitle } from "../ui/card";
import { Check, Loader2, X } from "lucide-react";

// Progress types (exported so App can import)
export type StepState = "idle" | "active" | "done" | "error";
export type ToolProgress = {
  tool: "getWeather" | "screenshot" | "convertToPdf" | string;
  phase: "running" | "done" | "error";
  steps: Array<{ key: string; label: string; state: StepState; note?: string }>;
  error?: string;
};

// Agnostic card UI. We keep other fields for screenshots/pdf/etc.
export type ToolUI = {
  kind: "progress" | "screenshot" | "generic" | "weather"; // "weather" is for WeatherWidget (rendered OUTSIDE ToolCard)
  title?: string;
  subtitle?: string;
  media?: { type: "image" | "json" | "text"; url?: string; bytesBase64?: string };
  metrics?: Array<{ label: string; value: string }>;
  sourceUrl?: string;
  downloadUrl?: string;

  // NEW: progress block (ToolCard only renders when kind === "progress" OR "screenshot" OR "generic")
  progress?: ToolProgress;

  // Optional payload (ignored by ToolCard). WeatherWidget reads this when kind === "weather".
  data?: unknown;
};

function StepDot({ state }: { state: StepState }) {
  if (state === "active") return <Loader2 className="h-4 w-4 animate-spin" />;
  if (state === "done") return <Check className="h-4 w-4" />;
  if (state === "error") return <X className="h-4 w-4" />;
  return <div className="h-2 w-2 rounded-full bg-neutral-400" />;
}

export function ToolCard({ ui }: { ui: ToolUI }) {
  // 1) PROGRESS (agnostic, compact)
  if (ui.kind === "progress") {
    const steps = ui.progress?.steps ?? [];
    const phase = ui.progress?.phase ?? "running";
    const isError = phase === "error";

    return (
      <Card className="max-w-md border-neutral-200 bg-white/80 p-4 dark:border-neutral-800 dark:bg-neutral-900/60">
        {ui.title && <CardTitle className="text-base">{ui.title}</CardTitle>}
        {ui.subtitle && <CardDescription className="mb-2">{ui.subtitle}</CardDescription>}

        <ol className="space-y-2">
          {steps.map((s) => (
            <li key={s.key} className="flex items-center gap-2 text-sm">
              <StepDot state={s.state} />
              <span className="text-neutral-800 dark:text-neutral-200">{s.label}</span>
              {s.note && <span className="text-neutral-500 dark:text-neutral-400">— {s.note}</span>}
            </li>
          ))}
        </ol>

        {isError && ui.progress?.error && (
          <div className="mt-3 rounded-md border border-red-300 bg-red-50 p-2 text-xs text-red-800 dark:border-red-800/50 dark:bg-red-900/20 dark:text-red-200">
            {ui.progress.error}
          </div>
        )}
      </Card>
    );
  }

  // 2) SCREENSHOT (kept as-is)
  if (ui.kind === "screenshot") {
    return (
      <Card>
        {ui.title && <CardTitle className="mb-1">{ui.title}</CardTitle>}
        {ui.media?.url && (
          <a
            href={ui.downloadUrl ?? ui.media.url}
            target="_blank"
            rel="noreferrer"
            download
            className="block overflow-hidden rounded-2xl border border-neutral-800"
          >
            <img src={ui.media.url} alt={ui.title ?? "Screenshot"} className="w-full object-cover" />
          </a>
        )}
        {ui.subtitle && <CardDescription className="mt-2">{ui.subtitle}</CardDescription>}
      </Card>
    );
  }

  // 3) GENERIC
  return (
    <Card className="max-w-md">
      {ui.title && <CardTitle>{ui.title}</CardTitle>}
      {ui.subtitle && <CardDescription>{ui.subtitle}</CardDescription>}
    </Card>
  );
}
