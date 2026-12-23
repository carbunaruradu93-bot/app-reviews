# Deleting an account on request

`/privacy` promises deletion within 30 days, including Google data. Deleting the user removes all their
database rows, but **not** the logo in Storage: do that first, because the folder is named after the business id.

1. **Check the request.** It must come from the account's email address. If not, reply to that address and ask for confirmation.
2. **Google.** If Google is connected, ask the owner to press **Disconnect** in the dashboard first: it also ends our access at Google. If they can't, they can remove e-Kudos at <https://myaccount.google.com/permissions>.
3. **Find the business id** (Supabase → SQL Editor, read-only; replace the email):

   ```sql
   select u.id as user_id, b.id as business_id, b.name, b.logo_url
     from auth.users u left join public.businesses b on b.owner_id = u.id
    where lower(u.email) = lower('owner@example.com');
   ```

4. **Delete the logo:** Supabase → Storage → `business-logos` → the folder named after `business_id` → Delete. No folder = no logo.
5. **Delete the user:** Supabase → Authentication → Users → search the email → Delete user. This cannot be undone.
6. **Check** (replace the id; every number must be 0):

   ```sql
   with x as (select '00000000-0000-0000-0000-000000000000'::uuid as id)
   select (select count(*) from public.businesses b, x where b.id = x.id) as businesses,
          (select count(*) from public.feedback f, x where f.business_id = x.id) as feedback,
          (select count(*) from public.google_tokens g, x where g.business_id = x.id) as google_tokens,
          (select count(*) from public.google_reviews g, x where g.business_id = x.id) as google_reviews,
          (select count(*) from storage.objects o, x where o.bucket_id = 'business-logos' and o.name like x.id || '/%') as logo_files;
   ```

7. **Reply** to the owner that it is done. The logo can stay in caches for up to an hour; backups expire on Supabase's schedule. Printed QR codes stop working.

A customer asking only for their own message: the owner deletes it in the dashboard (Feedback → Delete).
