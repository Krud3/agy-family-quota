begin;
select plan(44);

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

create function pg_temp.current_weeks()
returns jsonb
language sql
as $$
    select pg_temp.read_by('ana', $query$
        select quota_group, starts_at - now() as starts, ends_at - now() as ends
        from public.quota_weeks
        where (id, quota_group, ends_at) in (
            select week_id, quota_group, ends_at from public.week_shares
        )
        order by quota_group
    $query$);
$$;

create function pg_temp.used(quota_group text default 'gemini')
returns jsonb
language sql
as $$
    select pg_temp.read_by('ana', format(
        $query$select name, used from public.week_shares where quota_group = %L order by name$query$,
        used.quota_group
    ));
$$;

create function pg_temp.share_of(name text)
returns jsonb
language sql
as $$
    select pg_temp.read_by('ana', format(
        $query$select used, share, given, received, state
        from public.week_shares where quota_group = 'gemini' and name = %L$query$,
        share_of.name
    ));
$$;

create function pg_temp.status()
returns jsonb
language sql
as $$
    select pg_temp.read_by('ana', $query$
        select quota_group, quota_window, remaining,
            resets_at - now() as resets, read_at - now() as read
        from public.quota_status
        order by quota_group, quota_window
    $query$);
$$;

create function pg_temp.read_quota(
    key text,
    quota_group text,
    remaining numeric,
    resets_in interval,
    read_ago interval default '0',
    quota_window text default 'weekly'
)
returns void
language plpgsql
as $$
begin
    perform tests.report(key, quota => jsonb_build_object(
        'read_at', now() - read_ago,
        'limits', jsonb_build_array(jsonb_build_object(
            'group', quota_group,
            'window', quota_window,
            'remaining', remaining,
            'resets_at', now() + resets_in
        ))
    ));
end;
$$;

create function pg_temp.spend(
    key text,
    input_tokens int,
    ago interval default '0',
    model text default 'gemini-4-hydrogen'
)
returns void
language plpgsql
as $$
begin
    perform tests.report(key, jsonb_build_array(jsonb_build_object(
        'model', model,
        'used_at', now() - ago,
        'input_tokens', input_tokens,
        'cached_tokens', 0,
        'output_tokens', 0
    )));
end;
$$;

create function pg_temp.add_gift(
    requester text,
    giver text,
    points int,
    status text default 'accepted',
    week_ends_in interval default '6 days'
)
returns void
language plpgsql
as $$
begin
    insert into public.gifts (requester_id, giver_id, week_id, points, status, answered_at)
    select requesters.id, givers.id, quota_weeks.id, points, status,
        case when status <> 'pending' then now() end
    from public.members as requesters, public.members as givers, public.quota_weeks
    where requesters.name = requester
        and givers.name = giver
        and quota_weeks.quota_group = 'gemini'
        and quota_weeks.ends_at = now() + week_ends_in;
    if not found then
        raise exception 'There is no such week or member';
    end if;
exception when undefined_table then
    raise warning '%', sqlerrm;
end;
$$;

create function pg_temp.start_over()
returns void
language plpgsql
as $$
begin
    if to_regclass('public.gifts') is not null then
        delete from public.gifts;
    end if;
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

select pg_temp.read_quota(:'ana_key', 'gemini', 0.97, '6 days');
select is(
    pg_temp.current_weeks(),
    '[{"quota_group": "gemini", "starts": "-1 days", "ends": "6 days"}]',
    'A week starts: it runs for the seven days that end at the reset time'
);

select pg_temp.start_over();
select pg_temp.read_quota(:'ana_key', 'gemini', 1, '6 days');
select is(pg_temp.current_weeks(), '[]', 'An unused quota: the group has no current week');

select pg_temp.start_over();
select pg_temp.read_quota(:'ana_key', 'gemini', 0.9, '-1 day', '2 days');
select is(pg_temp.current_weeks(), '[]', 'A week that ended is no longer the current one');

