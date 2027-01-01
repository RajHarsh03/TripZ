<div align="center">

<img src="./src/app/icon.svg" width="64" alt="TripZ paper plane">

# TripZ

**Plan a group trip, split expenses and settle up together.**

[Live app](https://tripz.harshx.in) · [Quick start](#quick-start) · [Configuration](#configuration) · [Deployment](#deployment) · [MIT License](./LICENSE)

</div>

TripZ gives each trip a shared workspace. Travelers can build a daily itinerary, vote on plans, keep booking documents together and track who owes whom. Owners can also share a read-only itinerary with people outside the group.

## Inside a trip

| Area | What you can do |
| --- | --- |
| Itinerary | Schedule activities, add locations and estimated costs, and switch between day and calendar views. |
| Bookings | Keep reservation details, tickets and supporting documents together. |
| Expenses | Record who paid, choose participants and split a bill equally, by amount or by percentage. |
| Balances | Review suggested repayments, record cash or UPI payments and track confirmations. |
| Budget | Compare spending with the trip budget and review category totals. |
| Collaboration | Invite travelers, assign checklist items, create polls and follow updates in the notification bell. |
| Public sharing | Enable a read-only itinerary link in Settings. Budgets, receipts, bookings and checklists stay private. |

### Permissions and payments

- **Owners** manage membership, budget, sharing and trip settings. They can review all expenses and repayments.
- **Editors** manage plans and their own expenses. **Viewers** can read plans, complete assigned tasks and record their own repayments.
- Members see bills and repayments involving them. Public visitors cannot change a trip.
- **Auto-manage payments** is off by default. When enabled, TripZ can simplify a chain of debts. If A owes B ₹50 and B owes C ₹30, A can pay C ₹30 and B ₹20.
- TripZ records payments. Money moves outside the app. Confirm only after receiving funds. Confirmation locks earlier active expenses to protect the settlement history.
- Settle outstanding balances before archiving. Deleting a trip hides it and queues file removal while retaining ledger and audit history.

## Quick start

Use Node.js 22.13+ on the 22.x line, npm, a development PostgreSQL database and a Clerk application. Chrome is required for browser tests.

### 1. Install dependencies

Run from the repository root. The project uses the committed pnpm lockfile for installation and npm scripts for development.

~~~sh
npx -y pnpm@10.28.2 install --frozen-lockfile
npm run generate
~~~

### 2. Create your local environment

In PowerShell, copy the template without replacing an existing file.

~~~powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
~~~

On macOS or Linux, use `cp -n .env.example .env`.

Set `NEON_DATABASE_URL`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` in `.env`. Keep the local origins and redirect paths from [the template](./.env.example). Use keys from the same Clerk instance and enable email verification.

### 3. Apply migrations and start both services

Check that the connection string points to your development database. Apply migrations on first setup and whenever new migrations arrive.

~~~sh
npm run migrate
~~~

| Terminal | Command | Local URL |
| --- | --- | --- |
| 1 · Express API | `npm run api` | [Health check](http://127.0.0.1:4010/health) |
| 2 · Next.js web | `npm run dev` | [Open TripZ](http://127.0.0.1:3010) |

Open the exact host shown above. Sign up and create your first trip from **My trips**. New accounts start empty. To test collaboration, invite a second verified email from **Members** and open the invitation in a separate browser profile.

## Configuration

Restart both local processes after changing `.env`. Keep credentials out of Git. Only variables prefixed with `NEXT_PUBLIC_` are intended for the browser.

| Variable | Service | Purpose |
| --- | --- | --- |
| `NEON_DATABASE_URL` | API and migrations | PostgreSQL connection string with TLS. Use a direct connection if a pooler blocks migration locks. |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Web and API | Matching Clerk keys. Keep the secret key server-side. |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL`, `NEXT_PUBLIC_CLERK_SIGN_UP_URL` | Web | Use `/sign-in` and `/sign-up`. |
| `NEXT_PUBLIC_CLERK_SIGN_IN_FORCE_REDIRECT_URL`, `NEXT_PUBLIC_CLERK_SIGN_UP_FORCE_REDIRECT_URL` | Web | Set both to `/dashboard`. |
| `WEB_ORIGIN` | API | Exact frontend origin without a trailing slash. Also used for invitation links. |
| `API_ORIGIN` | Web | Express origin without an `/api` suffix. |
| `API_PORT` | Local API | Defaults to `4010`. Render supplies `PORT`. |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET` | API | Private Neon Object Storage bucket and region. |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | API | Server credentials for signed file operations. |
| `RESEND_API_KEY`, `EMAIL_FROM` | API and optionally web | Verified sender for invitations on the API and custom verification codes on the web service. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | API only | Key and optional model for AI generation. Never expose the key in the browser. |
| `AI_DAILY_LIMIT` | API only | Defaults to 20 generation requests per account across all trips and dashboard chats. Resets at midnight in Asia/Kolkata. |
| `CLERK_WEBHOOK_SIGNING_SECRET` | Web | Signing secret for the Clerk email webhook. |

Each model-backed chat or itinerary batch uses one request, including attempts that fail or are stopped after quota reservation. An automatic retry within the same itinerary batch counts once. Local answers, chat history and saving approved drafts do not consume daily quota. Run the database migrations before enabling this feature.

### Private uploads

Allow signed browser PUT requests from `WEB_ORIGIN` in the bucket CORS policy, including the `Content-Type` header. Keep the bucket private. TripZ accepts PDF, PNG and JPEG files up to **2 MiB each**. Active and pending files share a **50 MiB quota per trip**.

### Invitations and verification codes

**Trip invitations** use Resend on the API. An invitation stays in the inbox if delivery fails. Revoke and reissue it to send a new link. Opening the link does not grant membership. Acceptance requires a pending, unexpired invitation and a matching verified primary email.

**Custom OTP delivery** is optional. Keep Clerk delivery enabled unless the webhook is ready.

1. Configure the web service with a verified Resend sender and subscribe to `email.created` at `https://<web-host>/api/webhooks/clerk`.
2. Save the endpoint signing secret on the web service and redeploy.
3. In a separate Clerk test environment, disable **Delivered by Clerk** only for the six-digit verification code template. Request a code, verify delivery in Resend and complete sign-in.
4. Repeat in production after testing. Leave security alerts and other templates enabled. Restore Clerk delivery immediately if codes fail to arrive.

A webhook response of `204` can also mean the message was skipped because Clerk handled it. Never log codes, webhook payloads or credentials.

## Architecture

Next.js serves the UI and handles the Clerk webhook locally. Other `/api/*` requests pass through a fallback rewrite to Express. The API checks identity and membership, validates input with Zod and uses Prisma transactions for financial updates.

| Path | Responsibility |
| --- | --- |
| [src/app](./src/app) | Next.js App Router, pages, layouts, styles and webhook route |
| [src/components](./src/components) | Dashboard, trip workspace, forms and reusable controls |
| [src/client](./src/client) | API requests, React context and TanStack Query cache helpers |
| [src/api](./src/api) | Express routes, authorization, persistence and storage |
| [src/shared](./src/shared) | Domain types, validation, calculations and email templates |
| [src/config](./src/config) | Clerk configuration checks |
| [prisma](./prisma) | PostgreSQL schema and migration history |
| [public](./public) | Static travel imagery |
| [tests](./tests) | Unit, integration and browser tests |

## Testing

| Command | Coverage |
| --- | --- |
| `npm run lint` | ESLint checks |
| `npm run typecheck` | TypeScript checks without emitting files |
| `npm test` | Vitest suite. Database cases skip outside the isolated runner. |
| `npm run test:db` | Start temporary PostgreSQL, apply migrations, run tests and shut it down. |
| `npm run test:browser` | Exercise the workspace in Chrome with a local test identity. |
| `npm run build` | Regenerate Prisma Client and build the production web app. |
| `npm run start` | Serve the built web app locally alongside a separately running API. |

## Deployment

Deploy both services from the repository root. Configure production values separately using the table above.

| Service | Build | Start |
| --- | --- | --- |
| Render · Express | `npx -y pnpm@10.28.2 install --frozen-lockfile && npm run generate` | `npm run api` |
| Vercel · Next.js | `npm run build` | Managed by Vercel |

1. Apply pending migrations once against the intended production database before releasing code that depends on them.
2. On Render, set `NODE_ENV=production` and `WEB_ORIGIN` to the exact HTTPS frontend origin. Check `/health` for process liveness and `/ready` for database access.
3. On Vercel, set `API_ORIGIN` to the HTTPS Render origin before building. Rebuild after changing public Clerk variables or the API origin.
4. Verify sign-in, trip creation, invitation acceptance and file access with controlled accounts.

### Troubleshooting

| Symptom | Check |
| --- | --- |
| `EADDRINUSE` | Check whether the web or API process is already running on its configured port. |
| Invalid `WEB_ORIGIN` | Remove trailing slashes, paths and whitespace. Use HTTPS outside local development. |
| Prisma `P2022` | Verify the database target and migration status with `npx prisma migrate status`. Apply missing migrations, then regenerate the client. |
| API returns `401` | Anonymous requests to protected routes are expected to fail. For signed-in users, check Clerk keys and the exact browser origin. |
| Upload fails | Check the bucket CORS origin, file type, size and remaining trip quota. |

## Contributing

Keep changes focused. Include tests for permission or settlement changes and screenshots for UI updates. Run lint, type checking and relevant test suites before opening a pull request. Remove secrets and personal data from logs and screenshots.

## License

TripZ is available under the [MIT License](./LICENSE). You may use, modify and distribute the software for free, including commercially. Include the copyright and permission notices in copies or substantial portions of the software. Third-party assets and dependencies retain their respective licenses.
