import fs from "fs/promises";
import path from "path";
import { nanoid } from "nanoid";
import { TRPCError } from "@trpc/server";

const uploadsDir = () => path.resolve(process.env.UPLOADS_DIR || "uploads");

/** A landing page's uploaded HTML, or null when it has none or uses a built-in design, which every page shares. */
export async function readUploadedHtml(url: string | null | undefined): Promise<string | null> {
  if (!url || url.startsWith("/landing-templates/")) return null;
  const name = url.match(/^\/uploads\/([\w-][\w.-]*\.html?)$/i)?.[1];
  const html = name && await fs.readFile(path.join(uploadsDir(), name), "utf8").catch(() => null);
  if (!html) throw new TRPCError({ code: "BAD_REQUEST", message: "The landing page's HTML file couldn't be read, so its wording can't be changed here." });
  return html;
}

export async function saveUploadedHtml(html: string): Promise<string> {
  const name = `${Date.now()}-${nanoid(7)}.html`;
  await fs.writeFile(path.join(uploadsDir(), name), html, "utf8");
  return `/uploads/${name}`;
}