select pg_temp.start_over();
select pg_temp.read_quota(:'ana_key', 'gemini', 0.97, '6 days', '1 hour');
select pg_temp.read_quota(:'bob_key', 'gemini', 0.95, '6 days 59 minutes');
select pg_temp.spend(:'ana_key', 1000);
select is(
    pg_temp.current_weeks(),
    '[{"quota_group": "gemini", "starts": "-1 days", "ends": "6 days"}]',
    'Small differences in the reset time: there is a single week'
);
select is(
    pg_temp.share_of('ana') #> '{0,used}',
    '0.05',
    'Small differences in the reset time: the last reading counts in that week'
);

select pg_temp.start_over();
select pg_temp.read_quota(:'ana_key', 'gemini', 0.6, '1 day', '5 days 12 hours');
select pg_temp.spend(:'ana_key', 1000, '5 days 12 hours');
select is(
    pg_temp.share_of('ana') #> '{0,used}',
    '0.4',
    'Google resets early: until then the first week is the current one'
);
select pg_temp.read_quota(:'ana_key', 'gemini', 0.9, '2 days');
select pg_temp.spend(:'bob_key', 1000);
select is(
    pg_temp.current_weeks(),
    '[{"quota_group": "gemini", "starts": "-5 days", "ends": "2 days"}]',
    'Google resets early: the new week becomes the current one'
);
select is(
    pg_temp.used(),
    '[
        {"name": "ana", "used": 0}, {"name": "bob", "used": 0.1},
        {"name": "leo", "used": 0}, {"name": "mia", "used": 0}
    ]',
    'Google resets early: the use from before stays in the old week'
);

select pg_temp.start_over();
select pg_temp.read_quota(:'ana_key', 'gemini', 0.9, '6 days', '2 days');
select pg_temp.spend(:'ana_key', 1000);
select is(
    pg_temp.share_of('ana'),
    '[{"used": 0, "share": 0.25, "given": 0, "received": 0, "state": "ok"}]',
    'A week whose only reading is from before it started: nobody used anything yet'
);

select pg_temp.start_over();
select pg_temp.read_quota(:'ana_key', 'gemini', 0.9, '6 days');
select pg_temp.read_quota(:'ana_key', 'claude_gpt', 0.6, '3 days');
select pg_temp.spend(:'ana_key', 1000);
select pg_temp.spend(:'bob_key', 1000, model => 'claude-sonnet-5-5');
select is(
    pg_temp.current_weeks(),
    '[
        {"quota_group": "claude_gpt", "starts": "-4 days", "ends": "3 days"},
        {"quota_group": "gemini", "starts": "-1 days", "ends": "6 days"}
    ]',
    'The groups reset at different times: each has its own current week'
);
select is(
    pg_temp.used('gemini'),
    '[
        {"name": "ana", "used": 0.1}, {"name": "bob", "used": 0},
        {"name": "leo", "used": 0}, {"name": "mia", "used": 0}
    ]',
    'The groups reset at different times: gemini counts only its own use and quota'
);
select is(
    pg_temp.used('claude_gpt'),
    '[
        {"name": "ana", "used": 0}, {"name": "bob", "used": 0.4},
        {"name": "leo", "used": 0}, {"name": "mia", "used": 0}
    ]',
    'The groups reset at different times: claude_gpt counts only its own use and quota'
);

select pg_temp.start_over();
select pg_temp.read_quota(:'ana_key', 'gemini', 0.6, '6 days');
select pg_temp.spend(:'ana_key', 1500, model => 'gemini-4-neon');
select pg_temp.spend(:'bob_key', 400);
select pg_temp.spend(:'bob_key', 600);
select is(
    pg_temp.used(),
    '[
        {"name": "ana", "used": 0.3}, {"name": "bob", "used": 0.1},
        {"name": "leo", "used": 0}, {"name": "mia", "used": 0}
    ]',
    'Two members used the group: the family''s use is split by cost, not by tokens'
);
select is(
    pg_temp.share_of('leo'),
    '[{"used": 0, "share": 0.25, "given": 0, "received": 0, "state": "ok"}]',
    'A member who used nothing: they appear with 0% used'
);

