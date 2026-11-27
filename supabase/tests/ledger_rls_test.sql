\set ON_ERROR_STOP 1
insert into auth.users(id, raw_user_meta_data) values ('11111111-1111-1111-1111-111111111111','{"full_name":"A"}'),('22222222-2222-2222-2222-222222222222','{}');
select count(*) as profiles_created from public.profiles;

set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false);
select public.log_intake('2026-11-27','text','eggs and berries',
 '{"items":[{"name":"Eggs","quantity_description":"2 large","calories":143,"protein_g":12.6,"fiber_g":0,"saturated_fat_g":3.1,"refined_added_sugar_g":0,"natural_dairy_fruit_sugar_g":0.4,"salt_g":0.36,"water_ml":0,"caffeine_drinks":0,"plant_assets":[],"is_packaged_product":false},
            {"name":"Blueberries","quantity_description":"80g","calories":46,"protein_g":0.6,"fiber_g":2,"saturated_fat_g":0,"refined_added_sugar_g":0,"natural_dairy_fruit_sugar_g":8,"salt_g":0,"water_ml":0,"caffeine_drinks":0,"plant_assets":["Blueberries"],"is_packaged_product":false}],
   "totals":{"calories":189,"protein_g":13.2,"fiber_g":2,"saturated_fat_g":3.1,"refined_added_sugar_g":0,"natural_dairy_fruit_sugar_g":8.4,"salt_g":0.36,"water_ml":0,"caffeine_drinks":0},
   "needs_clarification":false,"clarification_question":null,"coach_feedback":"Good."}'::jsonb) is not null as logged;
select public.log_intake('2026-11-27','text','berries again',
 '{"items":[{"name":"Mix","calories":50,"plant_assets":["blueberries","Pistachios"," "]}],"totals":{"calories":50}}'::jsonb) is not null as logged2;
select local_date, entry_count, calories, protein_g, plant_species, plant_points from public.daily_ledger;

-- free user cannot create usuals
do $$ begin
  insert into public.usuals(label, analysis) values ('x','{}');
  raise exception 'SHOULD_HAVE_FAILED';
exception when insufficient_privilege then raise notice 'usuals blocked for free user: OK';
end $$;
-- cannot write entitlements
do $$ begin
  insert into public.entitlements(user_id) values ('11111111-1111-1111-1111-111111111111');
  raise exception 'SHOULD_HAVE_FAILED';
exception when insufficient_privilege then raise notice 'entitlement self-grant blocked: OK';
end $$;
-- cannot call bump_ai_usage
do $$ begin
  perform public.bump_ai_usage(auth.uid(), current_date, 'photo', 3);
  raise exception 'SHOULD_HAVE_FAILED';
exception when insufficient_privilege then raise notice 'quota fn blocked for clients: OK';
end $$;

-- user B sees nothing of A
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false);
select count(*) as b_sees_entries from public.intake_entries;
select count(*) as b_sees_ledger from public.daily_ledger;
reset role;

-- service role: grant pro, quota
set role service_role;
insert into public.entitlements(user_id, expires_at) values ('11111111-1111-1111-1111-111111111111', now() + interval '7 days');
select public.bump_ai_usage('11111111-1111-1111-1111-111111111111','2026-11-27','photo',2) as c1, public.bump_ai_usage('11111111-1111-1111-1111-111111111111','2026-11-27','photo',2) as c2;
do $$ begin
  perform public.bump_ai_usage('11111111-1111-1111-1111-111111111111','2026-11-27','photo',2);
  raise exception 'SHOULD_HAVE_FAILED';
exception when others then if sqlerrm = 'quota_exceeded' then raise notice 'quota enforced: OK'; else raise; end if;
end $$;
reset role;

set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false);
select public.is_pro(auth.uid()) as a_is_pro;
insert into public.usuals(label, analysis) values ('Shake','{"items":[]}'); select count(*) as usuals_after_pro from public.usuals;
reset role;
delete from auth.users where id='11111111-1111-1111-1111-111111111111';
select (select count(*) from public.intake_entries) as entries_after_delete, (select count(*) from public.usuals) as usuals_after_delete;
