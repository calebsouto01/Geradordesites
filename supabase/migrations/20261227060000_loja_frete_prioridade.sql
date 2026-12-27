-- Prioridade das regras de frete: vale a PRIMEIRA regra da lista que se aplica ao cliente (1 = prioridade máxima),
-- e não mais a mais barata. A ordem é definida pelo administrador, movendo as regras na lista.

alter table public.loja_frete_regras add column prioridade int not null default 0 check (prioridade >= 0);

-- Regras já existentes: seguem a ordem de criação.
update public.loja_frete_regras r set prioridade = x.n
from (select id, row_number() over (partition by dono_id order by created_at, id) as n from public.loja_frete_regras) x
where r.id = x.id;

-- Regra nova entra no fim da lista (menor prioridade).
create function public.loja_frete_prioridade_nova() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.prioridade = 0 then
    select coalesce(max(prioridade), 0) + 1 into new.prioridade from public.loja_frete_regras where dono_id = new.dono_id;
  end if;
  return new;
end $$;
create trigger loja_frete_prioridade_ins before insert on public.loja_frete_regras for each row execute function public.loja_frete_prioridade_nova();

-- Reordena: a lista enviada vira 1, 2, 3… Só o dono da loja pode.
create function public.loja_reordenar_regras(p_ids bigint[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if array_length(p_ids, 1) is null or array_length(p_ids, 1) > 500 then raise exception 'lista_invalida'; end if;
  if (select count(distinct x) from unnest(p_ids) x) <> array_length(p_ids, 1) then raise exception 'lista_invalida'; end if;
  update public.loja_frete_regras r set prioridade = o.n
  from unnest(p_ids) with ordinality as o(id, n)
  where r.id = o.id and r.dono_id = auth.uid();
end $$;
revoke all on function public.loja_reordenar_regras(bigint[]) from public, anon;
grant execute on function public.loja_reordenar_regras(bigint[]) to authenticated;

create or replace function public.loja_regra_entrega(p_dono uuid, p_uf text, p_cidade text, p_bairro text, p_lat double precision, p_lng double precision, p_sub int, p_peso_g int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.loja_config%rowtype; r record; v_dist double precision; v_ok boolean;
  v_frete int; v_desc int;
begin
  select * into c from public.loja_config where dono_id = p_dono;
  -- A primeira regra ligada que se aplica ao endereço vale; as demais são ignoradas.
  for r in select * from public.loja_frete_regras where dono_id = p_dono and ativo order by prioridade, id loop
    v_dist := null;
    if r.tipo in ('distancia', 'km') and p_lat is not null and p_lng is not null then
      if r.tipo = 'distancia' and r.centro_lat is not null then v_dist := public.loja_haversine_km(r.centro_lat, r.centro_lng, p_lat, p_lng);
      elsif c.origem_lat is not null and c.origem_lng is not null then v_dist := public.loja_haversine_km(c.origem_lat, c.origem_lng, p_lat, p_lng);
      end if;
    end if;
    v_ok := case r.tipo
      when 'estado' then upper(coalesce(p_uf, '')) = r.uf
      when 'cidade' then upper(coalesce(p_uf, '')) = r.uf and public.loja_norm(p_cidade) = public.loja_norm(r.cidade)
      when 'bairro' then upper(coalesce(p_uf, '')) = r.uf and public.loja_norm(p_cidade) = public.loja_norm(r.cidade) and public.loja_norm(p_bairro) = public.loja_norm(r.bairro)
      when 'distancia' then v_dist is not null and v_dist <= r.distancia_max_km::double precision
      when 'km' then v_dist is not null and (r.distancia_max_km is null or v_dist <= r.distancia_max_km::double precision)
      else false end;
    if not v_ok then continue; end if;
    v_frete := r.frete_centavos;
    if r.tipo = 'km' then v_frete := v_frete + round(v_dist * r.preco_km_centavos)::int; end if;
    if r.usa_peso and r.tipo <> 'distancia' then v_frete := v_frete + round(coalesce(p_peso_g, 0) / 1000.0 * r.preco_kg_centavos)::int; end if;
    if r.frete_gratis_acima_centavos is not null and p_sub >= r.frete_gratis_acima_centavos then v_frete := 0; end if;
    v_desc := least(p_sub, round(p_sub * r.desconto_percent / 100)::int);
    return jsonb_build_object('regra_id', r.id, 'regra', r.nome, 'prioridade', r.prioridade, 'frete_centavos', v_frete, 'desconto_centavos', v_desc, 'prazo_dias', r.prazo_dias,
                              'distancia_km', case when v_dist is null then null else round(v_dist::numeric, 1) end, 'peso_g', coalesce(p_peso_g, 0), 'origem', 'regra');
  end loop;
  v_frete := case when c.dono_id is null then 0
                  when c.frete_gratis_acima_centavos is not null and p_sub >= c.frete_gratis_acima_centavos then 0
                  else c.frete_fixo_centavos end;
  return jsonb_build_object('regra_id', null, 'regra', 'Frete padrão', 'prioridade', null, 'frete_centavos', v_frete, 'desconto_centavos', 0, 'prazo_dias', null, 'distancia_km', null, 'peso_g', coalesce(p_peso_g, 0), 'origem', 'padrao');
end $$;
