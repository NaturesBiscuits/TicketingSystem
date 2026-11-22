"use client";
import { useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  CircleCheck,
  CircleX,
  MousePointerClick,
  Play,
  RotateCcw,
} from "lucide-react";
import { dataSource } from "@/services";
import { keys, useEvent, useSeatAvailability } from "@/hooks/queries";
import { Button } from "@/components/ui/button";
import {
  EmptyState,
  ErrorState,
  InlineError,
  PageSkeleton,
} from "@/components/shared/states";
import { cn } from "@/lib/utils";
import {
  buildLayout,
  seatRanges,
  type SeatLayout,
} from "@/features/seating/lib/group-seating";
import {
  MiniMapLegend,
  VenueMiniMap,
} from "@/features/seating/components/venue-mini-map";
import { RegroupPanel } from "@/features/seating/components/regroup-panel";
import { LabLimitError, getLabOverview, runGroupLab } from "../api";
import {
  DEFAULT_FANS,
  MAX_FANS,
  MIN_FANS,
  choicesOn,
  sandboxLayout,
  type GroupRound,
  type GroupRunResult,
} from "../groups";
import type { LabQuota } from "../lab";
import { clock, useCountdown } from "../use-countdown";

/** Spreads fan colours around the wheel (golden angle), so neighbours differ. */
const hue = (fan: number) => Math.round((fan * 137.508) % 360);
const fanStyle = (fan: number) => ({ "--fan-h": hue(fan) }) as CSSProperties;
const rangesOf = (layout: SeatLayout, ids: string[]) =>
  seatRanges(
    ids.flatMap((id) => {
      const seat = layout.cells.get(id)?.seat;
      return seat ? [seat] : [];
    }),
  );

export function GroupLabPage() {
  if (dataSource !== "supabase")
    return (
      <EmptyState
        title="THE LAB NEEDS THE REAL DATABASE."
        description="Every race runs against Postgres itself. Set NEXT_PUBLIC_DATA_SOURCE=supabase to open the lab."
      />
    );
  return <GroupLab />;
}

/** What the page is looking at: one round, and one fan in it. */
interface View {
  round: number;
  fan: number | null;
}

