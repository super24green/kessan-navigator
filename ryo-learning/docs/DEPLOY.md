# デプロイ手順（Supabase ＋ Vercel）

所要時間の目安：30〜60分。費用が発生する操作（有料プランへの変更・API キーの発行）は、利用者本人が判断してください。

## 1. Supabase

1. https://supabase.com でプロジェクトを作成（リージョンは東京 `ap-northeast-1` を推奨）。
2. **SQL Editor** で次の順に実行：
   1. `supabase/migrations/20261214000000_init.sql`（テーブル・RLS・関数・トリガー）
   2. `supabase/seed.sql`（分野・公式教材 142用語／420問。`npm run seed:sql` で再生成可）
   - Supabase CLI を使う場合：`supabase link --project-ref <ref>` → `supabase db push` → `psql "$DB_URL" -f supabase/seed.sql`
3. **Authentication → Providers → Email** を有効化（「Confirm email」オン推奨）。
4. **Authentication → URL Configuration**
   - Site URL：`https://<本番ドメイン>`
   - Redirect URLs：`https://<本番ドメイン>/auth/callback`（プレビュー環境を使うなら `https://*-<team>.vercel.app/auth/callback` も）
5. **Project Settings → API** から次を控える：
   - Project URL → `NEXT_PUBLIC_SUPABASE_URL`
   - anon public key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - service_role key → `SUPABASE_SERVICE_ROLE_KEY`（**秘密**。サーバー環境変数のみに設定）
6. 推奨：**Database → Backups** で自動バックアップを確認（Pro プランで PITR）。

## 2. Web Push 用の鍵

```bash
cd ryo-learning
npm run vapid
```
表示された Public Key を `NEXT_PUBLIC_VAPID_PUBLIC_KEY`、Private Key を `VAPID_PRIVATE_KEY` に設定。
`VAPID_SUBJECT` は `mailto:<連絡先>` か `https://<本番ドメイン>`。

## 3. Anthropic API キー（AI機能を使う場合）

Claude Console（https://console.anthropic.com）でキーを発行し、`ANTHROPIC_API_KEY` に設定します。従量課金です。
Console 側で月額の利用上限（Spend limit）を設定しておくことを推奨します。アプリ側でも `AI_RATE_LIMIT_PER_HOUR`（既定30回/時/人）で制限しています。

## 4. Vercel

1. GitHub リポジトリを Vercel にインポート。**Root Directory を `ryo-learning`** に設定（Framework: Next.js は自動判定）。
2. Environment Variables（Production / Preview）：

| 変数 | 例 |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://xxxx.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | （anon key） |
| `SUPABASE_SERVICE_ROLE_KEY` | （service_role key・Sensitive） |
| `ANTHROPIC_API_KEY` | （任意・Sensitive） |
| `ANTHROPIC_MODEL` | 空欄（既定 `claude-opus-5-5`） |
| `AI_ACCESS_CODE` | Supabase を使わない場合は必須。長いランダムな文字列（各端末の「設定 → AI」で同じ値を入力） |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | 手順2の値 |
| `CRON_SECRET` | `openssl rand -hex 32` の出力 |
| `NEXT_PUBLIC_SITE_URL` | `https://<本番ドメイン>` |
| `AI_RATE_LIMIT_PER_HOUR` | `30` |
| `NEWS_FEEDS` | 任意（フィードURLが変わった場合の上書き） |

3. デプロイ。`vercel.json` の Cron が自動登録されます（Hobby プランで動く設定です）：

| パス | スケジュール（UTC） | 日本時間 | 内容 |
|---|---|---|---|
| `/api/cron/news` | `40 22 * * *` | 毎日 7:40 | ニュース3本の取得・解説生成（AI 使用） |
| `/api/cron/law-watch` | `10 0 * * 1` | 月曜 9:10 | 国税庁等の新着から法改正候補を抽出 |

> Hobby プランでは Cron の実行時刻に最大1時間程度のずれがあります（ニュースは日本時間 7〜8時台に届きます）。

**通知の定期送信（30分ごと）**は、Hobby プランでは Vercel の Cron を使えないため、GitHub Actions（`.github/workflows/ryo-learning-notify.yml`）から呼び出します。

1. GitHub のリポジトリ → **Settings → Secrets and variables → Actions → New repository secret** で次を登録：
   - `RYO_SITE_URL`：公開URL（例 `https://ryo-learning-xxxx.vercel.app`）
   - `RYO_CRON_SECRET`：Vercel に設定した `CRON_SECRET` と同じ値
2. **Actions** タブ →「ryo-learning-notify」→「Run workflow」で手動実行し、成功することを確認。
3. 以後30分ごとに自動実行されます（GitHub 側の混雑で数分〜数十分遅れることがあります。通知は設定時刻から90分以内なら送信）。
   未登録の間は何もせずに終了します。GitHub Actions は1回ごとに1分単位で数えるため、プライベートリポジトリでは月に約1,440分を使います（無料枠は月2,000分。公開リポジトリは無料）。他のワークフローと合わせて無料枠を超えそうな場合は、ワークフローの `cron` を `"0,30 22-23,0-10 * * *"`（日本時間 7〜19時台のみ）などに絞ってください。

> **Pro プランの場合**：GitHub Actions の代わりに `vercel.json` の `crons` に `{ "path": "/api/cron/notify", "schedule": "*/30 * * * *" }` を追加しても構いません（その場合は GitHub Actions のワークフローを無効にしてください）。

4. 動作確認：
   - `https://<ドメイン>/api/health` → `{"ok":true,"supabase":true,"ai":true,"push":true,"cron":true}`（値は設定の有無のみ）
   - 新規登録 → 確認メール → ログイン → 学習 → 別端末でログインして記録が同期されること
   - 設定 → 通知を有効にする → テスト通知
   - Cron を手動実行：`curl -H "Authorization: Bearer $CRON_SECRET" https://<ドメイン>/api/cron/news`

## 5. iPhone での利用

1. Safari で本番URLを開き、共有ボタン →「ホーム画面に追加」。
2. ホーム画面のアイコンから開き、設定 →「通知を有効にする」（iOS 16.4 以降）。
3. Safari のタブのままでは通知を使えません。その場合は「カレンダーに登録（.ics）」で毎日のリマインダーを設定できます。

## 6. 更新時

- スキーマ変更は `supabase/migrations/` に新しいファイルを追加して適用（既存ファイルは書き換えない）。
- 教材を更新したら `npm run content:check` → `npm run seed:sql` → `seed.sql` を適用（`on conflict do update` で上書き。利用者の自作教材には影響しません）。
- Service Worker のキャッシュを確実に更新したい場合は `public/sw.js` の `VERSION` を上げる。
