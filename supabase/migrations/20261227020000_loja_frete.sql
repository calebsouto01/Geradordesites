-- Frete e promoções por região: estado, cidade, bairro ou distância da fábrica.
-- Regra de desempate: vale a que sai mais barata para o cliente (frete menos desconto); empate: a mais específica.

alter table public.loja_config
  add column origem_lat double precision check (origem_lat is null or origem_lat between -90 and 90),
  add column origem_lng double precision check (origem_lng is null or origem_lng between -180 and 180),
  add column origem_rotulo text check (origem_rotulo is null or char_length(origem_rotulo) <= 200);

create function public.loja_norm(t text) returns text language sql immutable set search_path = '' as $$
  select lower(btrim(translate(coalesce(t, ''), 'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ', 'aaaaaeeeeiiiiooooouuuucnaaaaaeeeeiiiiooooouuuucn')))
$$;

create table public.loja_frete_regras (
  id bigint generated always as identity primary key,
  dono_id uuid not null references auth.users(id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 1 and 120),
  tipo text not null check (tipo in ('estado','cidade','bairro','distancia')),
  uf text check (uf is null or uf ~ '^[A-Z]{2}$'),
  cidade text check (cidade is null or char_length(cidade) <= 80),
  bairro text check (bairro is null or char_length(bairro) <= 80),
  distancia_max_km numeric(8,2) check (distancia_max_km is null or distancia_max_km > 0),
  frete_centavos int not null default 0 check (frete_centavos >= 0),
  frete_gratis_acima_centavos int check (frete_gratis_acima_centavos is null or frete_gratis_acima_centavos >= 0),
  desconto_percent numeric(5,2) not null default 0 check (desconto_percent between 0 and 100),
  prazo_dias int check (prazo_dias is null or prazo_dias between 0 and 365),
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (tipo = 'estado' and uf is not null) or
    (tipo = 'cidade' and uf is not null and nullif(btrim(cidade), '') is not null) or
    (tipo = 'bairro' and uf is not null and nullif(btrim(cidade), '') is not null and nullif(btrim(bairro), '') is not null) or
    (tipo = 'distancia' and distancia_max_km is not null)
  )
);
create index loja_frete_regras_dono_idx on public.loja_frete_regras (dono_id);
alter table public.loja_frete_regras enable row level security;
create policy loja_frete_select on public.loja_frete_regras for select to authenticated using (public.loja_pode(dono_id, array['admin','vendas','expedicao','financeiro']));
create policy loja_frete_insert on public.loja_frete_regras for insert to authenticated with check (dono_id = auth.uid());
create policy loja_frete_update on public.loja_frete_regras for update to authenticated using (dono_id = auth.uid()) with check (dono_id = auth.uid());
create policy loja_frete_delete on public.loja_frete_regras for delete to authenticated using (dono_id = auth.uid());
revoke all on public.loja_frete_regras from anon;
revoke truncate on public.loja_frete_regras from authenticated;
create trigger loja_frete_data before update on public.loja_frete_regras for each row execute function public.marcar_atualizacao();

