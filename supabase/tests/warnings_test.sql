begin;
select plan(21);

create function pg_temp.weekly(remaining numeric, quota_group text default 'gemini')
returns jsonb
language sql
as $$
    select jsonb_build_object(
        'read_at', now(),
        'limits', jsonb_build_array(jsonb_build_object(
            'group', quota_group,
            'window', 'weekly',
            'remaining', remaining,
            'resets_at', now() + interval '6 days'
        ))
    );
$$;

create function pg_temp.use_of(model text)
returns jsonb
language sql
as $$
    select jsonb_build_array(jsonb_build_object(
        'model', use_of.model,
        'used_at', now(),
        'input_tokens', 1000,
        'cached_tokens', 0,
        'output_tokens', 0
    ));
$$;

create function pg_temp.spend(key text, model text default 'gemini-4-hydrogen')
returns jsonb
language sql
as $$
    select tests.report(spend.key, pg_temp.use_of(spend.model)) -> 'warnings';
$$;

create function pg_temp.warnings_at(key text, remaining numeric, quota_group text default 'gemini')
returns jsonb
language sql
as $$
    select tests.report(
        warnings_at.key, quota => pg_temp.weekly(warnings_at.remaining, warnings_at.quota_group)
    ) -> 'warnings';
$$;

create function pg_temp.send(key text, report_id uuid, remaining numeric)
returns jsonb
language sql
as $$
    select public.report_usage(
        send.key,
        jsonb_build_object('report_id', send.report_id, 'quota', pg_temp.weekly(send.remaining))
    ) -> 'warnings';
$$;

create function pg_temp.give(giver text, requester text, points int)
returns void
language plpgsql
as $$
declare
    new_gift_id uuid;
begin
    perform tests.sign_in(requester);
    new_gift_id := public.request_gift(
        (select members.id from public.members where members.name = giver), 'gemini', points
    );
    perform tests.sign_in(giver);
    perform public.answer_gift(new_gift_id, true);
    perform tests.sign_out();
end;
$$;

create function pg_temp.end_the_week()
returns void
language sql
as $$
    update public.quota_weeks
    set starts_at = starts_at - interval '7 days', ends_at = ends_at - interval '7 days';
    update public.quota_snapshots
    set read_at = read_at - interval '7 days', resets_at = resets_at - interval '7 days';
    update public.usage set used_at = used_at - interval '7 days';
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
select tests.add_device('ana') as ana_other_key \gset
select tests.add_device('bob') as bob_key \gset
select tests.add_device('leo') as leo_key \gset

-- Only ana uses the quota here, so her part is what is gone: 70% of her 25% share leaves 0.825.
select pg_temp.spend(:'ana_key');
select pg_temp.warnings_at(:'ana_key', 0.825) as at_70 \gset
select pg_temp.warnings_at(:'ana_key', 0.7875) as at_85 \gset
select is(
    :'at_85'::jsonb,
    '[{"group": "gemini", "kind": "share_80", "used": 0.2125, "share": 0.25}]',
    'Crossing 80%'
);
select is(
    jsonb_build_object('at 70%', :'at_70'::jsonb, 'at 85%', jsonb_array_length(:'at_85')),
    '{"at 70%": [], "at 85%": 1}',
    'Below 80%'
);
select pg_temp.warnings_at(:'ana_key', 0.775) as at_90 \gset
select is(
    jsonb_build_object('at 85%', jsonb_array_length(:'at_85'), 'at 90%', :'at_90'::jsonb),
    '{"at 85%": 1, "at 90%": []}',
    'Still above the threshold'
);
select is(
    pg_temp.warnings_at(:'ana_key', 0.75),
    '[{"group": "gemini", "kind": "share_100", "used": 0.25, "share": 0.25}]',
    'Crossing 100% after 80%: only the 100% warning'
);

