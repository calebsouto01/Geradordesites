-- Site da empresa por seções editáveis (banner, fotos, textos): conteúdo em blocos + cor principal.
alter table public.loja_config
  add column site_blocos jsonb check (site_blocos is null or (jsonb_typeof(site_blocos) = 'array' and jsonb_array_length(site_blocos) <= 30 and octet_length(site_blocos::text) <= 200000)),
  add column site_cor text check (site_cor is null or site_cor ~ '^#[0-9a-fA-F]{6}$');

create or replace function public.loja_site(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v public.loja_config%rowtype;
begin
  select * into v from public.loja_config where slug = p_slug and site_ativo;
  if not found then return null; end if;
  return jsonb_build_object(
    'nome', v.nome, 'descricao', v.descricao, 'whatsapp', v.whatsapp, 'loja_ativa', v.ativa,
    'titulo', v.site_titulo, 'sobre', v.site_sobre, 'diferenciais', v.site_diferenciais,
    'endereco', v.site_endereco, 'horario', v.site_horario, 'email', v.site_email, 'instagram', v.site_instagram,
    'blocos', v.site_blocos, 'cor', v.site_cor,
    'destaques', case when not v.ativa then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'nome', x.nome, 'foto_url', x.foto_url, 'preco_centavos', x.preco_centavos, 'sob_encomenda', x.sob_encomenda))
      from (select p.id, p.nome, p.foto_url, p.preco_centavos, p.sob_encomenda from public.loja_produtos p
            where p.dono_id = v.dono_id and p.ativo and (p.sob_encomenda or p.estoque > 0)
            order by (p.foto_url is null), p.created_at desc, p.id limit 4) x), '[]'::jsonb) end);
end $$;
