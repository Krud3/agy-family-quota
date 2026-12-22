create table public.warnings (
    member_id uuid not null references public.members (id),
    week_id uuid not null references public.quota_weeks (id) on delete cascade,
    kind text not null check (kind in ('share_80', 'share_100', 'family_15')),
    report_id uuid,
    created_at timestamptz not null default now(),
    primary key (member_id, week_id, kind)
);

alter table public.warnings enable row level security;

create function private.warning_conditions(member_id uuid)
returns table (
    quota_group text,
    week_id uuid,
    kind text,
    holds boolean,
    state text,
    used numeric,
    share numeric,
    remaining numeric
)
language sql
stable
set search_path = ''
as $$
    select
        week_shares.quota_group,
        week_shares.week_id,
        condition.kind,
        condition.holds,
        week_shares.state,
        week_shares.used,
        round(week_shares.share, 6),
        last_reading.remaining
    from public.week_shares
    join private.week_periods on week_periods.week_id = week_shares.week_id
    left join lateral (
        select quota_snapshots.remaining
        from public.quota_snapshots
        where quota_snapshots.quota_group = week_periods.quota_group
            and quota_snapshots.quota_window = 'weekly'
            and quota_snapshots.read_at >= week_periods.starts_at
            and quota_snapshots.read_at < week_periods.counts_until
        order by quota_snapshots.read_at desc
        limit 1
    ) as last_reading on true
    cross join lateral (
        values
            ('share_80', week_shares.state in ('near', 'reached')),
            ('share_100', week_shares.state = 'reached'),
            ('family_15', coalesce(last_reading.remaining < 0.15, false))
    ) as condition (kind, holds)
    where week_shares.member_id = warning_conditions.member_id;
$$;

create function private.update_warnings(member_id uuid, report_id uuid)
returns void
language sql
set search_path = ''
as $$
    delete from public.warnings
    using private.warning_conditions(update_warnings.member_id) as condition
    where warnings.member_id = update_warnings.member_id
        and warnings.week_id = condition.week_id
        and warnings.kind = condition.kind
        and not condition.holds;

    -- Without a report, the 80% warning counts as given but is never returned: the 100% one covers it.
    insert into public.warnings (member_id, week_id, kind, report_id)
    select
        update_warnings.member_id,
        condition.week_id,
        condition.kind,
        case
            when condition.kind = 'share_80' and condition.state = 'reached' then null
            else update_warnings.report_id
        end
    from private.warning_conditions(update_warnings.member_id) as condition
    where condition.holds
    on conflict do nothing;
$$;

create function private.warnings_of_report(member_id uuid, report_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
    select coalesce(
        jsonb_agg(
            jsonb_build_object('group', condition.quota_group, 'kind', condition.kind)
            || case
                when condition.kind = 'family_15'
                    then jsonb_build_object('remaining', condition.remaining)
                else jsonb_build_object('used', condition.used, 'share', condition.share)
            end
            order by condition.quota_group, condition.kind = 'family_15', condition.kind
        ),
        '[]'
    )
    from public.warnings
    join private.warning_conditions(warnings_of_report.member_id) as condition
        on condition.week_id = warnings.week_id and condition.kind = warnings.kind
    where warnings.member_id = warnings_of_report.member_id
        and warnings.report_id = warnings_of_report.report_id;
$$;

create or replace function public.report_usage(device_key text, report jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    reporting_device_id uuid := private.device_of_key(device_key);
    reporting_member_id uuid;
    sent_report_id uuid;
begin
    if reporting_device_id is null then
        raise exception 'The device key is not valid'
            using errcode = '28000';
    end if;
    perform private.check_report(jsonb_strip_nulls(report));
    sent_report_id := report ->> 'report_id';
    select devices.member_id into reporting_member_id
    from public.devices
    where devices.id = reporting_device_id;

    perform private.lock_family();
    if not exists (
        select from public.reports
        where reports.device_id = reporting_device_id and reports.report_id = sent_report_id
    ) then
        perform private.store_report(reporting_device_id, report);
        perform private.update_warnings(reporting_member_id, sent_report_id);
    end if;
    return jsonb_build_object(
        'warnings', private.warnings_of_report(reporting_member_id, sent_report_id)
    );
end;
$$;
