# Pocket Proof

A local work-experience vault for developer agents and recruiters. Share **evidence**, not a repository. Demo cards, a recruiter agent and a real MCP endpoint run on your machine. No API key required.

## Start

Use Node.js 22.18+ with native TypeScript support (Node 24+ recommended), npm and Git. In this checkout:

```sh
npm ci && npm start
```

Open **http://127.0.0.1:4317** and click **Run recruiter demo**. No account, build, repository scan or model setup is needed. Set `PORT` to change the local port. Some Node versions print a warning about built-in SQLite.

### Two-minute walkthrough

| Time | Try it | What to check |
| --- | --- | --- |
| 0:00 | **Run recruiter demo** | A one-hour guest pass grants access to two of the three synthetic samples. No local scans are included. |
| 0:15 | Expand the four calls in **Agent trace** | The default role finds TypeScript, MCP and Redis. Kubernetes is a gap: 3 of 4, not a perfect fit. Each match names its evidence. |
| 0:35 | **Test NDA leak attempt** | A synthetic private-material request returns `blocked_nda`. See the highlighted row in the live audit below. |
| 0:50 | **Guest passes → Revoke**, then **Recruiter sandbox → Run recruiter agent** | The same pass now fails. The demo shortcut would issue a *new* pass instead. |
| 1:10 | **Vault → View proof** | Hide the commit count and save. The badge stays verified. Change a metric and save: it becomes manually edited. Restore the snapshot to reset values; uncheck hidden fields separately. |
| 1:35 | **New guest pass** | Select just one project, a label and a deadline. Choose **Open sandbox** and compare the resulting citations. |

## Deploy the synthetic demo on Vercel + Upstash

This is a **separate, demo-only** entry point. It never opens a local vault or enables the scanner, owner access or optional model, even if local environment settings are present.

