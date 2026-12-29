/**
 * What search engines and AI agents read on altamortgagecrm.net: robots.txt,
 * sitemap.xml, llms.txt, page metadata, the public pages' words in the HTML
 * (the app itself needs JavaScript), and a small read-only MCP server.
 */
import type { Express, Request, Response } from "express";
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AGENT_TOOLS, toolResult } from "@shared/agentTools";
import { isAppPath } from "@shared/appPaths";
import { COOKIE_NAME } from "@shared/const";
import {
  ABOUT_PARAGRAPHS, BUSINESS, CONTACT_MARKDOWN, HOME_INTRO, PAGE_LINKS_MARKDOWN, PUBLIC_PAGES, SITE_URL,
} from "@shared/publicPages";
import SignedOutHome from "../client/src/components/SignedOutHome";
import About from "../client/src/pages/About";
import Contact from "../client/src/pages/Contact";
import PrivacyPolicy from "../client/src/pages/PrivacyPolicy";
import TermsOfService from "../client/src/pages/TermsOfService";

const PAGE_COMPONENTS: Record<string, ComponentType> = {
  "/": SignedOutHome,
  "/about": About,
  "/contact": Contact,
  "/privacy": PrivacyPolicy,
  "/terms": TermsOfService,
};

const HOME_MARKDOWN = `# Alta Mortgage Group CRM

> ${HOME_INTRO}

## Pages

${PAGE_LINKS_MARKDOWN}

## Contact

${CONTACT_MARKDOWN}

## Home loans

- [Alta Mortgage Group](${BUSINESS.website}): loan options, calculators and the online application
`;

const PAGE_MARKDOWN: Record<string, string> = {
  "/": HOME_MARKDOWN,
  "/about": `# About Alta Mortgage Group\n\n${ABOUT_PARAGRAPHS.join("\n\n")}\n\n${BUSINESS.licenses}\n`,
  "/contact": `# Contact Alta Mortgage Group\n\n${CONTACT_MARKDOWN}\n`,
};

const ORG_ID = `${BUSINESS.website}/#organization`;

const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": ["Organization", "MortgageBroker"],
      // The same @id as on the main website: one business, two sites.
      "@id": ORG_ID,
      name: BUSINESS.name,
      legalName: BUSINESS.legalName,
      url: BUSINESS.website,
      logo: `${SITE_URL}/alta-logo.png`,
      image: `${SITE_URL}/alta-logo.png`,
      telephone: BUSINESS.phoneE164,
      email: BUSINESS.email,
      address: {
        "@type": "PostalAddress",
        streetAddress: BUSINESS.street,
        addressLocality: BUSINESS.city,
        addressRegion: BUSINESS.state,
        postalCode: BUSINESS.zip,
        addressCountry: "US",
      },
      areaServed: BUSINESS.counties.map((c) => ({ "@type": "AdministrativeArea", name: `${c} County, Utah` })),
      sameAs: BUSINESS.profiles,
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      name: "Alta Mortgage CRM",
      url: `${SITE_URL}/`,
      publisher: { "@id": ORG_ID },
    },
    {
      "@type": "WebPage",
      "@id": `${SITE_URL}/#webpage`,
      name: "Alta Mortgage Group CRM",
      url: `${SITE_URL}/`,
      description: PUBLIC_PAGES[0].description,
      isPartOf: { "@id": `${SITE_URL}/#website` },
      about: { "@id": ORG_ID },
    },
  ],
};

const ROBOTS_TXT = `User-agent: *
Content-Signal: search=yes, ai-train=no
Allow: /

Sitemap: ${SITE_URL}/sitemap.xml
`;