select pg_temp.start_over();
select pg_temp.spend(:'ana_key');
select pg_temp.warnings_at(:'ana_key', 0.825);
select pg_temp.warnings_at(:'ana_key', 0.7375) as at_105 \gset
select is(
    :'at_105'::jsonb,
    '[{"group": "gemini", "kind": "share_100", "used": 0.2625, "share": 0.25}]',
    'Crossing both at once'
);
select pg_temp.give('bob', 'ana', 5);
select pg_temp.warnings_at(:'ana_key', 0.7375) as at_87 \gset
select pg_temp.warnings_at(:'ana_key', 0.69) as at_103 \gset
select is(
    jsonb_build_array(:'at_87'::jsonb, :'at_103'::jsonb),
    '[[], [{"group": "gemini", "kind": "share_100", "used": 0.31, "share": 0.30}]]',
    'Crossing both at once: back between 80% and 100%, the 80% warning isn''t given late'
);

select pg_temp.start_over();
select pg_temp.spend(:'ana_key');
select is(
    pg_temp.warnings_at(:'ana_key', 0.79),
    '[{"group": "gemini", "kind": "share_80", "used": 0.21, "share": 0.25}]',
    'Figures of a share warning'
);

select pg_temp.start_over();
select pg_temp.spend(:'ana_key');
select pg_temp.warnings_at(:'ana_key', 0.7875) as first_device \gset
select pg_temp.warnings_at(:'ana_other_key', 0.7875) as other_device \gset
select is(
    jsonb_build_object(
        'first', jsonb_array_length(:'first_device'), 'other', :'other_device'::jsonb
    ),
    '{"first": 1, "other": []}',
    'From another device'
);

select pg_temp.start_over();
select pg_temp.spend(:'ana_key');
select pg_temp.warnings_at(:'ana_key', 0.79);
select pg_temp.give('bob', 'ana', 5);
select pg_temp.warnings_at(:'ana_key', 0.79) as after_gift \gset
select pg_temp.warnings_at(:'ana_key', 0.75) as crossed_again \gset
select is(
    jsonb_build_object('after the gift', :'after_gift'::jsonb, 'later', :'crossed_again'::jsonb),
    '{
        "after the gift": [],
        "later": [{"group": "gemini", "kind": "share_80", "used": 0.25, "share": 0.30}]
    }',
    'Crossing again after a gift'
);

select pg_temp.start_over();
select pg_temp.warnings_at(:'bob_key', 0.7875);
select is(
    pg_temp.spend(:'ana_key'),
    '[{"group": "gemini", "kind": "share_80", "used": 0.2125, "share": 0.25}]',
    'A report with use and no quota also warns'
);
select pg_temp.warnings_at(:'bob_key', 0.7375);
select is(
    tests.report(:'ana_key'),
    '{"warnings": [{"group": "gemini", "kind": "share_100", "used": 0.2625, "share": 0.25}]}',
    'An empty report warns about what another member''s reading changed'
);

select pg_temp.start_over();
select pg_temp.spend(:'ana_key');
select pg_temp.warnings_at(:'ana_key', 0.7875) as last_week \gset
select pg_temp.end_the_week();
select pg_temp.warnings_at(:'ana_key', 0.7875) as unused_week \gset
select pg_temp.spend(:'ana_key') as new_week \gset
select is(
    jsonb_build_array(
        jsonb_array_length(:'last_week'), :'unused_week'::jsonb, :'new_week'::jsonb
    ),
    '[1, [], [{"group": "gemini", "kind": "share_80", "used": 0.2125, "share": 0.25}]]',
    'A new week'
);

select pg_temp.start_over();
select pg_temp.spend(:'ana_key');
select is(
    pg_temp.warnings_at(:'bob_key', 0.14),
    '[{"group": "gemini", "kind": "family_15", "remaining": 0.14}]',
    'The family is running out'
);
select is(
    pg_temp.warnings_at(:'leo_key', 0.14),
    '[{"group": "gemini", "kind": "family_15", "remaining": 0.14}]',
    'Another member reports afterwards'
);
select pg_temp.warnings_at(:'bob_key', 0.13) as while_low \gset
select pg_temp.warnings_at(:'bob_key', 0.15) as at_15 \gset
select pg_temp.warnings_at(:'bob_key', 0.149) as low_again \gset
select is(
    jsonb_build_array(:'while_low'::jsonb, :'at_15'::jsonb, :'low_again'::jsonb),
    '[[], [], [{"group": "gemini", "kind": "family_15", "remaining": 0.149}]]',
    'The family''s warning isn''t repeated while it lasts, ends at 15% and is given again below it'
);

