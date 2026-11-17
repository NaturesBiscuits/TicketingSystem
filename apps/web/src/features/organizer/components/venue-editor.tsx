"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { venuesService } from "@/services";
import { useOrganizerVenues } from "@/hooks/queries";
import { useExclusiveAction } from "@/hooks/use-exclusive-action";
import type { Venue } from "@/types/domain";
import { PageHeading } from "@/components/shared/page-heading";
import { FormField } from "@/components/shared/form-field";
import {
  EmptyState,
  ErrorState,
  InlineError,
  PageSkeleton,
} from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SeatMap } from "@/features/seating/components/seat-map";
import { previewSeats } from "@/features/seating/lib/preview";
import { majorToMinor, minorToInput, pricePattern } from "@/lib/currency";
import { venueSchema, type VenueFormValues } from "../schemas";

export function OrganizerVenuesPage() {
  const query = useOrganizerVenues();
  const [editing, setEditing] = useState<string | "new" | null>(null);
  if (query.isPending) return <PageSkeleton cards={2} />;
  if (query.isError)
    return (
      <ErrorState error={query.error} retry={() => void query.refetch()} />
    );
  return (
    <>
      <PageHeading
        eyebrow="BUILD THE ROOM AROUND THE MOMENT."
        title="VENUES & SEATS."
      >
        <Button onClick={() => setEditing("new")}>
          <Plus size={17} />
          Add venue
        </Button>
      </PageHeading>
      {editing ? (
        <VenueEditor
          key={editing}
          venue={query.data.find((v) => v.id === editing)}
          onClose={() => setEditing(null)}
        />
      ) : !query.data.length ? (
        <EmptyState
          title="Start with a space."
          description="Add a venue and configure its seating sections."
        />
      ) : (
        <div className="venue-management">
          {query.data.map((venue) => (
            <article className="venue-editor" key={venue.id}>
              <div className="section-heading">
                <div>
                  <h2>{venue.name}</h2>
                  <p className="fine-print">
                    {venue.city} ·{" "}
                    {venue.sections.reduce(
                      (sum, s) => sum + s.rows.length * s.seatsPerRow,
                      0,
                    )}{" "}
                    seats · {venue.sections.length} sections
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setEditing(venue.id)}
                >
                  Configure
                </Button>
              </div>
              <details>
                <summary>Preview seating & prices</summary>
                <SeatMap venue={venue} seats={previewSeats(venue)} readOnly />
              </details>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
function VenueEditor({
  venue,
  onClose,
}: {
  venue?: Venue;
  onClose: () => void;
}) {
  const client = useQueryClient(),
    exclusive = useExclusiveAction();
  const form = useForm<VenueFormValues>({
    resolver: zodResolver(venueSchema),
    defaultValues: {
      name: venue?.name ?? "",
      city: venue?.city ?? "",
      address: venue?.address ?? "",
      description: venue?.description ?? "",
      sections: venue?.sections.map((s) => ({
        id: s.id,
        name: s.name,
        rows: s.rows.join(","),
        seatsPerRow: s.seatsPerRow,
        price: minorToInput(s.defaultPrice),
      })) ?? [
        {
          id: "main",
          name: "Main section",
          rows: "A,B,C",
          seatsPerRow: 8,
          price: "1500.00",
        },
      ],
    },
  });
  const fields = useFieldArray({
    control: form.control,
    name: "sections",
    keyName: "fieldKey",
  });
  const values = form.watch();
  const { errors } = form.formState;
  const mutation = useMutation({
    mutationFn: (value: VenueFormValues) =>
      venuesService.saveVenue(
        {
          ...value,
          sections: value.sections.map((s) => ({
            id: s.id,
            name: s.name,
            rows: s.rows.split(","),
            seatsPerRow: s.seatsPerRow,
            defaultPrice: majorToMinor(s.price),
          })),
        },
        venue?.id,
      ),
    onSuccess: () => {
      void client.invalidateQueries();
      onClose();
    },
  });
  const preview: Venue = {
    id: venue?.id ?? "preview",
    name: values.name || "New venue",
    city: values.city,
    address: values.address,
    description: values.description,
    sections: values.sections
      .filter((s) => /^[A-Z](,[A-Z])*$/.test(s.rows))
      .map((s) => ({
        id: s.id,
        name: s.name,
        rows: s.rows.split(",").slice(0, 10),
        seatsPerRow: Math.min(16, Math.max(1, s.seatsPerRow || 1)),
        defaultPrice: pricePattern.test(s.price) ? majorToMinor(s.price) : 0,
      })),
  };
  return (
    <div className="venue-editor">
      <h2>{venue ? "CONFIGURE THE SPACE" : "A NEW PLACE TO BE"}</h2>
      <p className="fine-print">
        Layout changes are blocked while this venue has active or confirmed mock
        reservations.
      </p>
      <form
        noValidate
        className="form-stack"
        onSubmit={form.handleSubmit((value) =>
          exclusive(() => mutation.mutateAsync(value).catch(() => undefined)),
        )}
      >
        <div className="form-row">
          <FormField
            id="venue-name"
            label="Venue name"
            error={errors.name?.message}
          >
            <Input
              id="venue-name"
              {...form.register("name")}
              aria-invalid={!!errors.name}
              aria-describedby="venue-name-error"
            />
          </FormField>
          <FormField id="venue-city" label="City" error={errors.city?.message}>
            <Input
              id="venue-city"
              {...form.register("city")}
              aria-invalid={!!errors.city}
              aria-describedby="venue-city-error"
            />
          </FormField>
        </div>
        <FormField
          id="venue-address"
          label="Address"
          error={errors.address?.message}
        >
          <Input
            id="venue-address"
            {...form.register("address")}
            aria-invalid={!!errors.address}
            aria-describedby="venue-address-error"
          />
        </FormField>
        <FormField
          id="venue-description"
          label="Description"
          error={errors.description?.message}
        >
          <textarea
            id="venue-description"
            {...form.register("description")}
            aria-invalid={!!errors.description}
            aria-describedby="venue-description-error"
          />
        </FormField>
        <h3>Seating sections</h3>
        {fields.fields.map((section, i) => (
          <div className="venue-config-row" key={section.fieldKey}>
            <FormField
              id={`section-${i}-name`}
              label="Section"
              error={errors.sections?.[i]?.name?.message}
            >
              <Input
                id={`section-${i}-name`}
                {...form.register(`sections.${i}.name`)}
                aria-invalid={!!errors.sections?.[i]?.name}
                aria-describedby={`section-${i}-name-error`}
              />
            </FormField>
            <FormField
              id={`section-${i}-rows`}
              label="Rows"
              error={errors.sections?.[i]?.rows?.message}
            >
              <Input
                id={`section-${i}-rows`}
                placeholder="A,B,C"
                {...form.register(`sections.${i}.rows`)}
                aria-invalid={!!errors.sections?.[i]?.rows}
                aria-describedby={`section-${i}-rows-error`}
              />
            </FormField>
            <FormField
              id={`section-${i}-seats`}
              label="Seats per row"
              error={errors.sections?.[i]?.seatsPerRow?.message}
            >
              <Input
                id={`section-${i}-seats`}
                type="number"
                min={1}
                max={16}
                {...form.register(`sections.${i}.seatsPerRow`, {
                  valueAsNumber: true,
                })}
                aria-invalid={!!errors.sections?.[i]?.seatsPerRow}
                aria-describedby={`section-${i}-seats-error`}
              />
            </FormField>
            <FormField
              id={`section-${i}-price`}
              label="Default price (PHP)"
              error={errors.sections?.[i]?.price?.message}
            >
              <Input
                id={`section-${i}-price`}
                inputMode="decimal"
                {...form.register(`sections.${i}.price`)}
                aria-invalid={!!errors.sections?.[i]?.price}
                aria-describedby={`section-${i}-price-error`}
              />
            </FormField>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              style={{ marginTop: 24 }}
              aria-label={`Remove section ${section.name}`}
              disabled={fields.fields.length <= 1}
              onClick={() => fields.remove(i)}
            >
              <Trash2 size={17} />
            </Button>
          </div>
        ))}
        {typeof errors.sections?.message === "string" && (
          <p className="form-error" role="alert">
            {errors.sections.message}
          </p>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={fields.fields.length >= 5}
          onClick={() =>
            fields.append({
              id: `section-${crypto.randomUUID()}`,
              name: "",
              rows: "A,B",
              seatsPerRow: 8,
              price: "1000.00",
            })
          }
        >
          <Plus size={16} />
          Add section
        </Button>
        <InlineError error={mutation.error} />
        <div className="inline-actions">
          <Button
            type="submit"
            disabled={mutation.isPending || form.formState.isSubmitting}
          >
            {mutation.isPending ? "Saving…" : "Save venue"}
          </Button>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
      <div className="venue-config-preview">
        <h3>Live layout preview</h3>
        <SeatMap venue={preview} seats={previewSeats(preview)} readOnly />
      </div>
    </div>
  );
}
