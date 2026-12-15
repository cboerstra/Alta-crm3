import { describe, expect, it } from "vitest";
import { generateApiKey, hashApiKey, keyFromHeaders, scopesOf } from "./apiKeys";
import { leadInput } from "./publicApi";

describe("API keys", () => {
  it("generates unguessable keys and stores only a hash", () => {
    const a = generateApiKey();
    const b = generateApiKey();
    expect(a.key).toMatch(/^alta_[A-Za-z0-9_-]{43}$/);
    expect(a.key).not.toBe(b.key);
    expect(a.prefix).toBe(a.key.slice(0, 12));
    expect(a.hash).toBe(hashApiKey(a.key));
    expect(a.hash).not.toContain(a.key.slice(5));
  });

  it("reads the key from Authorization or X-API-Key", () => {
    expect(keyFromHeaders({ authorization: "Bearer alta_abc" })).toBe("alta_abc");
    expect(keyFromHeaders({ "x-api-key": " alta_xyz " })).toBe("alta_xyz");
    expect(keyFromHeaders({ authorization: "Basic dXNlcg==" })).toBeNull();
    expect(keyFromHeaders({})).toBeNull();
  });

  it("ignores unknown scopes", () => {
    expect(scopesOf({ scopes: "leads:write, admin:all,leads:read" })).toEqual(["leads:write", "leads:read"]);
  });
});

describe("lead input", () => {
  it("splits a full name and normalizes the email", () => {
    const r = leadInput.parse({ name: "Jane Q Doe", email: " Jane@Example.COM " });
    expect(r).toMatchObject({ firstName: "Jane", lastName: "Q Doe", email: "jane@example.com" });
  });

  it("needs an email and a first name", () => {
    expect(leadInput.safeParse({ firstName: "Jane" }).success).toBe(false);
    expect(leadInput.safeParse({ email: "jane@example.com" }).success).toBe(false);
  });
});
