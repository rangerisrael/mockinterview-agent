"use client";

import { useState } from "react";
import type { VisitDay } from "@/lib/visits";

const short = (day: string) => new Date(day).toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" });

/** Whole-number axis ticks from 0 to just above the highest value, in steps of 1, 2 or 5 × 10ⁿ. */
function ticksFor(max: number) {
  let step = 1;
  for (let i = 0; step * 4 < max; i++) step = [1, 2, 5][i % 3] * 10 ** Math.floor(i / 3);
  const count = Math.max(1, Math.ceil(max / step));
  return Array.from({ length: count + 1 }, (_, i) => i * step);
}

/** Devices per day as columns, oldest first. The table under it on the dashboard has the same numbers. */
export default function VisitorChart({ days, selected, onSelect }: { days: VisitDay[]; selected?: string; onSelect: (day: string) => void }) {
  const [active, setActive] = useState<number | null>(null);
  const data = [...days].reverse();
  const ticks = ticksFor(Math.max(...data.map((d) => d.devices)));
  const top = ticks[ticks.length - 1];
  const tip = active === null ? null : data[active];

  return (
    <section aria-labelledby="visitor-chart" className="glass mb-6 rounded-xl p-4">
      <h2 id="visitor-chart" className="font-display text-lg font-semibold">Devices per day</h2>
      <div className="relative ml-10 mt-10 h-48">
        {ticks.map((t) => (
          <div key={t} className="absolute inset-x-0 border-t border-border" style={{ bottom: `${(t / top) * 100}%` }} aria-hidden="true">
            <span className="absolute right-full -translate-y-1/2 pr-2 text-xs tabular-nums text-muted-foreground">{t.toLocaleString("en")}</span>
          </div>
        ))}
        <div className="absolute inset-0 flex">
          {data.map((d, i) => (
            <button
              key={d.day}
              type="button"
              className="group flex h-full min-w-0 flex-1 items-end justify-center px-px"
              aria-label={`${short(d.day)}: ${d.devices} devices, ${d.ips} IPs, ${d.views} page loads`}
              aria-pressed={selected === d.day}
              aria-disabled={!d.devices}
              onClick={() => d.devices && onSelect(d.day)}
              onPointerEnter={() => setActive(i)}
              onPointerLeave={() => setActive(null)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
            >
              <span
                className={`block w-full max-w-6 rounded-t bg-brand group-hover:opacity-75 dark:bg-[#4fae7b] ${selected === d.day ? "outline-2 outline-offset-1 outline-fg" : ""}`}
                style={{ height: `${(d.devices / top) * 100}%` }}
              />
            </button>
          ))}
        </div>
        {tip && active !== null && (
          <div
            className="pointer-events-none absolute bottom-full z-10 mb-1 w-max -translate-x-1/2 rounded-control border border-border bg-surface px-3 py-1.5 text-xs text-muted-foreground shadow-md"
            style={{ left: `clamp(4.5rem, ${((active + 0.5) / data.length) * 100}%, calc(100% - 4.5rem))` }}
            aria-hidden="true"
          >
            <strong className="text-sm text-fg">{tip.devices.toLocaleString("en")}</strong> {tip.devices === 1 ? "device" : "devices"} · {short(tip.day)}
          </div>
        )}
      </div>
      <div className="ml-10 mt-2 flex justify-between text-xs text-muted-foreground" aria-hidden="true">
        {[0, Math.floor(data.length / 2), data.length - 1].map((i) => (
          <span key={i}>{short(data[i].day)}</span>
        ))}
      </div>
    </section>
  );
}
