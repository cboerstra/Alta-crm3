import { describe, expect, it } from "vitest";
import { NO_FILTERS, filterHomes, homeCities, homeCity } from "../shared/homeSearch";

const home = (address: string, x = {}) => ({ address, price: 390000, beds: 4, baths: 2, sqft: 2100, ...x });

describe("home filter search", () => {
  it("finds the city in an address", () => {
    expect(homeCity("123 Main St, Ogden, UT 84401")).toBe("Ogden");
    expect(homeCity("123 Main St, Unit 4, south ogden, Utah, 84403")).toBe("South Ogden");
    expect(homeCity("123 Main St, Roy UT")).toBe("Roy");
    expect(homeCity("123 Main St, OGDEN, UT, USA")).toBe("Ogden");
    expect(homeCity("123 Main St")).toBeNull();
    expect(homeCity("123 Main St, UT 84401")).toBeNull();
    expect(homeCities([home("1 A, Roy, UT"), home("2 B, Ogden, UT"), home("3 C, ogden, UT 84401")])).toEqual(["Ogden", "Roy"]);
  });

  it("keeps homes that meet every filter", () => {
    const homes = [home("1 A, Ogden, UT"), home("2 B, Roy, UT", { price: 450000, beds: 3 }), home("3 C, Ogden, UT", { price: null, baths: 1.5, sqft: null })];
    const ids = (f: object) => filterHomes(homes, { ...NO_FILTERS, ...f }).map((h) => h.address[0]).join("");
    expect(ids({})).toBe("123");
    expect(ids({ maxPrice: 390000 })).toBe("1");
    expect(ids({ beds: 4 })).toBe("13");
    expect(ids({ baths: 2 })).toBe("12");
    expect(ids({ sqft: 2000 })).toBe("12");
    expect(ids({ city: "Ogden" })).toBe("13");
    expect(ids({ city: "Ogden", beds: 5 })).toBe("");
  });
});