select pg_temp.start_over();
select pg_temp.read_quota(:'ana_key', 'gemini', 0.6, '6 days');
select pg_temp.spend(:'ana_key', 1000, '2 days');
select pg_temp.spend(:'bob_key', 1000);
select is(
    pg_temp.used(),
    '[
        {"name": "ana", "used": 0}, {"name": "bob", "used": 0.4},
        {"name": "leo", "used": 0}, {"name": "mia", "used": 0}
    ]',
    'Use from the week before: it doesn''t count in the current week'
);

select pg_temp.start_over();
select pg_temp.spend(:'bob_key', 1000, '20 hours');
select pg_temp.read_quota(:'ana_key', 'gemini', 0.6, '6 days');
select is(
    pg_temp.share_of('bob') #> '{0,used}',
    '0.4',
    'Use from the current week that came before its first reading counts'
);
select pg_temp.spend(:'ana_key', 3000, '23 hours');
select is(
    pg_temp.used(),
    '[
        {"name": "ana", "used": 0.3}, {"name": "bob", "used": 0.1},
        {"name": "leo", "used": 0}, {"name": "mia", "used": 0}
    ]',
    'Use reported after the fact: it counts in the current week'
);

select pg_temp.start_over();
select pg_temp.read_quota(:'ana_key', 'gemini', 0.6, '6 days');
select is(
    pg_temp.used(),
    '[
        {"name": "ana", "used": 0}, {"name": "bob", "used": 0},
        {"name": "leo", "used": 0}, {"name": "mia", "used": 0}
    ]',
    'The quota is used but nobody reported tokens: every member appears with 0% used'
);
select is(
    pg_temp.status(),
    '[{
        "quota_group": "gemini", "quota_window": "weekly",
        "remaining": 0.6, "resets": "6 days", "read": "00:00:00"
    }]',
    'The quota is used but nobody reported tokens: the family''s use is still shown'
);
select pg_temp.spend(:'ana_key', 0);
select is(
    pg_temp.share_of('ana') #> '{0,used}',
    '0',
    'Use that costs nothing counts as 0% used'
);
select is(
    pg_temp.read_by('ana', 'select name, share from public.week_shares order by name'),
    '[
        {"name": "ana", "share": 0.25}, {"name": "bob", "share": 0.25},
        {"name": "leo", "share": 0.25}, {"name": "mia", "share": 0.25}
    ]',
    'Four members and no gifts: each share is 25%'
);

