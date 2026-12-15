import { describe, expect, it } from "vitest";
import { dailyEquivalent, perCampaignCapError, totalCapError } from "./apiKeyCaps";

const now = new Date("2027-01-01T12:00:00Z");

describe("dailyEquivalent", () => {
  it("uses the daily budget when there is one", () => {
    expect(dailyEquivalent({ dailyBudget: "20.00" }, now)).toBe(20);
  });

  it("spreads a lifetime budget over the days left", () => {
    expect(dailyEquivalent({ lifetimeBudget: 300, endDate: "2027-01-31T12:00:00Z" }, now)).toBe(10);
  });

  it("counts a lifetime budget with no end date as one day", () => {
    expect(dailyEquivalent({ lifetimeBudget: 300 }, now)).toBe(300);
  });

  it("starts counting at a future start date", () => {
    expect(dailyEquivalent({ lifetimeBudget: 100, startDate: "2027-01-21T12:00:00Z", endDate: "2027-01-31T12:00:00Z" }, now)).toBe(10);
  });
});

describe("caps", () => {
  it("refuses a campaign over the per-campaign limit", () => {
    expect(perCampaignCapError(25, { dailyBudget: 20 })).toBeNull();
    expect(perCampaignCapError(25, { dailyBudget: 25 })).toBeNull();
    expect(perCampaignCapError(25, { dailyBudget: 40 })).toMatch(/at most \$25 a day per campaign/);
    expect(perCampaignCapError(null, { dailyBudget: 999 })).toBeNull();
  });

  it("refuses a start that pushes running campaigns over the total", () => {
    const running = [{ dailyBudget: 20 }, { dailyBudget: 25 }];
    expect(totalCapError(60, running, { dailyBudget: 15 })).toBeNull();
    expect(totalCapError(60, running, { dailyBudget: 20 })).toMatch(/\$65 \(\$45 already running\)/);
    expect(totalCapError(null, running, { dailyBudget: 500 })).toBeNull();
  });
});
