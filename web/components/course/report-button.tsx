"use client";
export function ReportButton({ s }: { code: string; name: string; s: { prompt: string; open: string } }) { return <span>{s.prompt} {s.open}</span>; }
