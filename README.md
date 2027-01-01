<div align="center">

<img src="./src/app/icon.svg" width="64" alt="TripZ paper plane">

# TripZ

**Plan a group trip, split expenses and settle up together.**

[Live app](https://tripz.harshx.in) · [TripZ AI](#tripz-ai) · [Quick start](#quick-start) · [Configuration](#configuration) · [Testing](#testing) · [Deployment](#deployment) · [MIT License](./LICENSE)

</div>

TripZ gives each trip a shared workspace. Travelers can build a daily itinerary, vote on plans, keep booking documents together and track who owes whom. Owners can also share a read-only itinerary with people outside the group.

Start with **New trip** for manual setup or **Plan with AI** for a guided conversation. The dashboard keeps upcoming trips, archived trips and invitations together. Open a trip to work with its members, dates and budget.

## Inside a trip

| Area | What you can do |
| --- | --- |
| Itinerary | Schedule activities, add locations and estimated costs, and switch between day and calendar views. |
| Bookings | Keep reservation details, tickets and supporting documents together. |
| Expenses | Record who paid, choose participants and split a bill equally, by amount or by percentage. |
| Balances | Review suggested repayments, record cash or UPI payments and track confirmations. |
| Budget | Compare spending against the budget and explore category totals in Recharts. |
| Checklists | Assign items to specific travelers or let everyone track their own progress on shared items. |
| Polls | Create a question with 2–10 choices, vote once and see counts and percentages. |
| Collaboration | Invite travelers by email, accept or decline invitations and follow relevant trip updates through the notification bell. |
| Public sharing | Enable a read-only itinerary link in Settings. Budgets, receipts, bookings and checklists stay private. |

### Permissions and payments

- **Owners** manage membership, budget, sharing and trip settings. They can review all expenses and repayments.
- **Editors** manage plans and their own expenses. **Viewers** can read plans, vote, complete their own tasks and record their own repayments.
- Only the assignee can complete an assigned item. Each traveler can check an unassigned item once without marking it complete for anyone else. Owners can expand **Member progress** to compare completion of unassigned items.
- Members see bills and repayments involving them. Public visitors cannot change a trip.
- **Auto-manage payments** is off by default. When enabled, TripZ can simplify a chain of debts. If A owes B ₹50 and B owes C ₹30, A can pay C ₹30 and B ₹20.
- TripZ records payments. Money moves outside the app. Confirm only after receiving funds. Confirmation locks earlier active expenses to protect the settlement history.
- Settle outstanding balances before archiving. Deleting a trip hides it and queues file removal while retaining ledger and audit history.

## TripZ AI

Open **Plan with AI** in the desktop dashboard toolbar or tap the floating sparkle button on mobile. Inside a trip, the floating chat uses that trip’s dates, destination, time zone and budget. The assistant accepts text in English, Hindi and Hinglish. It uses the latest message to choose English or Roman-script Hinglish for conversational replies.

| Try asking | What happens |
| --- | --- |
| “Plan an eight-day Goa trip starting 7 January 2031 for ₹35,000.” | Review the trip draft, adjust details in chat and optionally generate an itinerary before creating the trip. |
| “Plan my free days” | Share your interests and pace. TripZ skips past dates and days that already have activities, keeping the original day numbers. |
| “Split ₹300 for lunch between Harsh Raj, Raj Singh and Harsh at 40%, 30% and 30%. I paid today.” | Review the payer, participants and calculated shares. Unique full names take priority over partial matches. |
| “Create a packing checklist” | Choose whether to assign items or leave them unassigned for individual tracking. |
| “Change my hotel booking to confirmed” | Review a proposed edit to an existing reservation. Give the exact title and date if several records match. |
| “What do I owe?” or “Mera hissa kitna hai?” | Check your balances or share using the records available to your account. |

### Suggestions and review

- TripZ picks up to three suggestions from visible trip data, including open itinerary days, outstanding payments, pending tasks, unvoted polls and departure dates. Owners can see a savings prompt when spending reaches 80% of the budget. Tap a suggestion to send it immediately.
- Itinerary generation works in batches of up to 10 dates. For example, if days 1–10 of a 22-day trip already have activities, the first free-day batch covers days 11–20 and the next covers days 21–22.
- Review the suggested stops, remove unwanted ones and choose **Add activities** or **Discard plan** before sending another message. Estimates do not create expenses. Check opening times, prices and availability independently.
- The assistant can draft activities, expenses, reservations, checklists and polls. Supported edits include activity times, expense amounts, booking status and task assignments. Saving requires confirmation and the same permissions as manual changes. TripZ does not purchase tickets, place reservations or transfer money.

### History and privacy

Dashboard and trip conversations are separate and private to each account. Closing the assistant or refreshing the same tab resumes its selected chat. A fresh tab starts a new chat. Use **Recent chats** to reopen, rename or delete a conversation, or **New chat** to start over.

The tab stores the selected chat ID in session storage. PostgreSQL stores messages and draft plans. Chats expire after **7 days of inactivity** and the API cleanup job removes expired records. Deleting the active chat clears its selection. Saved trip records remain in the workspace.

Generation can send messages, conversation context, trip details and occupied time slots to the AI provider. Avoid entering passwords, verification codes or payment credentials. Common trip questions use local lookups against authorized records. Personal financial results from these lookups are excluded from model history.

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
| AI provider settings in [the environment template](./.env.example) | API only | Copy the optional Express AI key and model entries using the exact names in the template. Keep the model default unless your account requires a different one. |
| `AI_DAILY_LIMIT` | API only | Defaults to 20 generation requests per account across all trips and dashboard chats. Resets at midnight in Asia/Kolkata. |
| `CLERK_WEBHOOK_SIGNING_SECRET` | Web | Signing secret for the Clerk email webhook. |

### AI setup and usage

1. Apply migrations with `npm run migrate`. The database stores chat history, personal checklist completions and daily AI usage in separate tables.
2. To enable generation, set the optional AI key from [the template](./.env.example) on the Express service. Keep it out of the web environment. Restart the API after changing its environment.
3. Open the assistant and check the remaining request count. The default is **20 requests per account per day** across the dashboard and all trips. The counter survives restarts and resets at midnight IST. A separate short-term limit allows 8 requests per minute across the chat and itinerary endpoints.

Each model-backed chat or itinerary batch uses one request, including attempts that fail or are stopped after quota reservation. An automatic retry within the same itinerary batch counts once. Generating suggestion labels, local answers, history operations and saving approved drafts do not consume daily quota.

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
| [src/api/ai](./src/api/ai) | Streaming chat, draft tools, itinerary generation, private history and usage limits |
| [src/shared](./src/shared) | Domain types, validation, calculations and email templates |
| [src/config](./src/config) | Clerk configuration checks |
| [prisma](./prisma) | PostgreSQL schema and migration history |
| [public](./public) | Static travel imagery |
| [tests](./tests) | Unit, integration and browser tests |

## Testing

Use a development environment for manual testing. The database runner creates a temporary PostgreSQL instance. Automated AI tests use simulated provider responses. Browser flows cover mobile layouts, permission checks, draft approval, free-day planning, one-tap suggestions and delayed chat deletion.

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
4. Verify sign-in, trip creation, invitation acceptance and file access with controlled accounts. If AI is configured, generate a draft, check the usage counter and verify that discarding it leaves the trip unchanged.

### Troubleshooting

| Symptom | Check |
| --- | --- |
| `EADDRINUSE` | Check whether the web or API process is already running on its configured port. |
| Invalid `WEB_ORIGIN` | Remove trailing slashes, paths and whitespace. Use HTTPS outside local development. |
| Prisma `P2022` | Verify the database target and migration status with `npx prisma migrate status`. Apply missing migrations, then regenerate the client. |
| API returns `401` | Anonymous requests to protected routes are expected to fail. For signed-in users, check Clerk keys and the exact browser origin. |
| Upload fails | Check the bucket CORS origin, file type, size and remaining trip quota. |
| AI generation unavailable | Check the Express service’s provider credentials and model setting. Verify migrations and restart the API. |
| AI request returns `429` | Check the chat counter. Wait for the minute limit to clear or for the daily reset at midnight IST. |
| A saved chat is missing | Check the signed-in account and trip. Dashboard chats are separate, and chats expire after seven inactive days. |

## Contributing

Keep changes focused. Include tests for permission or settlement changes and screenshots for UI updates. Run lint, type checking and relevant test suites before opening a pull request. Remove secrets and personal data from logs and screenshots.

## License

TripZ is available under the [MIT License](./LICENSE). You may use, modify and distribute the software for free, including commercially. Include the copyright and permission notices in copies or substantial portions of the software. Third-party assets and dependencies retain their respective licenses.
