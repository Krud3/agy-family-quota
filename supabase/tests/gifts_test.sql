begin;
select plan(57);

create function pg_temp.attempt(name text, statement text)
returns text
language plpgsql
as $$
declare
    outcome text := 'done';
begin
    perform tests.sign_in(name);
    begin
        execute statement;
    exception when others then
        outcome := sqlstate || ': ' || sqlerrm;
    end;
    perform tests.sign_out();
    return outcome;
end;
$$;

create function pg_temp.id_of(name text)
returns uuid
language sql
as $$
    select members.id from public.members where members.name = id_of.name;
$$;

create function pg_temp.ask(
    requester text, giver text, points int, quota_group text default 'gemini'
)
returns text
language sql
as $$
    select pg_temp.attempt(requester, format(
        'select public.request_gift(giver_id => %L, quota_group => %L, points => %L)',
        pg_temp.id_of(giver),
        ask.quota_group,
        ask.points
    ));
$$;

create function pg_temp.gift_id(requester text, points int)
returns uuid
language sql
as $$
    select gifts.id
    from public.gifts
    where gifts.requester_id = pg_temp.id_of(requester) and gifts.points = gift_id.points;
$$;

create function pg_temp.answer(name text, gift_id uuid, accept boolean)
returns text
language sql
as $$
    select pg_temp.attempt(name, format(
        'select public.answer_gift(gift_id => %L, accept => %L)', answer.gift_id, answer.accept
    ));
$$;

create function pg_temp.cancel(name text, gift_id uuid)
returns text
language sql
as $$
    select pg_temp.attempt(name, format(
        'select public.cancel_gift(gift_id => %L)', cancel.gift_id
    ));
$$;

create function pg_temp.gifts_and_shares()
returns jsonb
language plpgsql
as $$
declare
    found_state jsonb;
begin
    perform tests.sign_in('ana');
    select jsonb_build_object(
        'gifts', (
            select coalesce(
                jsonb_agg(
                    concat_ws(' ', requesters.name, 'asks', givers.name, gifts.points, gifts.status)
                    order by requesters.name, gifts.points
                ),
                '[]'
            )
            from public.gifts
            join public.members as requesters on requesters.id = gifts.requester_id
            join public.members as givers on givers.id = gifts.giver_id
        ),
        'shares', (
            select jsonb_object_agg(week_shares.name, week_shares.share)
            from public.week_shares
            where week_shares.quota_group = 'gemini'
        )
    )
    into found_state;
    perform tests.sign_out();
    return found_state;
end;
$$;

create function pg_temp.read_quota(
    key text, remaining numeric, resets_in interval default '6 days', quota_group text default 'gemini'
)
returns void
language plpgsql
as $$
begin
    perform tests.report(key, quota => jsonb_build_object(
        'read_at', now(),
        'limits', jsonb_build_array(jsonb_build_object(
            'group', quota_group,
            'window', 'weekly',
            'remaining', remaining,
            'resets_at', now() + resets_in
        ))
    ));
end;
$$;

create function pg_temp.spend(key text)
returns void
language plpgsql
as $$
begin
    perform tests.report(key, jsonb_build_array(jsonb_build_object(
        'model', 'gemini-4-hydrogen',
        'used_at', now(),
        'input_tokens', 1000,
        'cached_tokens', 0,
        'output_tokens', 0
    )));
end;
$$;

create function pg_temp.end_the_week()
returns void
language sql
as $$
    update public.quota_weeks
    set starts_at = starts_at - interval '7 days', ends_at = ends_at - interval '7 days';
$$;

create function pg_temp.start_over()
returns void
language sql
as $$
    delete from public.gifts;
    delete from public.usage;
    delete from public.reports;
    delete from public.quota_snapshots;
    delete from public.quota_weeks;
$$;

select tests.add_member(name) from (values ('ana'), ('bob'), ('leo'), ('mia')) as family (name);
select tests.add_device('ana') as ana_key \gset
select tests.add_device('bob') as bob_key \gset
select tests.add_device('leo') as leo_key \gset

