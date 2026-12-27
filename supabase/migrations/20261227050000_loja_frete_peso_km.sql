-- Peso dos produtos e novos tipos de regra: "km" (preço por quilômetro) e peso opcional em km/local fixo.
-- Frete = taxa base + (km × preço do km) + (kg do pedido × preço do kg). Cada parte só entra se a regra a usa.

alter table public.loja_produtos add column peso_g int check (peso_g is null or peso_g between 0 and 100000000);
grant insert (peso_g) on public.loja_produtos to authenticated;
grant update (peso_g) on public.loja_produtos to authenticated;

alter table public.loja_pedidos add column peso_total_g int not null default 0;

alter table public.loja_frete_regras
  add column preco_km_centavos int check (preco_km_centavos is null or preco_km_centavos >= 0),
  add column usa_peso boolean not null default false,
  add column preco_kg_centavos int check (preco_kg_centavos is null or preco_kg_centavos >= 0);

alter table public.loja_frete_regras drop constraint if exists loja_frete_regras_tipo_check;
alter table public.loja_frete_regras drop constraint if exists loja_frete_regras_check;
alter table public.loja_frete_regras
  add constraint loja_frete_regras_tipo_check check (tipo in ('estado','cidade','bairro','distancia','km')),
  add constraint loja_frete_regras_check check (
    (tipo = 'estado' and uf is not null) or
    (tipo = 'cidade' and uf is not null and nullif(btrim(cidade), '') is not null) or
    (tipo = 'bairro' and uf is not null and nullif(btrim(cidade), '') is not null and nullif(btrim(bairro), '') is not null) or
    (tipo = 'distancia' and distancia_max_km is not null) or
    (tipo = 'km' and preco_km_centavos is not null)
  ),
  add constraint loja_frete_peso_check check (not usa_peso or (preco_kg_centavos is not null and tipo <> 'distancia'));

