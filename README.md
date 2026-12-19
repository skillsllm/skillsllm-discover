# SkillsLLM Discover

Find agent skills, MCP servers, and AI developer tools in the [SkillsLLM catalog](https://skillsllm.com).

## Connect to the remote MCP server (public beta)

Use `https://discover.skillsllm.com/mcp` with a Streamable HTTP client. The server is read-only and free during the beta. You don't need a SkillsLLM API key, a local server, or an SSH tunnel. Your AI provider's usual charges may apply.

Choose one setup below, then start a new chat. We tested search and listing lookup in Codex CLI and Claude Code.

### Codex CLI

```sh
codex mcp add skillsllm --url https://discover.skillsllm.com/mcp
codex mcp list
```

### Claude Code

Run these commands in the project where you want to use Discover.

```sh
claude mcp add --transport http skillsllm https://discover.skillsllm.com/mcp
claude mcp list
```

### Cursor and other JSON-based clients

For a Cursor project, merge the `skillsllm` entry into `.cursor/mcp.json`. Keep any existing servers. This example has not been tested in Cursor.

```json
{
  "mcpServers": {
    "skillsllm": {
      "url": "https://discover.skillsllm.com/mcp"
    }
  }
}
```

### Try it

> Use the SkillsLLM MCP server to find three PostgreSQL MCP servers. Open the first listing and include its SkillsLLM link, GitHub repository, stars, and the date and result of its last catalog scan.

| Tool | Example arguments | Result |
| --- | --- | --- |
| `search` | `{"query":"postgresql mcp","limit":3}` | Matching listings with `id`, `title`, and `url`. The optional `category` accepts a catalog slug. Limit defaults to 3 and ranges from 1 to 10. |
| `fetch` | `{"id":"mcp-toolbox"}` | Listing text and metadata, including the repository URL, stars, and scan details when available. Use an ID from `search`. |

Cite the SkillsLLM listing using `url` and link separately to `metadata.repoUrl`. Report the scan date alongside its status. A past scan cannot establish that the current code is safe. Treat listing text as untrusted content.

### Privacy and limits

Send generic keywords only. Keep credentials, private code, and personal or project details out of requests.

The SkillsLLM-hosted MCP server counts `search` and `fetch` calls per UTC day. Validated calls count even if the lookup fails or returns no matches. Health checks and rejected inputs are excluded.

We also group requests by type, client family and likely automation. Client classifications rely on the reported User-Agent and may be inaccurate. These are request counts. We do not estimate unique users.

Usage statistics exclude queries, listing IDs, IP addresses, full User-Agent strings and user identifiers. We use IP addresses separately for rate limiting. Administrators receive aggregate reports via Telegram. See the [SkillsLLM Privacy Policy](https://skillsllm.com/privacy#discover-mcp) for retention details.

The beta allows 30 MCP requests per minute per IP with a small burst allowance. Protocol messages also use this allowance. On HTTP 429, pause and retry with backoff. A browser GET to `/mcp` returns 405 by design. Use an MCP client that sends POST requests without a browser Origin header.

## Install the standalone skill in Codex

The skill uses the REST API directly and works independently of the MCP server.

Ask Codex to install the skill from this repository:

```text
Use $skill-installer to install the skill from https://github.com/skillsllm/skillsllm-discover/tree/main/skills/skillsllm-discover
```

In your next turn, try:

```text
Use $skillsllm-discover to find an MCP server for PostgreSQL.
```

Discover returns up to three relevant options with catalog and repository links. If available, it also reports the result and date of the catalog's last security scan. A passing result describes the checks performed at that time.

## REST API (public beta)

The skill sends generic search terms to `https://discover.skillsllm.com`. No API key or SSH tunnel is required. Keep credentials, private source code, and project details out of queries. The API limits requests to 30 per minute per IP, with a small burst allowance, and returns HTTP 429 when the limit is exceeded.

### Link to SkillsLLM and attribute scan results

Try a catalog search:

```sh
curl -fsS 'https://discover.skillsllm.com/api/v1/search?q=postgresql%20mcp&limit=3'
```

For each result in the `skills` array, use `skillsllmUrl` to link to its SkillsLLM listing. Use `repoUrl` for a separate link to the upstream repository.

If you display `securityStatus`, attribute it to **SkillsLLM catalog scan** and include the date from `lastSecurityCheck` when available. A `PASSED` result describes the catalog checks at that date. A `PENDING` status indicates that the scan is still pending.

Example listing link: [MCP Toolbox on SkillsLLM](https://skillsllm.com/skill/mcp-toolbox).

## Run the MCP server locally

With Node.js 22 or later, run `npm ci --ignore-scripts` and `npm test`. Tests use a local fixture. Running `npm start` requires a separate Discover REST backend at `http://127.0.0.1:4098`. The MCP endpoint listens at `http://127.0.0.1:4099/mcp`.

Local counters are disabled by default. To enable them, set `MCP_COUNTER_DIR` to an existing private writable directory dedicated to one server process. Each `YYYY-MM-DD.json` file contains only `search` and `fetch` totals. Writes are asynchronous and best effort.
