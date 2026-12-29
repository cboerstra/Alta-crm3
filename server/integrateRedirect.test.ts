import { describe, expect, it } from "vitest";
import { redirectProblem } from "../client/src/lib/htmlFormIntegrator";

describe("Integrate Code success redirect", () => {
  it("warns about uploaded files, where hearts can't run", () => {
    expect(redirectProblem("https://altamortgagecrm.net/uploads/1798508178649-6stynkc.html")).toMatch(/uploaded file/);
    expect(redirectProblem(" /uploads/list.html")).toMatch(/uploaded file/);
  });
  it("accepts pages on a website, and none", () => {
    expect(redirectProblem("https://freehomesearchutah.com/weber-homes/")).toBeNull();
    expect(redirectProblem("https://freehomesearchutah.com/my/uploads/")).toBeNull();
    expect(redirectProblem("")).toBeNull();
  });
});
