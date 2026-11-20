"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Armchair,
  CircleCheck,
  CircleX,
  DoorOpen,
  Play,
  Users,
  Webhook,
} from "lucide-react";
import { dataSource } from "@/services";
import { keys, useEvent, useSeatAvailability } from "@/hooks/queries";
import { routes } from "@/constants/routes";
import { Button } from "@/components/ui/button";
import {
  EmptyState,
  ErrorState,
  InlineError,
  PageSkeleton,
} from "@/components/shared/states";
import { SeatMap } from "@/features/seating/components/seat-map";
import { cn } from "@/lib/utils";
import { LabLimitError, getLabOverview, runLab } from "../api";
import { DbTerminal } from "./db-terminal";
import {
  DEFAULT_BOTS,
  MAX_BOTS,
  MIN_BOTS,
  type LabOverview,
  type LabQuota,
  type LabRunResult,
  type LabScenario,
} from "../lab";

const scenarios: {
  id: LabScenario;
  icon: typeof Users;
  title: string;
  race: (n: number) => string;
  expect: string;
}[] = [
  {
    id: "same-seat",
    icon: Armchair,
    title: "One seat, one crowd",
    race: (n) => `${n} bots press Reserve on seat A1 at the same instant.`,
    expect: "Exactly 1 holds it. Everyone else is told it’s taken.",
  },
  {
    id: "overlap",
    icon: Users,
    title: "Overlapping groups",
    race: (n) =>
      `${n} bots each grab 3 seats side by side in rows A–B, colliding everywhere.`,
    expect: "No seat in two holds, and no group left half-held.",
  },
  {
    id: "webhooks",
    icon: Webhook,
    title: "Duplicate webhooks",
    race: (n) =>
      `One payment, and the gateway delivers its “paid” webhook ${n} times at once.`,
    expect: "Exactly 1 order and 1 ticket per seat.",
  },
  {
    id: "door",
    icon: DoorOpen,
    title: "Door race",
    race: (n) =>
      `One ticket, scanned by ${n} scanners at Gate A and Gate B at once.`,
    expect: "Exactly 1 admission. The rest learn which gate let the fan in.",
  },
];
const audits: {
  key: keyof LabRunResult["verification"];
  label: string;
}[] = [
  { key: "seatsInTwoHolds", label: "No seat is in two holds" },
  { key: "partialHolds", label: "No group of seats is half-held" },
  { key: "extraOrders", label: "No payment created two orders" },
  { key: "duplicateTickets", label: "No seat has two tickets" },
  { key: "doubleAdmissions", label: "No ticket got in twice" },
];

export function LabPage() {
  if (dataSource !== "supabase")
    return (
      <EmptyState
        title="THE LAB NEEDS THE REAL DATABASE."
        description="Every race runs against Postgres itself. Set NEXT_PUBLIC_DATA_SOURCE=supabase to open the lab."
      />
    );
  return <Lab />;
}