select pg_temp.read_quota(:'ana_key', 0.9);
select is(pg_temp.ask('bob', 'ana', 5), 'done', 'A request: a member asks another for 5 points');
select is(
    pg_temp.gifts_and_shares(),
    '{
        "gifts": ["bob asks ana 5 pending"],
        "shares": {"ana": 0.25, "bob": 0.25, "leo": 0.25, "mia": 0.25}
    }',
    'A request: it is pending and no share changes'
);
select is(
    pg_temp.ask('bob', 'ana', 3),
    '22023: You already have a pending request with this member for this week',
    'A repeated request: refused'
);
select is(pg_temp.ask('bob', 'leo', 1), 'done', 'A request to another member isn''t a repeated one');
select is(pg_temp.ask('ana', 'bob', 25), 'done', 'A request the other way around, for the most points');
select pg_temp.read_quota(:'ana_key', 0.9, '3 days', 'claude_gpt');
select is(
    pg_temp.ask('bob', 'ana', 7, 'claude_gpt'),
    'done',
    'A request for the other group isn''t a repeated one'
);
select is(
    pg_temp.answer('ana', pg_temp.gift_id('bob', 7), true),
    'done',
    'A gift of the other group can be accepted'
);
select is(
    pg_temp.gifts_and_shares(),
    '{
        "gifts": [
            "ana asks bob 25 pending", "bob asks leo 1 pending",
            "bob asks ana 5 pending", "bob asks ana 7 accepted"
        ],
        "shares": {"ana": 0.25, "bob": 0.25, "leo": 0.25, "mia": 0.25}
    }',
    'A gift moves no points of the other group'
);

select is(
    pg_temp.ask('leo', 'leo', 5),
    '22023: You can''t ask yourself for points',
    'Asking oneself: refused'
);
select is(
    pg_temp.ask('leo', 'ana', invalid.points),
    '22023: Ask for 1 to 25 points',
    'Points out of range: refused when they are ' || coalesce(invalid.points::text, 'null')
)
from (values (0), (26), (-5), (null)) as invalid (points);
select is(
    pg_temp.ask('leo', 'ana', 5, invalid.quota_group),
    '22023: The quota group must be gemini or claude_gpt',
    'An unknown group: refused when it is ' || coalesce(invalid.quota_group, 'null')
)
from (values ('gpt'), (null)) as invalid (quota_group);
select is(
    pg_temp.attempt('leo', format(
        'select public.request_gift(%L, ''gemini'', 5)', invalid.giver_id
    )),
    '22023: Ask an active member of the family',
    'A giver who doesn''t exist: refused when it is ' || coalesce(invalid.giver_id, 'null')
)
from (values ('00000000-0000-0000-0000-000000000000'), (null)) as invalid (giver_id);
update public.members set active = false where name = 'mia';
select is(
    pg_temp.ask('leo', 'mia', 5),
    '22023: Ask an active member of the family',
    'A giver who left: refused'
);
select is(
    pg_temp.ask('mia', 'ana', 5),
    '42501: Only an active member can use gifts',
    'A member who left asks: refused'
);
update public.members set active = true where name = 'mia';

select pg_temp.start_over();
select is(
    pg_temp.ask('bob', 'ana', 5),
    '22023: This group has no current week',
    'No current week: refused'
);
select pg_temp.read_quota(:'ana_key', 0.9);
select pg_temp.end_the_week();
select is(
    pg_temp.ask('bob', 'ana', 5),
    '22023: This group has no current week',
    'No current week: refused when the last one ended'
);

