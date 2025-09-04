import { Card, CardDescription, CardTitle } from "../ui/card";


export type ToolUI = {
kind: 'weather' | 'screenshot' | 'generic';
title?: string;
subtitle?: string;
media?: { type: 'image' | 'json' | 'text'; url?: string; bytesBase64?: string };
metrics?: Array<{ label: string; value: string }>;
sourceUrl?: string;
downloadUrl?: string;
};


export function ToolCard({ ui }: { ui: ToolUI }) {
if (ui.kind === 'weather') {
const hourly = ui.metrics ?? [];
return (
<Card className="bg-blue-600/90 text-white border-blue-400/40 shadow-lg shadow-blue-400/10">
<div className="flex items-start justify-between">
<div>
<CardTitle className="text-3xl">{ui.title}</CardTitle>
<CardDescription className="text-white/80">{ui.subtitle}</CardDescription>
</div>
<div className="text-5xl font-bold">{hourly[0]?.value ?? '--'}°C</div>
</div>
<div className="mt-4 grid grid-cols-5 gap-3">
{hourly.slice(0,5).map((m, i) => (
<div key={i} className="rounded-2xl bg-blue-500/40 p-3 text-center">
<div className="text-sm">{m.label}</div>
<div className="text-lg font-semibold">{m.value}</div>
</div>
))}
</div>
</Card>
)
}


if (ui.kind === 'screenshot') {
return (
<Card>
<CardTitle className="mb-2">{ui.title}</CardTitle>
{ui.media?.url && (
<a href={ui.downloadUrl ?? ui.media.url} target="_blank" rel="noreferrer" download className="block overflow-hidden rounded-2xl border border-neutral-800">
<img src={ui.media.url} alt={ui.title ?? 'Screenshot'} className="w-full object-cover" />
</a>
)}
{ui.subtitle && <CardDescription className="mt-2">{ui.subtitle}</CardDescription>}
</Card>
)
}


return (
<Card>
{ui.title && <CardTitle>{ui.title}</CardTitle>}
{ui.subtitle && <CardDescription>{ui.subtitle}</CardDescription>}
</Card>
)
}