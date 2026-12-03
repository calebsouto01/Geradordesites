-- Social media, etapa 2: conta do Instagram conectada, token e publicações lidas.
-- O navegador só lê a conta e as publicações. Tudo é gravado pelo servidor (chave de serviço).

create table public.instagram_contas (
  user_id uuid primary key references auth.users(id) on delete cascade,
  ig_user_id text not null unique check (ig_user_id ~ '^[0-9]{3,40}$'),
  usuario text not null,
  nome text,
  tipo text,
  biografia text,
  foto_url text,
  seguidores int,
  seguindo int,
  publicacoes int,
  token_expira_em timestamptz not null,
  sincronizado_em timestamptz not null default now(),
  created_at timestamptz not null default now()
);
alter table public.instagram_contas enable row level security;
create policy instagram_contas_select_own on public.instagram_contas for select to authenticated using (user_id = auth.uid());
revoke all on public.instagram_contas from anon;
revoke insert, update, delete, truncate on public.instagram_contas from authenticated;

-- Token de acesso: sem policies e sem permissões para o navegador.
create table public.instagram_tokens (
  user_id uuid primary key references public.instagram_contas(user_id) on delete cascade,
  access_token text not null,
  atualizado_em timestamptz not null default now()
);
alter table public.instagram_tokens enable row level security;
revoke all on public.instagram_tokens from anon, authenticated;

create table public.instagram_posts (
  user_id uuid not null references public.instagram_contas(user_id) on delete cascade,
  id text not null,
  legenda text,
  tipo text,
  midia_url text,
  miniatura_url text,
  link text,
  curtidas int,
  comentarios int,
  publicado_em timestamptz,
  primary key (user_id, id)
);
create index instagram_posts_data_idx on public.instagram_posts (user_id, publicado_em desc);
alter table public.instagram_posts enable row level security;
create policy instagram_posts_select_own on public.instagram_posts for select to authenticated using (user_id = auth.uid());
revoke all on public.instagram_posts from anon;
revoke insert, update, delete, truncate on public.instagram_posts from authenticated;
