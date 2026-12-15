# SkillsLLM Discover

Find agent skills, MCP servers, and AI developer tools in the [SkillsLLM catalog](https://skillsllm.com).

## Install in Codex

Ask Codex to install the skill from this repository:

```text
Use $skill-installer to install the skill from https://github.com/skillsllm/skillsllm-discover/tree/main/skills/skillsllm-discover
```

In your next turn, try:

```text
Use $skillsllm-discover to find an MCP server for PostgreSQL.
```

Discover returns up to three relevant options with catalog and repository links. If available, it also reports the result and date of the catalog's last security scan. A passing result describes the checks performed at that time.

## Public beta

The skill sends generic search terms to `https://discover.skillsllm.com`. No API key or SSH tunnel is required. Keep credentials, private source code, and project details out of queries. The API limits requests to 30 per minute per IP, with a small burst allowance, and returns HTTP 429 when the limit is exceeded.

## Link to SkillsLLM and attribute scan results

Try a catalog search:

```sh
curl -fsS 'https://discover.skillsllm.com/api/v1/search?q=postgresql%20mcp&limit=3'
```

For each result in the `skills` array, use `skillsllmUrl` to link to its SkillsLLM listing. Use `repoUrl` for a separate link to the upstream repository.

If you display `securityStatus`, attribute it to **SkillsLLM catalog scan** and include the date from `lastSecurityCheck` when available. A `PASSED` result describes the catalog checks at that date. A `PENDING` status indicates that the scan is still pending.

Example listing link: [MCP Toolbox on SkillsLLM](https://skillsllm.com/skill/mcp-toolbox).

## Private MCP pilot

Run `npm ci --ignore-scripts`, `npm test`, and `npm start` with Node.js 22 or later.
The Streamable HTTP endpoint listens at `http://127.0.0.1:4099/mcp` and expects
the Discover REST service at `http://127.0.0.1:4098`.

- `search` takes a keyword query, an optional category slug, and up to ten results.
- `fetch` takes the listing ID from search and returns the public listing and attributed scan metadata.

Connect a local MCP client or use an SSH tunnel for private testing. The pilot
accepts local Host headers, rejects browser Origin headers and batched requests,
and limits request size and concurrent requests. The catalog calls have a three-second timeout.