select pg_temp.start_over();
select pg_temp.read_quota(:'ana_key', 'gemini', 0.6, '-2 days', '3 days');
select pg_temp.read_quota(:'ana_key', 'gemini', 0.9, '6 days');
select pg_temp.add_gift('bob', 'ana', 5);
select is(
    pg_temp.share_of('ana'),
    '[{"used": 0, "share": 0.20, "given": 0.05, "received": 0, "state": "ok"}]',
    'With an accepted gift: the giver''s share is 20%'
);
select is(
    pg_temp.share_of('bob'),
    '[{"used": 0, "share": 0.30, "given": 0, "received": 0.05, "state": "ok"}]',
    'With an accepted gift: the receiver''s share is 30%'
);
select pg_temp.add_gift('bob', 'ana', 7, 'pending');
select pg_temp.add_gift('bob', 'ana', 7, 'declined');
select pg_temp.add_gift('bob', 'ana', 7, 'canceled');
select pg_temp.add_gift('bob', 'ana', 7, 'accepted', '-2 days');
select is(
    pg_temp.share_of('ana') || pg_temp.share_of('bob'),
    '[
        {"used": 0, "share": 0.20, "given": 0.05, "received": 0, "state": "ok"},
        {"used": 0, "share": 0.30, "given": 0, "received": 0.05, "state": "ok"}
    ]',
    'Gifts that weren''t accepted or are from another week don''t count'
);
select pg_temp.add_gift('leo', 'ana', 3);
select pg_temp.add_gift('ana', 'mia', 2);
select is(
    pg_temp.share_of('ana'),
    '[{"used": 0, "share": 0.19, "given": 0.08, "received": 0.02, "state": "ok"}]',
    'Several gifts add up'
);
select pg_temp.add_gift('leo', 'mia', 23);
select is(
    pg_temp.share_of('mia'),
    '[{"used": 0, "share": 0, "given": 0.25, "received": 0, "state": "ok"}]',
    'A member who gave their whole share and used nothing is ok'
);
select throws_ok(
    format(
        'insert into public.gifts (requester_id, giver_id, week_id, points)
        select %L, %L, id, 1 from public.quota_weeks where ends_at > now()',
        :'bob_id',
        :'ana_id'
    ),
    '23505',
    null,
    'A second pending request to the same member in the same week is refused'
);
select throws_ok(
    format(
        'insert into public.gifts (requester_id, giver_id, week_id, points)
        select %L, %L, id, %s from public.quota_weeks where ends_at > now()',
        :'leo_id',
        :'bob_id',
        invalid.points
    ),
    '23514',
    null,
    'A gift of ' || invalid.points || ' points is refused'
)
from (values (0), (26)) as invalid (points)
order by invalid.points;

select pg_temp.start_over();
select pg_temp.spend(:'ana_key', 1000);
select pg_temp.read_quota(:'ana_key', 'gemini', 0.81, '6 days');
select is(
    pg_temp.share_of('ana'),
    '[{"used": 0.19, "share": 0.25, "given": 0, "received": 0, "state": "ok"}]',
    'Below both: 19% of the weekly limit with a 25% share is ok'
);
select pg_temp.read_quota(:'ana_key', 'gemini', 0.8, '6 days');
select is(
    pg_temp.share_of('ana'),
    '[{"used": 0.20, "share": 0.25, "given": 0, "received": 0, "state": "near"}]',
    'Near the share: 20% of the weekly limit with a 25% share is near'
);
select pg_temp.read_quota(:'ana_key', 'gemini', 0.75, '6 days');
select is(
    pg_temp.share_of('ana'),
    '[{"used": 0.25, "share": 0.25, "given": 0, "received": 0, "state": "reached"}]',
    'At the share: 25% of the weekly limit with a 25% share is reached'
);
select pg_temp.add_gift('ana', 'bob', 5);
select is(
    pg_temp.share_of('ana'),
    '[{"used": 0.25, "share": 0.30, "given": 0, "received": 0.05, "state": "near"}]',
    'The state follows the share with its gifts'
);

select pg_temp.start_over();
select pg_temp.read_quota(:'ana_key', 'gemini', 0.9, '6 days');
select pg_temp.read_quota(:'ana_key', 'gemini', 0.7, '4 hours', '1 hour', '5h');
select pg_temp.read_quota(:'ana_key', 'claude_gpt', 0.4, '2 hours', '30 minutes', '5h');
select pg_temp.read_quota(:'ana_key', 'gemini', 0.8, '4 hours', '2 hours', '5h');
select pg_temp.spend(:'ana_key', 1000);
select is(
    pg_temp.status(),
    '[
        {
            "quota_group": "claude_gpt", "quota_window": "5h",
            "remaining": 0.4, "resets": "02:00:00", "read": "-00:30:00"
        },
        {
            "quota_group": "gemini", "quota_window": "5h",
            "remaining": 0.7, "resets": "04:00:00", "read": "-01:00:00"
        },
        {
            "quota_group": "gemini", "quota_window": "weekly",
            "remaining": 0.9, "resets": "6 days", "read": "00:00:00"
        }
    ]',
    'The 5-hour limit: a member reads what is left for the whole family'
);
select is(
    pg_temp.read_by('ana', 'select quota_group, name, used from public.week_shares order by name'),
    '[
        {"quota_group": "gemini", "name": "ana", "used": 0.1},
        {"quota_group": "gemini", "name": "bob", "used": 0},
        {"quota_group": "gemini", "name": "leo", "used": 0},
        {"quota_group": "gemini", "name": "mia", "used": 0}
    ]',
    'The 5-hour limit: it is never split between members'
);

