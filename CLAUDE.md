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

**Client-heavy, with no server data layer.** Almost every page and component is `'use client'` and talks to Supabase directly from the browser through the single anon client in `lib/supabase.ts`. There are no server actions, no middleware, and no generated DB types. Rows are typed `any` and mapped by hand. The only server routes are in `app/api/` (academic email verification codes and the contact form → Discord webhook). The contact route uses the anon client; the academic routes use the service-role client (`lib/supabase-admin.ts`).

**Supabase tables** (the schema is not in the repo; infer it from usage):
- `experiments`: postings. `slots` is a JSON column, which may arrive as an array or a JSON string. Key flags: `is_long_term` ("ongoing experiment" mode: no expiry, and `participant_guide` / Discord info is shown only to participants), `expiry_hours` (online-survey answer window; `0` means no expiry, and `null` means the default of 24), `requires_keio_badge`, `is_private`, `allow_multiple_slots`.
- `applications`: bookings. Matched to a user by `applicant_id` **or** `applicant_email`. `status` holds **Japanese string literals** that the app branches on, e.g. `確定`, `完了`, `キャンセル済み`, `中止・募集終了`, `期限切れ（未回答）`, `欠席`, `辞退`, and strings containing `回答完了` or `無効`. Match the existing literals exactly.
- `user_profiles`, `academic_verification_codes`, `inquiries`; RPC `restore_experiment_slot`.

**Data flow on the home page:** `app/page.tsx` renders `components/labomate/dashboard.tsx`, which is the central orchestrator. It fetches `experiments` plus active `applications`. It derives `spotsLeft` from live application counts rather than trusting the stored `spots_left`. It normalizes each DB row into the `Experiment` shape, setting **both camelCase and snake_case keys** on the same object (e.g. `spotsLeft` and `spots_left`), because downstream components read either one. Expiry of online-survey applications is enforced on the client: when a user's bookings load, overdue `確定` rows are flipped to `期限切れ（未回答）` and the slot is released. If the Supabase fetch fails or returns nothing, the page falls back to the sample `EXPERIMENTS` in `lib/experiments.ts`.

