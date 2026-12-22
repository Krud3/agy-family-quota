begin;
select plan(27);

create function pg_temp.rows_of(query text)
returns jsonb
language plpgsql
as $$
declare
    found_rows jsonb;
begin
    execute format('select coalesce(jsonb_agg(to_jsonb(found)), ''[]'') from (%s) as found', query)
    into found_rows;
    return found_rows;
exception when undefined_table or undefined_function then
    return to_jsonb(sqlerrm);
end;
$$;

create function pg_temp.read_by(name text, query text)
returns jsonb
language plpgsql
as $$
declare
    found_rows jsonb;
begin
    perform tests.sign_in(name);
    found_rows := pg_temp.rows_of(query);
    perform tests.sign_out();
    return found_rows;
end;
$$;

create function pg_temp.parts(month date)
returns jsonb
language sql
as $$
    select pg_temp.read_by('ana', format(
        $query$select name, cost_share from public.month_members where month = %L order by name$query$,
        parts.month
    ));
$$;

create function pg_temp.points(month date)
returns jsonb
language sql
as $$
    select pg_temp.read_by('ana', format(
        $query$select name, points_given, points_received
        from public.month_members where month = %L order by name$query$,
        points.month
    ));
$$;

create function pg_temp.weeks()
returns jsonb
language sql
as $$
    select pg_temp.read_by('ana', $query$
        select month, quota_group, weeks, weeks_at_limit, peak_used
        from public.month_weeks
        order by month, quota_group
    $query$);
$$;

create function pg_temp.verdicts()
returns jsonb
language sql
as $$
    select pg_temp.read_by('ana', 'select month, verdict from public.month_verdicts order by month');
$$;

create function pg_temp.spend(
    key text,
    input_tokens int,
    used_at timestamptz,
    model text default 'gemini-4-hydrogen'
)
returns void
language plpgsql
as $$
begin
    perform tests.report(key, jsonb_build_array(jsonb_build_object(
        'model', model,
        'used_at', used_at,
        'input_tokens', input_tokens,
        'cached_tokens', 0,
        'output_tokens', 0
    )));
end;
$$;

create function pg_temp.add_reading(quota_group text, read_at timestamptz, remaining numeric)
returns void
language sql
as $$
    insert into public.quota_snapshots (device_id, read_at, quota_group, quota_window, remaining)
    select devices.id, read_at, quota_group, 'weekly', remaining
    from public.devices
    limit 1;
$$;

-- A null remaining adds a week that nobody read the quota in.
create function pg_temp.add_week(quota_group text, ends_at timestamptz, remaining numeric)
returns void
language plpgsql
as $$
begin
    insert into public.quota_weeks (quota_group, starts_at, ends_at)
    values (quota_group, ends_at - interval '168 hours', ends_at);
    if remaining is not null then
        perform pg_temp.add_reading(quota_group, ends_at - interval '167 hours', remaining);
    end if;
end;
$$;

create function pg_temp.add_gift(
    requester text,
    giver text,
    points int,
    answered_at timestamptz,
    status text default 'accepted'
)
returns void
language plpgsql
as $$
begin
    insert into public.gifts (requester_id, giver_id, week_id, points, status, answered_at)
    select requesters.id, givers.id, quota_weeks.id, points, status, answered_at
    from public.members as requesters, public.members as givers, public.quota_weeks
    where requesters.name = requester and givers.name = giver
    limit 1;
    if not found then
        raise exception 'There is no such week or member';
    end if;
end;
$$;

create function pg_temp.start_over()
returns void
language plpgsql
as $$
begin
    delete from public.gifts;
    delete from public.usage;
    delete from public.reports;
    delete from public.quota_snapshots;
    delete from public.quota_weeks;
end;
$$;

grant execute on all functions in schema pg_temp to anon, authenticated;

select tests.add_member('ana') as ana_id \gset
select tests.add_member('bob') as bob_id \gset
select tests.add_member('leo') as leo_id \gset
select tests.add_member('mia') as mia_id \gset
select tests.add_device('ana') as ana_key \gset
select tests.add_device('bob') as bob_key \gset
select tests.add_device('leo') as leo_key \gset
select tests.add_device('mia') as mia_key \gset

