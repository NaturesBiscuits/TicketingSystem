"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEvent, useOrganizerVenues } from "@/hooks/queries";
import { useExclusiveAction } from "@/hooks/use-exclusive-action";
import { eventsService } from "@/services";
import type { EventListing, Venue } from "@/types/domain";
import { PageHeading } from "@/components/shared/page-heading";
import { FormField } from "@/components/shared/form-field";
import {
  ErrorState,
  InlineError,
  PageSkeleton,
} from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SeatMap } from "@/features/seating/components/seat-map";
import { previewSeats } from "@/features/seating/lib/preview";
import { categories } from "@/constants/events";
import { routes } from "@/constants/routes";
import { majorToMinor, minorToInput, pricePattern } from "@/lib/currency";
import { eventSchema, type EventFormValues } from "../schemas";

export function EventEditor({ eventId }: { eventId?: string }) {
  const event = useEvent(eventId ?? ""),
    venues = useOrganizerVenues();
  if (venues.isPending || (eventId && event.isPending))
    return <PageSkeleton cards={2} />;
  if (venues.isError || (eventId && event.isError))
    return (
      <ErrorState
        error={venues.error ?? event.error}
        retry={() => {
          void venues.refetch();
          if (eventId) void event.refetch();
        }}
      />
    );
  return (
    <EventEditorForm
      event={eventId ? event.data : undefined}
      venues={venues.data ?? []}
    />
  );
}
function EventEditorForm({
  event,
  venues,
}: {
  event?: EventListing;
  venues: Venue[];
}) {
  const router = useRouter(),
    client = useQueryClient(),
    exclusive = useExclusiveAction();
  const form = useForm<EventFormValues>({
    resolver: zodResolver(eventSchema),
    defaultValues: {
      title: event?.title ?? "",
      subtitle: event?.subtitle ?? "",
      description: event?.description ?? "",
      category: event?.category ?? "Music",
      startsAt: event
        ? new Date(Date.parse(event.startsAt) + 8 * 3600000)
            .toISOString()
            .slice(0, 16)
        : "",
      venueId: event?.venueId ?? venues[0]?.id ?? "",
      status: event?.status === "PUBLISHED" ? "PUBLISHED" : "DRAFT",
      poster: event?.poster ?? "orange",
      featured: event?.featured ?? false,
      prices: {},
      waitingRoomEnabled: event?.waitingRoom?.enabled ?? false,
      waitingRoomCapacity: event?.waitingRoom?.capacity ?? 50,
      waitingRoomWindowMinutes: event?.waitingRoom?.windowMinutes ?? 15,
    },
  });
  const venueId = form.watch("venueId"),
    prices = form.watch("prices");
  const venue = venues.find((v) => v.id === venueId);
  useEffect(() => {
    if (venue)
      form.setValue(
        "prices",
        Object.fromEntries(
          venue.sections.map((section) => [
            section.id,
            minorToInput(
              (event?.venueId === venue.id
                ? event.sectionPrices[section.id]
                : undefined) ?? section.defaultPrice,
            ),
          ]),
        ),
      );
  }, [venue, event, form]);
  const mutation = useMutation({
    mutationFn: (values: EventFormValues) => {
      const {
        prices,
        startsAt,
        waitingRoomEnabled,
        waitingRoomCapacity,
        waitingRoomWindowMinutes,
        ...rest
      } = values;
      return eventsService.saveEvent(
        {
          ...rest,
          waitingRoom: {
            enabled: waitingRoomEnabled,
            capacity: waitingRoomCapacity,
            windowMinutes: waitingRoomWindowMinutes,
          },
          startsAt: new Date(`${startsAt}:00+08:00`).toISOString(),
          sectionPrices: Object.fromEntries(
            Object.entries(prices).map(([id, value]) => [
              id,
              majorToMinor(value),
            ]),
          ),
        },
        event?.id,
      );
    },
    onSuccess: () => {
      void client.invalidateQueries();
      router.push(routes.organizerEvents);
    },
  });
  const { errors } = form.formState;
  const submit = form.handleSubmit((values) =>
    exclusive(() => mutation.mutateAsync(values).catch(() => undefined)),
  );
  const preview = venue
    ? {
        ...venue,
        sections: venue.sections.map((s) => ({
          ...s,
          defaultPrice: pricePattern.test(prices[s.id] ?? "")
            ? majorToMinor(prices[s.id])
            : s.defaultPrice,
        })),
      }
    : undefined;
  return (
    <div className="event-editor">
      <PageHeading
        eyebrow="MAKE SOMETHING WORTH GOING TO."
        title={event ? "EDIT THE DETAILS." : "START SOMETHING LIVE."}
      />
      <form noValidate className="form-stack" onSubmit={submit}>
        <FormField
          id="event-title"
          label="Event title"
          error={errors.title?.message}
        >
          <Input
            id="event-title"
            {...form.register("title")}
            aria-invalid={!!errors.title}
            aria-describedby="event-title-error"
          />
        </FormField>
        <FormField
          id="event-subtitle"
          label="Subtitle"
          error={errors.subtitle?.message}
        >
          <Input
            id="event-subtitle"
            {...form.register("subtitle")}
            aria-invalid={!!errors.subtitle}
            aria-describedby="event-subtitle-error"
          />
        </FormField>
        <FormField
          id="event-description"
          label="Description"
          error={errors.description?.message}
        >
          <textarea
            id="event-description"
            {...form.register("description")}
            aria-invalid={!!errors.description}
            aria-describedby="event-description-error"
          />
        </FormField>
        <div className="form-row">
          <FormField id="event-category" label="Category">
            <select id="event-category" {...form.register("category")}>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </FormField>
          <FormField
            id="event-date"
            label="Date & time (Philippine Standard Time)"
            error={errors.startsAt?.message}
          >
            <Input
              id="event-date"
              type="datetime-local"
              {...form.register("startsAt")}
              aria-invalid={!!errors.startsAt}
              aria-describedby="event-date-error"
            />
          </FormField>
        </div>
        <div className="form-row">
          <FormField
            id="event-venue"
            label="Venue"
            error={errors.venueId?.message}
          >
            <select
              id="event-venue"
              {...form.register("venueId")}
              aria-invalid={!!errors.venueId}
            >
              {!venues.length && <option value="">Create a venue first</option>}
              {venues.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </FormField>
          <FormField id="event-poster" label="Temporary poster palette">
            <select id="event-poster" {...form.register("poster")}>
              <option value="orange">Orange</option>
              <option value="ink">Ink</option>
              <option value="sage">Sage</option>
              <option value="rose">Rose</option>
            </select>
          </FormField>
        </div>
        <div className="editor-section">
          <h2>SECTION PRICING</h2>
          <p className="fine-print">
            Enter prices in PHP. The service receives integer centavos.
          </p>
          <div className="price-grid">
            {venue?.sections.map((section) => (
              <FormField
                key={section.id}
                id={`price-${section.id}`}
                label={`${section.name} (PHP)`}
                error={errors.prices?.[section.id]?.message}
              >
                <Input
                  id={`price-${section.id}`}
                  inputMode="decimal"
                  {...form.register(`prices.${section.id}`)}
                  aria-invalid={!!errors.prices?.[section.id]}
                  aria-describedby={`price-${section.id}-error`}
                />
              </FormField>
            ))}
          </div>
        </div>
        <div className="editor-section">
          <h2>WAITING ROOM</h2>
          <p className="fine-print">
            For on-sale rushes. Fans join a first-come, first-served lobby and
            are let in a few at a time, so the seat map never melts down. The
            server enforces it: nobody can hold seats without being admitted.
          </p>
          <label>
            <input type="checkbox" {...form.register("waitingRoomEnabled")} />{" "}
            Send fans through the lobby
          </label>
          <div className="form-row">
            <FormField
              id="waiting-room-capacity"
              label="Fans shopping at once"
              error={errors.waitingRoomCapacity?.message}
            >
              <Input
                id="waiting-room-capacity"
                type="number"
                min={1}
                max={10000}
                {...form.register("waitingRoomCapacity", {
                  valueAsNumber: true,
                })}
                aria-invalid={!!errors.waitingRoomCapacity}
              />
            </FormField>
            <FormField
              id="waiting-room-window"
              label="Shopping time per fan (minutes)"
              error={errors.waitingRoomWindowMinutes?.message}
            >
              <Input
                id="waiting-room-window"
                type="number"
                min={1}
                max={60}
                {...form.register("waitingRoomWindowMinutes", {
                  valueAsNumber: true,
                })}
                aria-invalid={!!errors.waitingRoomWindowMinutes}
              />
            </FormField>
          </div>
        </div>
        <div className="form-row">
          <FormField id="event-status" label="Visibility">
            <select id="event-status" {...form.register("status")}>
              <option value="DRAFT">Draft</option>
              <option value="PUBLISHED">Published</option>
            </select>
          </FormField>
          <label style={{ alignSelf: "center" }}>
            <input type="checkbox" {...form.register("featured")} /> Feature
            this event on the homepage
          </label>
        </div>
        <InlineError error={mutation.error} />
        <div className="inline-actions">
          <Button
            type="submit"
            disabled={
              mutation.isPending ||
              form.formState.isSubmitting ||
              !venues.length
            }
          >
            {mutation.isPending
              ? "Saving…"
              : event
                ? "Save event"
                : "Create event"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => router.push(routes.organizerEvents)}
          >
            Cancel
          </Button>
        </div>
      </form>
      {preview && (
        <div className="editor-section">
          <h2>SEATING PREVIEW</h2>
          <SeatMap venue={preview} seats={previewSeats(preview)} readOnly />
        </div>
      )}
    </div>
  );
}
