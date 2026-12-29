// What search engines and AI agents get from altamortgagecrm.net: real 404s,
// robots.txt, a sitemap, llms.txt, page metadata, and a small MCP server.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import express from "express";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { COOKIE_NAME } from "../shared/const";
import { isAppPath } from "../shared/appPaths";
import { AGENT_TOOLS } from "../shared/agentTools";
import { PUBLIC_PAGES, SITE_URL } from "../shared/publicPages";
import { registerAgentTools } from "../client/src/lib/webmcp";
import { registerAgentRoutes, sendAppShell } from "./agentReady";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const template = read("client/index.html");

let server: Server;
let base: string;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  registerAgentRoutes(app);
  app.get("/lp/gone", (_req, res, next) => { res.locals.missing = true; next(); });
  app.use((req, res) => sendAppShell(req, res, template));
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); });

const get = (path: string, headers: Record<string, string> = {}) => fetch(base + path, { headers });
const text = async (path: string, headers?: Record<string, string>) => (await get(path, headers)).text();
const rpc = (body: unknown) =>
  fetch(`${base}/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify(body),
  });

describe("status codes", () => {
  it("knows every route in App.tsx, so no real page is answered with a 404", () => {
    const routes = Array.from(read("client/src/App.tsx").matchAll(/<Route path="([^"]+)"/g), (m) => m[1]);
    expect(routes.length).toBeGreaterThan(30);
    expect(routes.filter((r) => !isAppPath(r.replace(/:\w+/g, "x1")))).toEqual([]);
  });

  it("answers missing pages with a 404 and real ones with a 200", async () => {
    for (const path of ["/nope", "/leads/1/nope", "/assets/old.js", "/lp/gone"]) {
      expect((await get(path)).status, path).toBe(404);
    }
    for (const path of ["/", "/leads", "/leads/12", "/leads/", "/login?error=x", "/lp/some-page", "/lp/some-page/thanks"]) {
      expect((await get(path)).status, path).toBe(200);
    }
  });
});

describe("robots.txt, sitemap.xml and llms.txt", () => {
  it("allows crawlers, declares the sitemap and the content signals", async () => {
    const res = await get("/robots.txt");
    expect(res.headers.get("content-type")).toContain("text/plain");
    const body = await res.text();
    expect(body).toContain("Content-Signal: search=yes, ai-train=no");
    expect(body).toContain(`Sitemap: ${SITE_URL}/sitemap.xml`);
    // Landing pages load their content from /api, so blocking anything would hide them.
    expect(body).not.toMatch(/^Disallow:/m);
  });

  it("lists every public page in the sitemap", async () => {
    const res = await get("/sitemap.xml");
    expect(res.headers.get("content-type")).toContain("xml");
    const urls = Array.from((await res.text()).matchAll(/<loc>([^<]+)<\/loc>/g), (m) => m[1]);
    expect(urls).toEqual(["/", "/about", "/contact", "/privacy", "/terms"].map((p) => SITE_URL + p));
  });

  it("serves a well-formed llms.txt", async () => {
    const res = await get("/llms.txt");
    expect(res.headers.get("content-type")).toContain("text/plain");
    const body = await res.text();
    expect(body).toMatch(/^# .+\n\n> .+\n/);
    for (const page of PUBLIC_PAGES) expect(body).toContain(`](${SITE_URL}${page.path})`);
  });
});

describe("homepage", () => {
  it("has a description, a canonical link and exactly one h1 without JavaScript", async () => {
    const html = await text("/");
    expect(html).toMatch(/<meta name="description" content="[^"]{50,}"/);
    expect(html).toContain(`<link rel="canonical" href="${SITE_URL}/" />`);
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html.match(/<title>/g)).toHaveLength(1);
  });

  it("links the about, contact and legal pages and gives contact details", async () => {
    const html = await text("/");
    for (const href of ["/about", "/contact", "/terms", "/privacy", "tel:+18016289400", "mailto:info@altamortgagegroup.net"]) {
      expect(html).toContain(`href="${href}"`);
    }
  });

  it("describes the business in JSON-LD", async () => {
    const block = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(await text("/"))![1];
    const graph = JSON.parse(block)["@graph"] as Record<string, any>[];
    const org = graph.find((n) => [n["@type"]].flat().includes("Organization"))!;
    expect(org).toMatchObject({ name: "Alta Mortgage Group", telephone: "+1-801-628-9400" });
    expect(org.address.streetAddress).toBeTruthy();
    expect(org.url).toBeTruthy();
    expect(org.sameAs).toContain("https://www.facebook.com/AltaMortgageGroupUtah/");
    expect(new Set(graph.flatMap((n) => n["@type"])).size).toBeGreaterThanOrEqual(3);
  });

  it("advertises llms.txt in a Link header", async () => {
    expect((await get("/")).headers.get("link")).toContain("</llms.txt>");
  });

  it("serves Markdown only when it is asked for", async () => {
    const md = await get("/", { Accept: "text/markdown, text/plain;q=0.5" });
    expect(md.headers.get("content-type")).toContain("text/markdown");
    expect(await md.text()).toMatch(/^# /);
    expect(md.headers.get("vary")).toMatch(/accept/i);
    for (const Accept of ["*/*", "text/html,application/xhtml+xml,*/*;q=0.8"]) {
      expect((await get("/", { Accept })).headers.get("content-type")).toContain("text/html");
    }
  });

  it("doesn't flash the public page at signed-in staff", async () => {
    const html = await text("/", { Cookie: `${COOKIE_NAME}=abc` });
    expect(html).toContain('<div id="root"></div>');
  });
});

describe("other pages", () => {
  it("puts the page's own words, title and canonical in the HTML", async () => {
    for (const page of PUBLIC_PAGES) {
      const html = await text(page.path);
      expect(html, page.path).toContain(`<link rel="canonical" href="${SITE_URL}${page.path}" />`);
      expect(html.match(/<h1[ >]/g), page.path).toHaveLength(1);
    }
    expect(await text("/privacy")).toContain("No mobile information will be shared");
    expect(await text("/about")).toContain("NMLS 565137");
  });

  it("leaves staff and landing pages as they were", async () => {
    expect(await text("/leads")).toBe(template);
    expect(await text("/lp/some-page")).toBe(template);
  });
});

describe("MCP server", () => {
  it("publishes a card that matches what the server does", async () => {
    const res = await get("/.well-known/mcp/server-card.json");
    expect(res.headers.get("content-type")).toContain("application/json");
    const card = await res.json();
    expect(card).toMatchObject({ transport: { type: "streamable-http", endpoint: "/mcp" }, capabilities: { tools: {} } });
    const init = await (await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } })).json();
    expect(init.result.serverInfo).toEqual(card.serverInfo);
    expect(init.result.protocolVersion).toBe("2025-06-18");
    const list = await (await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" })).json();
    expect(list.result.tools).toEqual(card.tools);
  });

  it("runs its tools", async () => {
    const call = async (name: string) =>
      (await rpc({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name, arguments: {} } })).json();
    expect((await call("get_contact_details")).result.content[0].text).toContain("(801) 628-9400");
    expect((await call("list_pages")).result.content[0].text).toContain(`${SITE_URL}/contact`);
    expect((await call("nope")).error.code).toBe(-32602);
  });

  it("follows the transport's rules for notifications, bad requests and GET", async () => {
    expect((await rpc({ jsonrpc: "2.0", method: "notifications/initialized" })).status).toBe(202);
    expect((await (await rpc({ jsonrpc: "2.0", id: 4, method: "nope" })).json()).error.code).toBe(-32601);
    expect((await rpc([])).status).toBe(400);
    expect((await get("/mcp")).status).toBe(405);
  });
});

describe("WebMCP", () => {
  it("registers each tool once per API the browser offers, and nothing when there is none", async () => {
    const old = { registerTool: vi.fn() };
    const current = { registerTool: vi.fn() };
    await registerAgentTools({ navigator: { modelContext: old }, document: { modelContext: current } });
    for (const api of [old, current]) {
      expect(api.registerTool.mock.calls.map(([t]) => t.name)).toEqual(AGENT_TOOLS.map((t) => t.name));
    }
    const tool = old.registerTool.mock.calls[0][0];
    expect(tool).toMatchObject({ description: expect.any(String), inputSchema: { type: "object" } });
    expect((await tool.execute({})).content[0].text).toContain("(801) 628-9400");

    const shared = { registerTool: vi.fn() };
    await registerAgentTools({ navigator: { modelContext: shared }, document: { modelContext: shared } });
    expect(shared.registerTool).toHaveBeenCalledTimes(AGENT_TOOLS.length);
    await expect(registerAgentTools({ navigator: {}, document: {} })).resolves.toBeUndefined();
  });
});
