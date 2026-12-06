import { describe, it, expect, beforeAll, afterAll } from "vitest";
import express from "express";
import fs from "fs";
import os from "os";
import path from "path";
import type { AddressInfo } from "net";
import type { Server } from "http";
import { websiteCors } from "./_core/websiteCors";

const SITE = "https://freehomesearchutah.com";
let server: Server;
let base = "";
let dir = "";

function startApp(isAllowed: (origin: string) => Promise<boolean>): Promise<{ server: Server; base: string }> {
  const app = express();
  app.use("/uploads", websiteCors(isAllowed), express.static(dir));
  return new Promise((resolve) => {
    const s = app.listen(0, () => resolve({ server: s, base: `http://127.0.0.1:${(s.address() as AddressInfo).port}` }));
  });
}

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "cors-"));
  fs.writeFileSync(path.join(dir, "page.html"), "<h1>Listing</h1>");
  ({ server, base } = await startApp(async (origin) => origin === SITE));
});

afterAll(() => {
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("websiteCors on uploaded files", () => {
  it("lets a registered website read an uploaded landing page", async () => {
    const res = await fetch(`${base}/uploads/page.html`, { headers: { Origin: SITE } });
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe(SITE);
    expect(res.headers.get("vary")).toMatch(/Origin/);
    expect(await res.text()).toContain("Listing");
  });

  it("gives other sites no permission", async () => {
    const res = await fetch(`${base}/uploads/page.html`, { headers: { Origin: "https://example.com" } });
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("ignores non-https origins", async () => {
    const res = await fetch(`${base}/uploads/page.html`, { headers: { Origin: "http://freehomesearchutah.com" } });
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("adds nothing for same-site requests", async () => {
    const res = await fetch(`${base}/uploads/page.html`);
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("answers preflight requests", async () => {
    const res = await fetch(`${base}/uploads/page.html`, { method: "OPTIONS", headers: { Origin: SITE } });
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe(SITE);
  });

  it("falls back to freehomesearchutah.com only when the website list can't be read", async () => {
    const broken = await startApp(async () => { throw new Error("db down"); });
    try {
      const ok = await fetch(`${broken.base}/uploads/page.html`, { headers: { Origin: SITE } });
      expect(ok.headers.get("access-control-allow-origin")).toBe(SITE);
      const other = await fetch(`${broken.base}/uploads/page.html`, { headers: { Origin: "https://example.com" } });
      expect(other.headers.get("access-control-allow-origin")).toBeNull();
    } finally {
      broken.server.close();
    }
  });
});
