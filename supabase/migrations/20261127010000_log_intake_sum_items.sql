-- Entry totals are now always derived from the inserted items, never trusted from the client payload.
create or replace function public.log_intake(
  p_local_date date,
  p_source public.intake_source,
  p_raw_input text,
  p_analysis jsonb,
  p_clarification_answer text default null
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_entry_id uuid;
  v_item jsonb;
  v_pos int := 0;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  if jsonb_typeof(p_analysis -> 'items') <> 'array' or jsonb_array_length(p_analysis -> 'items') = 0 then
    raise exception 'analysis_has_no_items';
  end if;
  if jsonb_array_length(p_analysis -> 'items') > 40 then raise exception 'too_many_items'; end if;

  insert into public.intake_entries (local_date, source, raw_input, clarification_question, clarification_answer, coach_feedback)
  values (p_local_date, p_source, left(p_raw_input, 2000), p_analysis ->> 'clarification_question',
          left(p_clarification_answer, 500), left(p_analysis ->> 'coach_feedback', 600))
  returning id into v_entry_id;

  for v_item in select * from jsonb_array_elements(p_analysis -> 'items') loop
    insert into public.intake_items (
      entry_id, position, name, quantity_description, calories, protein_g, fiber_g, saturated_fat_g,
      refined_added_sugar_g, natural_dairy_fruit_sugar_g, salt_g, water_ml, caffeine_drinks,
      plant_assets, is_packaged_product
    ) values (
      v_entry_id, v_pos, left(coalesce(v_item ->> 'name', 'Item'), 200), left(v_item ->> 'quantity_description', 200),
      least(greatest(coalesce((v_item ->> 'calories')::numeric, 0), 0), 10000),
      least(greatest(coalesce((v_item ->> 'protein_g')::numeric, 0), 0), 500),
      least(greatest(coalesce((v_item ->> 'fiber_g')::numeric, 0), 0), 200),
      least(greatest(coalesce((v_item ->> 'saturated_fat_g')::numeric, 0), 0), 400),
      least(greatest(coalesce((v_item ->> 'refined_added_sugar_g')::numeric, 0), 0), 1000),
      least(greatest(coalesce((v_item ->> 'natural_dairy_fruit_sugar_g')::numeric, 0), 0), 1000),
      least(greatest(coalesce((v_item ->> 'salt_g')::numeric, 0), 0), 100),
      least(greatest(coalesce((v_item ->> 'water_ml')::numeric, 0), 0), 10000),
      least(greatest(coalesce((v_item ->> 'caffeine_drinks')::numeric, 0), 0), 20),
      coalesce((select array_agg(left(x, 80)) from jsonb_array_elements_text(coalesce(v_item -> 'plant_assets', '[]'::jsonb)) x), '{}'),
      coalesce((v_item ->> 'is_packaged_product')::boolean, false)
    );
    v_pos := v_pos + 1;
  end loop;

  update public.intake_entries e set
    calories = s.calories, protein_g = s.protein_g, fiber_g = s.fiber_g, saturated_fat_g = s.saturated_fat_g,
    refined_added_sugar_g = s.refined_added_sugar_g, natural_dairy_fruit_sugar_g = s.natural_dairy_fruit_sugar_g,
    salt_g = s.salt_g, water_ml = s.water_ml, caffeine_drinks = s.caffeine_drinks
  from (
    select sum(calories) calories, sum(protein_g) protein_g, sum(fiber_g) fiber_g, sum(saturated_fat_g) saturated_fat_g,
      sum(refined_added_sugar_g) refined_added_sugar_g, sum(natural_dairy_fruit_sugar_g) natural_dairy_fruit_sugar_g,
      sum(salt_g) salt_g, sum(water_ml) water_ml, sum(caffeine_drinks) caffeine_drinks
    from public.intake_items where entry_id = v_entry_id
  ) s
  where e.id = v_entry_id;

  return v_entry_id;
end; $$;
revoke all on function public.log_intake(date, public.intake_source, text, jsonb, text) from public, anon;
grant execute on function public.log_intake(date, public.intake_source, text, jsonb, text) to authenticated;