function Lab() {
  const client = useQueryClient();
  const overview = useQuery({
    queryKey: keys.lab,
    queryFn: getLabOverview,
    refetchInterval: 10000,
  });
  const [scenario, setScenario] = useState<LabScenario>("same-seat");
  const [bots, setBots] = useState(DEFAULT_BOTS);
  // The database counts each visitor's runs; this only mirrors its answer.
  const [quota, setQuota] = useState<LabQuota | null>(null);
  const [wait, startWait] = useCountdown();
  const run = useMutation({
    mutationFn: (race: { scenario: LabScenario; bots: number }) =>
      runLab(race.scenario, race.bots),
    onSuccess: (data) => {
      setQuota(data.quota ?? null);
      if (data.quota?.remaining === 0) startWait(data.quota.resetsInSeconds);
    },
    onError: (error) => {
      if (error instanceof LabLimitError) startWait(error.retryAfter);
    },
    onSettled: () => void client.invalidateQueries({ queryKey: keys.lab }),
  });
  if (overview.isPending) return <PageSkeleton cards={2} />;
  if (overview.isError)
    return (
      <ErrorState
        error={overview.error}
        retry={() => void overview.refetch()}
      />
    );
  if (!overview.data.ready || !overview.data.eventSlug)
    return (
      <EmptyState
        title="THE LAB ISN’T SET UP HERE YET."
        description="Load supabase/lab-catalog.sql into this database to create the sandbox event and its bots."
      />
    );
  const chosen = scenarios.find((s) => s.id === scenario)!;
  const result = run.data;
  return (
    <div className="lab">
      <div className="lab-workbench">
        <div className="lab-main">
          <section className="lab-controls" aria-labelledby="lab-pick">
            <h2 id="lab-pick" className="sr-only">
              Choose a race
            </h2>
            <div className="lab-scenarios" role="group" aria-label="Scenarios">
              {scenarios.map((s, i) => (
                <button
                  key={s.id}
                  type="button"
                  className={cn("lab-scenario", scenario === s.id && "active")}
                  aria-pressed={scenario === s.id}
                  onClick={() => setScenario(s.id)}
                >
                  <span className="lab-scenario-top">
                    <span className="lab-scenario-number">0{i + 1}</span>
                    <s.icon size={18} strokeWidth={1.6} aria-hidden="true" />
                  </span>
                  <strong>{s.title}</strong>
                </button>
              ))}
            </div>
            <p className="lab-brief">
              {chosen.race(bots)} <strong>Expect:</strong> {chosen.expect}
            </p>
            <div className="lab-run-bar">
              <label className="lab-slider">
                <span>
                  Concurrent requests <strong>{bots}</strong>
                </span>
                <input
                  type="range"
                  min={MIN_BOTS}
                  max={MAX_BOTS}
                  value={bots}
                  onChange={(e) => setBots(Number(e.target.value))}
                />
              </label>
              <Button
                disabled={
                  run.isPending || overview.data.running || wait !== null
                }
                onClick={() => run.mutate({ scenario, bots })}
              >
                <Play size={17} />
                {run.isPending
                  ? "Racing…"
                  : wait !== null
                    ? `Next race in ${clock(wait)}`
                    : overview.data.running
                      ? "Someone else is racing…"
                      : `Send ${bots} at once`}
              </Button>
              <Button variant="ghost" asChild>
                <Link
                  href={routes.event(overview.data.eventSlug)}
                  target="_blank"
                  rel="noopener"
                >
                  Watch as a fan
                  <ArrowUpRight size={16} />
                </Link>
              </Button>
            </div>
            <p className="fine-print lab-quota">
              {quota && quota.remaining > 0 && wait === null && (
                <strong>
                  {quota.remaining} of {quota.limit} races left.{" "}
                </strong>
              )}
              Each visitor gets 3 races every 10 minutes, so this free-tier
              database stays quick for everyone. The database audits every run
              itself.
            </p>
            <InlineError error={run.error} />
          </section>
          <section
            className="lab-results"
            aria-live="polite"
            aria-label="Result of the latest race"
          >
            {result ? (
              <RunResult result={result} />
            ) : (
              <p className="lab-results-empty">
                <Play size={20} strokeWidth={1.4} aria-hidden="true" />
                Pick a race and send the bots. The verdict shows up here,
                checked by the database.
              </p>
            )}
          </section>
          <LiveSandbox slug={overview.data.eventSlug} />
        </div>
        <DbTerminal
          result={result}
          running={run.isPending}
          error={run.error?.message}
          scenario={run.variables?.scenario ?? scenario}
          bots={run.variables?.bots ?? bots}
        />
      </div>
      <div className="lab-band">
        <Scoreboard overview={overview.data} />
        <section className="lab-how" aria-labelledby="lab-how">
          <p className="eyebrow">NOTHING IS SIMULATED BUT THE PEOPLE</p>
          <h2 id="lab-how">HOW A RACE RUNS.</h2>
          <ol>
            <li>
              The server sends every request at the same moment. Each one is its
              own HTTP call and its own database transaction, acting as a
              different lab bot.
            </li>
            <li>
              They hit the same functions real fans use: holding seats, paying,
              the payment webhook and door check-in. A seat is claimed by one
              conditional update, so only the first transaction to reach it
              succeeds.
            </li>
            <li>
              Afterwards the database audits the sandbox event: seats in two
              holds, half-held groups, extra orders, duplicate tickets, double
              admissions. Every count must be zero.
            </li>
            <li>
              The sandbox is hidden from the catalogue and reset at the start of
              each run. Only one run happens at a time.
            </li>
          </ol>
        </section>
      </div>
    </div>
  );
}

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** Seconds left until a run is allowed again, or null when it is. */
function useCountdown(): [number | null, (seconds: number) => void] {
  const [wait, setWait] = useState<{ until: number; now: number } | null>(null);
  const waiting = wait !== null;
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setWait((w) => (w && now < w.until ? { ...w, now } : null));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [waiting]);
  const start = (seconds: number) => {
    const now = Date.now();
    setWait({ until: now + seconds * 1000, now });
  };
  return [
    wait ? Math.max(1, Math.ceil((wait.until - wait.now) / 1000)) : null,
    start,
  ];
}

/** The sandbox seat map, live: seats flip as the bots claim them. */
function LiveSandbox({ slug }: { slug: string }) {
  const event = useEvent(slug);
  const seats = useSeatAvailability(event.data?.id ?? "");
  return (
    <section className="lab-map" aria-labelledby="lab-map-title">
      <h2 id="lab-map-title" className="lab-subhead">
        THE SANDBOX, LIVE
      </h2>
      {event.isError ? (
        <ErrorState error={event.error} retry={() => void event.refetch()} />
      ) : !event.data || !seats.data ? (
        <PageSkeleton cards={1} />
      ) : (
        <SeatMap venue={event.data.venue} seats={seats.data} readOnly />
      )}
    </section>
  );
}

