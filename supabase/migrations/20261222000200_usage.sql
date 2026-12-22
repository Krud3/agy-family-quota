create table public.model_prices (
    prefix text primary key,
    quota_group text not null check (quota_group in ('gemini', 'claude_gpt')),
    input numeric not null check (input >= 0),
    cached numeric not null check (cached >= 0),
    output numeric not null check (output >= 0)
);

insert into public.model_prices (prefix, quota_group, input, cached, output) values
    ('gemini-4-neon', 'gemini', 3.00, 0.15, 15.00),
    ('gemini-4-carbon', 'gemini', 4.00, 0.20, 20.00),
    ('gemini-helium', 'gemini', 1.50, 0.075, 7.50),
    ('gemini-4-hydrogen', 'gemini', 1.50, 0.075, 7.50),
    ('claude-opus-5-5', 'claude_gpt', 4.00, 0.20, 20.00),
    ('claude-sonnet-5-5', 'claude_gpt', 2.00, 0.10, 10.00),
    ('gemini-', 'gemini', 1.50, 0.075, 7.50),
    ('claude-', 'claude_gpt', 2.00, 0.10, 10.00),
    ('gpt-', 'claude_gpt', 2.00, 0.10, 10.00);

create table public.reports (
    device_id uuid not null references public.devices (id),
    report_id uuid not null,
    primary key (device_id, report_id)
);

create table public.usage (
    device_id uuid not null,
    report_id uuid not null,
    position smallint not null,
    model text not null,
    used_at timestamptz not null,
    input_tokens bigint not null,
    cached_tokens bigint not null,
    output_tokens bigint not null,
    primary key (device_id, report_id, position),
    foreign key (device_id, report_id) references public.reports (device_id, report_id)
);

create index usage_used_at_idx on public.usage (used_at);

create table public.quota_snapshots (
    device_id uuid not null references public.devices (id),
    read_at timestamptz not null,
    quota_group text not null,
    quota_window text not null,
    remaining numeric not null,
    resets_at timestamptz,
    primary key (quota_group, quota_window, read_at)
);

create table public.quota_weeks (
    id uuid primary key default gen_random_uuid(),
    quota_group text not null,
    starts_at timestamptz not null,
    ends_at timestamptz not null,
    unique (quota_group, ends_at)
);

alter table public.model_prices enable row level security;
alter table public.reports enable row level security;
alter table public.usage enable row level security;
alter table public.quota_snapshots enable row level security;
alter table public.quota_weeks enable row level security;

create policy "Active members read the prices" on public.model_prices
for select to authenticated
using ((select private.is_member()));

create policy "Active members read the usage" on public.usage
for select to authenticated
using ((select private.is_member()));

create policy "Active members read the quota" on public.quota_snapshots
for select to authenticated
using ((select private.is_member()));

create policy "Active members read the weeks" on public.quota_weeks
for select to authenticated
using ((select private.is_member()));

grant select on public.model_prices to authenticated;
grant select on public.usage to authenticated;
grant select on public.quota_snapshots to authenticated;
grant select on public.quota_weeks to authenticated;

create view public.usage_costs
with (security_invoker = true) as
select
    devices.member_id,
    usage.device_id,
    usage.model,
    usage.used_at,
    price.quota_group,
    (
        usage.input_tokens * price.input
        + usage.cached_tokens * price.cached
        + usage.output_tokens * price.output
    ) / 1000000 as cost
from public.usage
join public.devices on devices.id = usage.device_id
left join lateral (
    select model_prices.*
    from public.model_prices
    where starts_with(usage.model, model_prices.prefix)
    order by length(model_prices.prefix) desc
    limit 1
) as price on true;

create view public.unpriced_models
with (security_invoker = true) as
select distinct usage_costs.model
from public.usage_costs
where usage_costs.quota_group is null;

grant select on public.usage_costs to authenticated;
grant select on public.unpriced_models to authenticated;

