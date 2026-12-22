# The database

Local configuration, migrations and tests of the project's Supabase database. How it works: the capabilities in `openspec/specs/`, and "The database" in `openspec/context/vision.md`.

- `migrations/`: the whole schema. A merged migration is never edited: fix it with a new one.
- `tests/`: the pgTAP tests. `scripts/dev/test.sh` runs them.
- `seed.sql`: helpers for the tests, loaded only into the local database. Never push with `--include-seed`.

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

One for each machine. The answer has the key, which is shown only this once: only its hash is stored.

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
