"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Camera,
  CircleCheck,
  CircleX,
  ScanLine,
  ShieldAlert,
  Split,
} from "lucide-react";
import { checkInService, dataSource } from "@/services";
import { keys, useOrganizerEvents } from "@/hooks/queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  EmptyState,
  ErrorState,
  InlineError,
  PageSkeleton,
} from "@/components/shared/states";
import { dateTime } from "@/lib/utils";
import { routes } from "@/constants/routes";
import type { CheckInResult } from "@/types/domain";

const time = new Intl.DateTimeFormat("en-PH", {
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "Asia/Manila",
});

export function CheckInPage() {
  const events = useOrganizerEvents();
  if (dataSource !== "supabase")
    return (
      <EmptyState
        title="THE DOORS ARE CLOSED IN DEMO MODE."
        description="Check-in redeems passes in the real database. Switch NEXT_PUBLIC_DATA_SOURCE to supabase to scan tickets."
      />
    );
  if (events.isPending) return <PageSkeleton cards={2} />;
  if (events.isError)
    return (
      <ErrorState error={events.error} retry={() => void events.refetch()} />
    );
  const published = events.data.filter((e) => e.status === "PUBLISHED");
  if (!published.length)
    return (
      <EmptyState
        title="No doors to open yet."
        description="Publish an event and sell a ticket, then scan it here."
        href={routes.organizerEvents}
        action="Your events"
      />
    );
  return <Scanner events={published} />;
}

