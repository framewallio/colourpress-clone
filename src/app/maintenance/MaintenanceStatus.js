"use client";
import { useEffect, useState } from "react";
const pad = value => String(value).padStart(2, "0");
export default function MaintenanceStatus({ expectedBackAt, startedAt }) {
  const [now, setNow] = useState(null);
  useEffect(() => { const first = setTimeout(() => setNow(Date.now()), 0); const id = setInterval(() => setNow(Date.now()), 1000); return () => { clearTimeout(first); clearInterval(id); }; }, []);
  const end = expectedBackAt ? new Date(expectedBackAt).getTime() : NaN; const start = startedAt ? new Date(startedAt).getTime() : NaN; const hasEnd = Number.isFinite(end); const determinate = hasEnd && Number.isFinite(start) && end > start;
  let status = "Back shortly";
  if (hasEnd && now !== null) { const remaining = Math.max(0, end - now); if (remaining > 0) { const h = Math.floor(remaining / 3600000); const m = Math.floor((remaining % 3600000) / 60000); const s = Math.floor((remaining % 60000) / 1000); status = `Back in ${pad(h)}:${pad(m)}:${pad(s)}`; } else status = "Almost there"; }
  let fraction = 0.02; if (determinate && now !== null) fraction = Math.min(1, Math.max(0.02, (now - start) / (end - start))); const percent = Math.round(fraction * 100);
  return <><div className="mb-3.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[15px] tracking-[-0.01em]"><span className="flex items-center gap-2.5 text-[#6b6b6b]"><span className="cp-dot inline-block h-2 w-2 rounded-full bg-[#111111]" />Maintenance in progress</span><span className="tabular-nums text-[#111111]">{status}</span></div><div role="progressbar" aria-label="Maintenance progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={determinate ? percent : undefined} className="relative mb-7 h-0.5 overflow-hidden bg-[#e5e5e5]">{determinate ? <div className="absolute inset-y-0 left-0 overflow-hidden bg-[#111111]" style={{ width: `${(fraction * 100).toFixed(2)}%` }}><span className="cp-glint absolute inset-y-0 left-0 w-1/4" style={{ background: "linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,0.75), rgba(255,255,255,0))" }} /></div> : <span className="cp-slide absolute inset-y-0 left-0 w-1/5 bg-[#111111]" />}</div></>;
}