select pg_temp.start_over();
select pg_temp.read_quota(:'ana_key', 0.9);
select pg_temp.ask('bob', 'ana', 5);
select is(
    pg_temp.answer(other.name, pg_temp.gift_id('bob', 5), other.accept),
    '42501: This request is not yours to answer',
    'Someone else answers: refused for ' || other.who
)
from (
    values ('leo', true, 'another member'), ('leo', false, 'another member who declines'),
        ('bob', true, 'who asked')
) as other (name, accept, who);
select is(
    pg_temp.answer('ana', invalid.gift_id, true),
    '42501: This request is not yours to answer',
    'Answering a request that doesn''t exist: refused as someone else''s'
)
from (values ('00000000-0000-0000-0000-000000000000'::uuid), (null)) as invalid (gift_id);
select is(
    pg_temp.answer('ana', pg_temp.gift_id('bob', 5), null),
    '22023: Say whether you accept or decline',
    'An answer that is null: refused'
);
select is(
    pg_temp.answer('ana', pg_temp.gift_id('bob', 5), true),
    'done',
    'Accepting: the member who was asked accepts 5 points'
);
select is(
    pg_temp.gifts_and_shares(),
    '{
        "gifts": ["bob asks ana 5 accepted"],
        "shares": {"ana": 0.20, "bob": 0.30, "leo": 0.25, "mia": 0.25}
    }',
    'Accepting: 5 points move from one share to the other'
);
select is(
    pg_temp.answer('ana', pg_temp.gift_id('bob', 5), again.accept),
    '22023: This request is already closed',
    'Answering twice: refused after accepting, when the second answer is ' || again.accept
)
from (values (true), (false)) as again (accept);
select is(
    pg_temp.cancel('bob', pg_temp.gift_id('bob', 5)),
    '22023: This request is already closed',
    'Canceling an accepted gift: refused'
);
select is(
    pg_temp.ask('bob', 'ana', 4),
    'done',
    'An answered request doesn''t stop a new one to the same member'
);

select is(
    pg_temp.answer('ana', pg_temp.gift_id('bob', 4), false),
    'done',
    'Declining: the member who was asked declines'
);
select is(
    pg_temp.gifts_and_shares(),
    '{
        "gifts": ["bob asks ana 4 declined", "bob asks ana 5 accepted"],
        "shares": {"ana": 0.20, "bob": 0.30, "leo": 0.25, "mia": 0.25}
    }',
    'Declining: the request is closed and no share changes'
);
select is(
    pg_temp.answer('ana', pg_temp.gift_id('bob', 4), true),
    '22023: This request is already closed',
    'Answering twice: refused after declining'
);

select pg_temp.start_over();
select pg_temp.read_quota(:'ana_key', 0.9);
select pg_temp.ask('bob', 'ana', 5);
select is(
    pg_temp.cancel(other.name, pg_temp.gift_id('bob', 5)),
    '42501: This request is not yours to cancel',
    'Someone else cancels: refused for ' || other.name
)
from (values ('ana'), ('leo')) as other (name);
select is(
    pg_temp.cancel('bob', pg_temp.gift_id('bob', 5)),
    'done',
    'Canceling: the member who asked cancels'
);
select is(
    pg_temp.answer('ana', pg_temp.gift_id('bob', 5), true),
    '22023: This request is already closed',
    'Canceling: it can no longer be accepted'
);

select pg_temp.start_over();
select pg_temp.read_quota(:'ana_key', 0.9);
select pg_temp.ask('bob', 'ana', 5);
select pg_temp.end_the_week();
select is(
    pg_temp.answer('ana', pg_temp.gift_id('bob', 5), late.accept),
    '22023: The week of this request is over',
    'The week is over: refused when the answer is ' || late.accept
)
from (values (true), (false)) as late (accept);
select is(
    pg_temp.cancel('bob', pg_temp.gift_id('bob', 5)),
    'done',
    'A pending request can be canceled after its week'
);

select pg_temp.start_over();
select pg_temp.read_quota(:'ana_key', 0.9, '1 day');
select pg_temp.ask('bob', 'ana', 5);
select pg_temp.read_quota(:'ana_key', 0.9, '2 days');
select is(
    pg_temp.answer('ana', pg_temp.gift_id('bob', 5), true),
    '22023: The week of this request is over',
    'The week is over: refused when Google reset the quota early'
);

