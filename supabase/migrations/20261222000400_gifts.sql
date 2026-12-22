create function private.require_member()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
    signed_in_member_id uuid := private.current_member_id();
begin
    if signed_in_member_id is null then
        raise exception 'Only an active member can use gifts'
            using errcode = '42501';
    end if;
    return signed_in_member_id;
end;
$$;

create function public.request_gift(giver_id uuid, quota_group text, points int)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    asking_member_id uuid := private.require_member();
    current_week_id uuid;
    new_gift_id uuid;
begin
    if (request_gift.quota_group in ('gemini', 'claude_gpt')) is not true then
        raise exception 'The quota group must be gemini or claude_gpt'
            using errcode = '22023';
    end if;
    if (request_gift.points between 1 and 25) is not true then
        raise exception 'Ask for 1 to 25 points'
            using errcode = '22023';
    end if;
    if request_gift.giver_id = asking_member_id then
        raise exception 'You can''t ask yourself for points'
            using errcode = '22023';
    end if;
    if not exists (
        select from public.members
        where members.id = request_gift.giver_id and members.active
    ) then
        raise exception 'Ask an active member of the family'
            using errcode = '22023';
    end if;

    perform private.lock_family();
    select week_shares.week_id into current_week_id
    from public.week_shares
    where week_shares.quota_group = request_gift.quota_group
        and week_shares.member_id = asking_member_id;
    if current_week_id is null then
        raise exception 'This group has no current week'
            using errcode = '22023';
    end if;
    if exists (
        select from public.gifts
        where gifts.requester_id = asking_member_id
            and gifts.giver_id = request_gift.giver_id
            and gifts.week_id = current_week_id
            and gifts.status = 'pending'
    ) then
        raise exception 'You already have a pending request with this member for this week'
            using errcode = '22023';
    end if;

    insert into public.gifts (requester_id, giver_id, week_id, points)
    values (asking_member_id, request_gift.giver_id, current_week_id, request_gift.points)
    returning gifts.id into new_gift_id;
    return new_gift_id;
end;
$$;

create function public.answer_gift(gift_id uuid, accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    answering_member_id uuid := private.require_member();
    gift public.gifts;
    points_left numeric;
begin
    if answer_gift.accept is null then
        raise exception 'Say whether you accept or decline'
            using errcode = '22023';
    end if;

    perform private.lock_family();
    select * into gift
    from public.gifts
    where gifts.id = answer_gift.gift_id and gifts.giver_id = answering_member_id;
    if not found then
        raise exception 'This request is not yours to answer'
            using errcode = '42501';
    end if;
    if gift.status <> 'pending' then
        raise exception 'This request is already closed'
            using errcode = '22023';
    end if;

    -- Rounded like used, or a share such as a sixth could fall just short of what is left.
    select round(week_shares.share - week_shares.used, 6) * 100 into points_left
    from public.week_shares
    where week_shares.week_id = gift.week_id and week_shares.member_id = answering_member_id;
    if not found then
        raise exception 'The week of this request is over'
            using errcode = '22023';
    end if;

    if answer_gift.accept then
        if not exists (
            select from public.members
            where members.id = gift.requester_id and members.active
        ) then
            raise exception 'The member who asked is no longer active'
                using errcode = '22023';
        end if;
        if gift.points > points_left then
            raise exception 'You don''t have that many points left'
                using errcode = '22023';
        end if;
    end if;

    update public.gifts
    set status = case when answer_gift.accept then 'accepted' else 'declined' end,
        answered_at = now()
    where gifts.id = gift.id;
end;
$$;

create function public.cancel_gift(gift_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    canceling_member_id uuid := private.require_member();
    gift public.gifts;
begin
    perform private.lock_family();
    select * into gift
    from public.gifts
    where gifts.id = cancel_gift.gift_id and gifts.requester_id = canceling_member_id;
    if not found then
        raise exception 'This request is not yours to cancel'
            using errcode = '42501';
    end if;
    if gift.status <> 'pending' then
        raise exception 'This request is already closed'
            using errcode = '22023';
    end if;

    update public.gifts
    set status = 'canceled'
    where gifts.id = gift.id;
end;
$$;

grant execute on function public.request_gift(uuid, text, int) to authenticated;
grant execute on function public.answer_gift(uuid, boolean) to authenticated;
grant execute on function public.cancel_gift(uuid) to authenticated;