function GroupLab() {
  const client = useQueryClient();
  const overview = useQuery({
    queryKey: keys.lab,
    queryFn: getLabOverview,
    refetchInterval: 10000,
  });
  const [fans, setFans] = useState(DEFAULT_FANS);
  const [quota, setQuota] = useState<LabQuota | null>(null);
  const [wait, startWait] = useCountdown();
  const [view, setView] = useState<View>({ round: 1, fan: null });
  const run = useMutation({
    mutationFn: runGroupLab,
    onSuccess: (data) => {
      setQuota(data.quota ?? null);
      if (data.quota?.remaining === 0) startWait(data.quota.resetsInSeconds);
      // Start on the first fan who was refused: that's where the story is.
      const first = data.rounds[0];
      setView({
        round: 1,
        fan: first?.offers[0]?.fan ?? first?.attempts[0]?.fan ?? null,
      });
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
  const result = run.data;
  return (
    <div className="group-lab">
      <section className="group-lab-race" aria-labelledby="group-race-title">
        <div className="group-lab-bar">
          <h2 id="group-race-title" className="lab-subhead">
            1 · THE RACE, ON THE REAL DATABASE
          </h2>
          <label className="lab-slider">
            <span>
              Fans in the crowd <strong>{fans}</strong>
            </span>
            <input
              type="range"
              min={MIN_FANS}
              max={MAX_FANS}
              value={fans}
              onChange={(e) => setFans(Number(e.target.value))}
            />
          </label>
          <Button
            disabled={run.isPending || overview.data.running || wait !== null}
            onClick={() => run.mutate(fans)}
          >
            {result ? <RotateCcw size={17} /> : <Play size={17} />}
            {run.isPending
              ? "Racing…"
              : wait !== null
                ? `Next race in ${clock(wait)}`
                : overview.data.running
                  ? "Someone else is racing…"
                  : result
                    ? "New crowd"
                    : `Send ${fans} fans at once`}
          </Button>
        </div>
        {!result && (
          <p className="fine-print lab-quota">
            {quota && quota.remaining > 0 && wait === null && (
              <strong>
                {quota.remaining} of {quota.limit} races left.{" "}
              </strong>
            )}
            Each crowd is random. 3 races per visitor every 10 minutes, shared
            with the Races tab.
          </p>
        )}
        <InlineError error={run.error} />
        {result ? (
          <RaceView
            result={result}
            view={view}
            onView={setView}
            racesLeft={wait === null ? (quota?.remaining ?? null) : 0}
          />
        ) : (
          <IdleSandbox slug={overview.data.eventSlug} />
        )}
      </section>
      <section
        className="group-lab-suggest"
        aria-labelledby="group-suggest-title"
        aria-live="polite"
      >
        <h2 id="group-suggest-title" className="lab-subhead">
          2 · WHAT THE REFUSED FAN IS OFFERED
        </h2>
        {result && view.fan !== null ? (
          <Suggester
            key={`${view.round}-${view.fan}`}
            result={result}
            view={view as View & { fan: number }}
            onView={setView}
          />
        ) : (
          <SuggesterIdle />
        )}
      </section>
    </div>
  );
}

/** Before the first race: the sandbox as it stands, and what will happen. */
function IdleSandbox({ slug }: { slug: string }) {
  const event = useEvent(slug);
  const seats = useSeatAvailability(event.data?.id ?? "");
  const layout = useMemo(
    () =>
      event.data && seats.data
        ? buildLayout(event.data.venue, seats.data)
        : null,
    [event.data, seats.data],
  );
  return (
    <div className="group-race-idle">
      {layout ? (
        <VenueMiniMap
          layout={layout}
          size="lg"
          title="The sandbox seat map before the race"
          mark={(cell) => (cell.seat.status === "AVAILABLE" ? "free" : "taken")}
        />
      ) : (
        <PageSkeleton cards={1} />
      )}
      <p className="lab-results-empty">
        <Play size={20} strokeWidth={1.4} aria-hidden="true" />
        Send the crowd. Every group asks for its seats at once; the database
        seats each group whole or not at all.
      </p>
    </div>
  );
}

export function RaceView({
  result,
  view,
  onView,
  racesLeft,
}: {
  result: GroupRunResult;
  view: View;
  onView: (view: View) => void;
  /** This visitor's races left (null when unknown). */
  racesLeft: number | null;
}) {
  const round =
    result.rounds.find((r) => r.round === view.round) ?? result.rounds[0];
  const layout = useMemo(
    () => sandboxLayout(result.seats, round.holders),
    [result.seats, round.holders],
  );
  const size = new Map(result.fans.map((f) => [f.fan, f.size]));
  const heldNow = new Set(
    round.attempts.filter((a) => a.won).flatMap((a) => a.seatIds),
  );
  const asked = new Set(
    round.attempts.find((a) => a.fan === view.fan)?.seatIds ?? [],
  );
  const refused = round.attempts.filter((a) => !a.won);
  const { summary, verification } = result;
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
            {verification.passed ? "NO GROUP SPLIT." : "FAILED. SEE THE AUDIT."}
          </strong>
          <span>
            {summary.seated} of {summary.fans} groups seated
            {summary.sideBySide ? ` · ${summary.sideBySide} side by side` : ""}
            {summary.closeBy ? ` · ${summary.closeBy} one row apart` : ""}
            {summary.unseated
              ? ` · ${summary.unseated} out of luck`
              : ""} · {verification.seatsInTwoHolds} seats in two holds ·{" "}
            {verification.partialHolds} half-held groups
            {racesLeft !== null &&
              ` · ${racesLeft} ${racesLeft === 1 ? "race" : "races"} left`}
          </span>
        </div>
      </div>
      <div className="group-rounds" role="group" aria-label="Rounds">
        {result.rounds.map((r) => (
          <button
            key={r.round}
            type="button"
            className={cn("group-round", r.round === round.round && "active")}
            aria-pressed={r.round === round.round}
            onClick={() =>
              onView({
                round: r.round,
                fan: r.attempts.some((a) => a.fan === view.fan)
                  ? view.fan
                  : (r.offers[0]?.fan ?? r.attempts[0]?.fan ?? null),
              })
            }
          >
            <strong>Round {r.round}</strong>
            <span>
              {r.attempts.length} {r.round === 1 ? "fans" : "retry"} ·{" "}
              {r.attempts.filter((a) => a.won).length} seated
            </span>
          </button>
        ))}
      </div>
      <VenueMiniMap
        layout={layout}
        size="lg"
        title={`Who holds which seat after round ${round.round}`}
        mark={(cell) => {
          const id = cell.seat.seatId;
          const tokens = [round.holders[id] ? "fan" : "free"];
          if (heldNow.has(id)) tokens.push("new");
          if (asked.has(id)) tokens.push("asked");
          return tokens.join(" ");
        }}
        label={(cell) => round.holders[cell.seat.seatId] ?? ""}
        style={(cell) => {
          const fan = round.holders[cell.seat.seatId];
          return fan ? fanStyle(fan) : undefined;
        }}
      />
      <MiniMapLegend
        items={[
          { mark: "fan", label: "Held (fan number)" },
          { mark: "new", label: "Seated this round" },
          { mark: "asked", label: "Asked for by the fan on the right" },
        ]}
      />
      <RoundLine round={round} />
      {refused.length ? (
        <ul
          className="group-fans"
          aria-label={`Fans refused in round ${round.round}`}
        >
          <li className="group-fans-label" aria-hidden="true">
            Refused in round {round.round}. Pick one:
          </li>
          {refused.map((a) => (
            <li key={a.fan}>
              <button
                type="button"
                className={cn("group-fan", view.fan === a.fan && "active")}
                style={fanStyle(a.fan)}
                aria-pressed={view.fan === a.fan}
                onClick={() => onView({ round: round.round, fan: a.fan })}
              >
                <span className="group-fan-number">{a.fan}</span>
                <span className="group-fan-text">
                  {size.get(a.fan) === 1
                    ? "1 seat"
                    : `${size.get(a.fan)} seats`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="group-fans-label">
          Everyone in round {round.round} got their seats.
        </p>
      )}
    </>
  );
}

/** One round as Postgres saw it: connections, transactions, time. */
function RoundLine({ round }: { round: GroupRound }) {
  const traced = round.attempts.flatMap((a) => (a.trace ? [a.trace] : []));
  const pids = new Set(traced.map((t) => t.pid)).size;
  const xids = new Set(traced.flatMap((t) => t.xid ?? [])).size;
  const last = Math.max(0, ...traced.map((t) => t.at));
  const won = round.attempts.filter((a) => a.won).length;
  return (
    <p className="group-round-line">
      {round.attempts.length} requests at once · {xids} transactions on {pids}{" "}
      {pids === 1 ? "connection" : "connections"} · {won} held,{" "}
      {round.attempts.length - won} refused · done in {Math.round(last)} ms
    </p>
  );
}

function SuggesterIdle() {
  return (
    <ol className="group-suggest-idle">
      <li>
        <strong>Fans collide.</strong> A party of three wants A4–A6; a pair
        wants A6–A7. Both press Reserve at the same instant.
      </li>
      <li>
        <strong>The database settles it.</strong> One group gets every seat it
        asked for. The other gets nothing, never half a group.
      </li>
      <li>
        <strong>The refused fan gets options,</strong> shown here on the whole
        seat map: keep their free seats and sit together, move the whole group,
        or just buy the seats still available.
      </li>
      <li>
        <strong>They race again</strong> with the best match, against everyone
        else who was refused, for up to three rounds.
      </li>
      <li className="group-suggest-hint">
        <MousePointerClick size={16} aria-hidden="true" /> After a race, pick
        any fan on the left to see what they were offered.
      </li>
    </ol>
  );
}

export function Suggester({
  result,
  view,
  onView,
}: {
  result: GroupRunResult;
  view: View & { fan: number };
  onView: (view: View) => void;
}) {
  const round =
    result.rounds.find((r) => r.round === view.round) ?? result.rounds[0];
  const layout = useMemo(
    () => sandboxLayout(result.seats, round.holders),
    [result.seats, round.holders],
  );
  const [preview, setPreview] = useState<string | null>(null);
  const fan = result.fans.find((f) => f.fan === view.fan);
  const attempt = round.attempts.find((a) => a.fan === view.fan);
  const offer = round.offers.find((o) => o.fan === view.fan);
  const next = result.rounds
    .find((r) => r.round === round.round + 1)
    ?.attempts.find((a) => a.fan === view.fan);
  if (!fan || !attempt) return <SuggesterIdle />;
  const party = fan.size === 1 ? "1 seat" : `a party of ${fan.size}`;
  const header = (
    <p className="group-suggest-fan" style={fanStyle(fan.fan)}>
      <span className="group-fan-number">{fan.fan}</span>
      <span>
        <strong>Fan {fan.fan}</strong> · {party} · round {round.round}
      </span>
    </p>
  );
  if (attempt.won)
    return (
      <div className="group-suggest">
        {header}
        <p className="group-story">
          <CircleCheck size={18} aria-hidden="true" />
          <span>
            {round.round === 1 ? "Got " : `Took the suggestion and got `}
            <strong>{rangesOf(layout, attempt.seatIds)}</strong>
            {round.round === 1 ? " straight away" : ` in round ${round.round}`}
            {attempt.seatIds.length > 1 ? ", all together." : "."}
          </span>
        </p>
        {round.offers[0] && (
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              onView({ round: round.round, fan: round.offers[0].fan })
            }
          >
            See a fan who was refused
            <ArrowRight size={16} />
          </Button>
        )}
      </div>
    );
  // Who got there first, seat by seat.
  const takers = new Map<number, string[]>();
  for (const id of offer?.lostIds ?? []) {
    const holder = round.holders[id];
    if (holder) takers.set(holder, [...(takers.get(holder) ?? []), id]);
  }
  const picked = offer?.choices.find((c) => c.key === offer.picked);
  return (
    <div className="group-suggest">
      {header}
      <p className="group-story">
        <CircleX size={18} aria-hidden="true" />
        <span>
          Asked for <strong>{rangesOf(layout, attempt.seatIds)}</strong>.{" "}
          {[...takers]
            .map(
              ([holder, ids], n) =>
                `${n ? "fan" : "Fan"} ${holder} got ${rangesOf(layout, ids)}`,
            )
            .join(" and ")}{" "}
          a moment earlier, so the database held nothing for fan {fan.fan}.
        </span>
      </p>
      {offer && offer.choices.length > 0 ? (
        <RegroupPanel
          layout={layout}
          choices={choicesOn(layout, offer)}
          lostIds={offer.lostIds}
          selectedKey={preview ?? offer.picked}
          onSelect={setPreview}
          name={`fan-${fan.fan}-round-${round.round}`}
          marker={(c) =>
            c.key === offer.picked ? (
              <span className="badge regroup-picked">
                Fan {fan.fan} took this
              </span>
            ) : null
          }
        />
      ) : (
        <p className="group-story">
          <span>No free seats were left to offer.</span>
        </p>
      )}
      {picked && (
        <div className={cn("group-outcome", next?.won && "won")}>
          {next ? (
            next.won ? (
              <>
                <CircleCheck size={18} aria-hidden="true" />
                <span>
                  Round {round.round + 1}: fan {fan.fan} held{" "}
                  <strong>{rangesOf(layout, next.seatIds)}</strong>.
                </span>
              </>
            ) : (
              <>
                <CircleX size={18} aria-hidden="true" />
                <span>
                  Round {round.round + 1}: refused again. Another refused fan
                  was offered the same seats and got there first.
                </span>
              </>
            )
          ) : (
            <span>
              The lab stops after round {round.round}. In the app, fan {fan.fan}{" "}
              would pick again from fresh options.
            </span>
          )}
          {next && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onView({ round: round.round + 1, fan: fan.fan })}
            >
              See round {round.round + 1}
              <ArrowRight size={16} />
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
