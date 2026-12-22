begin;
select plan(16);

create function pg_temp.relations(kinds text[])
returns table (id oid, schema_name name, relation_name name, full_name text)
language sql
as $$
    select
        pg_class.oid,
        pg_namespace.nspname,
        pg_class.relname,
        format('%I.%I', pg_namespace.nspname, pg_class.relname)
    from pg_class
    join pg_namespace on pg_namespace.oid = pg_class.relnamespace
    where pg_namespace.nspname in ('public', 'private')
        and pg_class.relkind::text = any (kinds)
        and not exists (
            select from pg_depend
            where pg_depend.classid = 'pg_class'::regclass
                and pg_depend.objid = pg_class.oid
                and pg_depend.deptype = 'e'
        );
$$;

create function pg_temp.tables()
returns table (id oid, schema_name name, relation_name name, full_name text)
language sql
as $$
    select * from pg_temp.relations('{r,p,f}');
$$;

create function pg_temp.views()
returns table (id oid, schema_name name, relation_name name, full_name text)
language sql
as $$
    select * from pg_temp.relations('{v,m}');
$$;

create function pg_temp.functions()
returns table (id oid, schema_name name, full_name text, definer boolean, settings text[])
language sql
as $$
    select
        pg_proc.oid,
        pg_namespace.nspname,
        format(
            '%I.%I(%s)',
            pg_namespace.nspname,
            pg_proc.proname,
            oidvectortypes(pg_proc.proargtypes)
        ),
        pg_proc.prosecdef,
        pg_proc.proconfig
    from pg_proc
    join pg_namespace on pg_namespace.oid = pg_proc.pronamespace
    where pg_namespace.nspname in ('public', 'private')
        and not exists (
            select from pg_depend
            where pg_depend.classid = 'pg_proc'::regclass
                and pg_depend.objid = pg_proc.oid
                and pg_depend.deptype = 'e'
        );
$$;

create function pg_temp.failures(checked bigint, failed text[])
returns text[]
language sql
as $$
    select case when checked = 0 then '{nothing was checked}' else coalesce(failed, '{}') end;
$$;

create function pg_temp.outcome(statement text)
returns text
language plpgsql
as $$
declare
    row_count bigint;
begin
    execute statement;
    get diagnostics row_count = row_count;
    return case when row_count > 0 then 'rows' else 'no rows' end;
exception
    when insufficient_privilege then
        return 'refused';
    when others then
        return sqlerrm;
end;
$$;

create function pg_temp.reads()
returns table (full_name text, outcome text)
language sql
as $$
    select
        relations.full_name,
        pg_temp.outcome(format(
            'select %s from %s',
            coalesce(
                (
                    select string_agg(quote_ident(pg_attribute.attname), ', ')
                    from pg_attribute
                    where pg_attribute.attrelid = relations.id
                        and pg_attribute.attnum > 0
                        and not pg_attribute.attisdropped
                        and has_column_privilege(relations.id, pg_attribute.attnum, 'select')
                ),
                '*'
            ),
            relations.full_name
        ))
    from (
        select * from pg_temp.tables()
        union all
        select * from pg_temp.views()
    ) as relations;
$$;

-- Column by column, because a grant can cover only some of them.
create function pg_temp.writes()
returns table (statement text, outcome text)
language sql
as $$
    select attempt.statement, pg_temp.outcome(attempt.statement)
    from (
        select format(write.template, tables.full_name, pg_attribute.attname) as statement
        from pg_temp.tables() as tables
        join pg_attribute
            on pg_attribute.attrelid = tables.id
            and pg_attribute.attnum > 0
            and not pg_attribute.attisdropped
        cross join (
            values ('insert into %s (%I) values (default)'), ('update %s set %I = default')
        ) as write (template)
        union all
        select format('delete from %s', tables.full_name)
        from pg_temp.tables() as tables
    ) as attempt;
$$;

