"use client";

import { useState, type FormEvent } from "react";
import { LogoMark } from "@/components/Logo";
import { Mascot } from "@/components/Mascot";
import { ThemeToggle } from "@/components/ThemeToggle";
import VisitorChart from "@/components/VisitorChart";
import { GA_REPORTS_URL } from "@/lib/analytics";
import { MAX_VISIT_LOG, VISIT_DAYS, type AdminSummary, type VisitEntry } from "@/lib/visits";

const label = (day: string) =>
  new Date(day).toLocaleDateString("en", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

const time = (at: string) => new Date(at).toLocaleTimeString("en", { hour: "numeric", minute: "2-digit" });

function Stat({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div className="glass rounded-xl p-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-3xl font-semibold">{value.toLocaleString("en")}</dd>
      {note && <dd className="mt-1 text-xs text-muted-foreground">{note}</dd>}
    </div>
  );
}

/** Password form, then the dashboard: totals, a chart and table of visitors per day, and a visit log for the chosen day. The password is kept only until the page is closed. */
export default function AdminDashboard() {
  const [password, setPassword] = useState("");
  const [summary, setSummary] = useState<AdminSummary | null>(null);
  const [log, setLog] = useState<{ day: string; visits: VisitEntry[] } | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  /** Loads the daily counts, or one day's visit log. */
  async function load(day?: string) {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/visitors${day ? `?day=${day}` : ""}`, {
        headers: { "x-admin-password": password },
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) setError(data.error);
      else if (day) setLog({ day, visits: data.visits });
      else {
        setSummary(data);
        setLog(null);
      }
    } catch {
      setError("Couldn't load the visitors. Try again.");
    } finally {
      setLoading(false);
    }
  }

  function signOut() {
    setSummary(null);
    setLog(null);
    setPassword("");
    setError("");
  }

  const days = summary?.days;

  function submit(e: FormEvent) {
    e.preventDefault();
    load();
  }

  return (
    <main id="main" className="mx-auto w-full max-w-5xl px-4 py-10">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <LogoMark />
          <h1 className="font-display text-2xl font-semibold">Admin dashboard</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {summary && (
            <>
              <a className="btn-secondary" href={GA_REPORTS_URL} target="_blank" rel="noreferrer">
                Google Analytics
              </a>
              <button className="btn-secondary" onClick={() => load()} disabled={loading}>{loading ? "Loading…" : "Refresh"}</button>
              <button className="btn-secondary" onClick={signOut}>Lock</button>
            </>
          )}
          <ThemeToggle />
        </div>
      </header>
      <p role="alert" className="mt-3 text-sm text-danger empty:hidden">{error}</p>
      {summary && days ? (
        <div className={loading ? "opacity-60" : undefined} aria-busy={loading}>
          <dl className="my-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Devices today" value={days[0].devices} note={`${days[1].devices.toLocaleString("en")} yesterday`} />
            <Stat label="Devices, last 7 days" value={summary.devices7} note="Each device counted once" />
            <Stat label="Devices, last 30 days" value={summary.devices30} note="Each device counted once" />
            <Stat label="Interviews saved, last 30 days" value={summary.interviews} note="Online history only" />
          </dl>
          <VisitorChart days={days} selected={log?.day} onSelect={load} />
          {log && (
            <section aria-labelledby="visit-log" className="glass mb-6 rounded-xl p-4">
              <div className="flex items-center justify-between gap-4">
                <h2 id="visit-log" className="font-display text-lg font-semibold">Visits on {label(log.day)}</h2>
                <button className="btn-secondary" onClick={() => setLog(null)}>Close</button>
              </div>
              <p className="my-2 text-sm text-muted-foreground">
                Newest first, up to {MAX_VISIT_LOG} devices. Times are in your time zone. The same IP code means the same address.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-border">
                      {["Device", "IP code", "First seen", "Last seen", "Page loads", "Browser"].map((h) => (
                        <th key={h} scope="col" className="whitespace-nowrap py-2 pr-4">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {log.visits.map((v) => (
                      <tr key={`${v.device}-${v.firstSeen}`} className="border-b border-border align-top last:border-0">
                        <td className="py-2 pr-4 font-mono">{v.device}</td>
                        <td className="py-2 pr-4 font-mono">{v.ip ?? "Unknown"}</td>
                        <td className="whitespace-nowrap py-2 pr-4">{time(v.firstSeen)}</td>
                        <td className="whitespace-nowrap py-2 pr-4">{time(v.lastSeen)}</td>
                        <td className="py-2 pr-4 tabular-nums">{v.views}</td>
                        <td className="min-w-64 break-words py-2">{v.userAgent}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          <div className="glass overflow-x-auto rounded-xl p-4">
            <h2 className="font-display text-lg font-semibold">Last {VISIT_DAYS} days</h2>
            <p className="my-2 text-sm text-muted-foreground">A device is one browser. Select a day to see its visits.</p>
            <table className="w-full text-right text-sm tabular-nums">
              <thead>
                <tr className="border-b border-border">
                  <th scope="col" className="py-2 text-left">Day</th>
                  <th scope="col" className="py-2 pl-3">Devices</th>
                  <th scope="col" className="py-2 pl-3">IPs</th>
                  <th scope="col" className="py-2 pl-3">Page loads</th>
                </tr>
              </thead>
              <tbody>
                {days.map((d) => (
                  <tr key={d.day} className="border-b border-border last:border-0">
                    <th scope="row" className="py-2 text-left font-normal">
                      {d.devices ? (
                        <button
                          className="min-h-11 text-left text-brand underline underline-offset-4"
                          onClick={() => load(d.day)}
                          disabled={loading}
                          aria-pressed={log?.day === d.day}
                        >
                          {label(d.day)}
                        </button>
                      ) : (
                        label(d.day)
                      )}
                    </th>
                    <td className="py-2 pl-3 font-semibold">{d.devices}</td>
                    <td className="py-2 pl-3">{d.ips}</td>
                    <td className="py-2 pl-3">{d.views}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="glass mx-auto mt-10 flex max-w-sm flex-col gap-3 rounded-xl p-6">
          <Mascot pose="guard" className="mx-auto" />
          <label htmlFor="admin-password" className="label">Password</label>
          <input
            id="admin-password"
            type="password"
            autoComplete="current-password"
            required
            className="field"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button className="btn-primary" disabled={loading}>{loading ? "Loading…" : "Open dashboard"}</button>
        </form>
      )}
    </main>
  );
}
