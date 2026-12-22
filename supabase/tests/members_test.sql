begin;
select plan(24);

insert into public.members (name, email) values
    ('eva', 'Eva@Example.com'),
    ('leo', 'leo@example.com'),
    ('dan', 'dan@example.com');

select tests.add_account('eva@example.com');
select tests.sign_in('eva');
select results_eq(
    'select name from public.members where user_id = auth.uid()',
    array['eva'],
    'A member signs in for the first time: the account acts as that member, whatever the letter case'
);
select tests.sign_out();

select tests.add_account('leo@example.com', confirmed => false);
select tests.sign_in('leo');
select is_empty(
    'select id from public.members',
    'The email is not confirmed: the account sees no members'
);
select throws_ok(
    $$select * from public.create_device('laptop')$$,
    '42501',
    null,
    'The email is not confirmed: the account can''t act as the member'
);
select tests.sign_out();
select is(
    (select user_id from public.members where name = 'leo'),
    null,
    'The email is not confirmed: the member stays unlinked'
);

update auth.users set email_confirmed_at = now() where email = 'leo@example.com';
select tests.sign_in('leo');
select results_eq(
    'select name from public.members where user_id = auth.uid()',
    array['leo'],
    'The email is confirmed later: the account acts as that member'
);
select tests.sign_out();

select lives_ok(
    $$update auth.users set email = 'dan@example.com' where email = 'leo@example.com'$$,
    'A linked account can change its email to another member''s'
);
select results_eq(
    'select name from public.members where user_id is not null order by name',
    array['eva', 'leo'],
    'A linked account that changes its email stays linked only to its first member'
);

select tests.add_member('ana') as ana_id \gset
select tests.add_member('bob') as bob_id \gset
select tests.add_device('bob');

select tests.sign_in('ana');
select throws_ok(
    'select email from public.members',
    '42501',
    'permission denied for table members',
    'Reading emails: refused'
);
select results_eq(
    'select name from public.members order by name',
    array['ana', 'bob', 'dan', 'eva', 'leo'],
    'Reading emails: the names can be read'
);
select throws_ok(
    'select key_hash from public.devices',
    '42501',
    'permission denied for table devices',
    'Reading key hashes: refused'
);
select results_eq(
    'select name from public.devices',
    array['laptop'],
    'Reading key hashes: the device names can be read'
);

select device_id as ana_device_id, device_key as ana_key
from public.create_device('desktop') \gset
select matches(
    :'ana_key'::text,
    '^afq_[0-9a-f]{64}$',
    'Adding a device: the key is afq_ and 32 bytes in hexadecimal'
);
select results_eq(
    format('select member_id, name from public.devices where id = %L', :'ana_device_id'),
    format('values (%L::uuid, %L)', :'ana_id', 'desktop'),
    'Adding a device: it belongs to the member who added it'
);
select tests.sign_out();
select is(
    (select id from public.devices where key_hash = sha256(convert_to(:'ana_key', 'UTF8'))),
    :'ana_device_id'::uuid,
    'Adding a device: the key identifies that device'
);

select ok(
    (
        select strpos(devices::text, substr(:'ana_key', 5)) = 0
            and strpos(devices::text, encode(convert_to(:'ana_key', 'UTF8'), 'hex')) = 0
        from public.devices
        where id = :'ana_device_id'
    ),
    'The key is not stored: the record doesn''t hold it'
);

select tests.sign_in_stranger();
select throws_ok(
    $$select * from public.create_device('laptop')$$,
    '42501',
    'Only an active member can add a device',
    'A stranger adds a device: refused'
);
select tests.sign_out();

select device_id as dan_device_id, device_key as dan_key
from private.create_device_for(
    (select id from public.members where name = 'dan'), 'desktop'
) \gset
select results_eq(
    format(
        $$select members.name, devices.id
        from public.devices join public.members on members.id = devices.member_id
        where devices.key_hash = sha256(convert_to(%L, 'UTF8'))$$,
        :'dan_key'
    ),
    format('values (%L, %L::uuid)', 'dan', :'dan_device_id'),
    'The owner adds a device for a member: the key identifies it as that member''s'
);

select tests.sign_in('ana');
select throws_ok(
    format('select * from private.create_device_for(%L, %L)', :'bob_id', 'laptop'),
    '42501',
    'permission denied for function create_device_for',
    'A member adds a device for someone else: refused'
);

select tests.sign_out();
select id as bob_device_id from public.devices where member_id = :'bob_id' \gset
select tests.sign_in('ana');
select throws_ok(
    format('select public.revoke_device(%L)', :'bob_device_id'),
    '42501',
    'This device is not yours',
    'Revoking someone else''s device: refused'
);
select results_eq(
    format('select revoked_at from public.devices where id = %L', :'bob_device_id'),
    array[null::timestamptz],
    'Revoking someone else''s device: it stays active'
);

select lives_ok(
    format('select public.revoke_device(%L)', :'ana_device_id'),
    'A member can revoke their own device'
);
select results_eq(
    format('select revoked_at from public.devices where id = %L', :'ana_device_id'),
    array[now()],
    'A revoked device records when it was revoked'
);
select tests.sign_out();

update public.devices set revoked_at = '2026-01-01T00:00:00Z' where id = :'ana_device_id';
select tests.sign_in('ana');
select lives_ok(
    format('select public.revoke_device(%L)', :'ana_device_id'),
    'Revoking a device twice is accepted'
);
select results_eq(
    format('select revoked_at from public.devices where id = %L', :'ana_device_id'),
    array['2026-01-01T00:00:00Z'::timestamptz],
    'Revoking a device twice keeps the first date'
);
select tests.sign_out();

select * from finish();
rollback;
