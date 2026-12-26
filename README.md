# TripZ

TripZ uses Next.js, Clerk, TanStack Query, Express, Prisma, Neon PostgreSQL and private Neon Object Storage. No sample accounts or trips are provisioned.

## Project layout

| Directory | Responsibility |
| --- | --- |
| `src/app/` | Next.js routes, layouts, page styles and loading states |
| `src/components/` | Trip workspace, dashboard, forms and reusable UI |
| `src/client/` | Browser API transport, React context and poll cache |
| `src/api/` | Express server, permissions, database access and file storage |
| `src/shared/` | Domain types, validation, financial calculations and error messages |
| `src/config/` | Server-side Clerk configuration checks |
| `prisma/` | Database schema and migration history |
| `public/` | Static travel images |
| `tests/` | Unit, database and browser tests with isolated test data |

The initial commits group an existing TripZ implementation by module. Use the complete import to build and run the application.

## Local setup

Use Node 22.13+ and Chrome for browser tests. On a new checkout run these commands in the project root.

```powershell
npx -y pnpm@10.28.2 install --frozen-lockfile
npm run generate
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Set NEON_DATABASE_URL to the development database connection string with TLS. Use a direct Neon URL for migration if a pooler blocks migration locks. Set NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY from the same Clerk instance and enable verified primary email. Retain the local origins and redirects from .env.example. Open the exact configured host for Clerk authorized-party checks.

For uploads configure S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY for the same private bucket. Allow signed browser PUT requests from WEB_ORIGIN including Content-Type. Never expose storage credentials in browser variables. Restart both servers after editing .env.

## Start

Run npm run migrate once per new database or migration release. In separate terminals run npm run api and npm run dev. Open [TripZ](http://127.0.0.1:3010). Avoid starting a second instance when the ports are in use. The [API health check](http://127.0.0.1:4010/health) checks liveness and [readiness](http://127.0.0.1:4010/ready) checks database access. A 401 on an anonymous API request is expected.

## Working with trips

Sign in, create a trip and invite verified email addresses from Members. Recipients can open the emailed link or use their Invitations inbox. TripZ records repayments without transferring money. Add activities, checklists and bookings. Attach PDF, PNG or JPEG files up to 2 MiB each with a 50 MiB active and pending quota per trip. Confirm repayments only after funds arrive. Confirmation locks previous active expenses. A trip must be settled to archive. Deletion hides a trip and queues file removal but retains ledger and audit history.

### Email delivery

Set server-only `RESEND_API_KEY` and `EMAIL_FROM` separately on Render (invitations) and Vercel (verification codes). Use verified sender addresses. Render builds invitation links from the exact HTTPS `WEB_ORIGIN`. An invitation stays in the inbox if sending fails. Revoke it and invite again to send a new link. Opening a link never grants access. Accepting requires the invited verified primary email and a pending, unexpired invitation.

On Vercel set `CLERK_WEBHOOK_SIGNING_SECRET` for the Clerk `email.created` subscription at `/api/webhooks/clerk`. Keep Clerk delivery enabled during rollout. Test in a separate Clerk environment with a controlled recipient before disabling **Delivered by Clerk** for the six-digit OTP templates only. Other email templates must stay enabled. A 204 for a Clerk-delivered message means the webhook skipped it. Verify the email in Resend and complete sign-in before switching production. Re-enable Clerk delivery immediately if delivery fails. Keep webhook payloads, codes and credentials out of logs.

## Checks

- npm test runs unit tests. Database tests are skipped outside the temporary database runner.
- npm run test:db initializes a disposable PostgreSQL server, applies all migrations, runs Vitest and stops it.
- npm run test:browser also exercises the workspace in Chrome through a local test-only identity boundary. It does not sign into a personal account.
- npm run lint, npm run typecheck and npm run build verify the code and the production web bundle. npm run start serves that bundle alongside npm run api.
