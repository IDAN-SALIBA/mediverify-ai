# Deployment checklist

Work through this list top to bottom for the first launch. Before every later release, repeat the **Before each release** section.

## 1. Accounts and services

- [ ] **Lockfile:** run `npm install` once and commit the generated `package-lock.json`. CI (`npm ci`) and reproducible builds need it.
- [ ] **Hosting:** Vercel (or any Node 20.9+ host that runs Next.js). Connect the GitHub repository so every push gets a preview deployment.
- [ ] **Anthropic API key**, with a monthly spend limit set in the Anthropic Console. Check the data-use terms for your account so the privacy page stays accurate.
- [ ] **Upstash Redis** (free tier is enough at first), so rate limits are shared across all server instances.
- [ ] **Domain** with HTTPS. Vercel provides certificates automatically.

## 2. Environment variables

Set these in your hosting provider's settings, never in the repository. `.env.example` explains each one.

| Variable | Production value |
|---|---|
| `ANTHROPIC_API_KEY` | Required |
| `ANTHROPIC_MODEL` | `claude-sonnet-5-5` (or your chosen model, after running the evaluation) |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Required in production |
| `HEALTH_CHECK_TOKEN` | A long random secret (`openssl rand -hex 32`) |
| `DRUG_CATALOG_SHOW_UNREVIEWED` | `false`. It is ignored in production anyway |
| Rate limits | Defaults are a sensible start; review after the first week of logs |

## 3. Data that ships with the app

- [ ] **NAFDAC register copy:** `data/registry/greenbook-snapshot.json`, built with `npm run import:greenbook`. Record its date and your permission or source. Refresh it monthly.
- [ ] **Drug catalog:** `npm run review:drugs -- status`. Entries become public only once approved. Keep the signed review sheets in a private store.
- [ ] **Evaluation:** run `npm run evals` on at least 30 labelled cases. Don't launch until the results are acceptable to you and your pharmacist, especially **Genuine packs called High Risk**.

## 4. Before each release

- [ ] `npm run verify`: type-check, tests and the pharmacist-approval check all pass. CI runs these on every push.
- [ ] If the vision prompt or `weights.ts` changed: bump the prompt version and rerun `npm run evals`. Compare with the previous report.
- [ ] If `public/sw.js` changed: bump `CACHE_VERSION` in it.

## 5. After deploying

- [ ] `curl https://<your-domain>/api/health` returns `{"status":"ok"}`.
- [ ] `curl -H "Authorization: Bearer $HEALTH_CHECK_TOKEN" https://<your-domain>/api/health` shows:
  - `nafdacRegister: "loaded"`;
  - `sharedRateLimits: "upstash"`;
  - the drug catalog counts you expect;
  - no unexpected warnings.
- [ ] Do one full check on a real Android phone over mobile data: photos, NAFDAC number, verdict.
- [ ] On the phone, choose "Add to Home screen". The app icon appears and the app opens full-screen.
- [ ] Turn on airplane mode and reopen the app. The offline banner and offline page appear, and no check hangs.
- [ ] Set up an uptime monitor (for example UptimeRobot, free) on `/api/health` every 5 minutes.

## 6. Ongoing

- **Weekly:** read the logs for `request.failed`, `drug_info.dosing_removed` (the dosing filter fired; check why) and `packaging_analysis.schema_invalid`.
- **Monthly:**
  - refresh the Greenbook copy;
  - check API spend against the token counts in the logs;
  - add newly reported fakes from NAFDAC alerts to the evaluation set.
- **Yearly**, or when a label changes: have the pharmacist re-review every drug entry.

## Security notes

- **No accounts, and nothing stored per user.** Photos are processed in memory and discarded. Logs never contain images or API keys.
- **Headers:**
  - a strict Content Security Policy (no third-party scripts, fonts or connections);
  - HSTS, clickjacking protection, nosniff and a locked-down Permissions-Policy (`next.config.ts`).
- **Every API route has:** request size limits, input validation, rate limits and error messages that never leak internal details.
- **Uploads:** the image format is detected from the file's bytes, not from the name or the browser's claim.
- **Prompt injection:** user-typed text and text printed on packaging are treated as data in every prompt.
