begin;
select plan(112);

create function pg_temp.use(
    model text,
    used_at text,
    input_tokens numeric default 1,
    cached_tokens numeric default 0,
    output_tokens numeric default 0
)
returns jsonb
language sql
as $$
    select to_jsonb(entry)
    from (select model, used_at, input_tokens, cached_tokens, output_tokens) as entry;
$$;

create function pg_temp.reading(
    read_at text, quota_group text, quota_window text, remaining numeric, resets_at text
)
returns jsonb
language sql
as $$
    select jsonb_build_object(
        'read_at', read_at,
        'limits', jsonb_build_array(jsonb_build_object(
            'group', quota_group,
            'window', quota_window,
            'remaining', remaining,
            'resets_at', resets_at
        ))
    );
$$;

create function pg_temp.send(key text, usage jsonb, quota jsonb default null)
returns void
language plpgsql
as $$
begin
    perform tests.report(key, usage, quota);
exception when undefined_function then
    raise warning '%', sqlerrm;
end;
$$;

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

create function pg_temp.uses_of(model text)
returns jsonb
language sql
as $$
    select pg_temp.rows_of(format(
        $query$select members.name, usage.input_tokens as input,
            usage.cached_tokens as cached, usage.output_tokens as output
        from public.usage
        join public.devices on devices.id = usage.device_id
        join public.members on members.id = devices.member_id
        where usage.model = %L
        order by members.name, usage.input_tokens$query$,
        uses_of.model
    ));
$$;

create function pg_temp.last_quota(quota_group text, quota_window text)
returns jsonb
language sql
as $$
    select pg_temp.rows_of(format(
        $query$select remaining, to_char(read_at, 'MM-DD HH24:MI') as read_at,
            to_char(resets_at, 'MM-DD HH24:MI') as resets_at
        from public.quota_snapshots
        where quota_group = %L and quota_window = %L
        order by quota_snapshots.read_at desc
        limit 1$query$,
        last_quota.quota_group,
        last_quota.quota_window
    ));
$$;

create function pg_temp.weeks_ending_in(month text)
returns jsonb
language sql
as $$
    select pg_temp.rows_of(format(
        $query$select quota_group, to_char(starts_at, 'MM-DD HH24:MI:SS') as starts_at,
            to_char(ends_at, 'MM-DD HH24:MI:SS') as ends_at
        from public.quota_weeks
        where to_char(ends_at, 'YYYY-MM') = %L
        order by quota_weeks.ends_at, quota_group$query$,
        weeks_ending_in.month
    ));
$$;

grant execute on all functions in schema pg_temp to anon, authenticated;

select tests.add_member('ana') as ana_id \gset
select tests.add_member('bob') as bob_id \gset
select tests.add_member('leo') as leo_id \gset
select tests.add_device('ana') as ana_key \gset
select tests.add_device('bob') as bob_key \gset
select tests.add_device('leo') as leo_key \gset

set local role anon;
select is(
    pg_temp.rows_of(format(
        'select tests.report(%L, %L) as answer',
        :'ana_key',
        jsonb_build_array(pg_temp.use('valid-model', '2026-01-05T10:00:00Z', 1200, 18000, 300))
    )),
    '[{"answer": {"warnings": []}}]',
    'A valid key: anon reports with it and gets an answer'
);
select tests.sign_out();
select is(
    pg_temp.uses_of('valid-model'),
    '[{"name": "ana", "input": 1200, "cached": 18000, "output": 300}]',
    'A valid key: the use is stored for its device'
);
select is(
    pg_temp.rows_of($$select used_at = '2026-01-05T10:00:00Z' as same from public.usage where model = 'valid-model'$$),
    '[{"same": true}]',
    'A valid key: the time of use is stored'
);

set local role anon;
select throws_ok(
    format(
        'select tests.report(%L, %L, %L)',
        invalid.key,
        jsonb_build_array(pg_temp.use('intruder-model', '2026-01-05T10:00:00Z')),
        pg_temp.reading('2026-01-05T10:00:00Z', 'gemini', 'weekly', 0.5, '2026-01-10T00:00:00Z')
    ),
    '28000',
    'The device key is not valid',
    'An unknown key: refused when it is ' || invalid.what
)
from (
    values
        (1, 'afq_' || repeat('0', 64), 'no device''s'),
        (2, '', 'empty'),
        (3, null, 'null')
) as invalid (position, key, what)
order by invalid.position;
select throws_ok(
    $$select public.report_usage('afq_unknown', '{}')$$,
    '28000',
    'The device key is not valid',
    'An unknown key: refused before looking at the report'
);
select tests.sign_out();

