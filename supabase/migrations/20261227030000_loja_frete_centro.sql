-- Regra por raio com centro próprio: o alfinete da regra. Sem centro, vale o local da fábrica.
alter table public.loja_frete_regras
  add column centro_lat double precision check (centro_lat is null or centro_lat between -90 and 90),
  add column centro_lng double precision check (centro_lng is null or centro_lng between -180 and 180),
  add constraint loja_frete_centro_par check ((centro_lat is null) = (centro_lng is null)),
  add constraint loja_frete_centro_so_raio check (centro_lat is null or tipo = 'distancia');

create function public.loja_haversine_km(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision) returns double precision
language sql immutable set search_path = '' as $$
  select 6371 * 2 * asin(least(1, sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2))))
$$;

create or replace function public.loja_regra_entrega(p_dono uuid, p_uf text, p_cidade text, p_bairro text, p_lat double precision, p_lng double precision, p_sub int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.loja_config%rowtype; r record; v_dist double precision; v_ok boolean;
  v_frete int; v_desc int; v_custo int; v_esp int;
  b_custo int; b_esp int; b_id bigint; b_nome text; b_frete int; b_desc int; b_prazo int; b_dist double precision;
begin
  select * into c from public.loja_config where dono_id = p_dono;
  for r in select * from public.loja_frete_regras where dono_id = p_dono and ativo loop
    v_dist := null;
    if r.tipo = 'distancia' and p_lat is not null and p_lng is not null then
      if r.centro_lat is not null then v_dist := public.loja_haversine_km(r.centro_lat, r.centro_lng, p_lat, p_lng);
      elsif c.origem_lat is not null and c.origem_lng is not null then v_dist := public.loja_haversine_km(c.origem_lat, c.origem_lng, p_lat, p_lng);
      end if;
    end if;
    v_ok := case r.tipo
      when 'estado' then upper(coalesce(p_uf, '')) = r.uf
      when 'cidade' then upper(coalesce(p_uf, '')) = r.uf and public.loja_norm(p_cidade) = public.loja_norm(r.cidade)
      when 'bairro' then upper(coalesce(p_uf, '')) = r.uf and public.loja_norm(p_cidade) = public.loja_norm(r.cidade) and public.loja_norm(p_bairro) = public.loja_norm(r.bairro)
      when 'distancia' then v_dist is not null and v_dist <= r.distancia_max_km::double precision
      else false end;
    if not v_ok then continue; end if;
    v_frete := case when r.frete_gratis_acima_centavos is not null and p_sub >= r.frete_gratis_acima_centavos then 0 else r.frete_centavos end;
    v_desc := least(p_sub, round(p_sub * r.desconto_percent / 100)::int);
    v_custo := v_frete - v_desc;
    v_esp := case r.tipo when 'bairro' then 4 when 'cidade' then 3 when 'distancia' then 2 else 1 end;
    if b_id is null or v_custo < b_custo or (v_custo = b_custo and v_esp > b_esp) then
      b_id := r.id; b_custo := v_custo; b_esp := v_esp; b_nome := r.nome; b_frete := v_frete; b_desc := v_desc; b_prazo := r.prazo_dias; b_dist := v_dist;
    end if;
  end loop;
  if b_id is not null then
    return jsonb_build_object('regra_id', b_id, 'regra', b_nome, 'frete_centavos', b_frete, 'desconto_centavos', b_desc, 'prazo_dias', b_prazo,
                              'distancia_km', case when b_dist is null then null else round(b_dist::numeric, 1) end, 'origem', 'regra');
  end if;
  v_frete := case when c.dono_id is null then 0
                  when c.frete_gratis_acima_centavos is not null and p_sub >= c.frete_gratis_acima_centavos then 0
                  else c.frete_fixo_centavos end;
  return jsonb_build_object('regra_id', null, 'regra', 'Frete padrão', 'frete_centavos', v_frete, 'desconto_centavos', 0, 'prazo_dias', null, 'distancia_km', null, 'origem', 'padrao');
end $$;
revoke all on function public.loja_regra_entrega(uuid, text, text, text, double precision, double precision, int) from public, anon, authenticated;
revoke all on function public.loja_haversine_km(double precision, double precision, double precision, double precision) from public, anon, authenticated;
