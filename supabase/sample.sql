-- One block: db query takes a single statement, and a half-loaded family would refuse a second try.
do $sample$
declare
    moment timestamptz := now();
    zone constant text := private.family_time_zone();
    sample_password constant text := 'sample-family-local-only';

    local_month timestamp := date_trunc('month', moment at time zone zone);
    month_start timestamptz := local_month at time zone zone;
    previous_start timestamptz := (local_month - interval '1 month') at time zone zone;

    gemini_start timestamptz := moment - interval '15 hours';
    claude_start timestamptz := moment - interval '99 hours';
    recent timestamptz := greatest(moment - interval '1 hour', month_start);

    ana uuid;
    bruno uuid;
    carla uuid;
    diego uuid;
    gemini_week uuid;
    claude_week uuid;
    previous_week uuid;
    person record;
    past record;
    week_start timestamptz;
    step interval;
    number int;
    account_id uuid;
    machine uuid;
    report uuid;
    filler_at timestamptz;
    filler_cost numeric;
begin
    if exists (select from public.members) then
        raise exception 'The database already has members: scripts/dev/clean.sh --all empties it';
    end if;

    for person in
        select *
        from (values
            ('Ana', 'ana@example.com'),
            ('Bruno', 'bruno@example.com'),
            ('Carla', 'carla@example.com'),
            ('Diego', 'diego@example.com')
        ) as people (name, email)
    loop
        insert into public.members (name, email) values (person.name, person.email);

        account_id := gen_random_uuid();
        -- GoTrue fails to read an account whose token columns are null.
        insert into auth.users (
            instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
            confirmation_token, recovery_token, email_change_token_new, email_change
        )
        values (
            '00000000-0000-0000-0000-000000000000', account_id, 'authenticated', 'authenticated',
            person.email, extensions.crypt(sample_password, extensions.gen_salt('bf')), moment,
            '{"provider": "email", "providers": ["email"]}', '{}', moment, moment,
            '', '', '', ''
        );
        insert into auth.identities (
            provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at
        )
        values (
            account_id::text, account_id,
            jsonb_build_object('sub', account_id, 'email', person.email, 'email_verified', true),
            'email', moment, moment, moment
        );
    end loop;

    select id into strict ana from public.members where name = 'Ana';
    select id into strict bruno from public.members where name = 'Bruno';
    select id into strict carla from public.members where name = 'Carla';
    select id into strict diego from public.members where name = 'Diego';

    insert into public.quota_weeks (quota_group, starts_at, ends_at)
    values ('gemini', gemini_start, gemini_start + interval '168 hours')
    returning id into gemini_week;
    insert into public.quota_weeks (quota_group, starts_at, ends_at)
    values ('claude_gpt', claude_start, claude_start + interval '168 hours')
    returning id into claude_week;

    -- Usage, one report per machine. Tokens are proportional to the week's percentages.
    -- The filler before the Gemini week brings each month's parts to the sample's figures.
    filler_at := month_start + (gemini_start - month_start) / 2;
    for person in
        select *
        from (values
            (ana, 'Laptop, WSL', 19, 24, 4, 29, 31),
            (bruno, 'Desktop', 30, 31, 9, 44, 38),
            (carla, 'MacBook', 12, 5, 0, 8, 11),
            (diego, 'Laptop', 9, 11, 9, 19, 20)
        ) as machines (member_id, name, days_old, gemini, claude, this_month, previous_month)
    loop
        select created.device_id into machine
        from private.create_device_for(person.member_id, person.name) as created;
        update public.devices
        set created_at = moment - make_interval(days => person.days_old)
        where id = machine;

        report := gen_random_uuid();
        insert into public.reports (device_id, report_id) values (machine, report);
        insert into public.usage (
            device_id, report_id, position, model, used_at, input_tokens, cached_tokens, output_tokens
        )
        select machine, report, entry.position, entry.model, entry.used_at, entry.tokens, 0, 0
        from (values
            (1, 'gemini-4-hydrogen', recent, person.gemini * 100000),
            (2, 'claude-sonnet-5-5', recent, person.claude * 100000),
            (3, 'gemini-4-hydrogen', previous_start + interval '10 days',
                round(person.previous_month / 1.5 * 1000000))
        ) as entry (position, model, used_at, tokens)
        where entry.tokens > 0;

        -- The first hours of a month have no room for it outside the current week.
        filler_cost := person.this_month - person.gemini * 0.15 - person.claude * 0.2;
        if gemini_start > month_start then
            insert into public.usage (
                device_id, report_id, position, model, used_at,
                input_tokens, cached_tokens, output_tokens
            )
            values (
                machine, report, 4, 'gemini-4-hydrogen', filler_at,
                round(filler_cost / 1.5 * 1000000), 0, 0
            );
        end if;
    end loop;

    for person in
        select *
        from (values
            (ana, 'Laptop, Windows', 18),
            (bruno, 'Old laptop', 40)
        ) as machines (member_id, name, days_old)
    loop
        select created.device_id into machine
        from private.create_device_for(person.member_id, person.name) as created;
        update public.devices
        set created_at = moment - make_interval(days => person.days_old)
        where id = machine;
        if person.member_id = ana then
            insert into public.reports (device_id, report_id) values (machine, gen_random_uuid());
        end if;
    end loop;

    select id into strict machine from public.devices
    where devices.member_id = ana and name = 'Laptop, WSL';

    insert into public.quota_snapshots (
        device_id, read_at, quota_group, quota_window, remaining, resets_at
    )
    select machine, moment - interval '12 minutes', reading.quota_group, reading.quota_window,
        reading.remaining, reading.resets_at
    from (values
        ('gemini', 'weekly', 0.29, gemini_start + interval '168 hours'),
        ('gemini', '5h', 0.82, moment + interval '3 hours'),
        ('claude_gpt', 'weekly', 0.78, claude_start + interval '168 hours'),
        ('claude_gpt', '5h', 1, null)
    ) as reading (quota_group, quota_window, remaining, resets_at);

    -- Finished weeks. A week that another one cuts short stops counting where that one starts.
    -- The previous month's are 5 days apart; this month's are a week apart, or closer so that
    -- three of them fit between the start of the month and the current week.
    for past in
        select *
        from (values
            ('gemini', gemini_start, array[0.5, 0.35, 0], array[0.4, 0.3, 0.01, 0]),
            ('claude_gpt', claude_start, array[0.55, 0.7, 0.6], array[0.65, 0.7, 0.6, 0.5])
        ) as groups (quota_group, current_start, this_month, previous_month)
    loop
        for number in 1..4 loop
            week_start := previous_start + make_interval(days => 5 * number - 4);
            insert into public.quota_weeks (quota_group, starts_at, ends_at)
            values (past.quota_group, week_start, week_start + interval '168 hours');
            insert into public.quota_snapshots (
                device_id, read_at, quota_group, quota_window, remaining, resets_at
            )
            values (
                machine, week_start + interval '2 days', past.quota_group, 'weekly',
                past.previous_month[number], week_start + interval '168 hours'
            );
        end loop;

        step := least(interval '168 hours', (past.current_start - month_start) / 3);
        continue when step <= interval '0';
        for number in 1..3 loop
            week_start := past.current_start - step * (4 - number);
            insert into public.quota_weeks (quota_group, starts_at, ends_at)
            values (past.quota_group, week_start, week_start + interval '168 hours');
            insert into public.quota_snapshots (
                device_id, read_at, quota_group, quota_window, remaining, resets_at
            )
            values (
                machine, week_start + step / 2, past.quota_group, 'weekly',
                past.this_month[number], week_start + interval '168 hours'
            );
        end loop;
    end loop;

    select id into strict previous_week
    from public.quota_weeks
    where quota_group = 'gemini' and starts_at = previous_start + interval '6 days';

    insert into public.gifts (
        requester_id, giver_id, week_id, points, status, created_at, answered_at
    )
    values
        (bruno, carla, gemini_week, 5, 'accepted', recent, recent),
        (diego, ana, claude_week, 5, 'pending', recent, null),
        (ana, diego, gemini_week, 4, 'pending', recent, null),
        (bruno, carla, previous_week, 10, 'accepted',
            previous_start + interval '11 days', previous_start + interval '11 days'),
        (bruno, ana, previous_week, 2, 'accepted',
            previous_start + interval '11 days', previous_start + interval '11 days');
end;
$sample$;