-- Escolhe a melhor regra para um endereço. Uso interno.
create function public.loja_regra_entrega(p_dono uuid, p_uf text, p_cidade text, p_bairro text, p_lat double precision, p_lng double precision, p_sub int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.loja_config%rowtype; r record; v_dist double precision; v_ok boolean;
  v_frete int; v_desc int; v_custo int; v_esp int;
  b_custo int; b_esp int; b_id bigint; b_nome text; b_frete int; b_desc int; b_prazo int;
begin
  select * into c from public.loja_config where dono_id = p_dono;
  if c.origem_lat is not null and c.origem_lng is not null and p_lat is not null and p_lng is not null then
    v_dist := 6371 * 2 * asin(least(1, sqrt(
      power(sin(radians(p_lat - c.origem_lat) / 2), 2) +
      cos(radians(c.origem_lat)) * cos(radians(p_lat)) * power(sin(radians(p_lng - c.origem_lng) / 2), 2))));
  end if;
  for r in select * from public.loja_frete_regras where dono_id = p_dono and ativo loop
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
      b_id := r.id; b_custo := v_custo; b_esp := v_esp; b_nome := r.nome; b_frete := v_frete; b_desc := v_desc; b_prazo := r.prazo_dias;
    end if;
  end loop;
  if b_id is not null then
    return jsonb_build_object('regra_id', b_id, 'regra', b_nome, 'frete_centavos', b_frete, 'desconto_centavos', b_desc, 'prazo_dias', b_prazo,
                              'distancia_km', case when v_dist is null then null else round(v_dist::numeric, 1) end, 'origem', 'regra');
  end if;
  v_frete := case when c.dono_id is null then 0
                  when c.frete_gratis_acima_centavos is not null and p_sub >= c.frete_gratis_acima_centavos then 0
                  else c.frete_fixo_centavos end;
  return jsonb_build_object('regra_id', null, 'regra', 'Frete padrão', 'frete_centavos', v_frete, 'desconto_centavos', 0, 'prazo_dias', null,
                            'distancia_km', case when v_dist is null then null else round(v_dist::numeric, 1) end, 'origem', 'padrao');
end $$;
revoke all on function public.loja_regra_entrega(uuid, text, text, text, double precision, double precision, int) from public, anon, authenticated;

-- Pedido: com frete nulo, o frete e o desconto vêm das regras de região.
create or replace function public.loja_inserir_pedido(p_dono uuid, p_canal text, p_canal_ref text, p_cliente jsonb, p_itens jsonb, p_frete int, p_desconto int, p_obs text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint; v_num int; v_tipo text; v_nome text;
  v_item jsonb; v_prod public.loja_produtos%rowtype; v_qtd int; v_preco int; v_sub int := 0; v_total int; v_frete int; v_desc int;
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
    if not v_prod.sob_encomenda then
      perform public.loja_mover_estoque(v_prod.id, -v_qtd, 'Pedido #' || v_num, v_id);
      v_reserva := true;
    end if;
  end loop;

  v_nota := case when p_canal = 'loja' then 'Pedido feito na loja própria' else 'Pedido criado' end;
  v_frete := p_frete; v_desc := p_desconto;
  if p_frete is null then
    v_reg := public.loja_regra_entrega(p_dono, p_cliente->>'uf', p_cliente->>'cidade', p_cliente->>'bairro',
                                       nullif(p_cliente->>'lat', '')::double precision, nullif(p_cliente->>'lng', '')::double precision, v_sub);
    v_frete := (v_reg->>'frete_centavos')::int;
    if p_desconto is null then v_desc := (v_reg->>'desconto_centavos')::int; end if;
    v_nota := v_nota || '. Frete: ' || (v_reg->>'regra');
  end if;
  v_desc := least(coalesce(v_desc, 0), v_sub);
  v_total := greatest(v_sub + v_frete - v_desc, 0);
  update public.loja_pedidos set subtotal_centavos = v_sub, frete_centavos = v_frete, desconto_centavos = v_desc, total_centavos = v_total, estoque_reservado = v_reserva where id = v_id;
  insert into public.loja_pedido_eventos (pedido_id, dono_id, status, nota) values (v_id, p_dono, 'recebido', v_nota);
  return v_id;
end $$;

-- Pedido público: frete e desconto sempre pelas regras.
create or replace function public.loja_pedido_publico(p_slug text, p_cliente jsonb, p_itens jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.loja_config%rowtype; v_id bigint; r public.loja_pedidos%rowtype;
begin
  select * into v from public.loja_config where slug = p_slug and ativa;
  if not found then raise exception 'loja_indisponivel'; end if;
  v_id := public.loja_inserir_pedido(v.dono_id, 'loja', null, jsonb_set(coalesce(p_cliente, '{}'::jsonb), '{tipo}', '"pf"'), p_itens, null, null, null);
  select * into r from public.loja_pedidos where id = v_id;
  return jsonb_build_object('token', r.token, 'numero', r.numero, 'total_centavos', r.total_centavos);
end $$;

-- Cotação para a tela do carrinho: calcula o subtotal pelos preços do cadastro e aplica a melhor regra.
create function public.loja_cotar_entrega(p_slug text, p_itens jsonb, p_cliente jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v public.loja_config%rowtype; v_sub int := 0; v_item jsonb; v_preco int; v_reg jsonb;
begin
  select * into v from public.loja_config where slug = p_slug and ativa;
  if not found then return null; end if;
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 or jsonb_array_length(p_itens) > 100 then return null; end if;
  for v_item in select i from jsonb_array_elements(p_itens) i loop
    select preco_centavos into v_preco from public.loja_produtos where id = (v_item->>'produto_id')::bigint and dono_id = v.dono_id and ativo;
    if v_preco is null then return null; end if;
    v_sub := v_sub + v_preco * greatest(least((v_item->>'quantidade')::int, 100000), 1);
  end loop;
  v_reg := public.loja_regra_entrega(v.dono_id, p_cliente->>'uf', p_cliente->>'cidade', p_cliente->>'bairro',
                                     nullif(p_cliente->>'lat', '')::double precision, nullif(p_cliente->>'lng', '')::double precision, v_sub);
  return v_reg || jsonb_build_object('subtotal_centavos', v_sub, 'total_centavos', greatest(v_sub + (v_reg->>'frete_centavos')::int - (v_reg->>'desconto_centavos')::int, 0));
end $$;
revoke all on function public.loja_cotar_entrega(text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.loja_cotar_entrega(text, jsonb, jsonb) to service_role;