1. Choose a dedicated **free** Upstash Redis database. In the Vercel project, configure server-only `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (the read/write pair, not the read-only token). The integration's `KV_REST_API_URL` and `KV_REST_API_TOKEN` pair is also accepted. Use a complete pair from one database; the Upstash-prefixed pair takes precedence. Never put values in the repository, browser, logs or screenshots.
2. Import the repo root as **Other**, **Node.js 24.x**, with no dashboard build overrides. `vercel.json` installs the lockfile, runs `npm run build`, exposes only `public/` as static output and routes the UI, assets, MCP and health endpoint to [one Node function](https://vercel.com/docs/functions/runtimes/node-js). Use only the free plan; leave paid upgrades off. Enable system environment variables for the deployment. Exact `VERCEL_URL`, `VERCEL_PROJECT_PRODUCTION_URL` and `VERCEL_BRANCH_URL` are accepted. Set `PUBLIC_HOST` for another HTTPS domain, without scheme or path. Do not use wildcards. Redeploy after changing environment variables.
3. Check `/healthz` for `{"ok":true}` (includes a Redis ping), then run the demo, block a sample NDA request and revoke the pass. Check that another browser profile has its own empty audit. If storage is missing or fails, the server returns an error rather than switching to per-process sessions.

Each request uses a fresh synthetic SQLite projection. [Atomic Redis scripts](https://upstash.com/docs/redis/sdks/ts/commands/scripts/eval) coordinate one-hour idle expiry, bounded traffic, revocations, sanitized audit and synthetic edits across instances. Only digests of random credentials are stored; reviewer labels are generated. No raw prompts, job descriptions or client data belong in this demo. A conflicting update forces a fresh authorization check. The browser refreshes the audit after tools and every 12 seconds while visible. Set edge traffic controls and check the provider's free usage before sharing publicly; application limits do not guarantee free-tier capacity.

`npm run build` compiles just the serverless dependencies and packages the four web assets. `npm test` checks the routing table, cross-instance state, simultaneous revoke, scopes and storage failure using a local Redis protocol double. No external credentials are needed for tests.

## Deploy a synthetic demo (Render)

The local default is unchanged: only `PUBLIC_DEMO=1` enables public mode. `HOST` alone is ignored.

1. In Render, create a [Blueprint](https://render.com/docs/blueprint-spec) from the branch containing `render.yaml`. It builds the Node 24 demo-only Dockerfile, runs as a non-root user, listens on `0.0.0.0:$PORT` and checks `/healthz`. Auto-deploy after the initial launch is off.
2. The exact [Render hostname](https://render.com/docs/environment-variables) is picked up from `RENDER_EXTERNAL_HOSTNAME`. For another HTTPS service or custom domain, set `PUBLIC_HOST` or a comma-separated `ALLOWED_HOSTS` to exact hostnames without schemes, paths or wildcards. Preserve Host. Missing or invalid hosts stop startup. Use one instance and enable TLS at the edge.
3. Open the HTTPS URL and run the walkthrough. Use fictional labels and roles. No secrets, mounts, external model or GitHub credentials are needed.

To preview the container on a loopback port only:

```sh
docker build -t pocket-proof-demo .
docker run --rm -p 127.0.0.1:4317:4317 -e PUBLIC_HOST=127.0.0.1:4317 pocket-proof-demo
```

The Docker/Render public mode uses a fresh **in-memory SQLite database per browser session**, ignoring `POCKET_HOME`, owner files and model settings even when configured. No scanner or stdio entry point ships in the image. Demo passes require the same browser session, cannot be shared remotely and expire after one hour. Edits and audit history reset after one idle hour or a service restart. Each session is capped at 20 issued passes, the latest 100 audit entries and 120 dynamic requests/minute; the instance caps 128 sessions and 2,400 dynamic requests/minute. These are demo budgets, not a substitute for edge traffic controls.

## Import a real project (local only)

Run in another terminal, in the Pocket Proof directory:

```sh
npm run scan -- "/absolute/path/to/repository"
npm run scan -- "/absolute/path/to/parent-of-repos"
```

Choose **Import scan → View local scans** or reload. The CLI imports into the same local database and prints one sanitized card per repository. A parent scan visits immediate non-hidden Git directories, not arbitrary subtrees. Only committed history reachable from HEAD counts; shallow clones yield partial results. No repository is modified. GitHub API access is not used.

- Author share is the percentage of commits whose author address matches Git's configured `user.email` (override with `--author <local-email>`, otherwise unknown if unset). Prefer the Git configuration to avoid shell history. It is not a measure of code ownership.
- A rescan of the same canonical path updates its snapshot and resets manual values, preserving hidden fields and existing project grants. Revoke first if you do not want guests to see refreshed evidence. Moving a folder gives it a new project ID.
- Review the card before sharing. Even aggregate metrics may be confidential. Share **only real, approved scans** for professional use; samples are illustrative, marked `demo: true` and simulate the badge workflow.

## How the evidence works

1. **scanner/** reads commit timestamps and author addresses locally, walks committed tree metadata and parses known dependency keys from small package.json, pyproject.toml and go.mod blobs. It emits counts, UTC dates, allowlisted stack labels, structure and documentation signals. Unknown package names, filenames, messages, identities and raw source are not copied into cards. Project IDs are keyed digests of local paths. Directory-derived challenges and design discussion are **inferences**, not verified outcomes.
2. **mcp-server/vault.ts** stores a snapshot and deterministic SHA-256 of ordered fields, current values and a separate visibility mask in SQLite. A mismatch or edited value marks the card `manual_edit`; hiding only changes the guest projection. `verified_git` means consistent with the local Git snapshot, **not** cryptographic proof of identity, third-party attestation or protection against someone who controls the database and Git history.
3. **mcp-server/** serves both SDK transports. Guest passes are random bearer credentials stored as digests. Project IDs are explicit grants, not broad tag matches. Scope, expiry (1, 24 or 48 hours), revocation and hidden fields are checked on reads. Sensitive requests get a structured refusal; the main privacy boundary is the restricted data model, not a keyword detector. No tool can open arbitrary files.
4. **web/** is the local owner UI. The deterministic recruiter calls the actual MCP server, not a mock. Audit entries contain time, recipient label, tool, coarse summary and result, not raw prompts or tokens. The UI refreshes recent activity every 1.8 seconds and displays up to 200 rows. Use non-sensitive labels.

| MCP tool | Input | Output |
| --- | --- | --- |
| `list_verified_projects` | none | Scoped cards, including clear badges on manual edits |
| `search_experience` | `query`, optional `project_id` | Matching verified cards only |
| `get_architecture_deep_dive` | `project_id` | Approved structure, documentation and inferred trade-offs |
| `evaluate_role_fit` | `job_description` | Matched skills, project citations, gaps and coverage of **recognized** terms |

The fit engine uses a fixed vocabulary. Unknown requirements are not scored, and an unrecognized brief gets no percentage. A score does not assess seniority, proficiency or suitability for hiring.

## Connect an MCP client

**Owner, local stdio:** add this entry to the Claude Desktop or Cursor MCP configuration, adjusting both paths. Use the absolute path to Node if the desktop client cannot find it. The web process does not have to run.

```json
{
  "mcpServers": {
    "pocket-proof": {
      "command": "node",
      "args": ["/absolute/path/to/pocket-proof/mcp-server/stdio.ts", "--owner"]
    }
  }
}
```

**Guest:** issue a scoped pass in the UI, copy it once and deliver it privately. Use Streamable HTTP at `http://127.0.0.1:4317/mcp` with the client's secure Bearer credential setting. It uses stateless JSON responses over POST, not a persistent SSE stream (GET returns 405). For a trusted local stdio client, remove `--owner` and supply `POCKET_TOKEN` via its secret environment instead. Never grant untrusted agents a local shell or the owner file.

**Trust boundary:** loopback is for a trusted single-user machine. The local dashboard trusts local processes; it is not a multi-user login system. Never publish the whole listener. A remote recruiter needs a separate, operator-managed HTTPS gateway exposing **only POST /mcp**, forwarding authorization, rewriting Host to the loopback endpoint, rejecting foreign origins and excluding credentials and bodies from logs. No public hosting or tunnel is configured. Revocation stops future access; it cannot retract prior responses.

Data lives in `~/.pocket-proof/` by default. Use a private `POCKET_HOME` outside the repository and set it consistently for CLI, UI and MCP clients. The owner credential is generated in `owner-token`; keep it and the SQLite files private. Only use `--owner` on your own machine. Keep the vault out of source control.

### Optional synthesis

Offline scoring is always available. To opt into an extra interview question, provide `POCKET_SYNTHESIS=openai` and `OPENAI_API_KEY` to the server through a private environment. This sends only recognized matched and missing skill labels to the OpenAI Responses API, not the job description, files or project identifiers. Calls can incur charges. Provider errors and timeouts fall back to the local result.

## Verify

```sh
npm run check
npm test
npm run smoke
```

Tests use temporary databases and synthetic Git fixtures, not your vault. They cover extraction, redaction, tamper detection, expiry, revocation, NDA, scope, audit and real MCP SDK clients. The optional browser smoke test needs installed Chrome/Chromium; set `CHROME_PATH` to its executable outside the default macOS Chrome location. It exercises the demo, refusal, revocation, editing, a new pass and a mobile viewport.
