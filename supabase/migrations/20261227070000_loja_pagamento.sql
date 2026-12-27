-- Pagamento online (Mercado Pago): chave da conta guardada só no servidor, pagamentos recebidos e baixa automática do pedido.

alter table public.loja_config add column mp_ativo boolean not null default false;

-- Chave de acesso da conta do Mercado Pago de cada fábrica. Nenhum cliente (anônimo ou logado) lê esta tabela: só o servidor.
create table public.loja_pagamento_segredos (
  dono_id uuid primary key references auth.users(id) on delete cascade,
  mp_access_token text not null,
  mp_webhook_secret text,
  mp_conta text,
  updated_at timestamptz not null default now()
);
alter table public.loja_pagamento_segredos enable row level security;
revoke all on public.loja_pagamento_segredos from anon, authenticated;
grant select, insert, update, delete on public.loja_pagamento_segredos to service_role;

alter table public.loja_pedidos add column pagamento_url text, add column pagamento_ref text;

-- Pagamentos recebidos (um por código do provedor, nunca duplicado).
create table public.loja_pagamentos (
  id bigint generated always as identity primary key,
  dono_id uuid not null references auth.users(id) on delete cascade,
  pedido_id bigint not null references public.loja_pedidos(id) on delete cascade,
  provedor text not null check (provedor in ('mercadopago')),
  codigo text not null check (char_length(codigo) <= 80),
  status text not null check (char_length(status) <= 40),
  valor_centavos int not null check (valor_centavos >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provedor, codigo)
);
create index loja_pagamentos_pedido_idx on public.loja_pagamentos (pedido_id);
alter table public.loja_pagamentos enable row level security;
create policy loja_pagamentos_select on public.loja_pagamentos for select to authenticated using (public.loja_pode(dono_id, array['admin','vendas','financeiro']));
revoke all on public.loja_pagamentos from anon;
revoke insert, update, delete, truncate on public.loja_pagamentos from authenticated;

