-- Base comum dos módulos: perfil da empresa, caixa de aprovações e histórico de ações.
-- Regra do produto: nada é executado sem o contratante aprovar.

-- ===== Perfil da empresa (um por conta) =====
create table public.perfil_empresa (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 1 and 120),
  segmento text check (segmento is null or char_length(segmento) <= 80),
  cidade text check (cidade is null or char_length(cidade) <= 80),
  descricao text check (descricao is null or char_length(descricao) <= 2000),
  publico text check (publico is null or char_length(publico) <= 1000),
  ofertas text check (ofertas is null or char_length(ofertas) <= 4000),
  tom text not null default 'amigavel' check (tom in ('amigavel','formal','descontraido','objetivo')),
  evitar text check (evitar is null or char_length(evitar) <= 1000),
  instagram text check (instagram is null or instagram ~ '^[A-Za-z0-9._]{1,30}$'),
  whatsapp text check (whatsapp is null or char_length(whatsapp) <= 30),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.perfil_empresa enable row level security;
create policy perfil_empresa_own on public.perfil_empresa for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.perfil_empresa from anon;

-- ===== Aprovações =====
-- O navegador só lê. Pedidos são criados pelo servidor (chave de serviço) e decididos pela função decidir_aprovacao,
-- para que o conteúdo aprovado não possa ser trocado depois.
create table public.aprovacoes (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  modulo text not null check (modulo in ('social','trafego','atendente','secretario','sites')),
  tipo text not null check (char_length(tipo) between 1 and 60),
  titulo text not null check (char_length(titulo) between 1 and 160),
  resumo text check (resumo is null or char_length(resumo) <= 4000),
  dados jsonb not null default '{}'::jsonb,
  status text not null default 'pendente' check (status in ('pendente','aprovado','recusado','expirado','executado','falhou')),
  nota text check (nota is null or char_length(nota) <= 500),
  expira_em timestamptz,
  decidido_em timestamptz,
  created_at timestamptz not null default now()
);
create index aprovacoes_user_idx on public.aprovacoes (user_id, status, created_at desc);
alter table public.aprovacoes enable row level security;
create policy aprovacoes_select_own on public.aprovacoes for select to authenticated using (user_id = auth.uid());
revoke all on public.aprovacoes from anon;
revoke insert, update, delete, truncate on public.aprovacoes from authenticated;

-- ===== Histórico de ações (somente leitura para a conta) =====
create table public.historico_acoes (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  modulo text not null check (modulo in ('conta','social','trafego','atendente','secretario','sites')),
  ator text not null check (ator in ('voce','ia','sistema')),
  acao text not null check (char_length(acao) between 1 and 120),
  detalhe text check (detalhe is null or char_length(detalhe) <= 1000),
  aprovacao_id bigint references public.aprovacoes(id) on delete set null,
  created_at timestamptz not null default now()
);
create index historico_user_idx on public.historico_acoes (user_id, created_at desc);
alter table public.historico_acoes enable row level security;
create policy historico_select_own on public.historico_acoes for select to authenticated using (user_id = auth.uid());
revoke all on public.historico_acoes from anon;
revoke insert, update, delete, truncate on public.historico_acoes from authenticated;

-- ===== Registro automático =====
create function public.marcar_atualizacao() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
revoke all on function public.marcar_atualizacao() from public, anon, authenticated;
create trigger perfil_empresa_data before update on public.perfil_empresa for each row execute function public.marcar_atualizacao();

-- Registro depois da gravação: um "salvar" (insert ... on conflict update) gera uma única linha.
create function public.log_perfil() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.historico_acoes (user_id, modulo, ator, acao, detalhe)
  values (new.user_id, 'conta', case when auth.uid() is null then 'sistema' else 'voce' end,
          case when tg_op = 'INSERT' then 'Perfil da empresa criado' else 'Perfil da empresa atualizado' end, new.nome);
  return null;
end $$;
revoke all on function public.log_perfil() from public, anon, authenticated;
create trigger perfil_empresa_log after insert or update on public.perfil_empresa for each row execute function public.log_perfil();

create function public.log_pedido() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.historico_acoes (user_id, modulo, ator, acao, detalhe, aprovacao_id)
  values (new.user_id, new.modulo, 'sistema', 'Pedido de aprovação criado', new.titulo, new.id);
  return null;
end $$;
revoke all on function public.log_pedido() from public, anon, authenticated;
create trigger aprovacoes_log after insert on public.aprovacoes for each row execute function public.log_pedido();

-- ===== Decisão do contratante =====
create function public.decidir_aprovacao(p_id bigint, p_aprovar boolean, p_nota text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare v public.aprovacoes%rowtype; v_status text; v_nota text := nullif(left(btrim(coalesce(p_nota, '')), 500), '');
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if p_aprovar is null then raise exception 'decisao_invalida'; end if;
  select * into v from public.aprovacoes where id = p_id and user_id = auth.uid() for update;
  if not found then raise exception 'nao_encontrada'; end if;
  if v.status <> 'pendente' then raise exception 'ja_decidida'; end if;
  if v.expira_em is not null and v.expira_em <= now() then
    v_status := 'expirado';
    v_nota := null;
  else
    v_status := case when p_aprovar then 'aprovado' else 'recusado' end;
  end if;
  update public.aprovacoes set status = v_status, nota = v_nota, decidido_em = now() where id = v.id;
  insert into public.historico_acoes (user_id, modulo, ator, acao, detalhe, aprovacao_id)
  values (v.user_id, v.modulo, case when v_status = 'expirado' then 'sistema' else 'voce' end,
          case v_status when 'aprovado' then 'Pedido aprovado' when 'recusado' then 'Pedido recusado' else 'Pedido expirado' end,
          v.titulo || coalesce(' · ' || v_nota, ''), v.id);
  return v_status;
end $$;
revoke all on function public.decidir_aprovacao(bigint, boolean, text) from public, anon;
grant execute on function public.decidir_aprovacao(bigint, boolean, text) to authenticated;

-- Pedido de demonstração, com conteúdo fixo, para o contratante conhecer a caixa de aprovações.
create function public.criar_aprovacao_exemplo() returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  perform pg_advisory_xact_lock(hashtext('aprovacao_exemplo:' || auth.uid()::text));
  select id into v_id from public.aprovacoes
  where user_id = auth.uid() and tipo = 'exemplo' and status = 'pendente' and (expira_em is null or expira_em > now()) limit 1;
  if v_id is not null then return v_id; end if;
  insert into public.aprovacoes (user_id, modulo, tipo, titulo, resumo, expira_em)
  values (auth.uid(), 'social', 'exemplo', 'Exemplo: publicar post de fim de semana',
          'Pedido de demonstração. Aprovar ou recusar não publica nada.' || chr(10) || chr(10) ||
          'Legenda sugerida: "Fim de semana chegou! Passe aqui e conheça as novidades."', now() + interval '7 days')
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.criar_aprovacao_exemplo() from public, anon;
grant execute on function public.criar_aprovacao_exemplo() to authenticated;
