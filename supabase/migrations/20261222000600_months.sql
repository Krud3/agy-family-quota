create function private.family_time_zone()
returns text
language sql
immutable
set search_path = ''
as $$
    select 'America/Bogota';
$$;

grant execute on function private.family_time_zone() to authenticated;

create view public.month_members
with (security_invoker = true) as
with member_costs as (
    select
        date_trunc('month', usage_costs.used_at at time zone private.family_time_zone())::date
            as month,
        usage_costs.member_id,
        sum(usage_costs.cost) as cost
    from public.usage_costs
    group by 1, 2
),
month_costs as (
    select member_costs.month, sum(member_costs.cost) as family_cost
    from member_costs
    group by member_costs.month
)
select
    month_costs.month,
    members.id as member_id,
    members.name,
    coalesce(round(member_costs.cost / nullif(month_costs.family_cost, 0), 6), 0) as cost_share,
    member_gifts.points_given,
    member_gifts.points_received
from month_costs
cross join public.members
left join member_costs
    on member_costs.month = month_costs.month and member_costs.member_id = members.id
cross join lateral (
    select
        coalesce(sum(gifts.points) filter (where gifts.giver_id = members.id), 0) as points_given,
        coalesce(sum(gifts.points) filter (where gifts.requester_id = members.id), 0)
            as points_received
    from public.gifts
    where gifts.status = 'accepted'
        and date_trunc('month', gifts.answered_at at time zone private.family_time_zone())::date
            = month_costs.month
) as member_gifts
where members.active;

create view public.month_weeks
with (security_invoker = true) as
select
    date_trunc('month', week_periods.counts_until at time zone private.family_time_zone())::date
        as month,
    week_periods.quota_group,
    count(*) as weeks,
    count(*) filter (where week_readings.lowest_remaining <= 0.01) as weeks_at_limit,
    1 - min(week_readings.lowest_remaining) as peak_used
from private.week_periods
join private.week_readings on week_readings.week_id = week_periods.week_id
where week_periods.counts_until <= now()
group by 1, 2;

create view public.month_verdicts
with (security_invoker = true) as
select
    months.month,
    case
        when coalesce(max(month_weeks.weeks), 0) < 2 then 'not_enough_data'
        when max(month_weeks.weeks_at_limit) >= 2 then 'move_up'
        when max(month_weeks.peak_used) <= 0.2 then 'move_down'
        else 'stay'
    end as verdict
from (
    select month_members.month from public.month_members
    union
    select month_weeks.month from public.month_weeks
) as months
left join public.month_weeks on month_weeks.month = months.month
group by months.month;

grant select on public.month_members to authenticated;
grant select on public.month_weeks to authenticated;
grant select on public.month_verdicts to authenticated;
