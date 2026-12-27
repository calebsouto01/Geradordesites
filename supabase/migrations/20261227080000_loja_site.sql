-- Site da empresa (página institucional pública em /empresa/<slug>) com a seção "Conheça nossa loja online".
alter table public.loja_config
  add column site_ativo boolean not null default false,
  add column site_titulo text check (site_titulo is null or char_length(site_titulo) <= 120),
  add column site_sobre text check (site_sobre is null or char_length(site_sobre) <= 3000),
  add column site_diferenciais text check (site_diferenciais is null or char_length(site_diferenciais) <= 800),
  add column site_endereco text check (site_endereco is null or char_length(site_endereco) <= 240),
  add column site_horario text check (site_horario is null or char_length(site_horario) <= 160),
  add column site_email text check (site_email is null or char_length(site_email) <= 160),
  add column site_instagram text check (site_instagram is null or char_length(site_instagram) <= 60);

-- Conteúdo público do site: só se o dono ligou o site. Mostra até 4 produtos em destaque da loja (ativos e disponíveis).
create function public.loja_site(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v public.loja_config%rowtype;
begin
  select * into v from public.loja_config where slug = p_slug and site_ativo;
  if not found then return null; end if;
  return jsonb_build_object(
    'nome', v.nome, 'descricao', v.descricao, 'whatsapp', v.whatsapp, 'loja_ativa', v.ativa,
    'titulo', v.site_titulo, 'sobre', v.site_sobre, 'diferenciais', v.site_diferenciais,
    'endereco', v.site_endereco, 'horario', v.site_horario, 'email', v.site_email, 'instagram', v.site_instagram,
    'destaques', case when not v.ativa then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'nome', x.nome, 'foto_url', x.foto_url, 'preco_centavos', x.preco_centavos, 'sob_encomenda', x.sob_encomenda))
      from (select p.id, p.nome, p.foto_url, p.preco_centavos, p.sob_encomenda from public.loja_produtos p
            where p.dono_id = v.dono_id and p.ativo and (p.sob_encomenda or p.estoque > 0)
            order by (p.foto_url is null), p.created_at desc, p.id limit 4) x), '[]'::jsonb) end);
end $$;
revoke all on function public.loja_site(text) from public;
grant execute on function public.loja_site(text) to anon, authenticated;

-- A loja passa a informar se há site da empresa (para o link "Início" no topo).
create or replace function public.loja_vitrine(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v public.loja_config%rowtype;
begin
  select * into v from public.loja_config where slug = p_slug and ativa;
  if not found then return null; end if;
  return jsonb_build_object(
    'nome', v.nome, 'descricao', v.descricao, 'whatsapp', v.whatsapp, 'site_ativo', v.site_ativo,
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