select pg_temp.spend(:'ana_key', 4000000, '2025-03-10T12:00:00Z');
select pg_temp.spend(:'bob_key', 1500000, '2025-03-11T12:00:00Z', 'claude-sonnet-5-5');
select pg_temp.spend(:'leo_key', 500000, '2025-03-12T12:00:00Z', 'claude-sonnet-5-5');
select is(
    pg_temp.parts('2025-03-01'),
    '[
        {"name": "ana", "cost_share": 0.6}, {"name": "bob", "cost_share": 0.3},
        {"name": "leo", "cost_share": 0.1}, {"name": "mia", "cost_share": 0}
    ]',
    'Who used the most: costs of 6, 3, 1 and 0 are parts of 60%, 30%, 10% and 0%'
);
select is(
    pg_temp.read_by('bob', 'select * from public.month_members where name = ''ana'''),
    jsonb_build_array(jsonb_build_object(
        'month', '2025-03-01', 'member_id', :'ana_id', 'name', 'ana',
        'cost_share', 0.6, 'points_given', 0, 'points_received', 0
    )),
    'A member reads another member''s month'
);

select pg_temp.start_over();
select pg_temp.spend(:'ana_key', 1000, '2025-03-10T12:00:00Z');
select pg_temp.spend(:'bob_key', 1000, '2025-03-10T12:00:00Z');
select pg_temp.spend(:'leo_key', 1000, '2025-03-10T12:00:00Z');
select is(
    pg_temp.parts('2025-03-01'),
    '[
        {"name": "ana", "cost_share": 0.333333}, {"name": "bob", "cost_share": 0.333333},
        {"name": "leo", "cost_share": 0.333333}, {"name": "mia", "cost_share": 0}
    ]',
    'Parts are rounded to six decimals'
);
update public.members set active = false where id = :'leo_id';
select is(
    pg_temp.parts('2025-03-01'),
    '[
        {"name": "ana", "cost_share": 0.333333}, {"name": "bob", "cost_share": 0.333333},
        {"name": "mia", "cost_share": 0}
    ]',
    'A member who left has no row, and their use still counts in the family''s cost'
);
update public.members set active = true where id = :'leo_id';

select pg_temp.start_over();
select pg_temp.spend(:'ana_key', 1000, '2025-04-10T12:00:00Z', 'mystery-model');
select pg_temp.spend(:'bob_key', 0, '2025-05-10T12:00:00Z');
select is(
    pg_temp.parts('2025-04-01') || pg_temp.parts('2025-05-01'),
    '[
        {"name": "ana", "cost_share": 0}, {"name": "bob", "cost_share": 0},
        {"name": "leo", "cost_share": 0}, {"name": "mia", "cost_share": 0},
        {"name": "ana", "cost_share": 0}, {"name": "bob", "cost_share": 0},
        {"name": "leo", "cost_share": 0}, {"name": "mia", "cost_share": 0}
    ]',
    'A month whose use has no price or costs nothing gives everyone 0%'
);

select pg_temp.start_over();
select pg_temp.spend(:'ana_key', 1000, '2025-01-01T03:00:00Z');
select pg_temp.spend(:'bob_key', 1000, '2025-01-01T05:00:00Z');
select is(
    pg_temp.read_by('ana', 'select month, name, cost_share from public.month_members
        where name in (''ana'', ''bob'') order by month, name'),
    '[
        {"month": "2024-12-01", "name": "ana", "cost_share": 1},
        {"month": "2024-12-01", "name": "bob", "cost_share": 0},
        {"month": "2025-01-01", "name": "ana", "cost_share": 0},
        {"month": "2025-01-01", "name": "bob", "cost_share": 1}
    ]',
    'The edge of a month: January 1 at 03:00 UTC counts in December'
);