function Scanner({
  events,
}: {
  events: { id: string; title: string; startsAt: string }[];
}) {
  const ids = { event: useId(), gate: useId(), code: useId() };
  const client = useQueryClient();
  const [eventId, setEventId] = useState(events[0].id);
  const [gate, setGate] = useState("Gate A");
  const [code, setCode] = useState("");
  const [camera, setCamera] = useState(false);
  const [results, setResults] = useState<CheckInResult[]>([]);
  const summary = useQuery({
    queryKey: keys.checkIn(eventId),
    queryFn: () => checkInService.getSummary(eventId),
    refetchInterval: 5000,
  });
  const scan = useMutation({
    mutationFn: (gates: string[]) =>
      // One request per gate, all in flight at once: the database admits
      // exactly one of them.
      Promise.all(gates.map((g) => checkInService.scan(eventId, code, g))),
    onSuccess: (outcomes) => {
      setResults(outcomes);
      void client.invalidateQueries({ queryKey: keys.checkIn(eventId) });
    },
  });
  const ready = !!code.trim() && !!gate.trim() && !scan.isPending;
  return (
    <div className="check-in">
      <form
        className="check-in-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) scan.mutate([gate.trim()]);
        }}
      >
        <div className="field">
          <label htmlFor={ids.event}>Event</label>
          <select
            id={ids.event}
            className="input"
            value={eventId}
            onChange={(e) => {
              setEventId(e.target.value);
              setResults([]);
            }}
          >
            {events.map((e) => (
              <option key={e.id} value={e.id}>
                {e.title} · {dateTime(e.startsAt)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={ids.gate}>Your gate</label>
          <Input
            id={ids.gate}
            value={gate}
            maxLength={40}
            onChange={(e) => setGate(e.target.value)}
          />
        </div>
        <div className="field check-in-code">
          <label htmlFor={ids.code}>Entry code</label>
          <Input
            id={ids.code}
            value={code}
            placeholder="Scan the QR, or paste TKT1.…"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setCode(e.target.value)}
          />
        </div>
        <div className="check-in-actions">
          <Button type="submit" disabled={!ready}>
            <ScanLine size={17} />
            {scan.isPending ? "Checking…" : "Scan in"}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={!ready}
            onClick={() => scan.mutate(["Gate A", "Gate B"])}
          >
            <Split size={17} />
            Race two gates
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => setCamera((open) => !open)}
          >
            <Camera size={17} />
            {camera ? "Close camera" : "Use camera"}
          </Button>
        </div>
        <p className="fine-print">
          “Race two gates” sends this code from Gate A and Gate B at the same
          instant. Exactly one gets in; the other is told where the ticket was
          used.
        </p>
      </form>
      {camera && (
        <CameraScanner
          onCode={(value) => {
            setCode(value);
            setCamera(false);
          }}
        />
      )}
      <InlineError error={scan.error} />
      {results.length > 0 && (
        <div
          className={
            results.length > 1
              ? "scan-results scan-results-race"
              : "scan-results"
          }
          aria-live="polite"
        >
          {results.map((r, i) => (
            <ScanResult key={`${r.gate}-${i}`} result={r} />
          ))}
        </div>
      )}
      <section className="check-in-summary" aria-labelledby="door-title">
        <h2 id="door-title">AT THE DOOR</h2>
        {summary.isPending ? (
          <PageSkeleton cards={1} />
        ) : summary.isError ? (
          <ErrorState
            error={summary.error}
            retry={() => void summary.refetch()}
          />
        ) : (
          <>
            <div className="stat-grid check-in-stats">
              {[
                { label: "Checked in", value: summary.data.checkedIn },
                { label: "Tickets issued", value: summary.data.issued },
                {
                  label: "Still to arrive",
                  value: summary.data.issued - summary.data.checkedIn,
                },
                { label: "Scans refused", value: summary.data.refused },
              ].map((s) => (
                <div key={s.label}>
                  <p className="stat-label">{s.label}</p>
                  <p className="stat-value">{s.value}</p>
                </div>
              ))}
            </div>
            {summary.data.recent.length ? (
              <ol className="scan-log">
                {summary.data.recent.map((s) => (
                  <li
                    key={s.id}
                    className={s.result === "ADMITTED" ? "scan-ok" : "scan-no"}
                  >
                    <time dateTime={s.scannedAt}>
                      {time.format(new Date(s.scannedAt))}
                    </time>
                    <span>{s.gate}</span>
                    <strong>{outcomeCopy[s.result].short}</strong>
                    <span>{s.seat ?? "Unknown code"}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="fine-print">No scans yet for this event.</p>
            )}
          </>
        )}
      </section>
    </div>
  );
}

const outcomeCopy: Record<
  CheckInResult["result"],
  { title: string; short: string }
> = {
  ADMITTED: { title: "WELCOME IN.", short: "Admitted" },
  ALREADY_USED: { title: "ALREADY CHECKED IN.", short: "Already used" },
  INVALID: { title: "NOT A VALID TICKET.", short: "Invalid" },
  WRONG_EVENT: { title: "WRONG EVENT.", short: "Wrong event" },
  CANCELLED: { title: "TICKET CANCELLED.", short: "Cancelled" },
};

function ScanResult({ result }: { result: CheckInResult }) {
  const ok = result.result === "ADMITTED";
  const Icon = ok
    ? CircleCheck
    : result.result === "ALREADY_USED"
      ? ShieldAlert
      : CircleX;
  return (
    <article className={ok ? "scan-result scan-ok" : "scan-result scan-no"}>
      <p className="eyebrow">{result.gate}</p>
      <Icon size={34} strokeWidth={1.6} aria-hidden="true" />
      <h3>{outcomeCopy[result.result].title}</h3>
      {result.seat && (
        <p>
          {result.seat.section} · Row {result.seat.row} · Seat{" "}
          {result.seat.number}
        </p>
      )}
      {result.result === "ALREADY_USED" && result.usedAt && (
        <p className="fine-print">
          Let in at {result.usedGate} · {time.format(new Date(result.usedAt))}
        </p>
      )}
      {result.result === "WRONG_EVENT" && (
        <p className="fine-print">This pass is for a different event.</p>
      )}
    </article>
  );
}

interface Detector {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}
type DetectorConstructor = new (options: { formats: string[] }) => Detector;

/** Reads a QR from the device camera where the browser can (BarcodeDetector). */
function CameraScanner({ onCode }: { onCode: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const report = useRef(onCode);
  useEffect(() => {
    report.current = onCode;
  }, [onCode]);
  useEffect(() => {
    const BarcodeDetector = (
      window as unknown as { BarcodeDetector?: DetectorConstructor }
    ).BarcodeDetector;
    let stream: MediaStream | null = null;
    let timer = 0;
    let stopped = false;
    const fail = (message: string) => {
      if (!stopped) setProblem(message);
    };
    if (!BarcodeDetector || !navigator.mediaDevices?.getUserMedia) {
      queueMicrotask(() =>
        fail(
          "This browser can’t read QR codes from the camera. Paste the entry code instead.",
        ),
      );
      return;
    }
    const detector = new BarcodeDetector({ formats: ["qr_code"] });
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment" } })
      .then(async (media) => {
        if (stopped || !video.current) {
          media.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = media;
        video.current.srcObject = media;
        await video.current.play();
        const look = async () => {
          if (stopped || !video.current) return;
          const found = await detector
            .detect(video.current)
            .catch(() => [] as { rawValue: string }[]);
          if (found[0]?.rawValue) report.current(found[0].rawValue);
          else timer = window.setTimeout(look, 250);
        };
        void look();
      })
      .catch(() =>
        fail("Camera access was blocked. Paste the entry code instead."),
      );
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  return (
    <div className="camera-scanner">
      {problem ? (
        <p className="fine-print">{problem}</p>
      ) : (
        <video ref={video} muted playsInline aria-label="Camera preview" />
      )}
    </div>
  );
}