create function private.lock_family()
returns void
language sql
set search_path = ''
as $$
    select pg_advisory_xact_lock(hashtextextended('agy-family-quota', 0));
$$;

create function private.device_of_key(device_key text)
returns uuid
language sql
stable
set search_path = ''
as $$
    select devices.id
    from public.devices
    join public.members on members.id = devices.member_id
    where devices.key_hash = private.hash_device_key(device_of_key.device_key)
        and devices.revoked_at is null
        and members.active;
$$;

create function private.is_short_list(value jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
    select case
        when jsonb_typeof(value) = 'array' then jsonb_array_length(value) <= 50
        else false
    end;
$$;

create function private.is_time(value jsonb)
returns boolean
language sql
stable
set search_path = ''
as $$
    select coalesce(
        jsonb_typeof(value) = 'string'
        and value #>> '{}' ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$'
        and pg_input_is_valid(value #>> '{}', 'timestamptz'),
        false
    );
$$;

create function private.is_token_count(value jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
    select coalesce(value @@ 'strict $ >= 0 && $ <= 1000000000 && $.floor() == $', false);
$$;

create function private.is_use(value jsonb)
returns boolean
language sql
stable
set search_path = ''
as $$
    select coalesce(value @@ 'strict $.model like_regex "^.{1,100}$" flag "s"', false)
        and private.is_time(value -> 'used_at')
        and private.is_token_count(value -> 'input_tokens')
        and private.is_token_count(value -> 'cached_tokens')
        and private.is_token_count(value -> 'output_tokens');
$$;

create function private.is_limit(value jsonb)
returns boolean
language sql
stable
set search_path = ''
as $$
    select coalesce(
        value ->> 'group' in ('gemini', 'claude_gpt')
        and value ->> 'window' in ('weekly', '5h')
        and value @@ 'strict $.remaining >= 0 && $.remaining <= 1'
        and (not value ? 'resets_at' or private.is_time(value -> 'resets_at')),
        false
    );
$$;

create function private.check_report(report jsonb)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
    quota jsonb := report -> 'quota';
begin
    if (
        jsonb_typeof(report -> 'report_id') = 'string'
        and pg_input_is_valid(report ->> 'report_id', 'uuid')
    ) is not true then
        raise exception 'A report needs a report_id that is a UUID'
            using errcode = '22023';
    end if;

    if report ? 'usage' then
        if not private.is_short_list(report -> 'usage') then
            raise exception 'usage must be a list of at most 50 entries'
                using errcode = '22023';
        end if;
        if exists (
            select from jsonb_array_elements(report -> 'usage') as entry (value)
            where not private.is_use(entry.value)
        ) then
            raise exception 'Each entry of usage needs a model of 1 to 100 characters, used_at as an ISO 8601 time with its offset, and input_tokens, cached_tokens and output_tokens as whole numbers from 0 to 1000000000'
                using errcode = '22023';
        end if;
    end if;

    if report ? 'quota' then
        if not private.is_time(quota -> 'read_at') or not private.is_short_list(quota -> 'limits') then
            raise exception 'quota needs read_at as an ISO 8601 time with its offset, and limits as a list of at most 50 entries'
                using errcode = '22023';
        end if;
        if exists (
            select from jsonb_array_elements(quota -> 'limits') as entry (value)
            where not private.is_limit(entry.value)
        ) then
            raise exception 'Each entry of limits needs a group (gemini or claude_gpt), a window (weekly or 5h), remaining from 0 to 1 and, if it has resets_at, an ISO 8601 time with its offset'
                using errcode = '22023';
        end if;
    end if;
end;
$$;

create function private.open_week(quota_group text, resets_at timestamptz)
returns void
language sql
set search_path = ''
as $$
    -- In hours because 7 days can be 167 or 169 hours in a caller's time zone with daylight saving.
    insert into public.quota_weeks (quota_group, starts_at, ends_at)
    select open_week.quota_group, open_week.resets_at - interval '168 hours', open_week.resets_at
    where not exists (
        select from public.quota_weeks
        where quota_weeks.quota_group = open_week.quota_group
            and quota_weeks.ends_at > open_week.resets_at - interval '1 hour'
            and quota_weeks.ends_at < open_week.resets_at + interval '1 hour'
    );
$$;

create function private.store_quota(device_id uuid, quota jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
    reading_time timestamptz := least((quota ->> 'read_at')::timestamptz, now());
    reading record;
    latest public.quota_snapshots;
begin
    for reading in
        select entry."group", entry."window", entry.remaining, entry.resets_at
        from jsonb_to_recordset(quota -> 'limits') as entry (
            "group" text, "window" text, remaining numeric, resets_at timestamptz
        )
    loop
        if reading."window" = 'weekly' and reading.remaining < 1 and reading.resets_at is not null then
            perform private.open_week(reading."group", reading.resets_at);
        end if;

        -- A reading belongs to a week by its time, so this one would count in the week after its own.
        continue when reading.resets_at <= reading_time;

        select * into latest
        from public.quota_snapshots
        where quota_snapshots.quota_group = reading."group"
            and quota_snapshots.quota_window = reading."window"
        order by quota_snapshots.read_at desc
        limit 1;

        if latest.read_at <= reading_time
            and latest.remaining = reading.remaining
            and latest.resets_at is not distinct from reading.resets_at
        then
            -- Without the new time, a different reading from in between would pass for the latest.
            update public.quota_snapshots
            set read_at = reading_time, device_id = store_quota.device_id
            where quota_snapshots.quota_group = latest.quota_group
                and quota_snapshots.quota_window = latest.quota_window
                and quota_snapshots.read_at = latest.read_at;
        else
            insert into public.quota_snapshots (
                device_id, read_at, quota_group, quota_window, remaining, resets_at
            )
            values (
                store_quota.device_id,
                reading_time,
                reading."group",
                reading."window",
                reading.remaining,
                reading.resets_at
            )
            on conflict (quota_group, quota_window, read_at) do update
            set device_id = excluded.device_id,
                remaining = excluded.remaining,
                resets_at = excluded.resets_at;
        end if;
    end loop;
end;
$$;

create function private.store_report(device_id uuid, report jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
    clean_report jsonb := jsonb_strip_nulls(report);
    new_report_id uuid;
begin
    perform private.check_report(clean_report);
    new_report_id := clean_report ->> 'report_id';

    perform private.lock_family();
    insert into public.reports (device_id, report_id)
    values (store_report.device_id, new_report_id)
    on conflict do nothing;
    if not found then
        return;
    end if;

    insert into public.usage (
        device_id, report_id, position, model, used_at, input_tokens, cached_tokens, output_tokens
    )
    select
        store_report.device_id,
        new_report_id,
        entry.position,
        entry.model,
        least(entry.used_at, now()),
        entry.input_tokens,
        entry.cached_tokens,
        entry.output_tokens
    from rows from (
        jsonb_to_recordset(clean_report -> 'usage') as (
            model text,
            used_at timestamptz,
            input_tokens numeric,
            cached_tokens numeric,
            output_tokens numeric
        )
    ) with ordinality as entry (
        model, used_at, input_tokens, cached_tokens, output_tokens, position
    );

    perform private.store_quota(store_report.device_id, clean_report -> 'quota');
end;
$$;

create function public.report_usage(device_key text, report jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    reporting_device_id uuid := private.device_of_key(device_key);
begin
    if reporting_device_id is null then
        raise exception 'The device key is not valid'
            using errcode = '28000';
    end if;
    perform private.store_report(reporting_device_id, report);
    return jsonb_build_object('warnings', '[]'::jsonb);
end;
$$;

grant execute on function public.report_usage(text, jsonb) to anon;
