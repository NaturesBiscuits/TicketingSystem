import { beforeEach, describe, expect, it } from "vitest";
import { wishlistService } from "./wishlist.service";
import { resetMockState } from "./mocks/state";

beforeEach(resetMockState);
describe("demo wishlist", () => {
  it("saves an event once and removes it", async () => {
    await wishlistService.add("after-hours");
    await wishlistService.add("after-hours");
    const saved = await wishlistService.getWishlist();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      eventId: "after-hours",
      event: { id: "after-hours" },
    });
    await wishlistService.remove("after-hours");
    expect(await wishlistService.getWishlist()).toEqual([]);
  });
  it("rejects unknown events", async () => {
    await expect(wishlistService.add("missing")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
