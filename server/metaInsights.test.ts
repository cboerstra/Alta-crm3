import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchCampaignInsights } from "./meta/marketingApi";

const creds = { adAccountId: "act_1", accessToken: "t", pageId: "p1" } as any;
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });

afterEach(() => vi.unstubAllGlobals());

describe("fetchCampaignInsights", () => {
  it("adds today's numbers, which Meta's last_30d leaves out", async () => {
    const presets: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const preset = new URL(String(url)).searchParams.get("date_preset")!;
      presets.push(preset);
      return preset === "today"
        ? json({ data: [{ date_start: "2026-11-29", spend: "4.10" }] })
        : json({ data: [{ date_start: "2026-11-28", spend: "19.80" }, { date_start: "2026-11-27", spend: "20.00" }] });
    }));
    const rows = await fetchCampaignInsights(creds, "c1");
    expect(presets).toEqual(["last_30d", "today"]);
    expect(rows.map((r) => r.date_start)).toEqual(["2026-11-27", "2026-11-28", "2026-11-29"]);
  });

  it("makes one call for an explicit date range", async () => {
    const fetchMock = vi.fn(async () => json({ data: [] }));
    vi.stubGlobal("fetch", fetchMock);
    await fetchCampaignInsights(creds, "c1", { since: "2026-11-01", until: "2026-11-29" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