select pg_temp.start_over();
select pg_temp.read_quota(:'ana_key', 'gemini', 0.3, '-1 hour', '2 hours', '5h');
select pg_temp.read_quota(:'ana_key', 'gemini', 0.6, '0', '3 hours');
select is(
    pg_temp.status(),
    '[
        {
            "quota_group": "gemini", "quota_window": "5h",
            "remaining": 1, "resets": null, "read": "-02:00:00"
        },
        {
            "quota_group": "gemini", "quota_window": "weekly",
            "remaining": 1, "resets": null, "read": "-03:00:00"
        }
    ]',
    'The reset time has passed: the limit is shown with 100% remaining and no reset time'
);

select pg_temp.start_over();
select pg_temp.read_quota(:'ana_key', 'gemini', 0.6, '6 days');
select pg_temp.spend(:'ana_key', 1000);
select pg_temp.spend(:'mia_key', 1000);
select is(
    pg_temp.read_by('bob', 'select member_id, name, used from public.week_shares order by name'),
    jsonb_build_array(
        jsonb_build_object('member_id', :'ana_id', 'name', 'ana', 'used', 0.2),
        jsonb_build_object('member_id', :'bob_id', 'name', 'bob', 'used', 0),
        jsonb_build_object('member_id', :'leo_id', 'name', 'leo', 'used', 0),
        jsonb_build_object('member_id', :'mia_id', 'name', 'mia', 'used', 0.2)
    ),
    'A member reads the family''s use: they get one row per active member'
);

select id as ana_device_id from public.devices where member_id = :'ana_id' \gset
select tests.sign_in('ana');
select public.revoke_device(:'ana_device_id');
select tests.sign_out();
select is(
    pg_temp.share_of('ana') #> '{0,used}',
    '0.2',
    'Use reported before revoking: it still counts for its member'
);

update public.members set active = false where id = :'mia_id';
select is(
    pg_temp.used(),
    '[{"name": "ana", "used": 0.2}, {"name": "bob", "used": 0}, {"name": "leo", "used": 0}]',
    'A member who left has no row, and their use still counts in the group''s cost'
);

select tests.add_device('ana') as ana_key \gset
select pg_temp.start_over();
select pg_temp.read_quota(:'ana_key', 'gemini', 0, '6 days');
select pg_temp.spend(:'ana_key', 1000);
select pg_temp.spend(:'bob_key', 1000);
select pg_temp.spend(:'leo_key', 1000);
select is(
    pg_temp.read_by('ana', 'select name, state from public.week_shares order by name'),
    '[
        {"name": "ana", "state": "reached"},
        {"name": "bob", "state": "reached"},
        {"name": "leo", "state": "reached"}
    ]',
    'Rounding doesn''t hide that each of three members used exactly their third'
);

select tests.sign_in_stranger();
select is(
    pg_temp.rows_of(
        $$select
            (select count(*) from public.week_shares) as week_shares,
            (select count(*) from public.quota_status) as quota_status,
            (select count(*) from public.gifts) as gifts$$
    ),
    '[{"week_shares": 0, "quota_status": 0, "gifts": 0}]',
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
from (values ('gifts'), ('quota_status'), ('week_shares')) as hidden (name)
order by hidden.name;
select tests.sign_out();

select * from finish();
rollback;