-- Dados do pedido para cobrar. Só o servidor chama.
create function public.loja_pagamento_contexto(p_slug text, p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v public.loja_config%rowtype; r public.loja_pedidos%rowtype;
begin
  select * into v from public.loja_config where slug = p_slug and ativa;
  if not found then return null; end if;
  select * into r from public.loja_pedidos where token = p_token and dono_id = v.dono_id;
  if not found then return null; end if;
  return jsonb_build_object('dono_id', v.dono_id, 'loja', v.nome, 'mp_ativo', v.mp_ativo,
    'pedido_id', r.id, 'numero', r.numero, 'status', r.status, 'total_centavos', r.total_centavos,
    'cliente_nome', r.cliente_nome, 'cliente_email', r.cliente_email, 'pagamento_url', r.pagamento_url);
end $$;
revoke all on function public.loja_pagamento_contexto(text, uuid) from public, anon, authenticated;
grant execute on function public.loja_pagamento_contexto(text, uuid) to service_role;

create function public.loja_guardar_cobranca(p_pedido bigint, p_url text, p_ref text) returns void
language sql security definer set search_path = '' as $$
  update public.loja_pedidos set pagamento_url = left(p_url, 500), pagamento_ref = left(p_ref, 120) where id = p_pedido and status = 'recebido';
$$;
revoke all on function public.loja_guardar_cobranca(bigint, text, text) from public, anon, authenticated;
grant execute on function public.loja_guardar_cobranca(bigint, text, text) to service_role;

-- Registra o aviso de pagamento do provedor. O pedido só vira "pago" se o pagamento foi aprovado e cobre o total.
-- Idempotente: o mesmo aviso repetido não muda nada. Só o servidor chama (depois de consultar o pagamento no provedor).
create function public.loja_registrar_pagamento(p_dono uuid, p_token uuid, p_provedor text, p_codigo text, p_status text, p_valor_centavos int) returns text
language plpgsql security definer set search_path = '' as $$
declare r public.loja_pedidos%rowtype; v_res text;
begin
  select * into r from public.loja_pedidos where token = p_token and dono_id = p_dono for update;
  if not found then return 'pedido_inexistente'; end if;
  insert into public.loja_pagamentos (dono_id, pedido_id, provedor, codigo, status, valor_centavos)
  values (p_dono, r.id, p_provedor, p_codigo, left(p_status, 40), greatest(p_valor_centavos, 0))
  on conflict (provedor, codigo) do update set status = excluded.status, valor_centavos = excluded.valor_centavos, updated_at = now();
  if p_status <> 'approved' then return 'registrado'; end if;
  if r.status <> 'recebido' then return 'ja_processado'; end if;
  if p_valor_centavos < r.total_centavos then
    insert into public.loja_pedido_eventos (pedido_id, dono_id, status, nota)
    values (r.id, p_dono, r.status, 'Pagamento aprovado com valor menor que o total (conferir no Mercado Pago, código ' || left(p_codigo, 40) || ')');
    return 'valor_divergente';
  end if;
  update public.loja_pedidos set status = 'pago' where id = r.id;
  insert into public.loja_pedido_eventos (pedido_id, dono_id, status, nota) values (r.id, p_dono, 'pago', 'Pago pelo Mercado Pago (código ' || left(p_codigo, 40) || ')');
  return 'pago';
end $$;
revoke all on function public.loja_registrar_pagamento(uuid, uuid, text, text, text, int) from public, anon, authenticated;
grant execute on function public.loja_registrar_pagamento(uuid, uuid, text, text, text, int) to service_role;

-- A vitrine e o acompanhamento passam a informar se há pagamento online (só liga se a chave existe).
create or replace function public.loja_vitrine(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v public.loja_config%rowtype;
begin
  select * into v from public.loja_config where slug = p_slug and ativa;
  if not found then return null; end if;
  return jsonb_build_object(
    'nome', v.nome, 'descricao', v.descricao, 'whatsapp', v.whatsapp,
    'frete_fixo_centavos', v.frete_fixo_centavos, 'frete_gratis_acima_centavos', v.frete_gratis_acima_centavos,
    'pagamento_online', v.mp_ativo and exists (select 1 from public.loja_pagamento_segredos s where s.dono_id = v.dono_id),
    'produtos', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'descricao', p.descricao, 'foto_url', p.foto_url,
                                          'preco_centavos', p.preco_centavos, 'sob_encomenda', p.sob_encomenda,
                                          'maximo', case when p.sob_encomenda then 99 else least(p.estoque, 99) end) order by p.nome)
      from public.loja_produtos p
      where p.dono_id = v.dono_id and p.ativo and (p.sob_encomenda or p.estoque > 0)), '[]'::jsonb)
  );
end $$;

create or replace function public.loja_pedido_status(p_slug text, p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v public.loja_config%rowtype; r public.loja_pedidos%rowtype;
begin
  select * into v from public.loja_config where slug = p_slug;
  if not found then return null; end if;
  select * into r from public.loja_pedidos where token = p_token and dono_id = v.dono_id;
  if not found then return null; end if;
  return jsonb_build_object(
    'loja', v.nome, 'whatsapp', v.whatsapp, 'instrucoes_pagamento', v.instrucoes_pagamento,
    'pagamento_online', v.mp_ativo and exists (select 1 from public.loja_pagamento_segredos s where s.dono_id = v.dono_id),
    'numero', r.numero, 'status', r.status, 'cliente_nome', r.cliente_nome, 'rastreio', r.rastreio,
    'subtotal_centavos', r.subtotal_centavos, 'frete_centavos', r.frete_centavos, 'desconto_centavos', r.desconto_centavos, 'total_centavos', r.total_centavos,
    'endereco', r.endereco, 'cidade', r.cidade, 'uf', r.uf, 'created_at', r.created_at,
    'itens', coalesce((select jsonb_agg(jsonb_build_object('nome', i.nome, 'quantidade', i.quantidade, 'preco_centavos', i.preco_centavos) order by i.id)
                       from public.loja_pedido_itens i where i.pedido_id = r.id), '[]'::jsonb),
    'etapas', coalesce((select jsonb_agg(jsonb_build_object('status', e.status, 'em', e.created_at) order by e.created_at, e.id)
                        from public.loja_pedido_eventos e where e.pedido_id = r.id), '[]'::jsonb));
end $$;
