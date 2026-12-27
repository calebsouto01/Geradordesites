-- Módulo Loja (plataforma de vendas e gestão da fábrica): base.
-- Produtos, estoque, pedidos de qualquer canal e equipe com funções.
-- Valores em centavos. Cada fábrica é uma conta (dono_id); a equipe entra como membro com uma função.

-- ===== Equipe =====
create table public.loja_membros (
  dono_id uuid not null references auth.users(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  email text,
  papel text not null check (papel in ('admin','vendas','expedicao','financeiro')),
  created_at timestamptz not null default now(),
  primary key (dono_id, user_id),
  check (dono_id <> user_id)
);
create unique index loja_membros_user_idx on public.loja_membros (user_id);
alter table public.loja_membros enable row level security;
create policy loja_membros_select on public.loja_membros for select to authenticated using (dono_id = auth.uid() or user_id = auth.uid());
revoke all on public.loja_membros from anon;
revoke insert, update, delete, truncate on public.loja_membros from authenticated;

-- Função do usuário atual na fábrica indicada: o dono é sempre administrador.
create function public.loja_papel(p_dono uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when p_dono = auth.uid() then 'admin'
              else (select m.papel from public.loja_membros m where m.dono_id = p_dono and m.user_id = auth.uid()) end
$$;
revoke all on function public.loja_papel(uuid) from public, anon;
grant execute on function public.loja_papel(uuid) to authenticated;

create function public.loja_pode(p_dono uuid, p_papeis text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.loja_papel(p_dono) = any (p_papeis), false)
$$;
revoke all on function public.loja_pode(uuid, text[]) from public, anon;
grant execute on function public.loja_pode(uuid, text[]) to authenticated;

-- Fábrica e função do usuário atual (quem é membro de uma equipe usa a fábrica dela; os demais, a própria conta).
create function public.minha_loja() returns table (dono_id uuid, papel text)
language sql stable security definer set search_path = '' as $$
  select m.dono_id, m.papel from public.loja_membros m where m.user_id = auth.uid()
  union all
  select auth.uid(), 'admin'::text where auth.uid() is not null and not exists (select 1 from public.loja_membros m where m.user_id = auth.uid())
$$;
revoke all on function public.minha_loja() from public, anon;
grant execute on function public.minha_loja() to authenticated;

create function public.loja_adicionar_membro(p_email text, p_papel text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid; v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if exists (select 1 from public.loja_membros where user_id = auth.uid()) then raise exception 'sem_permissao'; end if;
  if p_papel not in ('admin','vendas','expedicao','financeiro') then raise exception 'papel_invalido'; end if;
  select id into v_user from auth.users where lower(email) = v_email;
  if v_user is null then raise exception 'usuario_nao_encontrado'; end if;
  if v_user = auth.uid() then raise exception 'usuario_invalido'; end if;
  if exists (select 1 from public.loja_membros where user_id = v_user) then raise exception 'ja_e_membro'; end if;
  insert into public.loja_membros (dono_id, user_id, email, papel) values (auth.uid(), v_user, v_email, p_papel);
end $$;
revoke all on function public.loja_adicionar_membro(text, text) from public, anon;
grant execute on function public.loja_adicionar_membro(text, text) to authenticated;

create function public.loja_remover_membro(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  delete from public.loja_membros where dono_id = auth.uid() and user_id = p_user;
end $$;
revoke all on function public.loja_remover_membro(uuid) from public, anon;
grant execute on function public.loja_remover_membro(uuid) to authenticated;

-- ===== Produtos =====
create table public.loja_produtos (
  id bigint generated always as identity primary key,
  dono_id uuid not null references auth.users(id) on delete cascade,
  sku text check (sku is null or char_length(sku) <= 60),
  nome text not null check (char_length(btrim(nome)) between 1 and 160),
  descricao text check (descricao is null or char_length(descricao) <= 4000),
  foto_url text check (foto_url is null or char_length(foto_url) <= 1000),
  preco_centavos int not null check (preco_centavos >= 0),
  preco_cnpj_centavos int check (preco_cnpj_centavos is null or preco_cnpj_centavos >= 0),
  estoque int not null default 0 check (estoque >= 0),
  estoque_minimo int not null default 0 check (estoque_minimo >= 0),
  sob_encomenda boolean not null default false,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index loja_produtos_sku_idx on public.loja_produtos (dono_id, sku) where sku is not null;
create index loja_produtos_dono_idx on public.loja_produtos (dono_id, ativo, nome);
alter table public.loja_produtos enable row level security;
create policy loja_produtos_select on public.loja_produtos for select to authenticated using (public.loja_pode(dono_id, array['admin','vendas','expedicao','financeiro']));
create policy loja_produtos_insert on public.loja_produtos for insert to authenticated with check (public.loja_pode(dono_id, array['admin','vendas']));
create policy loja_produtos_update on public.loja_produtos for update to authenticated using (public.loja_pode(dono_id, array['admin','vendas'])) with check (public.loja_pode(dono_id, array['admin','vendas']));
create policy loja_produtos_delete on public.loja_produtos for delete to authenticated using (public.loja_pode(dono_id, array['admin']));
revoke all on public.loja_produtos from anon;
revoke insert, update, delete, truncate on public.loja_produtos from authenticated;
-- A quantidade em estoque só muda pelas funções abaixo (cada alteração fica registrada).
grant insert (dono_id, sku, nome, descricao, foto_url, preco_centavos, preco_cnpj_centavos, estoque_minimo, sob_encomenda, ativo) on public.loja_produtos to authenticated;
grant update (sku, nome, descricao, foto_url, preco_centavos, preco_cnpj_centavos, estoque_minimo, sob_encomenda, ativo) on public.loja_produtos to authenticated;
grant delete on public.loja_produtos to authenticated;
create trigger loja_produtos_data before update on public.loja_produtos for each row execute function public.marcar_atualizacao();

-- ===== Movimentos de estoque =====
create table public.loja_estoque_mov (
  id bigint generated always as identity primary key,
  dono_id uuid not null references auth.users(id) on delete cascade,
  produto_id bigint not null references public.loja_produtos(id) on delete cascade,
  delta int not null check (delta <> 0),
  saldo int not null,
  motivo text not null check (char_length(motivo) between 1 and 200),
  pedido_id bigint,
  user_id uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index loja_estoque_mov_idx on public.loja_estoque_mov (produto_id, created_at desc);
alter table public.loja_estoque_mov enable row level security;
create policy loja_estoque_mov_select on public.loja_estoque_mov for select to authenticated using (public.loja_pode(dono_id, array['admin','vendas','expedicao','financeiro']));
revoke all on public.loja_estoque_mov from anon;
revoke insert, update, delete, truncate on public.loja_estoque_mov from authenticated;

-- Uso interno: altera o estoque e registra. Não é exposta ao navegador.
create function public.loja_mover_estoque(p_produto bigint, p_delta int, p_motivo text, p_pedido bigint default null) returns int
language plpgsql security definer set search_path = '' as $$
declare v public.loja_produtos%rowtype; v_novo int;
begin
  select * into v from public.loja_produtos where id = p_produto for update;
  if not found then raise exception 'produto_nao_encontrado'; end if;
  v_novo := v.estoque + p_delta;
  if v_novo < 0 then raise exception 'estoque_insuficiente:%', v.nome; end if;
  update public.loja_produtos set estoque = v_novo where id = v.id;
  insert into public.loja_estoque_mov (dono_id, produto_id, delta, saldo, motivo, pedido_id) values (v.dono_id, v.id, p_delta, v_novo, p_motivo, p_pedido);
  return v_novo;
end $$;
revoke all on function public.loja_mover_estoque(bigint, int, text, bigint) from public, anon, authenticated;

create function public.loja_ajustar_estoque(p_produto bigint, p_delta int, p_motivo text) returns int
language plpgsql security definer set search_path = '' as $$
declare v_dono uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if p_delta is null or p_delta = 0 then raise exception 'quantidade_invalida'; end if;
  select dono_id into v_dono from public.loja_produtos where id = p_produto;
  if v_dono is null or not public.loja_pode(v_dono, array['admin','vendas','expedicao']) then raise exception 'sem_permissao'; end if;
  return public.loja_mover_estoque(p_produto, p_delta, coalesce(nullif(left(btrim(p_motivo), 200), ''), 'Ajuste manual'));
end $$;
revoke all on function public.loja_ajustar_estoque(bigint, int, text) from public, anon;
grant execute on function public.loja_ajustar_estoque(bigint, int, text) to authenticated;

-- ===== Pedidos (qualquer canal) =====
create table public.loja_pedidos (
  id bigint generated always as identity primary key,
  dono_id uuid not null references auth.users(id) on delete cascade,
  numero int not null,
  canal text not null default 'manual' check (canal in ('loja','nuvemshop','mercadopago','marketplace','encomenda','manual')),
  canal_ref text check (canal_ref is null or char_length(canal_ref) <= 120),
  status text not null default 'recebido' check (status in ('recebido','pago','preparacao','enviado','entregue','cancelado')),
  tipo_cliente text not null default 'pf' check (tipo_cliente in ('pf','pj')),
  cliente_nome text not null check (char_length(btrim(cliente_nome)) between 1 and 160),
  cliente_documento text check (cliente_documento is null or char_length(cliente_documento) <= 20),
  cliente_email text check (cliente_email is null or char_length(cliente_email) <= 160),
  cliente_telefone text check (cliente_telefone is null or char_length(cliente_telefone) <= 30),
  cep text check (cep is null or char_length(cep) <= 10),
  endereco text check (endereco is null or char_length(endereco) <= 240),
  cidade text check (cidade is null or char_length(cidade) <= 80),
  uf text check (uf is null or char_length(uf) = 2),
  subtotal_centavos int not null default 0 check (subtotal_centavos >= 0),
  frete_centavos int not null default 0 check (frete_centavos >= 0),
  desconto_centavos int not null default 0 check (desconto_centavos >= 0),
  total_centavos int not null default 0 check (total_centavos >= 0),
  rastreio text check (rastreio is null or char_length(rastreio) <= 60),
  observacao text check (observacao is null or char_length(observacao) <= 2000),
  estoque_reservado boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (dono_id, numero)
);
create unique index loja_pedidos_canal_idx on public.loja_pedidos (dono_id, canal, canal_ref) where canal_ref is not null;
create index loja_pedidos_dono_idx on public.loja_pedidos (dono_id, created_at desc);
create index loja_pedidos_status_idx on public.loja_pedidos (dono_id, status);
alter table public.loja_pedidos enable row level security;
create policy loja_pedidos_select on public.loja_pedidos for select to authenticated using (public.loja_pode(dono_id, array['admin','vendas','expedicao','financeiro']));
revoke all on public.loja_pedidos from anon;
revoke insert, update, delete, truncate on public.loja_pedidos from authenticated;
create trigger loja_pedidos_data before update on public.loja_pedidos for each row execute function public.marcar_atualizacao();

create table public.loja_pedido_itens (
  id bigint generated always as identity primary key,
  pedido_id bigint not null references public.loja_pedidos(id) on delete cascade,
  dono_id uuid not null references auth.users(id) on delete cascade,
  produto_id bigint references public.loja_produtos(id) on delete set null,
  nome text not null,
  quantidade int not null check (quantidade > 0),
  preco_centavos int not null check (preco_centavos >= 0)
);
create index loja_pedido_itens_idx on public.loja_pedido_itens (pedido_id);
alter table public.loja_pedido_itens enable row level security;
create policy loja_pedido_itens_select on public.loja_pedido_itens for select to authenticated using (public.loja_pode(dono_id, array['admin','vendas','expedicao','financeiro']));
revoke all on public.loja_pedido_itens from anon;
revoke insert, update, delete, truncate on public.loja_pedido_itens from authenticated;

create table public.loja_pedido_eventos (
  id bigint generated always as identity primary key,
  pedido_id bigint not null references public.loja_pedidos(id) on delete cascade,
  dono_id uuid not null references auth.users(id) on delete cascade,
  status text not null,
  nota text check (nota is null or char_length(nota) <= 500),
  user_id uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index loja_pedido_eventos_idx on public.loja_pedido_eventos (pedido_id, created_at);
alter table public.loja_pedido_eventos enable row level security;
create policy loja_pedido_eventos_select on public.loja_pedido_eventos for select to authenticated using (public.loja_pode(dono_id, array['admin','vendas','expedicao','financeiro']));
revoke all on public.loja_pedido_eventos from anon;
revoke insert, update, delete, truncate on public.loja_pedido_eventos from authenticated;

-- Cria um pedido com itens. O preço vem do cadastro (preço CNPJ, quando houver, para clientes empresa).
-- Os itens de pronta entrega já reservam o estoque.
-- p_itens: [{"produto_id": 1, "quantidade": 2}]
create function public.loja_criar_pedido(p_canal text, p_canal_ref text, p_cliente jsonb, p_itens jsonb, p_frete int default 0, p_desconto int default 0, p_obs text default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_dono uuid; v_papel text; v_id bigint; v_num int; v_tipo text; v_nome text;
  v_item jsonb; v_prod public.loja_produtos%rowtype; v_qtd int; v_preco int; v_sub int := 0; v_total int;
  v_reserva boolean := false; v_ids bigint[];
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select m.dono_id, m.papel into v_dono, v_papel from public.minha_loja() m limit 1;
  if v_papel is null or v_papel not in ('admin','vendas') then raise exception 'sem_permissao'; end if;
  if p_canal not in ('loja','nuvemshop','mercadopago','marketplace','encomenda','manual') then raise exception 'canal_invalido'; end if;
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 or jsonb_array_length(p_itens) > 100 then raise exception 'itens_invalidos'; end if;
  v_nome := left(btrim(coalesce(p_cliente->>'nome', '')), 160);
  if v_nome = '' then raise exception 'cliente_sem_nome'; end if;
  v_tipo := case when p_cliente->>'tipo' = 'pj' then 'pj' else 'pf' end;
  if coalesce(p_frete, 0) < 0 or coalesce(p_desconto, 0) < 0 then raise exception 'valor_invalido'; end if;

  perform pg_advisory_xact_lock(hashtext('loja_pedido:' || v_dono::text));
  select coalesce(max(numero), 0) + 1 into v_num from public.loja_pedidos where dono_id = v_dono;
  insert into public.loja_pedidos (dono_id, numero, canal, canal_ref, tipo_cliente, cliente_nome, cliente_documento, cliente_email, cliente_telefone, cep, endereco, cidade, uf, frete_centavos, desconto_centavos, observacao)
  values (v_dono, v_num, p_canal, nullif(left(btrim(coalesce(p_canal_ref, '')), 120), ''), v_tipo, v_nome,
          nullif(left(btrim(coalesce(p_cliente->>'documento', '')), 20), ''), nullif(left(btrim(coalesce(p_cliente->>'email', '')), 160), ''),
          nullif(left(btrim(coalesce(p_cliente->>'telefone', '')), 30), ''), nullif(left(btrim(coalesce(p_cliente->>'cep', '')), 10), ''),
          nullif(left(btrim(coalesce(p_cliente->>'endereco', '')), 240), ''), nullif(left(btrim(coalesce(p_cliente->>'cidade', '')), 80), ''),
          nullif(upper(left(btrim(coalesce(p_cliente->>'uf', '')), 2)), ''), coalesce(p_frete, 0), coalesce(p_desconto, 0),
          nullif(left(btrim(coalesce(p_obs, '')), 2000), ''))
  returning id into v_id;

  -- Trava os produtos em ordem fixa para que dois pedidos simultâneos não se bloqueiem.
  select array_agg(distinct (i->>'produto_id')::bigint order by (i->>'produto_id')::bigint) into v_ids from jsonb_array_elements(p_itens) i;
  for v_item in select i from jsonb_array_elements(p_itens) i order by (i->>'produto_id')::bigint loop
    v_qtd := (v_item->>'quantidade')::int;
    if v_qtd is null or v_qtd <= 0 or v_qtd > 100000 then raise exception 'quantidade_invalida'; end if;
    select * into v_prod from public.loja_produtos where id = (v_item->>'produto_id')::bigint and dono_id = v_dono for update;
    if not found or not v_prod.ativo then raise exception 'produto_indisponivel'; end if;
    v_preco := case when v_tipo = 'pj' and v_prod.preco_cnpj_centavos is not null then v_prod.preco_cnpj_centavos else v_prod.preco_centavos end;
    insert into public.loja_pedido_itens (pedido_id, dono_id, produto_id, nome, quantidade, preco_centavos) values (v_id, v_dono, v_prod.id, v_prod.nome, v_qtd, v_preco);
    v_sub := v_sub + v_preco * v_qtd;
    if not v_prod.sob_encomenda then
      perform public.loja_mover_estoque(v_prod.id, -v_qtd, 'Pedido #' || v_num, v_id);
      v_reserva := true;
    end if;
  end loop;

  v_total := greatest(v_sub + coalesce(p_frete, 0) - coalesce(p_desconto, 0), 0);
  update public.loja_pedidos set subtotal_centavos = v_sub, total_centavos = v_total, estoque_reservado = v_reserva where id = v_id;
  insert into public.loja_pedido_eventos (pedido_id, dono_id, status, nota) values (v_id, v_dono, 'recebido', 'Pedido criado');
  return v_id;
end $$;
revoke all on function public.loja_criar_pedido(text, text, jsonb, jsonb, int, int, text) from public, anon;
grant execute on function public.loja_criar_pedido(text, text, jsonb, jsonb, int, int, text) to authenticated;

-- Muda a etapa do pedido. Cada função só faz o que lhe cabe; o administrador faz tudo.
-- recebido → pago → preparacao → enviado → entregue; cancelar é possível antes do envio.
create function public.loja_mudar_status(p_pedido bigint, p_status text, p_nota text default null, p_rastreio text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v public.loja_pedidos%rowtype; v_papel text; v_ok boolean; r record;
  ordem constant text[] := array['recebido','pago','preparacao','enviado','entregue'];
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into v from public.loja_pedidos where id = p_pedido for update;
  if not found then raise exception 'nao_encontrado'; end if;
  v_papel := public.loja_papel(v.dono_id);
  if v_papel is null then raise exception 'nao_encontrado'; end if;
  if v.status in ('entregue','cancelado') then raise exception 'pedido_encerrado'; end if;

  if p_status = 'cancelado' then
    if v.status = 'enviado' then raise exception 'transicao_invalida'; end if;
    v_ok := v_papel in ('admin','vendas');
  else
    if array_position(ordem, p_status) is null or array_position(ordem, p_status) <> array_position(ordem, v.status) + 1 then raise exception 'transicao_invalida'; end if;
    v_ok := case p_status
      when 'pago' then v_papel in ('admin','vendas','financeiro')
      when 'preparacao' then v_papel in ('admin','vendas','expedicao')
      when 'enviado' then v_papel in ('admin','expedicao')
      else v_papel in ('admin','expedicao') end;
  end if;
  if not v_ok then raise exception 'sem_permissao'; end if;

  if p_status = 'cancelado' and v.estoque_reservado then
    -- Devolve ao estoque o que foi reservado para este pedido.
    for r in select i.produto_id, i.quantidade from public.loja_pedido_itens i join public.loja_produtos p on p.id = i.produto_id
             where i.pedido_id = v.id and not p.sob_encomenda order by i.produto_id loop
      perform public.loja_mover_estoque(r.produto_id, r.quantidade, 'Pedido #' || v.numero || ' cancelado', v.id);
    end loop;
    update public.loja_pedidos set estoque_reservado = false where id = v.id;
  end if;

  update public.loja_pedidos set status = p_status,
    rastreio = case when p_status = 'enviado' then nullif(left(btrim(coalesce(p_rastreio, '')), 60), '') else rastreio end
  where id = v.id;
  insert into public.loja_pedido_eventos (pedido_id, dono_id, status, nota) values (v.id, v.dono_id, p_status, nullif(left(btrim(coalesce(p_nota, '')), 500), ''));
  return p_status;
end $$;
revoke all on function public.loja_mudar_status(bigint, text, text, text) from public, anon;
grant execute on function public.loja_mudar_status(bigint, text, text, text) to authenticated;

-- ===== Resumo do painel =====
create function public.loja_resumo() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_dono uuid; v_inicio timestamptz := date_trunc('month', now());
begin
  select m.dono_id into v_dono from public.minha_loja() m limit 1;
  if v_dono is null then return null; end if;
  return jsonb_build_object(
    'por_canal', coalesce((select jsonb_agg(jsonb_build_object('canal', canal, 'pedidos', n, 'total_centavos', total))
                           from (select canal, count(*) n, sum(total_centavos)::bigint total from public.loja_pedidos
                                 where dono_id = v_dono and created_at >= v_inicio and status <> 'cancelado' group by canal order by total desc) c), '[]'::jsonb),
    'por_status', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from public.loja_pedidos where dono_id = v_dono group by status) s), '{}'::jsonb),
    'vendas_hoje_centavos', coalesce((select sum(total_centavos) from public.loja_pedidos where dono_id = v_dono and created_at >= date_trunc('day', now()) and status <> 'cancelado'), 0),
    'vendas_semana_centavos', coalesce((select sum(total_centavos) from public.loja_pedidos where dono_id = v_dono and created_at >= date_trunc('week', now()) and status <> 'cancelado'), 0),
    'vendas_mes_centavos', coalesce((select sum(total_centavos) from public.loja_pedidos where dono_id = v_dono and created_at >= v_inicio and status <> 'cancelado'), 0),
    'estoque_baixo', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'estoque', estoque, 'minimo', estoque_minimo))
                               from (select id, nome, estoque, estoque_minimo from public.loja_produtos
                                     where dono_id = v_dono and ativo and not sob_encomenda and estoque <= estoque_minimo order by estoque limit 20) e), '[]'::jsonb)
  );
end $$;
revoke all on function public.loja_resumo() from public, anon;
grant execute on function public.loja_resumo() to authenticated;
