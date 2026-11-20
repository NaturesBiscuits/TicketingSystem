"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { LabRunResult, LabScenario } from "../lab";
import {
  PROMPT,
  errorLines,
  idleLines,
  runningLines,
  transcript,
  type TermLine,
} from "../terminal";

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * A read-only view of what Postgres returned for the latest run, laid out like
 * psql. There is no input: visitors watch it, they can't type into it.
 */
export function DbTerminal({
  result,
  running,
  error,
  scenario,
  bots,
}: {
  result?: LabRunResult;
  running: boolean;
  error?: string;
  scenario: LabScenario;
  bots: number;
}) {
  const lines = useMemo(
    () =>
      running
        ? runningLines(scenario, bots)
        : error
          ? errorLines(error)
          : result
            ? transcript(result)
            : idleLines(),
    [running, error, result, scenario, bots],
  );
  const screenKey = running
    ? "running"
    : error
      ? "error"
      : (result?.runId ?? "idle");
  return (
    <aside className="lab-console" aria-labelledby="lab-console-title">
      <p className="eyebrow">READ-ONLY DATABASE TERMINAL</p>
      <h2 id="lab-console-title">WHAT POSTGRES SAW.</h2>
      <div className="db-terminal">
        <div className="db-terminal-bar">
          <span className="db-terminal-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span>postgres · ticketing · read-only</span>
        </div>
        <Screen
          key={screenKey}
          lines={lines}
          replay={!!result && !running && !error}
          busy={running}
        />
      </div>
      <p className="fine-print">
        Every value comes from the database for this run: the backend process
        (pid), the transaction id (xid) and its own clock. Results are laid out
        as psql tables.
      </p>
    </aside>
  );
}

function Screen({
  lines,
  replay,
  busy,
}: {
  lines: TermLine[];
  replay: boolean;
  busy: boolean;
}) {
  // A finished run is typed out quickly (about a second), top to bottom.
  const [shown, setShown] = useState(() =>
    replay && !prefersReducedMotion() ? 0 : lines.length,
  );
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (shown >= lines.length) return;
    const step = Math.max(1, Math.ceil(lines.length / 45));
    const timer = window.setTimeout(
      () => setShown((n) => Math.min(lines.length, n + step)),
      22,
    );
    return () => window.clearTimeout(timer);
  }, [shown, lines.length]);
  useEffect(() => {
    const el = ref.current;
    if (el && replay) el.scrollTop = el.scrollHeight;
  }, [shown, replay]);
  const done = shown >= lines.length;
  return (
    <div
      ref={ref}
      className="db-terminal-screen"
      role="log"
      aria-live="off"
      aria-label="Database transcript for the latest run"
      tabIndex={0}
    >
      {lines.slice(0, shown).map((line, i) => (
        <div
          key={i}
          className={`db-line db-${line.kind}${line.table ? " db-table" : ""}`}
        >
          {line.text || " "}
        </div>
      ))}
      {done && (
        <div className="db-line db-prompt">
          {busy ? "" : PROMPT}
          <span className="db-cursor" aria-hidden="true" />
        </div>
      )}
    </div>
  );
}