set local role anon;
select is(
    pg_temp.rows_of(format(
        'select tests.report(%L, %L) as answer',
        :'leo_key',
        jsonb_build_array(pg_temp.use('trusted-model', '2026-01-05T10:00:00Z'))
    )),
    '[{"answer": {"warnings": []}}]',
    'A revoked device: its key worked before'
);
select tests.sign_out();
select id as leo_device_id from public.devices where member_id = :'leo_id' \gset
select tests.sign_in('leo');
select public.revoke_device(:'leo_device_id');
select tests.sign_out();
set local role anon;
select throws_ok(
    format(
        'select tests.report(%L, %L)',
        :'leo_key',
        jsonb_build_array(pg_temp.use('intruder-model', '2026-01-05T10:00:00Z'))
    ),
    '28000',
    'The device key is not valid',
    'Revoking a device: its key stops working. A revoked device: refused'
);
select tests.sign_out();

select tests.add_member('mia') as mia_id \gset
select tests.add_device('mia') as mia_key \gset
set local role anon;
select is(
    pg_temp.rows_of(format(
        'select tests.report(%L, %L) as answer',
        :'mia_key',
        jsonb_build_array(pg_temp.use('trusted-model', '2026-01-05T10:00:00Z'))
    )),
    '[{"answer": {"warnings": []}}]',
    'A device of a member who left: its key worked before'
);
select tests.sign_out();
update public.members set active = false where id = :'mia_id';
set local role anon;
select throws_ok(
    format(
        'select tests.report(%L, %L)',
        :'mia_key',
        jsonb_build_array(pg_temp.use('intruder-model', '2026-01-05T10:00:00Z'))
    ),
    '28000',
    'The device key is not valid',
    'A device of a member who left: refused'
);
select tests.sign_out();
select is(
    pg_temp.uses_of('intruder-model'),
    '[]',
    'An unknown key, A revoked device, A device of a member who left: no use is stored'
);
select is(
    pg_temp.last_quota('gemini', 'weekly'),
    '[]',
    'An unknown key: no quota is stored'
);

select pg_temp.send(:'ana_key', jsonb_build_array(
    pg_temp.use('first-model', '2026-01-05T10:00:00Z', 10, 20, 30),
    pg_temp.use('second-model', '2026-01-05T10:00:00Z', 1, 2, 3)
));
select is(
    pg_temp.uses_of('first-model') || pg_temp.uses_of('second-model'),
    '[
        {"name": "ana", "input": 10, "cached": 20, "output": 30},
        {"name": "ana", "input": 1, "cached": 2, "output": 3}
    ]',
    'Two models in one report: each one''s tokens are stored separately'
);
select pg_temp.send(:'ana_key', jsonb_build_array(
    pg_temp.use('twice-model', '2026-01-05T10:00:00Z', 5),
    pg_temp.use('twice-model', '2026-01-05T10:00:00Z', 5),
    pg_temp.use('twice-model', '2026-01-05T10:01:00Z', 7)
));
select is(
    pg_temp.uses_of('twice-model'),
    '[
        {"name": "ana", "input": 5, "cached": 0, "output": 0},
        {"name": "ana", "input": 5, "cached": 0, "output": 0},
        {"name": "ana", "input": 7, "cached": 0, "output": 0}
    ]',
    'A model used several times in one report counts each time'
);

select throws_ok(
    format(
        'select tests.report(%L, %L, %L)',
        :'ana_key',
        jsonb_build_array(
            pg_temp.use('negative-model', '2026-01-05T10:00:00Z', 5),
            pg_temp.use('negative-model', '2026-01-05T10:00:00Z', -1)
        ),
        pg_temp.reading('2026-01-05T10:00:00Z', 'gemini', 'weekly', 0.5, '2026-01-10T00:00:00Z')
    ),
    '22023',
    null,
    'Negative tokens: refused'
);
select is(
    pg_temp.uses_of('negative-model') || pg_temp.last_quota('gemini', 'weekly'),
    '[]',
    'Negative tokens: nothing is stored, not even the valid part'
);

