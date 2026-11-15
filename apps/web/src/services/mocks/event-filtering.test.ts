import { beforeEach, describe, expect, it } from "vitest";
import { filterEvents } from "./event-filtering";
import { getState, resetMockState } from "./state";
import { eventListing } from "./selectors";
const catalogue = () => {
  const state = getState();
  return state.events.map((e) => eventListing(state, e));
};
beforeEach(resetMockState);
describe("event discovery", () => {
  it("searches names without case sensitivity", () => {
    expect(
      filterEvents(catalogue(), { search: "after HOURS" }).data.map(
        (e) => e.id,
      ),
    ).toEqual(["after-hours"]);
  });
  it("combines category and city filters", () => {
    const result = filterEvents(catalogue(), {
      category: "Music",
      location: "Makati",
    });
    expect(result.total).toBe(1);
    expect(result.data[0].id).toBe("a-little-jazz");
  });
  it("includes the whole selected Philippine date", () => {
    const event = catalogue()[0];
    const day = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Manila",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(event.startsAt));
    expect(filterEvents([event], { from: day, to: day }).total).toBe(1);
    expect(filterEvents([event], { to: "2000-01-01" }).total).toBe(0);
  });
  it("sorts prices and paginates without repeating events", () => {
    const first = filterEvents(catalogue(), { sort: "price-asc", pageSize: 3 });
    const second = filterEvents(catalogue(), {
      sort: "price-asc",
      page: 2,
      pageSize: 3,
    });
    expect(first.hasMore).toBe(true);
    expect(
      first.data.every(
        (e, i, values) => !i || values[i - 1].minPrice <= e.minPrice,
      ),
    ).toBe(true);
    expect(second.data.some((e) => first.data.some((f) => f.id === e.id))).toBe(
      false,
    );
  });
  it("excludes past and draft events and returns an empty result", () => {
    const items = catalogue();
    items[0].status = "DRAFT";
    expect(
      filterEvents(items, { pageSize: 100 }).data.some(
        (e) => e.id === "last-summer" || e.id === items[0].id,
      ),
    ).toBe(false);
    expect(filterEvents(items, { search: "no such event" }).data).toEqual([]);
  });
});
