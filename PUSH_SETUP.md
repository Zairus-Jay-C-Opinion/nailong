# Album push notifications — setup

Three things have to be done once before "new photo" notifications work.
Steps 1 and 2 are quick; step 3 is the one that needs a rebuild.

## 1. Create the `push_tokens` table in Supabase

Supabase dashboard → SQL Editor → paste and run:

Safe to re-run — the policy is dropped first, because Postgres has no
`create policy if not exists` and a second paste would otherwise error.

```sql
create table if not exists push_tokens (
  device_id   text primary key,          -- stable per install, used to skip the uploader
  token       text not null,             -- ExponentPushToken[...]
  owner       text,                      -- username, for "<name> added a photo"
  updated_at  timestamptz default now()
);

alter table push_tokens enable row level security;

-- dropped first so the whole script can be re-run without erroring
drop policy if exists "anon full access to push_tokens" on push_tokens;

-- Same trust model as the rest of this app: it's a private two-person album and
-- the anon key is the only key that ships, so anon gets full access.
create policy "anon full access to push_tokens"
  on push_tokens for all to anon
  using (true) with check (true);

-- Supabase normally grants this to new tables automatically. Explicit here
-- because the failure mode otherwise is a confusing "permission denied" even
-- though the RLS policy above looks correct.
grant all on table push_tokens to anon;
```

If a query right after this returns "Could not find the table in the schema
cache", PostgREST hasn't picked it up yet. It usually refreshes within seconds;
to force it: `notify pgrst, 'reload schema';`

## 2. Deploy the API route

`nailong-api/api/push.js` is new. Push it to the repo Vercel watches and it
deploys automatically. No new environment variables are required.

(`EXPO_ACCESS_TOKEN` is read if present, but you only need it if you later turn
on "push security" in the Expo dashboard.)

## 3. Add FCM credentials and rebuild — this one is required

Android push will not work without Firebase Cloud Messaging credentials, and
**this cannot ship as an OTA update** — the native push module has to be in the
binary.

```bash
# 1. Create a Firebase project, add an Android app with package name
#    com.zairusopinion.nailong, and download google-services.json
# 2. Upload the FCM v1 service account key to EAS:
eas credentials            # Android → production/preview → Google Service Account
# 3. Rebuild and reinstall on both phones:
eas build --profile preview --platform android
```

Both phones need this new build. The old APK cannot receive push.

## How to verify it works

1. Install the new build on both phones.
2. Open **Our Album** on each — the notification permission prompt appears here
   (not at launch, so it arrives in context). Accept it on both.
3. Check the `push_tokens` table in Supabase: there should now be **two rows**
   with different `device_id` values. If there's only one, the second phone
   either denied permission or is running the old build.
4. Close the app completely on phone B.
5. Upload a photo from phone A.
6. Phone B should get "New photo 💛 — <name> added a photo to your album".
   Tapping it opens the album directly.

## If nothing arrives

- **Only one row in `push_tokens`** → permission denied, or the other phone is
  on the old APK.
- **Two rows but no banner** → FCM credentials are missing (step 3). Check the
  Vercel logs for `/api/push`; the response includes an `errors` array from Expo
  with the real reason (`DeviceNotRegistered` means a stale token — delete that
  row and reopen the album on that phone to re-register).
- **Works in Expo Go? It won't.** Expo Go can't receive Android push. Test on
  the real build only.
