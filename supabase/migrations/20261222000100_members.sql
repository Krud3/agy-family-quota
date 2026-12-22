alter default privileges for role postgres in schema public
    revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
    revoke all on functions from anon, authenticated;
alter default privileges for role postgres in schema public
    revoke all on sequences from anon, authenticated;
-- Without a schema on purpose: a revoke limited to one can't remove the global grant to public.
alter default privileges for role postgres
    revoke execute on functions from public;

create schema private;

create table public.members (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    email text not null,
    user_id uuid unique references auth.users (id) on delete set null,
    active boolean not null default true
);

create unique index members_email_key on public.members (lower(email));

create table public.devices (
    id uuid primary key default gen_random_uuid(),
    member_id uuid not null references public.members (id),
    name text not null,
    key_hash bytea not null unique,
    created_at timestamptz not null default now(),
    revoked_at timestamptz
);

create index devices_member_id_idx on public.devices (member_id);

create function private.link_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    update public.members
    set user_id = new.id
    where lower(members.email) = lower(new.email)
        and members.user_id is null
        and not exists (
            select from public.members as linked where linked.user_id = new.id
        );
    return null;
end;
$$;

create trigger link_account
after insert or update of email, email_confirmed_at on auth.users
for each row
when (new.email_confirmed_at is not null)
execute function private.link_account();

create function private.link_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if tg_op = 'UPDATE' then
        if old.user_id is not null and lower(old.email) = lower(new.email) then
            return new;
        end if;
    end if;
    new.user_id := (
        select users.id
        from auth.users
        where lower(users.email) = lower(new.email)
            and users.email_confirmed_at is not null
            and not exists (
                select from public.members as linked
                where linked.user_id = users.id and linked.id <> new.id
            )
        limit 1
    );
    return new;
end;
$$;

create trigger link_member
before insert or update of email on public.members
for each row
execute function private.link_member();

create function private.current_member_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
    select members.id
    from public.members
    where members.user_id = auth.uid() and members.active;
$$;

create function private.is_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select private.current_member_id() is not null;
$$;

grant execute on function private.is_member() to authenticated;

alter table public.members enable row level security;
alter table public.devices enable row level security;

create policy "Active members read the members" on public.members
for select to authenticated
using ((select private.is_member()));

create policy "Active members read the devices" on public.devices
for select to authenticated
using ((select private.is_member()));

grant select (id, name, user_id, active) on public.members to authenticated;
grant select (id, member_id, name, created_at, revoked_at) on public.devices to authenticated;

create function private.hash_device_key(device_key text)
returns bytea
language sql
stable
set search_path = ''
as $$
    select sha256(convert_to(device_key, 'UTF8'));
$$;

create function private.create_device_for(member_id uuid, name text)
returns table (device_id uuid, device_key text)
language plpgsql
security definer
set search_path = ''
as $$
declare
    trimmed_name text := btrim(create_device_for.name, E' \t\r\n');
begin
    if coalesce(char_length(trimmed_name), 0) not between 1 and 100 then
        raise exception 'A device name must have from 1 to 100 characters'
            using errcode = '22023';
    end if;
    device_key := 'afq_' || encode(extensions.gen_random_bytes(32), 'hex');
    insert into public.devices (member_id, name, key_hash)
    values (
        create_device_for.member_id,
        trimmed_name,
        private.hash_device_key(device_key)
    )
    returning devices.id into device_id;
    return next;
end;
$$;

create function public.create_device(name text)
returns table (device_id uuid, device_key text)
language plpgsql
security definer
set search_path = ''
as $$
declare
    signed_in_member_id uuid := private.current_member_id();
begin
    if signed_in_member_id is null then
        raise exception 'Only an active member can add a device'
            using errcode = '42501';
    end if;
    return query
    select created.device_id, created.device_key
    from private.create_device_for(signed_in_member_id, create_device.name) as created;
end;
$$;

grant execute on function public.create_device(text) to authenticated;

create function public.revoke_device(device_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    update public.devices
    set revoked_at = coalesce(devices.revoked_at, now())
    where devices.id = revoke_device.device_id
        and devices.member_id = private.current_member_id();
    if not found then
        raise exception 'This device is not yours'
            using errcode = '42501';
    end if;
end;
$$;

grant execute on function public.revoke_device(uuid) to authenticated;
