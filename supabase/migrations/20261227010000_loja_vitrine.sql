-- Loja própria (vitrine pública): configuração da vitrine, pedido feito pelo cliente sem login e consulta do pedido.
-- Regras: o cliente nunca vê estoque exato nem dados de outros clientes; o pedido público só é criado pelo servidor
-- (chave de serviço), com limite por IP; o acompanhamento usa um código secreto (token) do pedido.

-- ===== Configuração da vitrine =====
create table public.loja_config (
  dono_id uuid primary key references auth.users(id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,40}$'),
  nome text not null check (char_length(btrim(nome)) between 1 and 120),
  descricao text check (descricao is null or char_length(descricao) <= 1000),
  whatsapp text check (whatsapp is null or char_length(whatsapp) <= 30),
  ativa boolean not null default false,
  frete_fixo_centavos int not null default 0 check (frete_fixo_centavos >= 0),
  frete_gratis_acima_centavos int check (frete_gratis_acima_centavos is null or frete_gratis_acima_centavos >= 0),
  instrucoes_pagamento text check (instrucoes_pagamento is null or char_length(instrucoes_pagamento) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.loja_config enable row level security;
create policy loja_config_select on public.loja_config for select to authenticated using (public.loja_pode(dono_id, array['admin','vendas','expedicao','financeiro']));
create policy loja_config_insert on public.loja_config for insert to authenticated with check (dono_id = auth.uid());
create policy loja_config_update on public.loja_config for update to authenticated using (dono_id = auth.uid()) with check (dono_id = auth.uid());
revoke all on public.loja_config from anon;
revoke delete, truncate on public.loja_config from authenticated;
create trigger loja_config_data before update on public.loja_config for each row execute function public.marcar_atualizacao();

-- Código secreto para o cliente acompanhar o próprio pedido sem login.
alter table public.loja_pedidos add column token uuid not null default gen_random_uuid();
create unique index loja_pedidos_token_idx on public.loja_pedidos (token);

-- ===== Criação de pedido (núcleo, sem verificação de login) =====
-- p_frete nulo = calcula pelo cadastro da vitrine (valor fixo, ou grátis acima de um valor).
-- Uso interno: só é chamada por outras funções.
create function public.loja_inserir_pedido(p_dono uuid, p_canal text, p_canal_ref text, p_cliente jsonb, p_itens jsonb, p_frete int, p_desconto int, p_obs text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint; v_num int; v_tipo text; v_nome text;
  v_item jsonb; v_prod public.loja_produtos%rowtype; v_qtd int; v_preco int; v_sub int := 0; v_total int; v_frete int;
  v_reserva boolean := false; v_cfg public.loja_config%rowtype;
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

  -- Trava os produtos em ordem fixa para que dois pedidos simultâneos não se bloqueiem.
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

  if p_frete is null then
    select * into v_cfg from public.loja_config where dono_id = p_dono;
    v_frete := case when not found then 0
                    when v_cfg.frete_gratis_acima_centavos is not null and v_sub >= v_cfg.frete_gratis_acima_centavos then 0
                    else v_cfg.frete_fixo_centavos end;
  else
    v_frete := p_frete;
  end if;
  v_total := greatest(v_sub + v_frete - coalesce(p_desconto, 0), 0);
  update public.loja_pedidos set subtotal_centavos = v_sub, frete_centavos = v_frete, total_centavos = v_total, estoque_reservado = v_reserva where id = v_id;
  insert into public.loja_pedido_eventos (pedido_id, dono_id, status, nota)
  values (v_id, p_dono, 'recebido', case when p_canal = 'loja' then 'Pedido feito na loja própria' else 'Pedido criado' end);
  return v_id;
end $$;
revoke all on function public.loja_inserir_pedido(uuid, text, text, jsonb, jsonb, int, int, text) from public, anon, authenticated;

-- Pedido criado pela equipe (telas internas): agora usa o núcleo acima.
create or replace function public.loja_criar_pedido(p_canal text, p_canal_ref text, p_cliente jsonb, p_itens jsonb, p_frete int default 0, p_desconto int default 0, p_obs text default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_dono uuid; v_papel text;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select m.dono_id, m.papel into v_dono, v_papel from public.minha_loja() m limit 1;
  if v_papel is null or v_papel not in ('admin','vendas') then raise exception 'sem_permissao'; end if;
  return public.loja_inserir_pedido(v_dono, p_canal, p_canal_ref, p_cliente, p_itens, coalesce(p_frete, 0), p_desconto, p_obs);
end $$;

-- ===== Vitrine pública =====
-- Só o que o cliente precisa ver. O estoque exato não sai daqui: só a quantidade máxima por pedido (até 99).
create function public.loja_vitrine(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v public.loja_config%rowtype;
begin
  select * into v from public.loja_config where slug = p_slug and ativa;
  if not found then return null; end if;
  return jsonb_build_object(
    'nome', v.nome, 'descricao', v.descricao, 'whatsapp', v.whatsapp,
    'frete_fixo_centavos', v.frete_fixo_centavos, 'frete_gratis_acima_centavos', v.frete_gratis_acima_centavos,
    'produtos', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'descricao', p.descricao, 'foto_url', p.foto_url,
                                          'preco_centavos', p.preco_centavos, 'sob_encomenda', p.sob_encomenda,
                                          'maximo', case when p.sob_encomenda then 99 else least(p.estoque, 99) end) order by p.nome)
      from public.loja_produtos p
      where p.dono_id = v.dono_id and p.ativo and (p.sob_encomenda or p.estoque > 0)), '[]'::jsonb)
  );
end $$;
revoke all on function public.loja_vitrine(text) from public;
grant execute on function public.loja_vitrine(text) to anon, authenticated;

-- Pedido feito pelo cliente na vitrine. Só o servidor (chave de serviço) chama, depois de limitar por IP.
-- O cliente público paga o preço comum; frete pela configuração da vitrine.
create function public.loja_pedido_publico(p_slug text, p_cliente jsonb, p_itens jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.loja_config%rowtype; v_id bigint; r public.loja_pedidos%rowtype;
begin
  select * into v from public.loja_config where slug = p_slug and ativa;
  if not found then raise exception 'loja_indisponivel'; end if;
  v_id := public.loja_inserir_pedido(v.dono_id, 'loja', null, jsonb_set(coalesce(p_cliente, '{}'::jsonb), '{tipo}', '"pf"'), p_itens, null, 0, null);
  select * into r from public.loja_pedidos where id = v_id;
  return jsonb_build_object('token', r.token, 'numero', r.numero, 'total_centavos', r.total_centavos);
end $$;
revoke all on function public.loja_pedido_publico(text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.loja_pedido_publico(text, jsonb, jsonb) to service_role;

-- Acompanhamento do pedido pelo cliente: o código secreto (token) é a chave.
create function public.loja_pedido_status(p_slug text, p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v public.loja_config%rowtype; r public.loja_pedidos%rowtype;
begin
  select * into v from public.loja_config where slug = p_slug;
  if not found then return null; end if;
  select * into r from public.loja_pedidos where token = p_token and dono_id = v.dono_id;
  if not found then return null; end if;
  return jsonb_build_object(
    'loja', v.nome, 'whatsapp', v.whatsapp, 'instrucoes_pagamento', v.instrucoes_pagamento,
    'numero', r.numero, 'status', r.status, 'cliente_nome', r.cliente_nome, 'rastreio', r.rastreio,
    'subtotal_centavos', r.subtotal_centavos, 'frete_centavos', r.frete_centavos, 'total_centavos', r.total_centavos,
    'endereco', r.endereco, 'cidade', r.cidade, 'uf', r.uf, 'created_at', r.created_at,
    'itens', coalesce((select jsonb_agg(jsonb_build_object('nome', i.nome, 'quantidade', i.quantidade, 'preco_centavos', i.preco_centavos) order by i.id)
                       from public.loja_pedido_itens i where i.pedido_id = r.id), '[]'::jsonb));
end $$;
revoke all on function public.loja_pedido_status(text, uuid) from public;
grant execute on function public.loja_pedido_status(text, uuid) to anon, authenticated;