const SITEMAP_XML = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${PUBLIC_PAGES.map((p) => `  <url><loc>${SITE_URL}${p.path}</loc><lastmod>${p.updated}</lastmod></url>`).join("\n")}
</urlset>
`;

const LINK_HEADER = [
  `</llms.txt>; rel="alternate"; type="text/plain"; title="llms.txt"`,
  `</>; rel="alternate"; type="text/markdown"`,
  `</sitemap.xml>; rel="sitemap"; type="application/xml"`,
].join(", ");

// ── MCP server (stateless, JSON responses) ───────────────────────────────────

const MCP_VERSIONS = ["2025-11-25", "2025-06-18"];
const MCP_SERVER_INFO = { name: "altamortgagecrm", title: "Alta Mortgage Group", version: "1.0.0" };
const MCP_CAPABILITIES = { tools: {} };
const MCP_TOOLS = AGENT_TOOLS.map(({ run, ...tool }) => tool);

const SERVER_CARD = {
  name: MCP_SERVER_INFO.name,
  title: MCP_SERVER_INFO.title,
  version: MCP_SERVER_INFO.version,
  description: "Read-only contact details and page list for Alta Mortgage Group, a Utah mortgage broker.",
  protocolVersion: MCP_VERSIONS[0],
  serverInfo: MCP_SERVER_INFO,
  websiteUrl: SITE_URL,
  transport: { type: "streamable-http", endpoint: "/mcp" },
  remotes: [{ type: "streamable-http", url: `${SITE_URL}/mcp` }],
  capabilities: MCP_CAPABILITIES,
  authentication: { required: false },
  tools: MCP_TOOLS,
};

function mcpReply(message: any): { result: unknown } | { error: { code: number; message: string } } {
  switch (message.method) {
    case "initialize": {
      const asked = message.params?.protocolVersion;
      return {
        result: {
          protocolVersion: MCP_VERSIONS.includes(asked) ? asked : MCP_VERSIONS[0],
          capabilities: MCP_CAPABILITIES,
          serverInfo: MCP_SERVER_INFO,
        },
      };
    }
    case "ping":
      return { result: {} };
    case "tools/list":
      return { result: { tools: MCP_TOOLS } };
    case "tools/call": {
      const tool = AGENT_TOOLS.find((t) => t.name === message.params?.name);
      return tool ? { result: toolResult(tool.run()) } : { error: { code: -32602, message: "Unknown tool" } };
    }
    default:
      return { error: { code: -32601, message: "Method not found" } };
  }
}

function handleMcp(req: Request, res: Response) {
  const message = req.body;
  if (!message || message.jsonrpc !== "2.0") {
    res.status(400).json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid request" } });
    return;
  }
  // Notifications and responses need no answer.
  if (typeof message.method !== "string" || message.id === undefined) { res.status(202).end(); return; }
  res.json({ jsonrpc: "2.0", id: message.id, ...mcpReply(message) });
}

export function registerAgentRoutes(app: Express) {
  app.get("/robots.txt", (_req, res) => { res.type("text/plain").send(ROBOTS_TXT); });
  app.get("/sitemap.xml", (_req, res) => { res.type("application/xml").send(SITEMAP_XML); });
  app.get("/llms.txt", (_req, res) => { res.type("text/plain").send(HOME_MARKDOWN); });

  // Public and read-only, so any site or agent may call these.
  app.use(["/mcp", "/.well-known/mcp"], (req, res, next) => {
    res.set({
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id",
    });
    if (req.method === "OPTIONS") { res.sendStatus(204); return; }
    next();
  });
  app.get("/.well-known/mcp/server-card.json", (_req, res) => { res.json(SERVER_CARD); });
  app.post("/mcp", handleMcp);
  app.all("/mcp", (_req, res) => { res.set("Allow", "POST").status(405).end(); });
}

// ── Pages ────────────────────────────────────────────────────────────────────

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** index.html with a public page's metadata and, for visitors, its words. */
function publicPageHtml(template: string, page: (typeof PUBLIC_PAGES)[number], signedIn: boolean): string {
  const head = [
    `<meta name="description" content="${escapeHtml(page.description)}" />`,
    `<link rel="canonical" href="${SITE_URL}${page.path}" />`,
    page.path === "/" ? `<script type="application/ld+json">${JSON.stringify(JSON_LD).replace(/</g, "\\u003c")}</script>` : "",
  ].filter(Boolean).join("\n    ");
  let html = template.replace("</head>", () => `  ${head}\n  </head>`);
  if (page.title) html = html.replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(page.title!)}</title>`);
  // The app replaces this as soon as it loads. Signed-in staff go straight to
  // the dashboard, so don't flash the sign-in page at them.
  if (!(signedIn && page.path === "/")) {
    const body = renderToStaticMarkup(createElement(PAGE_COMPONENTS[page.path]));
    html = html.replace('<div id="root"></div>', () => `<div id="root">${body}</div>`);
  }
  return html;
}

/**
 * Answers any address no other route or file took: the app's own pages with
 * index.html, everything else with a 404 (the app then shows its message).
 * A route that knows its page is gone sets res.locals.missing.
 */
export function sendAppShell(req: Request, res: Response, template: string) {
  const path = req.originalUrl.split("?")[0].replace(/(.)\/$/, "$1");
  const page = PUBLIC_PAGES.find((p) => p.path === path.toLowerCase());
  res.set("Cache-Control", "no-cache");
  if (!page) {
    res.status(res.locals.missing || !isAppPath(path) ? 404 : 200).type("html").send(template);
    return;
  }
  res.vary("Accept").vary("Cookie");
  if (page.path === "/") res.set("Link", LINK_HEADER);
  const markdown = PAGE_MARKDOWN[page.path];
  if (markdown && req.accepts(["text/html", "text/markdown"]) === "text/markdown") {
    res.type("text/markdown").send(markdown);
    return;
  }
  const signedIn = !!req.headers.cookie?.includes(`${COOKIE_NAME}=`);
  res.type("html").send(publicPageHtml(template, page, signedIn));
}