drop function public.loja_regra_entrega(uuid, text, text, text, double precision, double precision, int);
create function public.loja_regra_entrega(p_dono uuid, p_uf text, p_cidade text, p_bairro text, p_lat double precision, p_lng double precision, p_sub int, p_peso_g int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.loja_config%rowtype; r record; v_dist double precision; v_ok boolean;
  v_frete int; v_desc int; v_custo int; v_esp int;
  b_custo int; b_esp int; b_id bigint; b_nome text; b_frete int; b_desc int; b_prazo int; b_dist double precision;
begin
  select * into c from public.loja_config where dono_id = p_dono;
  for r in select * from public.loja_frete_regras where dono_id = p_dono and ativo loop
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
    v_custo := v_frete - v_desc;
    v_esp := case r.tipo when 'bairro' then 4 when 'cidade' then 3 when 'distancia' then 2 when 'km' then 2 else 1 end;
    if b_id is null or v_custo < b_custo or (v_custo = b_custo and v_esp > b_esp) then
      b_id := r.id; b_custo := v_custo; b_esp := v_esp; b_nome := r.nome; b_frete := v_frete; b_desc := v_desc; b_prazo := r.prazo_dias; b_dist := v_dist;
    end if;
  end loop;
  if b_id is not null then
    return jsonb_build_object('regra_id', b_id, 'regra', b_nome, 'frete_centavos', b_frete, 'desconto_centavos', b_desc, 'prazo_dias', b_prazo,
                              'distancia_km', case when b_dist is null then null else round(b_dist::numeric, 1) end, 'peso_g', coalesce(p_peso_g, 0), 'origem', 'regra');
  end if;
  v_frete := case when c.dono_id is null then 0
                  when c.frete_gratis_acima_centavos is not null and p_sub >= c.frete_gratis_acima_centavos then 0
                  else c.frete_fixo_centavos end;
  return jsonb_build_object('regra_id', null, 'regra', 'Frete padrão', 'frete_centavos', v_frete, 'desconto_centavos', 0, 'prazo_dias', null, 'distancia_km', null, 'peso_g', coalesce(p_peso_g, 0), 'origem', 'padrao');
end $$;
revoke all on function public.loja_regra_entrega(uuid, text, text, text, double precision, double precision, int, int) from public, anon, authenticated;

create or replace function public.loja_inserir_pedido(p_dono uuid, p_canal text, p_canal_ref text, p_cliente jsonb, p_itens jsonb, p_frete int, p_desconto int, p_obs text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint; v_num int; v_tipo text; v_nome text;
  v_item jsonb; v_prod public.loja_produtos%rowtype; v_qtd int; v_preco int; v_sub int := 0; v_total int; v_frete int; v_desc int; v_peso int := 0;
  v_reserva boolean := false; v_reg jsonb; v_nota text;
begin
  if p_canal not in ('loja','nuvemshop','mercadopago','marketplace','encomenda','manual') then raise exception 'canal_invalido'; end if;
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 or jsonb_array_length(p_itens) > 100 then raise exception 'itens_invalidos'; end if;
  v_nome := left(btrim(coalesce(p_cliente->>'nome', '')), 160);
  if v_nome = '' then raise exception 'cliente_sem_nome'; end if;
  v_tipo := case when p_cliente->>'tipo' = 'pj' then 'pj' else 'pf' end;
  if coalesce(p_frete, 0) < 0 or coalesce(p_desconto, 0) < 0 then raise exception 'valor_invalido'; end if;

  perform pg_advisory_xact_lock(hashtext('loja_pedido:' || p_dono::text));
  select coalesce(max(numero), 0) + 1 into v_num from public.loja_pedidos where dono_id = p_dono;
  insert into public.loja_pedidos (dono_id, numero, canal, canal_ref, tipo_cliente, cliente_nome, cliente_documento, cliente_email, cliente_telefone, cep, endereco, cidade, uf, frete_centavos, desconto_centavos, observacao)
  values (p_dono, v_num, p_canal, nullif(left(btrim(coalesce(p_canal_ref, '')), 120), ''), v_tipo, v_nome,
          nullif(left(btrim(coalesce(p_cliente->>'documento', '')), 20), ''), nullif(left(btrim(coalesce(p_cliente->>'email', '')), 160), ''),
          nullif(left(btrim(coalesce(p_cliente->>'telefone', '')), 30), ''), nullif(left(btrim(coalesce(p_cliente->>'cep', '')), 10), ''),
          nullif(left(btrim(coalesce(p_cliente->>'endereco', '')), 240), ''), nullif(left(btrim(coalesce(p_cliente->>'cidade', '')), 80), ''),
          nullif(upper(left(btrim(coalesce(p_cliente->>'uf', '')), 2)), ''), coalesce(p_frete, 0), coalesce(p_desconto, 0),
          nullif(left(btrim(coalesce(p_obs, '')), 2000), ''))
  returning id into v_id;

  for v_item in select i from jsonb_array_elements(p_itens) i order by (i->>'produto_id')::bigint loop
    v_qtd := (v_item->>'quantidade')::int;
    if v_qtd is null or v_qtd <= 0 or v_qtd > 100000 then raise exception 'quantidade_invalida'; end if;
    select * into v_prod from public.loja_produtos where id = (v_item->>'produto_id')::bigint and dono_id = p_dono for update;
    if not found or not v_prod.ativo then raise exception 'produto_indisponivel'; end if;
    v_preco := case when v_tipo = 'pj' and v_prod.preco_cnpj_centavos is not null then v_prod.preco_cnpj_centavos else v_prod.preco_centavos end;
    insert into public.loja_pedido_itens (pedido_id, dono_id, produto_id, nome, quantidade, preco_centavos) values (v_id, p_dono, v_prod.id, v_prod.nome, v_qtd, v_preco);
    v_sub := v_sub + v_preco * v_qtd;
    v_peso := v_peso + coalesce(v_prod.peso_g, 0) * v_qtd;
    if not v_prod.sob_encomenda then
      perform public.loja_mover_estoque(v_prod.id, -v_qtd, 'Pedido #' || v_num, v_id);
      v_reserva := true;
    end if;
  end loop;

  v_nota := case when p_canal = 'loja' then 'Pedido feito na loja própria' else 'Pedido criado' end;
  v_frete := p_frete; v_desc := p_desconto;
  if p_frete is null then
    v_reg := public.loja_regra_entrega(p_dono, p_cliente->>'uf', p_cliente->>'cidade', p_cliente->>'bairro',
                                       nullif(p_cliente->>'lat', '')::double precision, nullif(p_cliente->>'lng', '')::double precision, v_sub, v_peso);
    v_frete := (v_reg->>'frete_centavos')::int;
    if p_desconto is null then v_desc := (v_reg->>'desconto_centavos')::int; end if;
    v_nota := v_nota || '. Frete: ' || (v_reg->>'regra');
  end if;
  v_desc := least(coalesce(v_desc, 0), v_sub);
  v_total := greatest(v_sub + v_frete - v_desc, 0);
  update public.loja_pedidos set subtotal_centavos = v_sub, frete_centavos = v_frete, desconto_centavos = v_desc, total_centavos = v_total, estoque_reservado = v_reserva, peso_total_g = v_peso where id = v_id;
  insert into public.loja_pedido_eventos (pedido_id, dono_id, status, nota) values (v_id, p_dono, 'recebido', v_nota);
  return v_id;
end $$;

create or replace function public.loja_cotar_entrega(p_slug text, p_itens jsonb, p_cliente jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v public.loja_config%rowtype; v_sub int := 0; v_peso int := 0; v_item jsonb; v_preco int; v_pg int; v_qtd int; v_reg jsonb;
begin
  select * into v from public.loja_config where slug = p_slug and ativa;
  if not found then return null; end if;
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 or jsonb_array_length(p_itens) > 100 then return null; end if;
  for v_item in select i from jsonb_array_elements(p_itens) i loop
    v_preco := null;
    select preco_centavos, peso_g into v_preco, v_pg from public.loja_produtos where id = (v_item->>'produto_id')::bigint and dono_id = v.dono_id and ativo;
    if v_preco is null then return null; end if;
    v_qtd := greatest(least((v_item->>'quantidade')::int, 100000), 1);
    v_sub := v_sub + v_preco * v_qtd;
    v_peso := v_peso + coalesce(v_pg, 0) * v_qtd;
  end loop;
  v_reg := public.loja_regra_entrega(v.dono_id, p_cliente->>'uf', p_cliente->>'cidade', p_cliente->>'bairro',
                                     nullif(p_cliente->>'lat', '')::double precision, nullif(p_cliente->>'lng', '')::double precision, v_sub, v_peso);
  return v_reg || jsonb_build_object('subtotal_centavos', v_sub, 'total_centavos', greatest(v_sub + (v_reg->>'frete_centavos')::int - (v_reg->>'desconto_centavos')::int, 0));
end $$;