select pg_temp.start_over();
select pg_temp.spend(:'ana_key');
select pg_temp.read_quota(:'ana_key', 0.78);
select pg_temp.ask('bob', 'ana', 5);
select is(
    pg_temp.answer('ana', pg_temp.gift_id('bob', 5), true),
    '22023: You don''t have that many points left',
    'More than what is left: refused with 22% used of a 25% share'
);
select is(
    pg_temp.gifts_and_shares(),
    '{
        "gifts": ["bob asks ana 5 pending"],
        "shares": {"ana": 0.25, "bob": 0.25, "leo": 0.25, "mia": 0.25}
    }',
    'More than what is left: the request stays pending'
);

select pg_temp.start_over();
select pg_temp.spend(:'ana_key');
select pg_temp.read_quota(:'ana_key', 0.81);
select pg_temp.ask('bob', 'ana', 5);
select pg_temp.ask('leo', 'ana', 5);
select pg_temp.ask('mia', 'ana', 1);
select is(
    array[
        pg_temp.answer('ana', pg_temp.gift_id('bob', 5), true),
        pg_temp.answer('ana', pg_temp.gift_id('leo', 5), true),
        pg_temp.answer('ana', pg_temp.gift_id('mia', 1), true)
    ],
    array['done', '22023: You don''t have that many points left', 'done'],
    'Two gifts that don''t both fit: the second is refused, and one for exactly what is left is not'
);

select pg_temp.start_over();
select pg_temp.read_quota(:'ana_key', 0.9);
select pg_temp.ask('mia', 'ana', 5);
select pg_temp.ask('bob', 'mia', 6);
update public.members set active = false where name = 'mia';
select is(
    pg_temp.answer('ana', pg_temp.gift_id('mia', 5), true),
    '22023: The member who asked is no longer active',
    'The member who asked left: accepting is refused'
);
select is(
    array[
        pg_temp.answer('mia', pg_temp.gift_id('bob', 6), true),
        pg_temp.cancel('mia', pg_temp.gift_id('mia', 5))
    ],
    array[
        '42501: Only an active member can use gifts', '42501: Only an active member can use gifts'
    ],
    'A member who left answers or cancels: refused'
);

select pg_temp.start_over();
select pg_temp.spend(key) from (values (:'ana_key'), (:'bob_key'), (:'leo_key')) as used (key);
select pg_temp.read_quota(:'ana_key', 0.75);
select pg_temp.ask('bob', 'ana', 25);
select is(
    pg_temp.answer('ana', pg_temp.gift_id('bob', 25), true),
    'done',
    'With three members, a gift of exactly what is left is accepted'
);

select pg_temp.start_over();
update public.members set active = true where name = 'mia';
select tests.add_member(name) from (values ('pia'), ('teo')) as newcomers (name);
select pg_temp.spend(tests.add_device(members.name)) from public.members;
select pg_temp.read_quota(:'ana_key', 0.3);
select pg_temp.ask('bob', 'ana', 5);
select is(
    pg_temp.answer('ana', pg_temp.gift_id('bob', 5), true),
    'done',
    'With six members, rounding what was used doesn''t refuse a gift of exactly what is left'
);

select tests.sign_in_stranger();
select throws_ok(
    'select ' || operation.call,
    '42501',
    'Only an active member can use gifts',
    'A stranger calls ' || operation.call || ': refused'
)
from (
    values ('public.request_gift(null, ''gemini'', 5)'),
        ('public.answer_gift(null, true)'),
        ('public.cancel_gift(null)')
) as operation (call);
select tests.sign_out();
set local role anon;
select throws_ok(
    'select ' || operation.call,
    '42501',
    'permission denied for function ' || operation.name,
    'Without signing in, ' || operation.name || ' is refused'
)
from (
    values ('request_gift', 'public.request_gift(null, ''gemini'', 5)'),
        ('answer_gift', 'public.answer_gift(null, true)'),
        ('cancel_gift', 'public.cancel_gift(null)')
) as operation (name, call);
select tests.sign_out();

select * from finish();
rollback;