Large dialog components hold most of the feature logic. Read them before changing behavior: `experiment-dialog.tsx` (participant view and booking), `create-experiment-dialog.tsx` (posting form), `roster-dialog.tsx` (organizer's participant management), and `my-bookings-dialog.tsx`. `app/manage/page.tsx` and `app/profile/page.tsx` are also large.

**Global providers** (`app/layout.tsx`): Theme → FontSize → Auth → Language. `useAuth()` wraps Supabase auth sessions; login is Google OAuth, and `/auth/callback` simply redirects to `/`. `useLanguage()` provides `t(key)` from the `translations` map in `lib/language-context.tsx` (ja/en). Many strings are still hardcoded in Japanese rather than routed through `t`.

**Academic verification:** `lib/academic-auth.ts` classifies emails (`keio.jp` → Keio; `*.ac.jp` / `*.ed.jp` → other academic). A separate 6-digit email-code flow (`/api/academic/send-code`, `verify-code`, `unlink`) verifies a secondary academic address. The routes authenticate the caller from the `Authorization: Bearer <access_token>` header (never trust a client-sent `userId`), store only an HMAC of the code, limit attempts, and are the only writers of `user_profiles.is_academic_verified` / `academic_email` / `academic_institution` (via the service-role client in `lib/supabase-admin.ts`). The same academic email may verify badges on multiple accounts (deliberate decision on 2026-12-13; the DB unique index was dropped), while duplicate *login* accounts are prevented by Google login itself. In dev, `devCode` is returned only when no mail provider is configured. Keio-only experiments are gated by `keio-guard-dialog.tsx`, and login-required actions by `auth-guard-dialog.tsx`.

## 開発ワークフロー（毎回これに従う）

ユーザーは Notion の「Master Todo DB」から CoLabo の機能実装タスクを進める。**承認なしに進めない**のが基本ルール。

### 挨拶されたとき
「Hi」などの挨拶だけが来たら、まずこのファイルを確認し、**「今日は何をしたいですか？」と選択肢で聞き返す**。選択肢の例：
1. Master Todo DB の Status が Done 以外（Not started / In progress など）の機能実装タスクに進む（候補を2〜3件提示）
2. 前回の続き・動作確認・不具合修正
3. 資料（Master Archive DB）の整理・更新
4. その他（自由入力）

### タスクの進め方
1. **タスク選び**：Notion の Master Todo DB から、Status が Done 以外の CoLabo 機能実装タスクを選んで提案する。**実行前に必ずユーザーに確認を取る**。
2. **プランだけ先に出す**：承認されるまで実装しない（コードを書く前に、設計・変更ファイル・影響範囲を示す）。
3. **承認後に実装**：実装したら `node_modules/.bin/tsc --noEmit` で型チェック（`pnpm` が PATH にない環境あり。`next.config.mjs` は型エラーを無視するので必須）。ローカルの dev サーバー（`:3000`）で確認できる形にして、ユーザーに動作確認を依頼する。
4. **コミットは承認後**：「動作確認できたのでコミットして」等の指示があってから、機能単位でコミットする（共有ファイルは必要なら部分ステージ）。メッセージは `feat: ...` 形式、Co-Authored-By を付ける。**push はユーザーが自分で行う**（手順を案内するだけ）。
5. **Notion 更新も承認後**：「Notionも更新して」と言われてから、Todo の Status を Done、Completion Date を当日にする。サブタスクがある場合は個別に更新。
6. **外部作業が必要なタスク**：ユーザーがやる作業は「バカでもわかる」レベルでクリック単位の手順にして案内する。資料は Master Archive DB に（Status = In progress で）追加し、その Todo の `Details (Optional)` に資料のリンクを入れる。ユーザー作業は親タスク＋サブタスクとして Master Todo DB にも追加する。完了したら資料も更新して Done にする。
7. **秘密情報**：API キー・パスワード・`service_role` は、チャットにも Claude にも貼らせない。`.env.local` の値は「あるかどうか・形式」だけ確認し、値そのものは表示しない。

### 「save」と言われたとき（セッション終了ルーティン）
ユーザーが `save`（または「セーブ」）とだけ言ったら、次を実行する。**その後のコンテキストのクリア（`/clear`）はユーザーが自分で行う**（Claude からはできない）。
1. 今日の作業内容を振り返り、**コードや git 履歴から分からない情報**（決定事項・方針変更・ハマりどころ・未完了の作業・次にやること）だけを、この CLAUDE.md の該当箇所に追加・修正する（古くなった記述は直す）。
2. 下の「現在の状態」を更新する。
3. CLAUDE.md の変更はコミットしない（コミットは承認後）。未コミットの変更や未 push のコミットがあれば、そのことを伝える。
4. 最後に「保存しました。`/clear` して大丈夫です」と一言で伝える。

## 現在の状態（最終更新: 2026-12-13 save 時点）

- **完了済み（本番反映済み）**: ウェルカムダイアログ＆ツアー、参加者カレンダー、募集者カレンダー、.ics / Google カレンダー出力、カテゴリ設定、探す画面の検索・フィルター、**大学メール認証の本番化**（Gmail SMTP、サーバー側でバッジ付与）、詳細ダイアログと URL `?exp=<id>` の連動、募集カレンダーの「募集ページを見る」、参加者カレンダーへの謝礼表示（合計・Google/.ics 説明欄）。
- **大学認証の運用メモ**: Vercel の環境変数に `MAIL_PROVIDER=smtp` / `SMTP_*` / `MAIL_FROM` / `SUPABASE_SERVICE_ROLE_KEY` を設定済み。Gmail は1日約500通まで。増えたら `MAIL_PROVIDER=resend`＋独自ドメインへ切替（コード変更不要）。DB 側は `academic_verification_codes` の RLS（直接アクセス不可）と、バッジ列を守るトリガー `protect_academic_columns` を適用済み。
- **Notion の ID**: Master Todo DB = `collection://4206c30e-b940-80d9-809b-000b55d45378`、Master Archive DB = `collection://5266c30e-b940-837c-9a93-071d9b74d4a7`。`Details (Optional)` はファイル型プロパティで、ページ URL を入れられる。
- **保留中**: 「CoLaboからLINEオープンチャット/Discordに飛べるようにする」は、ユーザーがまだ LINE オープンチャットと Discord の招待 URL を作っていないため保留。作成後に着手（案: `lib/community-links.ts` に URL を集約し、`app/about/page.tsx` の「公式SNS・コミュニティ」に追加。URL が空なら非表示）。作成手順の案内と Master Todo/Archive への追加は承認後。
- **Notion の扱い**: 親タスク「カレンダー機能をつける」は子タスクが残っているので、ユーザーが指示するまで Status を変えない。
- **未着手**: Master Todo DB の Status が Done 以外のタスク（次回、挨拶されたら候補を提示する）。次の候補: 個人ダッシュボード、フレンド/フォロー機能、オンライン回答の謝礼の仕様整理、公式LINE通知（ドタキャン防止）。トリガー型タスク「利用者が増えたらメール送信を Resend に切り替える」は保留中。
- **ハマりどころ**: ローカルで大学認証を試すには `.env.local` にも Vercel と同じ環境変数（`SUPABASE_SERVICE_ROLE_KEY` など）が必要。無いと 503、鍵が間違っていると 401（サーバーログに `getAuthenticatedUser: トークン検証に失敗` が出る）。大学認証の解除はアプリ内の確認ダイアログ（`app/profile/page.tsx`）を経由する。
- **Notion 更新のコツ**: Todo/Archive の Status 更新は `notion-update-page` の `update_properties`（完了日は `date:Completion Date:start` と `date:Completion Date:is_datetime: 0`）。親子は `Parent item` にページ URL を入れる。
- **作業方針**: 明らかな小さい不具合は、作業のついでに直して後で報告してよい（ユーザー許可済み）。
- **未 push**: なし（2026-12-13 に push 済み）。CLAUDE.md の変更のみ未コミット。
