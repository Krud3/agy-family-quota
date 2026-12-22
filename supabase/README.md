# The database and the page

Local configuration, migrations and tests of the project's Supabase database. How it works: the capabilities in `openspec/specs/`, and "The database" in `openspec/context/vision.md`.

- `migrations/`: the whole schema. A merged migration is never edited: fix it with a new one.
- `tests/`: the pgTAP tests. `scripts/dev/test.sh` runs them.
- `seed.sql`: helpers for the tests, loaded only into the local database. Never push with `--include-seed`.
- `sample.sql`: a made-up family for trying the page locally. `scripts/dev/sample.sh` loads it.

The rest of this guide is for the owner. It changes the real project, so it is always run by hand.

## Apply the migrations

From the main checkout, on an up-to-date `main`. Merging changes nothing in the real project: this does.

```bash
bun run supabase login                       # the first time on this machine
bun run supabase link <project-ref>          # the first time: the ref is in the dashboard's URL
bun run supabase db push --remote --dry-run  # lists the migrations it would apply
bun run supabase db push --remote
```

Keep Supabase's GitHub integration off, so nothing is applied without these commands.

## Publish the page

Once, in this order: each step needs something from the one before. The menu names are the ones in the linked docs on 2026-12-22.

### 1. Vercel

1. In the dashboard, **Create New > Project**, and **Import** this repo ([monorepos](https://vercel.com/docs/monorepos)).
2. **Edit** the Root Directory and choose `web`. Leave on "Include files outside the root directory in the Build Step": the lockfile is at the repo's root ([root directory](https://vercel.com/docs/builds/configure-a-build)).
3. Add two environment variables, for **Production** only and of type **Config** ([environment variables](https://vercel.com/docs/environment-variables)). Both are in Supabase's **Connect** dialog, and the key also in **Settings > API Keys** ([API keys](https://supabase.com/docs/guides/api/api-keys)):
   - `VITE_SUPABASE_URL`: `https://<project-ref>.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`: the one that starts with `sb_publishable_`. It reaches every browser, and that is fine: row-level security is what protects the data. The build refuses any other key.
4. Deploy, and note the page's address, such as `https://<name>.vercel.app`.

From then on, every merge into `main` publishes the page. Other branches aren't deployed, since `web/vercel.json` turns them off: check it on the next pull request. If you change a variable, redeploy for it to take effect.

### 2. Google

In [Google Auth Platform](https://console.cloud.google.com/auth/overview), in a project of your own ([signing in with Google](https://supabase.com/docs/guides/auth/social-login/auth-google)):

1. **Audience:** choose **External**. Don't choose **Personal**: it lets in only the Google account that created it, and it can't be changed later. Then select **Publish app**, or while it is in Testing only the accounts you list get in ([audience](https://support.google.com/cloud/answer/15549945)).
2. **Data Access:** only `openid`, `userinfo.email` and `userinfo.profile`. Any other scope may need Google's verification.
3. **Clients:** create one of type **Web application**.
   - Authorized JavaScript origins: the page's address, with no path.
   - Authorized redirect URIs: the callback URL that Supabase shows in **Authentication > Providers > Google**.
4. Keep the Client ID and the Client Secret for the next step. The secret goes only into Supabase: never into this repo or Vercel.

### 3. Supabase

1. In **Authentication > Providers > Google**, turn it on with that Client ID and Client Secret.
2. In [**URL Configuration**](https://supabase.com/dashboard/project/_/auth/url-configuration), set the **Site URL** to the page's address, and add that same address, exact and with no wildcard, to the **Redirect URLs** ([redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)).
3. In [**Providers**](https://supabase.com/dashboard/project/_/auth/providers), turn off **Email**, so Google is the only way in. Leave on "Allow new users to sign up": without it, a member's first sign-in would be refused ([general configuration](https://supabase.com/docs/guides/auth/general-configuration)).

Then open the page and sign in with the Google account whose email is in `members`. An account outside the family gets in no further than a message that says so, and reads no data.

To go back to an earlier version of the page, promote its deployment in Vercel. The database and the hook don't depend on the page.

## Operations

Run them in the dashboard's SQL editor. Replace the names and emails, and don't save real ones in this repo, which is public.

### Add the members

Use the email of the Google account each person signs in with. It doesn't matter whether they sign in before or after.

```sql
insert into public.members (name, email) values
    ('Ana', 'ana@example.com'),
    ('Bob', 'bob@example.com');
```

A member is recognized by a confirmed email, so leave "Confirm email" on in the dashboard's Auth settings.

### Correct an email

The account linked before loses access, and the one with the new email gets it.

```sql
update public.members set email = 'ana.new@example.com' where name = 'Ana';
```

### Remove a member

They stop seeing the family's data, their devices stop reporting, and the shares are split among the members left. What they used still counts.

```sql
update public.members set active = false where name = 'Ana';
```

### Create a device key

Each member creates and revokes their own in **Devices**, on the page. This is for before the page is published, or for someone who can't get in. One for each machine. The answer has the key, which is shown only this once: only its hash is stored.

```sql
select device.device_id, device.device_key
from public.members
cross join lateral private.create_device_for(members.id, 'laptop') as device
where members.name = 'Ana';
```

### Revoke a device key

List the devices, then revoke one by its id. What it reported still counts.

```sql
select devices.id, members.name as member, devices.name, devices.created_at, devices.revoked_at
from public.devices
join public.members on members.id = devices.member_id
order by members.name, devices.created_at;

update public.devices set revoked_at = now()
where id = '00000000-0000-0000-0000-000000000000' and revoked_at is null;
```

### Set or correct a model's price

Prices are in dollars per million tokens. A model takes the price of the longest prefix its name starts with. A change applies to everything already reported, past months included.

```sql
insert into public.model_prices (prefix, quota_group, input, cached, output)
values ('gemini-4-neon', 'gemini', 3.00, 0.15, 15.00)
on conflict (prefix) do update
set quota_group = excluded.quota_group,
    input = excluded.input,
    cached = excluded.cached,
    output = excluded.output;
```

`quota_group` is `gemini` or `claude_gpt`. Models with no price, whose use counts for nothing until they have one:

```sql
select model from public.unpriced_models;
```
