# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Project

CoLabo (repo name: `labomate`) is a mobile-first PWA for Keio University SFC. Labs post research experiments and recruit participants; students browse them, book time slots or answer online surveys, and earn rewards. The UI is mostly in Japanese, and the code comments are in Japanese too. It is deployed on Vercel (`labomate.vercel.app`).

## Commands

Use pnpm (pinned via `packageManager`).

- `pnpm dev`: start the dev server
- `pnpm build` / `pnpm start`: production build and serve
- Type check: `pnpm exec tsc --noEmit`. **`next.config.mjs` sets `typescript.ignoreBuildErrors: true`, so `pnpm build` does not catch type errors.** Run tsc yourself after making changes.

There is no lint script and no test suite.

Env vars (`.env.local`): `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are required. `DISCORD_INQUIRY_WEBHOOK_URL` is used by `/api/contact`.

Academic email verification (`/api/academic/*`) is server-side only and needs: `SUPABASE_SERVICE_ROLE_KEY` (never prefix with `NEXT_PUBLIC_`), plus a mail provider chosen by `MAIL_PROVIDER` (`smtp` = Gmail etc. via `SMTP_HOST`/`SMTP_PORT`/`SMTP_USER`/`SMTP_PASSWORD`, or `resend` = `RESEND_API_KEY`) and `MAIL_FROM`. In production, with no mail provider configured the API refuses to issue codes (503); the code is only returned as `devCode` when `NODE_ENV !== 'production'`.

## Architecture

**Stack:** Next.js 16 App Router, React 19, Tailwind v4 (CSS-first config in `app/globals.css`, no tailwind config file), and shadcn/ui using the `base-nova` style on `@base-ui/react`, not Radix. `components/ui/` holds shadcn primitives. App components live in `components/labomate/`.

**Client-heavy, with no server data layer.** Almost every page and component is `'use client'` and talks to Supabase directly from the browser through the single anon client in `lib/supabase.ts`. There are no server actions, no middleware, and no generated DB types. Rows are typed `any` and mapped by hand. The only server routes are in `app/api/` (academic email verification codes and the contact form → Discord webhook). These routes also use the anon client.

**Supabase tables** (the schema is not in the repo; infer it from usage):
- `experiments`: postings. `slots` is a JSON column, which may arrive as an array or a JSON string. Key flags: `is_long_term` ("ongoing experiment" mode: no expiry, and `participant_guide` / Discord info is shown only to participants), `expiry_hours` (online-survey answer window; `0` means no expiry, and `null` means the default of 24), `requires_keio_badge`, `is_private`, `allow_multiple_slots`.
- `applications`: bookings. Matched to a user by `applicant_id` **or** `applicant_email`. `status` holds **Japanese string literals** that the app branches on, e.g. `確定`, `完了`, `キャンセル済み`, `中止・募集終了`, `期限切れ（未回答）`, `欠席`, `辞退`, and strings containing `回答完了` or `無効`. Match the existing literals exactly.
- `user_profiles`, `academic_verification_codes`, `inquiries`; RPC `restore_experiment_slot`.

**Data flow on the home page:** `app/page.tsx` renders `components/labomate/dashboard.tsx`, which is the central orchestrator. It fetches `experiments` plus active `applications`. It derives `spotsLeft` from live application counts rather than trusting the stored `spots_left`. It normalizes each DB row into the `Experiment` shape, setting **both camelCase and snake_case keys** on the same object (e.g. `spotsLeft` and `spots_left`), because downstream components read either one. Expiry of online-survey applications is enforced on the client: when a user's bookings load, overdue `確定` rows are flipped to `期限切れ（未回答）` and the slot is released. If the Supabase fetch fails or returns nothing, the page falls back to the sample `EXPERIMENTS` in `lib/experiments.ts`.

Large dialog components hold most of the feature logic. Read them before changing behavior: `experiment-dialog.tsx` (participant view and booking), `create-experiment-dialog.tsx` (posting form), `roster-dialog.tsx` (organizer's participant management), and `my-bookings-dialog.tsx`. `app/manage/page.tsx` and `app/profile/page.tsx` are also large.

**Global providers** (`app/layout.tsx`): Theme → FontSize → Auth → Language. `useAuth()` wraps Supabase auth sessions; login is Google OAuth, and `/auth/callback` simply redirects to `/`. `useLanguage()` provides `t(key)` from the `translations` map in `lib/language-context.tsx` (ja/en). Many strings are still hardcoded in Japanese rather than routed through `t`.

**Academic verification:** `lib/academic-auth.ts` classifies emails (`keio.jp` → Keio; `*.ac.jp` / `*.ed.jp` → other academic). A separate 6-digit email-code flow (`/api/academic/send-code`, `verify-code`, `unlink`) verifies a secondary academic address. The routes authenticate the caller from the `Authorization: Bearer <access_token>` header (never trust a client-sent `userId`), store only an HMAC of the code, limit attempts, and are the only writers of `user_profiles.is_academic_verified` / `academic_email` / `academic_institution` (via the service-role client in `lib/supabase-admin.ts`). One academic email can verify only one account. Keio-only experiments are gated by `keio-guard-dialog.tsx`, and login-required actions by `auth-guard-dialog.tsx`.