select to_char(now() + interval '1 day', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as tomorrow,
    to_char(now() + interval '1 hour', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as in_an_hour \gset
select pg_temp.send(
    :'ana_key',
    jsonb_build_array(pg_temp.use('future-model', :'tomorrow')),
    pg_temp.reading(:'tomorrow', 'claude_gpt', '5h', 0.7, :'in_an_hour')
);
select is(
    pg_temp.rows_of($$select used_at = now() as is_now from public.usage where model = 'future-model'$$),
    '[{"is_now": true}]',
    'A time in the future: the use is stored with the server''s time'
);
select is(
    pg_temp.rows_of(
        $$select read_at = now() as is_now from public.quota_snapshots
        where quota_group = 'claude_gpt' and quota_window = '5h'$$
    ),
    '[{"is_now": true}]',
    'A time in the future: the quota is stored with the server''s time'
);

select jsonb_build_object(
    'report_id', '11111111-1111-4111-8111-111111111111',
    'usage', jsonb_build_array(pg_temp.use('repeated-model', '2026-01-05T10:00:00Z', 40))
) as repeated \gset
select is(
    pg_temp.rows_of(format('select public.report_usage(%L, %L) as answer', :'ana_key', :'repeated')),
    '[{"answer": {"warnings": []}}]',
    'The same report arrives twice: the first is accepted'
);
select is(
    pg_temp.rows_of(format('select public.report_usage(%L, %L) as answer', :'ana_key', :'repeated')),
    '[{"answer": {"warnings": []}}]',
    'The same report arrives twice: the second is accepted too'
);
select is(
    pg_temp.uses_of('repeated-model'),
    '[{"name": "ana", "input": 40, "cached": 0, "output": 0}]',
    'The same report arrives twice: its tokens count once'
);
select is(
    pg_temp.rows_of(format('select public.report_usage(%L, %L) as answer', :'bob_key', :'repeated')),
    '[{"answer": {"warnings": []}}]',
    'Another device can choose the same identifier'
);
select is(
    pg_temp.uses_of('repeated-model'),
    '[
        {"name": "ana", "input": 40, "cached": 0, "output": 0},
        {"name": "bob", "input": 40, "cached": 0, "output": 0}
    ]',
    'The same identifier from another device counts for that device'
);

select pg_temp.send(
    :'ana_key', '[]',
    pg_temp.reading('2026-01-05T10:00:00Z', 'gemini', 'weekly', 0.8, '2026-01-10T00:00:00Z')
);
select is(
    pg_temp.last_quota('gemini', 'weekly'),
    '[{"remaining": 0.8, "read_at": "01-05 10:00", "resets_at": "01-10 00:00"}]',
    'A report with only the quota: the quota is updated'
);
select pg_temp.send(
    :'bob_key', '[]',
    pg_temp.reading('2026-01-05T12:00:00Z', 'gemini', 'weekly', 0.75, '2026-01-10T00:00:00Z')
);
select is(
    pg_temp.last_quota('gemini', 'weekly'),
    '[{"remaining": 0.75, "read_at": "01-05 12:00", "resets_at": "01-10 00:00"}]',
    'A report with only the quota: a later one from another device replaces it'
);

select pg_temp.send(:'ana_key', jsonb_build_array(pg_temp.use('no-quota-model', '2026-01-05T13:00:00Z', 9)));
select is(
    pg_temp.uses_of('no-quota-model'),
    '[{"name": "ana", "input": 9, "cached": 0, "output": 0}]',
    'A report without the quota: its use is stored'
);
select is(
    pg_temp.last_quota('gemini', 'weekly'),
    '[{"remaining": 0.75, "read_at": "01-05 12:00", "resets_at": "01-10 00:00"}]',
    'A report without the quota: the last known quota stays as it was'
);
select lives_ok(
    format(
        'select public.report_usage(%L, %L)',
        :'ana_key',
        '{"report_id": "22222222-2222-4222-8222-222222222222"}'
    ),
    'A report without the quota or the use is accepted'
);

select pg_temp.send(
    :'ana_key', '[]',
    pg_temp.reading('2026-01-05T11:00:00Z', 'gemini', 'weekly', 0.78, '2026-01-10T00:00:00Z')
);
select is(
    pg_temp.last_quota('gemini', 'weekly'),
    '[{"remaining": 0.75, "read_at": "01-05 12:00", "resets_at": "01-10 00:00"}]',
    'An older quota arrives late: the last known quota stays as it was'
);
select is(
    pg_temp.rows_of(
        $$select remaining from public.quota_snapshots
        where quota_group = 'gemini' and quota_window = 'weekly' and read_at < '2026-01-06T00:00:00Z'
        order by read_at$$
    ),
    '[{"remaining": 0.8}, {"remaining": 0.78}, {"remaining": 0.75}]',
    'An older quota arrives late: it is kept in the history'
);
select pg_temp.send(
    :'ana_key', '[]',
    pg_temp.reading('2026-01-05T14:00:00Z', 'gemini', 'weekly', 0.75, '2026-01-10T00:00:00Z')
);
select is(
    pg_temp.rows_of(
        $$select count(*) from public.quota_snapshots
        where quota_group = 'gemini' and quota_window = 'weekly' and remaining = 0.75$$
    ),
    '[{"count": 1}]',
    'The same quota read again is stored once'
);
select pg_temp.send(
    :'ana_key', '[]',
    pg_temp.reading('2026-01-05T13:00:00Z', 'gemini', 'weekly', 0.76, '2026-01-10T00:00:00Z')
);
select is(
    pg_temp.last_quota('gemini', 'weekly'),
    '[{"remaining": 0.75, "read_at": "01-05 14:00", "resets_at": "01-10 00:00"}]',
    'An older quota arrives late: also when the last one known only repeated the one before'
);
select pg_temp.send(
    :'ana_key', '[]',
    pg_temp.reading('2026-01-05T14:00:00Z', 'gemini', 'weekly', 0.74, '2026-01-10T00:00:00Z')
);
select is(
    pg_temp.last_quota('gemini', 'weekly'),
    '[{"remaining": 0.74, "read_at": "01-05 14:00", "resets_at": "01-10 00:00"}]',
    'Of two quotas read at the same moment, the last to arrive stays'
);

select throws_ok(
    format(
        'select tests.report(%L, %L, %L)',
        :'ana_key',
        jsonb_build_array(pg_temp.use('range-model', '2026-01-06T10:00:00Z')),
        pg_temp.reading('2026-01-06T10:00:00Z', 'gemini', 'weekly', out_of_range.remaining, '2026-01-10T00:00:00Z')
    ),
    '22023',
    null,
    'A remaining quota out of range: refused at ' || out_of_range.remaining
)
from (values (1.0001), (-0.0001)) as out_of_range (remaining);
select is(
    pg_temp.uses_of('range-model') || pg_temp.last_quota('gemini', 'weekly'),
    '[{"remaining": 0.74, "read_at": "01-05 14:00", "resets_at": "01-10 00:00"}]',
    'A remaining quota out of range: nothing is stored'
);
select pg_temp.send(
    :'ana_key', '[]',
    pg_temp.reading('2026-01-07T10:00:00Z', 'gemini', '5h', 0, '2026-01-07T12:00:00Z')
);
select is(
    pg_temp.last_quota('gemini', '5h'),
    '[{"remaining": 0, "read_at": "01-07 10:00", "resets_at": "01-07 12:00"}]',
    'Nothing remaining is accepted'
);
select pg_temp.send(
    :'ana_key', '[]',
    pg_temp.reading('2026-01-07T13:00:00Z', 'gemini', '5h', 1, null)
);
select is(
    pg_temp.last_quota('gemini', '5h'),
    '[{"remaining": 1, "read_at": "01-07 13:00", "resets_at": null}]',
    'Everything remaining is accepted, with no reset time'
);

select jsonb_build_object(
    'report_id', '33333333-3333-4333-8333-333333333333',
    'usage', jsonb_build_array(pg_temp.use('malformed-model', '2026-01-08T10:00:00Z', 6)),
    'quota', pg_temp.reading('2026-01-08T10:00:00Z', 'claude_gpt', 'weekly', 0.6, '2026-01-12T00:00:00Z')
) as valid \gset
select throws_ok(
    format('select public.report_usage(%L, %L)', :'ana_key', malformed.report),
    '22023',
    null,
    'A malformed report is refused: ' || malformed.what
)
from (
    values
        (1, 'null', null),
        (2, 'a JSON null', 'null'),
        (3, 'a list', '[]'),
        (4, 'a text', '"report_id"'),
        (5, 'no identifier', :'valid'::jsonb - 'report_id'),
        (6, 'an identifier that is not a UUID', jsonb_set(:'valid', '{report_id}', '"abc"')),
        (7, 'an identifier that is a number', jsonb_set(:'valid', '{report_id}', repeat('1', 32)::jsonb)),
        (8, 'the use is not a list', jsonb_set(:'valid', '{usage}', '{}')),
        (9, 'more than 50 uses', jsonb_set(:'valid', '{usage}', (
            select jsonb_agg(:'valid'::jsonb #> '{usage,0}') from generate_series(1, 51)
        ))),
        (10, 'a use that is not an object', jsonb_set(:'valid', '{usage,0}', '5')),
        (11, 'a null use', jsonb_set(:'valid', '{usage,0}', 'null')),
        (12, 'no model', :'valid'::jsonb #- '{usage,0,model}'),
        (13, 'a null model', jsonb_set(:'valid', '{usage,0,model}', 'null')),
        (14, 'an empty model', jsonb_set(:'valid', '{usage,0,model}', '""')),
        (15, 'a model of 101 characters', jsonb_set(:'valid', '{usage,0,model}', to_jsonb(repeat('x', 101)))),
        (16, 'a model that is a number', jsonb_set(:'valid', '{usage,0,model}', '5')),
        (17, 'no time of use', :'valid'::jsonb #- '{usage,0,used_at}'),
        (18, 'a time without its offset', jsonb_set(:'valid', '{usage,0,used_at}', '"2026-01-08T10:00:00"')),
        (19, 'a day that does not exist', jsonb_set(:'valid', '{usage,0,used_at}', '"2026-02-30T10:00:00Z"')),
        (20, 'a relative time', jsonb_set(:'valid', '{usage,0,used_at}', '"yesterday"')),
        (21, 'an infinite time', jsonb_set(:'valid', '{usage,0,used_at}', '"-infinity"')),
        (22, 'a time that is a number', jsonb_set(:'valid', '{usage,0,used_at}', '1767866400')),
        (23, 'no input tokens', :'valid'::jsonb #- '{usage,0,input_tokens}'),
        (24, 'no cached tokens', :'valid'::jsonb #- '{usage,0,cached_tokens}'),
        (25, 'no output tokens', :'valid'::jsonb #- '{usage,0,output_tokens}'),
        (26, 'null tokens', jsonb_set(:'valid', '{usage,0,input_tokens}', 'null')),
        (27, 'tokens as text', jsonb_set(:'valid', '{usage,0,input_tokens}', '"5"')),
        (28, 'part of a token', jsonb_set(:'valid', '{usage,0,output_tokens}', '1.5')),
        (29, 'too many tokens', jsonb_set(:'valid', '{usage,0,cached_tokens}', '1000000001')),
        (30, 'negative cached tokens', jsonb_set(:'valid', '{usage,0,cached_tokens}', '-1')),
        (31, 'negative output tokens', jsonb_set(:'valid', '{usage,0,output_tokens}', '-1')),
        (32, 'the quota is not an object', jsonb_set(:'valid', '{quota}', '5')),
        (33, 'no time of reading', :'valid'::jsonb #- '{quota,read_at}'),
        (34, 'an infinite time of reading', jsonb_set(:'valid', '{quota,read_at}', '"infinity"')),
        (35, 'no limits', :'valid'::jsonb #- '{quota,limits}'),
        (36, 'more than 50 limits', jsonb_set(:'valid', '{quota,limits}', (
            select jsonb_agg(:'valid'::jsonb #> '{quota,limits,0}') from generate_series(1, 51)
        ))),
        (37, 'a null limit', jsonb_set(:'valid', '{quota,limits,0}', 'null')),
        (38, 'no group', :'valid'::jsonb #- '{quota,limits,0,group}'),
        (39, 'an unknown group', jsonb_set(:'valid', '{quota,limits,0,group}', '"3p"')),
        (40, 'no window', :'valid'::jsonb #- '{quota,limits,0,window}'),
        (41, 'an unknown window', jsonb_set(:'valid', '{quota,limits,0,window}', '"daily"')),
        (42, 'no remaining quota', :'valid'::jsonb #- '{quota,limits,0,remaining}'),
        (43, 'a null remaining quota', jsonb_set(:'valid', '{quota,limits,0,remaining}', 'null')),
        (44, 'a remaining quota that is not a number', jsonb_set(:'valid', '{quota,limits,0,remaining}', '"NaN"')),
        (45, 'a remaining quota in a list', jsonb_set(:'valid', '{quota,limits,0,remaining}', '[0.5]')),
        (46, 'an infinite reset time', jsonb_set(:'valid', '{quota,limits,0,resets_at}', '"infinity"'))
) as malformed (position, what, report)
order by malformed.position;
select is(
    pg_temp.uses_of('malformed-model') || pg_temp.last_quota('claude_gpt', 'weekly'),
    '[]',
    'A malformed report stores nothing'
);
select lives_ok(
    format('select public.report_usage(%L, %L)', :'ana_key', :'valid'),
    'A refused report can be sent again, corrected, with the same identifier'
);
select is(
    pg_temp.uses_of('malformed-model') || pg_temp.last_quota('claude_gpt', 'weekly'),
    '[
        {"name": "ana", "input": 6, "cached": 0, "output": 0},
        {"remaining": 0.6, "read_at": "01-08 10:00", "resets_at": "01-12 00:00"}
    ]',
    'A refused report sent again, corrected, is stored'
);
select pg_temp.send(:'ana_key', (
    select jsonb_agg(pg_temp.use(repeat('x', 100), '2026-01-08T12:00:00.123+02:00', 1000000000, 1000000000, 1000000000))
    from generate_series(1, 50)
));
select is(
    pg_temp.rows_of(format(
        $$select count(*), min(input_tokens) as input, min(used_at) = '2026-01-08T10:00:00.123Z' as same_time
        from public.usage where model = %L$$,
        repeat('x', 100)
    )),
    '[{"count": 50, "input": 1000000000, "same_time": true}]',
    'A report at every limit is accepted'
);

select tests.sign_in('ana');
select is(
    pg_temp.rows_of(
        $$select prefix, quota_group, input, cached, output
        from public.model_prices order by prefix collate "C"$$
    ),
    '[
        {"prefix": "claude-", "quota_group": "claude_gpt", "input": 2, "cached": 0.1, "output": 10},
        {"prefix": "claude-opus-5-5", "quota_group": "claude_gpt", "input": 4, "cached": 0.2, "output": 20},
        {"prefix": "claude-sonnet-5-5", "quota_group": "claude_gpt", "input": 2, "cached": 0.1, "output": 10},
        {"prefix": "gemini-", "quota_group": "gemini", "input": 1.5, "cached": 0.075, "output": 7.5},
        {"prefix": "gemini-4-carbon", "quota_group": "gemini", "input": 4, "cached": 0.2, "output": 20},
        {"prefix": "gemini-4-hydrogen", "quota_group": "gemini", "input": 1.5, "cached": 0.075, "output": 7.5},
        {"prefix": "gemini-4-neon", "quota_group": "gemini", "input": 3, "cached": 0.15, "output": 15},
        {"prefix": "gemini-helium", "quota_group": "gemini", "input": 1.5, "cached": 0.075, "output": 7.5},
        {"prefix": "gpt-", "quota_group": "claude_gpt", "input": 2, "cached": 0.1, "output": 10}
    ]',
    'A member reads the public prices'
);
select tests.sign_out();

select lives_ok(
    $$insert into public.model_prices (prefix, quota_group, input, cached, output) values
        ('priced-', 'claude_gpt', 2, 0.2, 10),
        ('pat_ern%', 'gemini', 1, 1, 1)$$,
    'The owner adds prices'
);
select lives_ok(
    $$update public.model_prices set input = 6 where prefix = 'gemini-4-hydrogen'$$,
    'The owner changes the price of gemini-4-hydrogen, which was the same as the one of gemini-'
);
select pg_temp.send(:'ana_key', jsonb_build_array(
    pg_temp.use('priced-model', '2026-01-09T10:00:00Z', 1000000, 1000000, 100000),
    pg_temp.use('gemini-4-hydrogen-tiered-high', '2026-01-09T10:00:00Z', 1000000),
    pg_temp.use('gemini-9-new', '2026-01-09T10:00:00Z', 1000000),
    pg_temp.use('unpriced-model', '2026-01-09T10:00:00Z', 1000000),
    pg_temp.use('unpriced-model', '2026-01-09T11:00:00Z', 1000000),
    pg_temp.use('pat_ern%-model', '2026-01-09T10:00:00Z', 1000000),
    pg_temp.use('patternless-model', '2026-01-09T10:00:00Z', 1000000)
));
select tests.sign_in('bob');
select is(
    pg_temp.rows_of(format(
        $$select member_id = %L as is_anas, quota_group, cost from public.usage_costs where model = 'priced-model'$$,
        :'ana_id'
    )),
    '[{"is_anas": true, "quota_group": "claude_gpt", "cost": 3.2}]',
    'Cost of a use: 3.2, for the member who used it'
);
select is(
    pg_temp.rows_of(
        $$select quota_group, cost from public.usage_costs where model = 'gemini-4-hydrogen-tiered-high'$$
    ),
    '[{"quota_group": "gemini", "cost": 6}]',
    'A new variant of a known model: it takes the price with the longest prefix'
);
select is(
    pg_temp.rows_of($$select quota_group, cost from public.usage_costs where model = 'gemini-9-new'$$),
    '[{"quota_group": "gemini", "cost": 1.5}]',
    'An unknown model of a known family: it takes the general price and group'
);
select is(
    pg_temp.rows_of(
        $$select model from public.unpriced_models
        where model in ('priced-model', 'gemini-9-new', 'unpriced-model', 'pat_ern%-model', 'patternless-model')
        order by model$$
    ),
    '[{"model": "patternless-model"}, {"model": "unpriced-model"}]',
    'A model nobody priced: listed once, and _ and % in a prefix only match themselves'
);
select is(
    pg_temp.uses_of('unpriced-model'),
    '[
        {"name": "ana", "input": 1000000, "cached": 0, "output": 0},
        {"name": "ana", "input": 1000000, "cached": 0, "output": 0}
    ]',
    'A model nobody priced: its use is stored'
);
select tests.sign_out();

select lives_ok(
    $$update public.model_prices set output = 20 where prefix = 'priced-'$$,
    'A price is corrected: the owner changes it'
);
select is(
    pg_temp.rows_of($$select cost from public.usage_costs where model = 'priced-model'$$),
    '[{"cost": 4.2}]',
    'A price is corrected: use already reported takes the new price'
);

select pg_temp.send(
    :'ana_key', '[]',
    pg_temp.reading('2026-05-22T05:00:00Z', 'claude_gpt', 'weekly', 1, '2026-05-29T05:00:00Z')
);
select pg_temp.send(
    :'ana_key', '[]',
    pg_temp.reading('2026-05-22T05:00:00Z', 'gemini', '5h', 0.5, '2026-05-22T09:00:00Z')
);
select pg_temp.send(
    :'ana_key', '[]',
    pg_temp.reading('2026-05-22T04:59:00Z', 'gemini', 'weekly', 0.9, null)
);
select is(
    pg_temp.weeks_ending_in('2026-05'),
    '[]',
    'An unused weekly limit, a 5-hour limit and one without its reset time open no week'
);
select pg_temp.send(
    :'ana_key', '[]',
    pg_temp.reading('2026-05-22T05:00:00Z', 'gemini', 'weekly', 0.97, '2026-05-29T04:17:00Z')
);
select is(
    pg_temp.weeks_ending_in('2026-05'),
    '[{"quota_group": "gemini", "starts_at": "05-22 04:17:00", "ends_at": "05-29 04:17:00"}]',
    'The first weekly limit with some quota used opens the seven days that end at its reset time'
);
select pg_temp.send(
    :'ana_key', '[]',
    pg_temp.reading('2026-05-22T06:00:00Z', 'gemini', 'weekly', 0.96, '2026-05-29T05:16:59Z')
);
select pg_temp.send(
    :'bob_key', '[]',
    pg_temp.reading('2026-05-22T07:00:00Z', 'gemini', 'weekly', 0.95, '2026-05-29T03:17:01Z')
);
select is(
    pg_temp.weeks_ending_in('2026-05'),
    '[{"quota_group": "gemini", "starts_at": "05-22 04:17:00", "ends_at": "05-29 04:17:00"}]',
    'A reset time less than an hour before or after a week''s opens no other week'
);
select pg_temp.send(
    :'ana_key', '[]',
    pg_temp.reading('2026-05-22T08:00:00Z', 'gemini', 'weekly', 0.94, '2026-05-29T05:17:00Z')
);
select pg_temp.send(
    :'ana_key', '[]',
    pg_temp.reading('2026-05-22T08:00:00Z', 'claude_gpt', 'weekly', 0.9, '2026-05-29T04:17:00Z')
);
select is(
    pg_temp.weeks_ending_in('2026-05'),
    '[
        {"quota_group": "claude_gpt", "starts_at": "05-22 04:17:00", "ends_at": "05-29 04:17:00"},
        {"quota_group": "gemini", "starts_at": "05-22 04:17:00", "ends_at": "05-29 04:17:00"},
        {"quota_group": "gemini", "starts_at": "05-22 05:17:00", "ends_at": "05-29 05:17:00"}
    ]',
    'A reset time an hour away opens another week, and each group has its own'
);
set local timezone = 'America/New_York';
select pg_temp.send(
    :'ana_key', '[]',
    pg_temp.reading('2026-03-05T10:00:00Z', 'gemini', 'weekly', 0.9, '2026-03-10T12:00:00Z')
);
set local timezone = 'UTC';
select is(
    pg_temp.weeks_ending_in('2026-03'),
    '[{"quota_group": "gemini", "starts_at": "03-03 12:00:00", "ends_at": "03-10 12:00:00"}]',
    'A week lasts 168 hours, whatever the caller''s time zone'
);

select pg_temp.send(
    :'ana_key', '[]',
    pg_temp.reading('2026-12-14T10:00:00Z', 'gemini', 'weekly', 0.4, '2026-12-15T04:00:00Z')
);
select pg_temp.send(
    :'ana_key', '[]',
    pg_temp.reading('2026-12-14T12:00:00Z', 'gemini', 'weekly', 0, '2026-12-15T04:00:00Z')
);
select pg_temp.send(
    :'ana_key', '[]',
    pg_temp.reading('2026-12-15T04:00:20Z', 'gemini', 'weekly', 0, '2026-12-15T04:00:00Z')
);
select is(
    pg_temp.last_quota('gemini', 'weekly'),
    '[{"remaining": 0, "read_at": "12-14 12:00", "resets_at": "12-15 04:00"}]',
    'A quota read after its reset: repeating the last known quota leaves it as it was'
);
select pg_temp.send(
    :'ana_key', '[]',
    pg_temp.reading('2026-12-15T05:00:00Z', 'gemini', 'weekly', 0.99, '2026-12-22T04:00:00Z')
);
select is(
    pg_temp.rows_of(
        $$select remaining, to_char(read_at, 'MM-DD HH24:MI') as read_at
        from public.quota_snapshots
        where quota_group = 'gemini' and quota_window = 'weekly' and read_at >= '2026-12-01T00:00:00Z'
        order by quota_snapshots.read_at$$
    ),
    '[
        {"remaining": 0.4, "read_at": "12-14 10:00"},
        {"remaining": 0, "read_at": "12-14 12:00"},
        {"remaining": 0.99, "read_at": "12-15 05:00"}
    ]',
    'A quota read after its reset: the lowest quota of a week stays in that week'
);
select pg_temp.send(
    :'ana_key', '[]',
    pg_temp.reading('2026-12-20T10:00:00Z', 'claude_gpt', 'weekly', 0.3, '2026-12-19T00:00:00Z')
);
select is(
    pg_temp.last_quota('claude_gpt', 'weekly') || pg_temp.weeks_ending_in('2026-12'),
    '[
        {"remaining": 0.9, "read_at": "05-22 08:00", "resets_at": "05-29 04:17"},
        {"quota_group": "gemini", "starts_at": "12-08 04:00:00", "ends_at": "12-15 04:00:00"},
        {"quota_group": "claude_gpt", "starts_at": "12-12 00:00:00", "ends_at": "12-19 00:00:00"},
        {"quota_group": "gemini", "starts_at": "12-15 04:00:00", "ends_at": "12-22 04:00:00"}
    ]',
    'A quota read after its reset: the last known quota stays as it was, and its week exists'
);
select pg_temp.send(
    :'ana_key', '[]',
    pg_temp.reading('2026-12-14T10:00:00Z', 'gemini', '5h', 0.2, '2026-12-14T10:00:00Z')
);
select is(
    pg_temp.last_quota('gemini', '5h'),
    '[{"remaining": 0.5, "read_at": "05-22 05:00", "resets_at": "05-22 09:00"}]',
    'A quota read after its reset: one read at the very moment of its reset, also for the 5-hour limit'
);
select pg_temp.send(
    :'ana_key', '[]',
    pg_temp.reading('2026-12-14T10:00:00Z', 'gemini', '5h', 0.2, '2026-12-14T10:00:01Z')
);
select is(
    pg_temp.last_quota('gemini', '5h'),
    '[{"remaining": 0.2, "read_at": "12-14 10:00", "resets_at": "12-14 10:00"}]',
    'A quota read a second before its reset is stored'
);

select tests.sign_in('bob');
select is(
    pg_temp.rows_of(
        $$select
            (select count(*) > 0 from public.usage) as usage,
            (select count(*) > 0 from public.quota_snapshots) as quota_snapshots,
            (select count(*) > 0 from public.quota_weeks) as quota_weeks$$
    ),
    '[{"usage": true, "quota_snapshots": true, "quota_weeks": true}]',
    'A member reads the family''s use, quota and weeks'
);
select tests.sign_out();
select tests.sign_in_stranger();
select is(
    pg_temp.rows_of(
        $$select
            (select count(*) from public.usage) as usage,
            (select count(*) from public.usage_costs) as usage_costs,
            (select count(*) from public.unpriced_models) as unpriced_models,
            (select count(*) from public.model_prices) as model_prices,
            (select count(*) from public.quota_snapshots) as quota_snapshots,
            (select count(*) from public.quota_weeks) as quota_weeks$$
    ),
    '[{
        "usage": 0, "usage_costs": 0, "unpriced_models": 0,
        "model_prices": 0, "quota_snapshots": 0, "quota_weeks": 0
    }]',
    'A stranger reads none of it'
);
select tests.sign_out();
set local role anon;
select throws_ok(
    'select * from public.usage',
    '42501',
    'permission denied for table usage',
    'A device can report but not read'
);
select tests.sign_out();

select * from finish();
rollback;
