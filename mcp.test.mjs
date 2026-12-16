import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dailyCounter, createMcpHttpServer } from "./mcp.mjs";

const fixture = {
  slug: "mcp-toolbox", name: "MCP Toolbox", description: "Supports PostgreSQL",
  skillsllmUrl: "https://skillsllm.com/skill/mcp-toolbox",
  repoUrl: "https://github.com/googleapis/mcp-toolbox", stars: null,
  category: "mcp-servers", securityStatus: "PASSED", lastSecurityCheck: null,
};

test("MCP searches and fetches listings, rejecting invalid input and HTTP requests", async (t) => {
  const upstream = createServer((req, res) => {
    res.setHeader("Content-Type", "application/json");
    assert.equal(req.method, "GET");
    if (req.url === "/api/v1/search?q=postgresql+mcp&limit=3") {
      return res.end(JSON.stringify({ skills: [fixture] }));
    }
    if (req.url === "/api/v1/skills/mcp-toolbox") return res.end(JSON.stringify({ skill: fixture }));
    res.writeHead(404).end();
  }).listen(0, "127.0.0.1");
  t.after(() => upstream.close());
  await once(upstream, "listening");
  const calls = [];
  const service = createMcpHttpServer("http://127.0.0.1:" + upstream.address().port,
    (...args) => calls.push(args)).listen(0, "127.0.0.1");
  t.after(() => service.close());
  await once(service, "listening");
  const url = new URL("http://127.0.0.1:" + service.address().port + "/mcp");

  const client = new Client({ name: "discover-test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(url));
  t.after(() => client.close());
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((tool) => tool.name), ["search", "fetch"]);
  assert.ok(tools.every((tool) => tool.annotations.readOnlyHint));
  for (const tool of tools) {
    for (const [key, schema] of Object.entries(tool.inputSchema.properties)) {
      assert.ok(schema.description?.trim(), tool.name + "." + key + " needs a description");
    }
  }
  const manifest = JSON.parse(await readFile(new URL("./server.json", import.meta.url), "utf8"));
  assert.equal(client.getServerVersion().version, manifest.version);
  const search = await client.callTool({ name: "search", arguments: { query: "postgresql mcp" } });
  assert.deepEqual(JSON.parse(search.content[0].text).results, [
    { id: fixture.slug, title: fixture.name, url: fixture.skillsllmUrl },
  ]);
  const detail = await client.callTool({ name: "fetch", arguments: { id: fixture.slug } });
  assert.equal(JSON.parse(detail.content[0].text).metadata.scanSource, "SkillsLLM catalog scan");
  assert.equal(JSON.parse(detail.content[0].text).metadata.stars, null);
  const missing = await client.callTool({ name: "fetch", arguments: { id: "missing" } });
  assert.equal(missing.isError, true);
  const invalid = await client.callTool({ name: "fetch", arguments: { id: "../healthz" } });
  assert.equal(invalid.isError, true);
  assert.deepEqual(await client.ping(), {});
  assert.deepEqual(calls, [["search"], ["fetch"], ["fetch"]]);
  const headers = { "Content-Type": "application/json" };
  assert.equal((await fetch(url)).status, 405);
  assert.equal((await fetch(url, { method: "POST", headers: { ...headers, Origin: "https://example.com" }, body: "{}" })).status, 403);
  assert.equal((await fetch(url, { method: "POST", headers, body: " ".repeat(8193) })).status, 413);
});

test("UTC totals survive restart and concurrent calls without storing inputs", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "mcp-counts-"));
  t.after(() => rm(dir, { recursive: true, maxRetries: 3 }));
  const count = dailyCounter(dir);
  const day = new Date("2026-12-16T23:59:59Z");
  await Promise.all(Array.from({ length: 8 }, () => count("search", day)));
  const restarted = dailyCounter(dir);
  await restarted("fetch", day);
  await restarted("fetch", new Date("2026-12-17T00:00:00Z"));
  const files = (await readdir(dir)).sort();
  assert.deepEqual(files, ["2026-12-16.json", "2026-12-17.json"]);
  const read = async name => JSON.parse(await readFile(join(dir, name), "utf8"));
  assert.deepEqual(await read(files[0]), { search: 8, fetch: 1 });
  assert.deepEqual(await read(files[1]), { search: 0, fetch: 1 });
});