create function pg_temp.utc(moment timestamptz)
returns text
language sql
as $$
    select to_char(moment at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
$$;

create function pg_temp.use(model text)
returns jsonb
language sql
as $$
    select jsonb_build_object(
        'model', use.model,
        'used_at', pg_temp.utc(now()),
        'input_tokens', 1000,
        'cached_tokens', 0,
        'output_tokens', 0
    );
$$;

create function pg_temp.weekly_reading(read_at timestamptz)
returns jsonb
language sql
as $$
    select jsonb_build_object(
        'read_at', pg_temp.utc(weekly_reading.read_at),
        'limits', jsonb_build_array(jsonb_build_object(
            'group', 'gemini',
            'window', 'weekly',
            'remaining', 0.1,
            'resets_at', pg_temp.utc(weekly_reading.read_at + interval '3 days')
        ))
    );
$$;

grant execute on all functions in schema pg_temp to anon, authenticated;

select is(
    pg_temp.failures(
        count(*),
        array_agg(tables.full_name order by tables.full_name)
            filter (where not pg_class.relrowsecurity)
    ),
    '{}',
    'Every table has row-level security'
)
from pg_temp.tables() as tables
join pg_class on pg_class.oid = tables.id
where tables.schema_name = 'public';

select is(
    pg_temp.failures(
        count(*),
        array_agg(views.full_name order by views.full_name) filter (
            where not exists (
                select from pg_options_to_table(pg_class.reloptions) as setting
                where setting.option_name = 'security_invoker'
                    and setting.option_value::boolean
            )
        )
    ),
    '{}',
    'Every view reads with the permissions of whoever asks'
)
from pg_temp.views() as views
join pg_class on pg_class.oid = views.id;

select is(
    pg_temp.failures(
        count(*),
        array_agg(
            format('%s can %s %s', api_role.name, write.privilege, relations.full_name)
            order by api_role.name, write.privilege, relations.full_name
        ) filter (
            where case
                when write.privilege in ('insert', 'update')
                    then has_any_column_privilege(api_role.name, relations.id, write.privilege)
                else has_table_privilege(api_role.name, relations.id, write.privilege)
            end
        )
    ),
    '{}',
    'No API role can write to any table, column, view or sequence'
)
from pg_temp.relations('{r,p,f,v,m,S}') as relations
cross join (values ('anon'), ('authenticated')) as api_role (name)
cross join (values ('insert'), ('update'), ('delete'), ('truncate')) as write (privilege);

select is(
    pg_temp.failures(
        count(*),
        array_agg(relations.full_name order by relations.full_name)
            filter (where has_any_column_privilege('anon', relations.id, 'select'))
    ),
    '{}',
    'anon can''t select from any table or view, not even one column'
)
from pg_temp.relations('{r,p,f,v,m}') as relations;

select is(
    array_agg(functions.full_name order by functions.full_name),
    '{"public.report_usage(text, jsonb)"}',
    'anon can only execute report_usage'
)
from pg_temp.functions() as functions
where has_function_privilege('anon', functions.id, 'execute');

select is(
    array_agg(functions.full_name order by functions.full_name),
    array[
        'public.answer_gift(uuid, boolean)',
        'public.cancel_gift(uuid)',
        'public.create_device(text)',
        'public.request_gift(uuid, text, integer)',
        'public.revoke_device(uuid)'
    ],
    'authenticated can only execute the member operations'
)
from pg_temp.functions() as functions
where functions.schema_name = 'public'
    and has_function_privilege('authenticated', functions.id, 'execute');

select is(
    pg_temp.failures(
        count(*),
        array_agg(functions.full_name order by functions.full_name)
            filter (where ('search_path=""' = any (functions.settings)) is not true)
    ),
    '{}',
    'Every security definer function has an empty search_path'
)
from pg_temp.functions() as functions
where functions.definer;

select is(
    pg_temp.failures(
        count(*),
        array_agg(api_role.name order by api_role.name)
            filter (where has_schema_privilege(api_role.name, 'private', 'usage'))
    ),
    '{}',
    'No API role can use the schema private'
)
from (values ('anon'), ('authenticated'), ('service_role')) as api_role (name);

select tests.add_member('ana') as ana_id \gset
select tests.add_member('bob') as bob_id \gset
select tests.add_member('leo') as leo_id \gset
select tests.add_device('ana') as ana_key \gset

set local role anon;
select tests.report(:'ana_key', '[]', pg_temp.weekly_reading(now() - interval '30 days'));
select tests.report(
    :'ana_key',
    jsonb_build_array(pg_temp.use('gemini-4-carbon'), pg_temp.use('unpriced-model')),
    pg_temp.weekly_reading(now())
);
select tests.sign_out();
select tests.sign_in('bob');
select public.request_gift(:'leo_id', 'gemini', 5);
select tests.sign_out();

select is(
    pg_temp.failures(
        count(*),
        array_agg(reads.full_name order by reads.full_name) filter (where reads.outcome <> 'rows')
    ),
    '{}',
    'Every table and view has rows to read'
)
from pg_temp.reads() as reads;

select tests.sign_in('bob');
select is(
    pg_temp.failures(
        count(*) filter (where reads.outcome <> 'refused'),
        array_agg(reads.full_name || ': ' || reads.outcome order by reads.full_name)
            filter (where reads.outcome not in ('rows', 'refused'))
    ),
    '{}',
    'An active member reads rows from every table and view granted to members'
)
from pg_temp.reads() as reads;
select tests.sign_out();

select tests.sign_in_stranger();
select is(
    pg_temp.failures(
        count(*) filter (where reads.outcome <> 'refused'),
        array_agg(reads.full_name || ': ' || reads.outcome order by reads.full_name)
            filter (where reads.outcome not in ('no rows', 'refused'))
    ),
    '{}',
    'A stranger signs in: they get no rows from any table or view'
)
from pg_temp.reads() as reads;
select tests.sign_out();

set local role anon;
select is(
    pg_temp.failures(
        count(*),
        array_agg(reads.full_name || ': ' || reads.outcome order by reads.full_name)
            filter (where reads.outcome <> 'refused')
    ),
    '{}',
    'A request without signing in: reading any table or view is refused'
)
from pg_temp.reads() as reads;
select tests.sign_out();

select tests.sign_in('leo');
select is(
    pg_temp.failures(
        count(*) filter (where reads.outcome <> 'refused'),
        array_agg(reads.full_name || ': ' || reads.outcome order by reads.full_name)
            filter (where reads.outcome not in ('rows', 'refused'))
    ),
    '{}',
    'A member who left: they read rows from every table and view before leaving'
)
from pg_temp.reads() as reads;
select tests.sign_out();
update public.members set active = false where id = :'leo_id';
select tests.sign_in('leo');
select is(
    pg_temp.failures(
        count(*) filter (where reads.outcome <> 'refused'),
        array_agg(reads.full_name || ': ' || reads.outcome order by reads.full_name)
            filter (where reads.outcome not in ('no rows', 'refused'))
    ),
    '{}',
    'A member who left: they get no rows from any table or view'
)
from pg_temp.reads() as reads;
select tests.sign_out();

select tests.sign_in('bob');
select is(
    pg_temp.failures(
        count(*),
        array_agg(writes.statement || ': ' || writes.outcome order by writes.statement)
            filter (where writes.outcome <> 'refused')
    ),
    '{}',
    'A member writes directly to a table: every insert, update and delete is refused'
)
from pg_temp.writes() as writes;
select tests.sign_out();

set local role anon;
select is(
    pg_temp.failures(
        count(*),
        array_agg(writes.statement || ': ' || writes.outcome order by writes.statement)
            filter (where writes.outcome <> 'refused')
    ),
    '{}',
    'Without signing in, every insert, update and delete is refused'
)
from pg_temp.writes() as writes;
select tests.sign_out();

select * from finish();
rollback;
