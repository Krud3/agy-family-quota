create schema tests;

create function tests.add_account(email text, confirmed boolean default true)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    account_id uuid := gen_random_uuid();
begin
    insert into auth.users (id, aud, role, email, email_confirmed_at)
    values (
        account_id,
        'authenticated',
        'authenticated',
        add_account.email,
        case when confirmed then now() end
    );
    return account_id;
end;
$$;

create function tests.add_member(name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    new_member_id uuid;
begin
    insert into public.members (name, email)
    values (add_member.name, add_member.name || '@example.com')
    returning id into new_member_id;
    perform tests.add_account(add_member.name || '@example.com');
    return new_member_id;
end;
$$;

create function tests.add_device(name text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
    owner_id uuid;
begin
    select members.id into strict owner_id
    from public.members
    where members.email = add_device.name || '@example.com';
    return (
        select created.device_key
        from private.create_device_for(owner_id, 'laptop') as created
    );
end;
$$;

create function tests.account_of(name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    account_id uuid;
begin
    select users.id into strict account_id
    from auth.users
    where users.email = account_of.name || '@example.com';
    return account_id;
end;
$$;

-- Not security definer: Postgres refuses to change the role inside such a function.
create function tests.sign_in_account(account_id uuid)
returns void
language plpgsql
as $$
begin
    perform set_config(
        'request.jwt.claims',
        jsonb_build_object('sub', account_id, 'role', 'authenticated')::text,
        true
    );
    set local role authenticated;
end;
$$;

create function tests.sign_in(name text)
returns void
language plpgsql
as $$
begin
    perform tests.sign_in_account(tests.account_of(name));
end;
$$;

create function tests.sign_in_stranger()
returns void
language plpgsql
as $$
begin
    perform tests.sign_in_account(
        tests.add_account('stranger-' || gen_random_uuid() || '@example.com')
    );
end;
$$;

create function tests.sign_out()
returns void
language plpgsql
as $$
begin
    perform set_config('request.jwt.claims', '', true);
    set local role none;
end;
$$;

create function tests.report(key text, usage jsonb default '[]', quota jsonb default null)
returns jsonb
language plpgsql
as $$
begin
    return public.report_usage(
        report.key,
        jsonb_build_object(
            'report_id', gen_random_uuid(),
            'usage', report.usage,
            'quota', report.quota
        )
    );
end;
$$;

grant usage on schema tests to anon, authenticated;
grant execute on all functions in schema tests to anon, authenticated;