select pg_temp.start_over();
select pg_temp.add_week('gemini', '2025-01-01T03:00:00Z', 0.5);
select pg_temp.spend(:'ana_key', 1000, '2025-01-01T03:00:00Z');
select pg_temp.add_gift('bob', 'ana', 4, '2025-01-01T03:00:00Z');
set local time zone 'Asia/Tokyo';
select is(
    pg_temp.read_by('ana', 'select month, points_given from public.month_members
        where name = ''ana''')
        || pg_temp.weeks()
        || pg_temp.verdicts(),
    '[
        {"month": "2024-12-01", "points_given": 4},
        {"month": "2024-12-01", "quota_group": "gemini", "weeks": 1, "weeks_at_limit": 0, "peak_used": 0.5},
        {"month": "2024-12-01", "verdict": "not_enough_data"}
    ]',
    'The edge of a month: months are Bogota''s in a session in another time zone'
);
set local time zone 'UTC';

select pg_temp.start_over();
select pg_temp.add_week('gemini', '2025-03-07T12:00:00Z', null);
select pg_temp.spend(:'ana_key', 1000, '2025-03-10T12:00:00Z');
select pg_temp.add_gift('bob', 'ana', 5, '2025-03-05T12:00:00Z');
select pg_temp.add_gift('leo', 'ana', 3, '2025-03-20T12:00:00Z');
select pg_temp.add_gift('ana', 'mia', 2, '2025-03-25T12:00:00Z');
select is(
    pg_temp.points('2025-03-01'),
    '[
        {"name": "ana", "points_given": 8, "points_received": 2},
        {"name": "bob", "points_given": 0, "points_received": 5},
        {"name": "leo", "points_given": 0, "points_received": 3},
        {"name": "mia", "points_given": 2, "points_received": 0}
    ]',
    'Points given and received: 5 and 3 given and 2 received show as 8 and 2'
);
select pg_temp.add_gift('bob', 'ana', 7, '2025-03-15T12:00:00Z', 'declined');
select pg_temp.add_gift('bob', 'ana', 7, null, 'canceled');
select pg_temp.add_gift('bob', 'ana', 7, null, 'pending');
select is(
    pg_temp.points('2025-03-01') -> 0,
    '{"name": "ana", "points_given": 8, "points_received": 2}',
    'Requests that weren''t accepted: declined, canceled and pending ones don''t count'
);
select pg_temp.spend(:'ana_key', 1000, '2025-04-10T12:00:00Z');
select pg_temp.add_gift('bob', 'ana', 6, '2025-04-01T04:00:00Z');
select pg_temp.add_gift('bob', 'ana', 9, '2025-04-01T06:00:00Z');
select is(
    jsonb_build_array(pg_temp.points('2025-03-01') -> 0, pg_temp.points('2025-04-01') -> 0),
    '[
        {"name": "ana", "points_given": 14, "points_received": 2},
        {"name": "ana", "points_given": 9, "points_received": 0}
    ]',
    'A gift counts in the month it was accepted, by Bogota time'
);

select pg_temp.start_over();
select pg_temp.add_week('gemini', '2025-03-07T12:00:00Z', 0.5);
select pg_temp.add_week('gemini', '2025-03-14T12:00:00Z', 0.4);
select pg_temp.add_week('gemini', '2025-03-21T12:00:00Z', 0.01);
select pg_temp.add_week('gemini', '2025-03-28T12:00:00Z', 0.3);
select is(
    pg_temp.weeks(),
    '[{"month": "2025-03-01", "quota_group": "gemini", "weeks": 4, "weeks_at_limit": 1, "peak_used": 0.99}]',
    'A week that reached the limit: four weeks and one at the limit'
);

select pg_temp.start_over();
select pg_temp.add_week('gemini', '2025-03-07T12:00:00Z', 0.0101);
select pg_temp.add_week('claude_gpt', '2025-03-07T12:00:00Z', 0.01);
select pg_temp.add_reading('claude_gpt', '2025-03-06T12:00:00Z', 0.8);
select pg_temp.add_week('claude_gpt', '2025-03-14T12:00:00Z', null);
select is(
    pg_temp.weeks(),
    '[
        {"month": "2025-03-01", "quota_group": "claude_gpt", "weeks": 1, "weeks_at_limit": 1, "peak_used": 0.99},
        {"month": "2025-03-01", "quota_group": "gemini", "weeks": 1, "weeks_at_limit": 0, "peak_used": 0.9899}
    ]',
    'The lowest reading decides the limit, and a week nobody read isn''t counted'
);

select pg_temp.start_over();
select pg_temp.add_week('gemini', '2025-02-03T12:00:00Z', 0.7);
select pg_temp.add_week('gemini', '2025-02-06T12:00:00Z', 0.9);
select is(
    pg_temp.weeks(),
    '[
        {"month": "2025-01-01", "quota_group": "gemini", "weeks": 1, "weeks_at_limit": 0, "peak_used": 0.3},
        {"month": "2025-02-01", "quota_group": "gemini", "weeks": 1, "weeks_at_limit": 0, "peak_used": 0.1}
    ]',
    'A week Google cut short counts in the month it ended, before its reset time'
);

select pg_temp.start_over();
select pg_temp.add_week('gemini', now() + interval '3 days', 0);
select pg_temp.add_week('claude_gpt', now() + interval '3 days', 0);
select is(pg_temp.weeks(), '[]', 'A week still running: it isn''t counted in any month');
select is(pg_temp.verdicts(), '[]', 'A week still running: it gives no month a verdict');
select pg_temp.spend(:'ana_key', 1000, now());
select is(
    pg_temp.verdicts(),
    jsonb_build_array(jsonb_build_object(
        'month', date_trunc('month', now() at time zone 'America/Bogota')::date,
        'verdict', 'not_enough_data'
    )),
    'The current month has a verdict once it has use'
);

select pg_temp.start_over();
select pg_temp.add_week('gemini', '2025-03-07T12:00:00Z', 0);
select pg_temp.add_week('gemini', '2025-03-14T12:00:00Z', 0.01);
select is(
    pg_temp.verdicts(),
    '[{"month": "2025-03-01", "verdict": "move_up"}]',
    'The plan is too small: two weeks of a group reached the limit'
);

select pg_temp.start_over();
select pg_temp.add_week('gemini', '2025-03-07T12:00:00Z', 0);
select pg_temp.add_week('gemini', '2025-03-14T12:00:00Z', 0.0101);
select pg_temp.add_week('claude_gpt', '2025-03-07T12:00:00Z', 0);
select pg_temp.add_week('claude_gpt', '2025-03-14T12:00:00Z', 0.5);
select is(
    pg_temp.verdicts(),
    '[{"month": "2025-03-01", "verdict": "stay"}]',
    'The plan is too small: one week at the limit in each group, or one just over 1% left, isn''t enough'
);

select pg_temp.start_over();
select pg_temp.add_week('gemini', '2025-03-07T12:00:00Z', 0.95);
select pg_temp.add_week('gemini', '2025-03-14T12:00:00Z', 0.8);
select pg_temp.add_week('claude_gpt', '2025-03-07T12:00:00Z', 0.9);
select is(
    pg_temp.verdicts(),
    '[{"month": "2025-03-01", "verdict": "move_down"}]',
    'The plan is too big: no week of either group used more than 20%'
);
select pg_temp.add_week('claude_gpt', '2025-03-14T12:00:00Z', 0.7999);
select is(
    pg_temp.verdicts(),
    '[{"month": "2025-03-01", "verdict": "stay"}]',
    'The plan is too big: a week that used just over 20% keeps the plan'
);

select pg_temp.start_over();
select pg_temp.add_week('gemini', '2025-03-07T12:00:00Z', 0.4);
select pg_temp.add_week('gemini', '2025-03-14T12:00:00Z', 0.9);
select is(
    pg_temp.verdicts(),
    '[{"month": "2025-03-01", "verdict": "stay"}]',
    'The plan fits: the highest used 60% and none reached the limit'
);

select pg_temp.start_over();
select pg_temp.add_week('gemini', '2025-03-07T12:00:00Z', 0);
select pg_temp.add_week('claude_gpt', '2025-03-07T12:00:00Z', 0.9);
select is(
    pg_temp.verdicts(),
    '[{"month": "2025-03-01", "verdict": "not_enough_data"}]',
    'Too few weeks: only one week of each group ended'
);
select pg_temp.spend(:'ana_key', 1000, '2025-04-10T12:00:00Z');
select is(
    pg_temp.verdicts(),
    '[
        {"month": "2025-03-01", "verdict": "not_enough_data"},
        {"month": "2025-04-01", "verdict": "not_enough_data"}
    ]',
    'Too few weeks: a month with use and no finished week has a verdict too'
);

select tests.sign_in_stranger();
select is(
    pg_temp.rows_of(
        $$select
            (select count(*) from public.month_members) as month_members,
            (select count(*) from public.month_weeks) as month_weeks,
            (select count(*) from public.month_verdicts) as month_verdicts$$
    ),
    '[{"month_members": 0, "month_weeks": 0, "month_verdicts": 0}]',
    'A stranger reads none of it'
);
select tests.sign_out();
set local role anon;
select throws_ok(
    'select * from public.' || hidden.name,
    '42501',
    null,
    'Without signing in, reading ' || hidden.name || ' is refused'
)
from (values ('month_members'), ('month_verdicts'), ('month_weeks')) as hidden (name)
order by hidden.name;
select tests.sign_out();

select * from finish();
rollback;
