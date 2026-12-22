create table public.gifts (
    id uuid primary key default gen_random_uuid(),
    requester_id uuid not null references public.members (id),
    giver_id uuid not null references public.members (id),
    week_id uuid not null references public.quota_weeks (id),
    points int not null check (points between 1 and 25),
    status text not null default 'pending'
        check (status in ('pending', 'accepted', 'declined', 'canceled')),
    created_at timestamptz not null default now(),
    answered_at timestamptz,
    check (requester_id <> giver_id),
    check (status <> 'accepted' or answered_at is not null)
);

create unique index gifts_pending_key on public.gifts (requester_id, giver_id, week_id)
where status = 'pending';

create index gifts_week_id_idx on public.gifts (week_id);

alter table public.gifts enable row level security;

create policy "Active members read the gifts" on public.gifts
for select to authenticated
using ((select private.is_member()));

grant select on public.gifts to authenticated;

-- Every week lasts the same, so the one with the latest start that contains a moment is the one
-- whose time, cut where the next week of its group starts, contains it.
create view private.week_periods
with (security_invoker = true) as
select
    quota_weeks.id as week_id,
    quota_weeks.quota_group,
    quota_weeks.starts_at,
    quota_weeks.ends_at,
    least(
        quota_weeks.ends_at,
        lead(quota_weeks.starts_at) over (
            partition by quota_weeks.quota_group order by quota_weeks.starts_at
        )
    ) as counts_until
from public.quota_weeks;

create view private.week_readings
with (security_invoker = true) as
select
    week_periods.week_id,
    (array_agg(quota_snapshots.remaining order by quota_snapshots.read_at desc))[1]
        as last_remaining,
    min(quota_snapshots.remaining) as lowest_remaining
from private.week_periods
join public.quota_snapshots
    on quota_snapshots.quota_group = week_periods.quota_group
    and quota_snapshots.quota_window = 'weekly'
    and quota_snapshots.read_at >= week_periods.starts_at
    and quota_snapshots.read_at < week_periods.counts_until
group by week_periods.week_id;

create view private.week_use
with (security_invoker = true) as
select
    week_periods.week_id,
    member_costs.member_id,
    coalesce(
        round(
            member_costs.cost / nullif(member_costs.group_cost, 0) * (1 - week_readings.last_remaining),
            6
        ),
        0
    ) as used
from private.week_periods
cross join lateral (
    select
        usage_costs.member_id,
        sum(usage_costs.cost) as cost,
        sum(sum(usage_costs.cost)) over () as group_cost
    from public.usage_costs
    where usage_costs.quota_group = week_periods.quota_group
        and usage_costs.used_at >= week_periods.starts_at
        and usage_costs.used_at < week_periods.counts_until
    group by usage_costs.member_id
) as member_costs
left join private.week_readings on week_readings.week_id = week_periods.week_id;

grant select on private.week_periods to authenticated;
grant select on private.week_readings to authenticated;
grant select on private.week_use to authenticated;

create view public.week_shares
with (security_invoker = true) as
select
    member_week.quota_group,
    member_week.week_id,
    member_week.ends_at,
    member_week.member_id,
    member_week.name,
    member_week.used,
    member_week.share,
    member_week.given,
    member_week.received,
    case
        when member_week.used = 0 then 'ok'
        when member_week.used >= round(member_week.share, 6) then 'reached'
        when member_week.used >= round(member_week.share * 0.8, 6) then 'near'
        else 'ok'
    end as state
from (
    select
        week_periods.quota_group,
        week_periods.week_id,
        week_periods.ends_at,
        members.id as member_id,
        members.name,
        coalesce(week_use.used, 0) as used,
        1.0 / count(*) over (partition by week_periods.week_id)
            + member_gifts.received - member_gifts.given as share,
        member_gifts.given,
        member_gifts.received
    from private.week_periods
    cross join public.members
    left join private.week_use
        on week_use.week_id = week_periods.week_id and week_use.member_id = members.id
    cross join lateral (
        select
            coalesce(sum(gifts.points) filter (where gifts.giver_id = members.id), 0) / 100.0 as given,
            coalesce(sum(gifts.points) filter (where gifts.requester_id = members.id), 0) / 100.0
                as received
        from public.gifts
        where gifts.week_id = week_periods.week_id and gifts.status = 'accepted'
    ) as member_gifts
    where members.active
        and week_periods.starts_at <= now()
        and week_periods.counts_until > now()
) as member_week;

create view public.quota_status
with (security_invoker = true) as
select
    last_reading.quota_group,
    last_reading.quota_window,
    case when last_reading.resets_at <= now() then 1 else last_reading.remaining end as remaining,
    case when last_reading.resets_at > now() then last_reading.resets_at end as resets_at,
    last_reading.read_at
from (
    select distinct on (quota_snapshots.quota_group, quota_snapshots.quota_window)
        quota_snapshots.*
    from public.quota_snapshots
    order by
        quota_snapshots.quota_group,
        quota_snapshots.quota_window,
        quota_snapshots.read_at desc
) as last_reading;

grant select on public.week_shares to authenticated;
grant select on public.quota_status to authenticated;
