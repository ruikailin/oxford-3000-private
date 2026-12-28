# Oxford 3000 Visitor Statistics / 网站访问统计

Homepage only; no tracking on word pages. Public totals show total counted visits, today's counted visits, estimated distinct browsers since launch, and estimated distinct browsers today. The counter does not reconstruct data before deployment.

## Rules
- A homepage load counts once per browser in a rolling 10-minute window, enforced in the database as well as on the client.
- The randomized browser UUID lives only in the website's local storage. The database retains a SHA-256 hash and the last counted visit time; it stores no raw UUID, raw IP, account ID, username, email, referrer, or page-event history. Infrastructure logs are governed separately by the hosting service.
- Browser identifiers are approximate. Different browsers, clearing storage, and re-enabling after opting out can produce a new visitor. JavaScript disabled or storage unavailable means a visit is not counted. Returning browsers are those previously seen before that day.
- Opt-out excludes **future** counts on this browser, removes its locally stored identifier, and does not subtract earlier aggregates. Daily boundaries are America/Los_Angeles (including DST).
- Basic protection: valid v4 UUID, 10-minute repeat suppression, a global 300 counted visits per minute and 20,000 per day. Distributed/synthetic browsers can still inflate estimates; high legitimate traffic can reach the caps. No strong bot-identification guarantee.
- Database setup must precede homepage deployment: apply the migration, test valid/repeated/invalid inputs and access denial; then publish. The only exposed functions return aggregate counts. The private tables are RLS-enabled and all visitor grants revoked.

## Administrator
Use the saved Supabase project notebook [**Oxford 3000 — Visitor Analytics**](https://supabase.com/dashboard/project/vxgvwjczfpzpzvheynru/explorer/notebook/9f336cbf-1ae4-4be1-a251-95c33d885891) to view summaries, 7/30-day trends, highest daily views, and new/returning estimated browsers. In a date-range table query, edit the date bounds and run it. Export the daily result as CSV from the Supabase SQL Editor (or use the Table Editor's export for the daily table). No separate public administrator page is created.

```sql
-- Query only daily aggregates, never browser identifiers.
select day, views, unique_browsers, new_browsers,
       unique_browsers - new_browsers as returning_browsers
from oxford_analytics_private.daily
where day between date '2026-12-28' and (now() at time zone 'America/Los_Angeles')::date
order by day;
```