function RunResult({ result }: { result: LabRunResult }) {
  const { summary, verification } = result;
  const winnerLabel =
    result.scenario === "webhooks"
      ? "Orders created"
      : result.scenario === "door"
        ? "Admitted"
        : "Won a hold";
  return (
    <>
      <div
        className={cn(
          "lab-verdict",
          verification.passed ? "lab-pass" : "lab-fail",
        )}
      >
        {verification.passed ? (
          <CircleCheck size={22} aria-hidden="true" />
        ) : (
          <CircleX size={22} aria-hidden="true" />
        )}
        <div>
          <strong>
            {verification.passed
              ? "PASSED. ZERO DUPLICATES."
              : "FAILED. SEE THE AUDIT."}
          </strong>
          <span>
            {summary.attempts} requests in {summary.elapsedMs} ms
          </span>
        </div>
      </div>
      <div className="lab-stats">
        {[
          { label: "Requests", value: summary.attempts },
          { label: winnerLabel, value: summary.winners },
          {
            label: "Refused",
            value: result.scenario === "webhooks" ? 0 : summary.rejected,
          },
          { label: "Slowest (p95)", value: `${summary.p95Ms} ms` },
        ].map((s) => (
          <div key={s.label}>
            <p className="stat-label">{s.label}</p>
            <p className="stat-value">{s.value}</p>
          </div>
        ))}
      </div>
      <div className="lab-results-detail">
        <div>
          <h3 className="lab-subhead">THE DATABASE’S OWN AUDIT</h3>
          <ul className="lab-audit">
            {audits.map((a) => {
              const count = Number(verification[a.key]);
              return (
                <li key={a.key} className={count === 0 ? "ok" : "bad"}>
                  {count === 0 ? (
                    <CircleCheck size={16} aria-hidden="true" />
                  ) : (
                    <CircleX size={16} aria-hidden="true" />
                  )}
                  {a.label}
                  <span>{count}</span>
                </li>
              );
            })}
            <li className={verification.expectedOutcome ? "ok" : "bad"}>
              {verification.expectedOutcome ? (
                <CircleCheck size={16} aria-hidden="true" />
              ) : (
                <CircleX size={16} aria-hidden="true" />
              )}
              {expectedCopy(result)}
            </li>
          </ul>
        </div>
        <div>
          <h3 className="lab-subhead">EVERY REQUEST</h3>
          <ul className="lab-grid" aria-label="Each request and its outcome">
            {result.attempts.map((a) => (
              <li
                key={a.actor}
                className={a.won ? "won" : "lost"}
                title={`${a.actor}: ${a.outcome.replaceAll("_", " ").toLowerCase()}${a.detail ? ` (${a.detail})` : ""} · ${a.ms} ms`}
              >
                <span className="sr-only">
                  {a.actor}: {a.won ? "won" : "refused"}
                </span>
              </li>
            ))}
          </ul>
          <p className="fine-print">
            Filled squares won the race. Hover one to see the request.
          </p>
        </div>
      </div>
    </>
  );
}

function expectedCopy({ scenario, verification: v }: LabRunResult) {
  if (scenario === "same-seat")
    return `Exactly one bot holds seat A1 (${v.activeHolds} hold${v.activeHolds === 1 ? "" : "s"})`;
  if (scenario === "overlap")
    return `${v.activeHolds} non-overlapping holds covering ${v.heldSeats} seats`;
  if (scenario === "webhooks")
    return `${v.orders} order, ${v.tickets} tickets for ${v.soldSeats} sold seats`;
  return `${v.admissions} admission for 1 ticket`;
}

function Scoreboard({ overview }: { overview: LabOverview }) {
  const totals = overview.totals ?? { runs: 0, attempts: 0, violations: 0 };
  return (
    <section className="lab-scoreboard" aria-labelledby="lab-score">
      <div>
        <p className="eyebrow">EVERY RUN, BY EVERY VISITOR</p>
        <h2 id="lab-score">THE SCOREBOARD.</h2>
      </div>
      <div className="lab-stats">
        {[
          { label: "Races run", value: totals.runs.toLocaleString("en-PH") },
          {
            label: "Requests sent",
            value: totals.attempts.toLocaleString("en-PH"),
          },
          { label: "Duplicates ever", value: totals.violations },
        ].map((s) => (
          <div key={s.label}>
            <p className="stat-label">{s.label}</p>
            <p className="stat-value">{s.value}</p>
          </div>
        ))}
      </div>
      {overview.recent?.length ? (
        <table className="analytics-table lab-recent">
          <caption className="sr-only">Recent lab runs</caption>
          <thead>
            <tr>
              <th scope="col">When</th>
              <th scope="col">Race</th>
              <th scope="col">Requests</th>
              <th scope="col">p95</th>
              <th scope="col">Result</th>
            </tr>
          </thead>
          <tbody>
            {overview.recent.map((r) => (
              <tr key={r.id}>
                <td>
                  <time dateTime={r.startedAt}>
                    {new Date(r.startedAt).toLocaleTimeString("en-PH", {
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </time>
                </td>
                <td>
                  {scenarios.find((s) => s.id === r.scenario)?.title ??
                    r.scenario}
                </td>
                <td>{r.attempts ?? r.bots}</td>
                <td>{r.p95Ms === null ? "—" : `${r.p95Ms} ms`}</td>
                <td>{r.passed ? "Passed" : "Failed"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="fine-print">No races yet. Be the first.</p>
      )}
    </section>
  );
}