select pg_temp.start_over();
select pg_temp.warnings_at(:'bob_key', 0.14) as low_week \gset
select pg_temp.end_the_week();
insert into public.quota_weeks (quota_group, starts_at, ends_at)
values ('gemini', now() - interval '1 day', now() + interval '6 days');
select is(
    jsonb_build_array(jsonb_array_length(:'low_week'), tests.report(:'leo_key') -> 'warnings'),
    '[1, []]',
    'A new week without a reading doesn''t inherit the family''s warning'
);

select pg_temp.start_over();
select pg_temp.spend(:'ana_key');
select pg_temp.spend(:'ana_key', 'claude-sonnet-5-5');
select pg_temp.warnings_at(:'bob_key', 0.14);
select pg_temp.warnings_at(:'bob_key', 0.7875, 'claude_gpt');
select is(
    tests.report(:'ana_key') -> 'warnings',
    '[
        {"group": "claude_gpt", "kind": "share_80", "used": 0.2125, "share": 0.25},
        {"group": "gemini", "kind": "share_100", "used": 0.86, "share": 0.25},
        {"group": "gemini", "kind": "family_15", "remaining": 0.14}
    ]',
    'One answer has the warnings of both groups, each share''s before the family''s'
);

select pg_temp.start_over();
select pg_temp.spend(:'ana_key');
select '22222222-2222-4222-8222-222222222222' as lost_id \gset
select pg_temp.send(:'ana_key', :'lost_id', 0.7875) as lost \gset
select pg_temp.send(:'ana_key', :'lost_id', 0.7875) as repeated \gset
select is(
    jsonb_build_array(:'lost'::jsonb, :'repeated'::jsonb),
    '[
        [{"group": "gemini", "kind": "share_80", "used": 0.2125, "share": 0.25}],
        [{"group": "gemini", "kind": "share_80", "used": 0.2125, "share": 0.25}]
    ]',
    'The answer got lost'
);
select pg_temp.warnings_at(:'bob_key', 0.825);
select is(
    pg_temp.send(:'ana_key', :'lost_id', 0.7875),
    '[{"group": "gemini", "kind": "share_80", "used": 0.175, "share": 0.25}]',
    'The answer got lost: the warning is returned even if the figures moved since'
);
select pg_temp.warnings_at(:'bob_key', 0.7375);
select pg_temp.send(:'ana_key', :'lost_id', 0.7875) as repeated \gset
select tests.report(:'ana_key') -> 'warnings' as next_report \gset
select is(
    jsonb_build_object('repeated', :'repeated'::jsonb, 'next', :'next_report'::jsonb),
    '{
        "repeated": [{"group": "gemini", "kind": "share_80", "used": 0.2625, "share": 0.25}],
        "next": [{"group": "gemini", "kind": "share_100", "used": 0.2625, "share": 0.25}]
    }',
    'The answer got lost: a repeated report gives no new warning, and leaves it for the next one'
);

select pg_temp.start_over();
select pg_temp.spend(:'ana_key');
select pg_temp.send(:'ana_key', :'lost_id', 0.7875) as of_ana \gset
select pg_temp.send(:'bob_key', :'lost_id', 0.7875) as of_bob \gset
select pg_temp.send(:'bob_key', :'lost_id', 0.7875) as of_bob_repeated \gset
select is(
    jsonb_build_array(
        jsonb_array_length(:'of_ana'), :'of_bob'::jsonb, :'of_bob_repeated'::jsonb
    ),
    '[1, [], []]',
    'The same identifier from another member''s device doesn''t return the first one''s warnings'
);

select * from finish();
rollback;
