# Private feedback / 私密留言反馈

## Deployment
1. In the existing Oxford 3000 Supabase project, apply `supabase/migrations/202612280001_oxford_feedback.sql` as an administrator. This creates an isolated feedback table and anonymous submission function; it does not alter learning records.
2. Before merging the homepage change, test the RPC as a visitor without a session. Insert one test submission, verify it appears in the authorized dashboard, and remove it.
3. Test that the public publishable key cannot select, update, or delete feedback (including a known test UUID). Check validation, retrying the same UUID, and invalid categories.
4. Merge the feature branch to main only after the endpoint is verified. Check the live homepage on desktop and mobile.

## Inbox
Supabase Dashboard → Table Editor → public → oxford_feedback. The newest feedback is available to authorized project administrators. Filter by category/status; update the status as pending, reviewing, in_progress, or resolved. Do not share feedback exports publicly.

Website visitors need no account. Name and email are optional, and no account ID or IP is deliberately recorded by this feature. The feedback form does not expose a public message list. The Supabase hosting service may retain infrastructure logs. The current inbox does not send automatic email notifications; email alerts would require separately configuring an authorized mail delivery/integration service.

## Spam and privacy
Basic honeypot, database-side validation, duplicate-submission ID, and global submission throttling (25/minute, 500/day) are implemented. The global limit may block legitimate submissions when exhausted and is not a substitute for CAPTCHA or stronger abuse controls. Never add secret/service-role keys to GitHub Pages. The browser uses only the existing project's public publishable key. The only intentionally available anonymous RPC accepts fields, writes one row, and returns a status string. The table is protected by RLS and explicit privilege revocation.
