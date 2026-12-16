import { readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";

const slug = z.string().max(200).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const listing = z.object({
  slug, name: z.string(), description: z.string().nullable(),
  skillsllmUrl: z.url(), repoUrl: z.url(), stars: z.number().nullable(),
  category: z.string().nullable(), securityStatus: z.string().nullable(),
  lastSecurityCheck: z.string().nullable(),
});

// One writer per directory. Do not wait for metrics on the response path.
export function dailyCounter(directory) {
  let pending = Promise.resolve();
  let warned = false;
  return (tool, now = new Date()) => {
    const file = join(directory, now.toISOString().slice(0, 10) + ".json");
    pending = pending.then(async () => {
      let counts = { search: 0, fetch: 0 };
      try {
        const { search, fetch } = JSON.parse(await readFile(file, "utf8"));
        if (![search, fetch].every(n => Number.isSafeInteger(n) && n >= 0)) {
          throw new Error("Invalid counters");
        }
        counts = { search, fetch };
      } catch (err) {
        if (err.code !== "ENOENT") throw err;
      }
      counts[tool]++;
      await writeFile(file + ".tmp", JSON.stringify(counts) + "\n", { mode: 0o600 });
      await rename(file + ".tmp", file);
      warned = false;
    }).catch(() => {
      if (!warned) console.error("MCP daily counters unavailable");
      warned = true;
    });
    return pending;
  };
}

export function createMcpHttpServer(discoverOrigin = "http://127.0.0.1:4098", count) {
  let active = 0;

  async function readDiscover(path, schema) {
    const response = await fetch(new URL(path, discoverOrigin), {
      redirect: "error", signal: AbortSignal.timeout(3000),
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error("Discover request failed");
    return schema.parse(await response.json());
  }

  const result = (data) => ({ content: [{ type: "text", text: JSON.stringify(data) }] });
  const error = (text) => ({ isError: true, content: [{ type: "text", text }] });

  return createServer({ requestTimeout: 5000, headersTimeout: 4000,
    keepAliveTimeout: 2000, maxHeaderSize: 8192 }, async (req, res) => {
    if (req.url !== "/mcp") return res.writeHead(404).end();
    if (!/^127\.0\.0\.1:\d+$/.test(req.headers.host ?? "") || req.headers.origin) {
      return res.writeHead(403).end();
    }
    if (req.method !== "POST") return res.writeHead(405, { Allow: "POST" }).end();
    if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json") {
      return res.writeHead(415).end();
    }
    if (active >= 8) return res.writeHead(429, { "Retry-After": "1" }).end();
    active++;
    let server;
    try {
      const chunks = [];
      let size = 0;
      req.setTimeout(3000, () => req.destroy());
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        size += chunk.length;
        if (size > 8192) return res.writeHead(413, { Connection: "close" }).end();
        chunks.push(chunk);
      }
      let body;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        return res.writeHead(400).end();
      }
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return res.writeHead(400).end();
      }

      server = new McpServer({ name: "skillsllm-discover", version: "0.1.1" });
      server.registerTool("search", {
        description: "Search the public SkillsLLM catalog. Cite the SkillsLLM listing URL.",
        inputSchema: {
          query: z.string().trim().min(1).max(120).describe(
            "Public keywords for the task or technology, e.g. 'postgresql mcp'. Use 1-120 characters. Omit secrets and private project details."
          ),
          category: slug.optional().describe(
            "Exact SkillsLLM category slug, e.g. 'mcp-servers'. Omit to search across all categories."
          ),
          limit: z.number().int().min(1).max(10).default(3).describe(
            "Maximum number of results to return, from 1 to 10. Defaults to 3."
          ),
        },
        annotations: { readOnlyHint: true, openWorldHint: false },
      }, async ({ query, category, limit }) => {
        count?.("search");
        const params = new URLSearchParams({ q: query, limit: String(limit) });
        if (category) params.set("category", category);
        try {
          const data = await readDiscover("/api/v1/search?" + params, z.object({ skills: z.array(listing) }));
          if (!data) return error("Discover search unavailable.");
          return result({ results: data.skills.map((skill) => ({
            id: skill.slug, title: skill.name, url: skill.skillsllmUrl,
          })) });
        } catch {
          return error("Discover search unavailable.");
        }
      });
      server.registerTool("fetch", {
        description: "Read a SkillsLLM listing by the ID returned by search. An attributed scan is historical.",
        inputSchema: {
          id: slug.describe("Exact listing ID returned by search, e.g. 'mcp-toolbox'. Use the slug, not a URL."),
        },
        annotations: { readOnlyHint: true, openWorldHint: false },
      }, async ({ id }) => {
        count?.("fetch");
        try {
          const data = await readDiscover("/api/v1/skills/" + encodeURIComponent(id), z.object({ skill: listing }));
          if (!data) return error("Listing not found.");
          const skill = data.skill;
          return result({ id, title: skill.name, url: skill.skillsllmUrl,
            text: skill.description ?? "",
            metadata: { repoUrl: skill.repoUrl, stars: skill.stars, category: skill.category,
              scanSource: "SkillsLLM catalog scan", securityStatus: skill.securityStatus,
              lastSecurityCheck: skill.lastSecurityCheck } });
        } catch {
          return error("Discover listing unavailable.");
        }
      });
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined, enableJsonResponse: true,
      });
      await server.connect(transport);
      await transport.handleRequest(req, res, body);
    } catch {
      if (!res.headersSent) res.writeHead(500).end();
      else res.end();
    } finally {
      try {
        await server?.close();
      } finally {
        active--;
      }
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.env.MCP_COUNTER_DIR;
  createMcpHttpServer(undefined, dir ? dailyCounter(dir) : undefined).listen(4099, "127.0.0.1");
}
