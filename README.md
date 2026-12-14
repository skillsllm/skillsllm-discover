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
