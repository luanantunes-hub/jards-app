-- Os conteúdos da casa (Ticketeria, Luan, 23/12/2026: "um CMS poderoso"): o que o site mostra em mais de um lugar é guardado uma vez só.
-- ticketeria_conteudos é o cadastro que a pessoa monta (Notícias, Elenco, Oficinas), com os campos dela; ticketeria_conteudo_itens é cada
-- notícia ou pessoa do elenco, com o rascunho (titulo, valores, eventos) separado do que está no ar (no_ar), como nas páginas do site.
-- Quem confere os campos e os valores é lib/ticketeria/conteudos.ts. Só acrescenta: nada do que existe muda.
set local lock_timeout = '10s';

create table if not exists public.ticketeria_conteudos (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  loja_id uuid not null references public.ticketeria_lojas (id) on delete cascade,
  nome text not null,
  singular text not null,
  slug text not null,
  campos jsonb not null default '[]'::jsonb,
  jeito text not null default 'cartoes',
  ordenar text not null default 'recentes',
  no_menu boolean not null default false,
  ordem integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ticketeria_conteudos_slug_key unique (loja_id, slug),
  constraint ticketeria_conteudos_nome_check check (char_length(btrim(nome)) between 1 and 60),
  constraint ticketeria_conteudos_singular_check check (char_length(btrim(singular)) between 1 and 60),
  constraint ticketeria_conteudos_slug_check check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 2 and 40 and slug <> 'inicio'),
  constraint ticketeria_conteudos_campos_check check (jsonb_typeof(campos) = 'array' and jsonb_array_length(campos) <= 12 and octet_length(campos::text) <= 4000),
  constraint ticketeria_conteudos_jeito_check check (jeito in ('cartoes', 'retratos', 'lista')),
  constraint ticketeria_conteudos_ordenar_check check (ordenar in ('recentes', 'nome', 'manual')),
  constraint ticketeria_conteudos_ordem_check check (ordem between 0 and 1000)
);

create table if not exists public.ticketeria_conteudo_itens (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  conteudo_id uuid not null references public.ticketeria_conteudos (id) on delete cascade,
  slug text not null,
  titulo text not null,
  valores jsonb not null default '{}'::jsonb,
  eventos uuid[] not null default '{}'::uuid[],
  ordem integer not null default 0,
  no_ar jsonb,
  no_ar_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ticketeria_conteudo_itens_slug_key unique (conteudo_id, slug),
  constraint ticketeria_conteudo_itens_slug_check check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  constraint ticketeria_conteudo_itens_titulo_check check (char_length(btrim(titulo)) between 1 and 160),
  constraint ticketeria_conteudo_itens_valores_check check (jsonb_typeof(valores) = 'object' and octet_length(valores::text) <= 80000),
  constraint ticketeria_conteudo_itens_eventos_check check (cardinality(eventos) <= 20),
  constraint ticketeria_conteudo_itens_ordem_check check (ordem between 0 and 100000),
  constraint ticketeria_conteudo_itens_no_ar_check check (no_ar is null or (jsonb_typeof(no_ar) = 'object' and octet_length(no_ar::text) <= 90000))
);

create index if not exists ticketeria_conteudos_org_idx on public.ticketeria_conteudos (organization_id);
create index if not exists ticketeria_conteudo_itens_org_idx on public.ticketeria_conteudo_itens (organization_id);
create index if not exists ticketeria_conteudo_itens_conteudo_idx on public.ticketeria_conteudo_itens (conteudo_id, ordem);

-- O item: a organização e o conteúdo não mudam, e o conteúdo é da organização. Erros (check_violation): organizacao_nao_muda, conteudo_nao_muda,
-- conteudo_de_outra_organizacao.
create or replace function public.fn_ticketeria_conteudo_item_coerencia()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' and new.organization_id is distinct from old.organization_id then
    raise exception 'organizacao_nao_muda' using errcode = 'check_violation';
  end if;
  if tg_op = 'UPDATE' and new.conteudo_id is distinct from old.conteudo_id then
    raise exception 'conteudo_nao_muda' using errcode = 'check_violation';
  end if;
  if new.organization_id is null then
    return new; -- a coluna é not null: quem recusa é a tabela
  end if;
  if not exists (select 1 from public.ticketeria_conteudos c where c.id = new.conteudo_id and c.organization_id = new.organization_id) then
    raise exception 'conteudo_de_outra_organizacao' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function public.fn_ticketeria_conteudo_item_coerencia() from public, anon, authenticated;

-- Põe itens no ar (o que está no rascunho passa a ser o que o site mostra) ou os tira do ar. Devolve quantos mudaram. Valem as regras de acesso de
-- quem chama: item de outra organização não é encontrado.
create or replace function public.fn_ticketeria_conteudo_publicar(p_itens uuid[], p_no_ar boolean)
returns integer
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_quantos integer;
begin
  update public.ticketeria_conteudo_itens
  set no_ar = case when p_no_ar then jsonb_build_object('titulo', titulo, 'valores', valores, 'eventos', to_jsonb(eventos)) else null end,
      no_ar_em = case when p_no_ar then now() else null end
  where id = any (p_itens);
  get diagnostics v_quantos = row_count;
  return v_quantos;
end;
$$;
revoke execute on function public.fn_ticketeria_conteudo_publicar(uuid[], boolean) from public, anon;
grant execute on function public.fn_ticketeria_conteudo_publicar(uuid[], boolean) to authenticated;

create or replace trigger ticketeria_conteudos_coerencia
  before insert or update of organization_id, loja_id on public.ticketeria_conteudos
  for each row execute function public.fn_ticketeria_site_coerencia();
create or replace trigger ticketeria_conteudos_updated_at
  before update on public.ticketeria_conteudos
  for each row execute function public.fn_ticketeria_updated_at();
create or replace trigger ticketeria_conteudo_itens_coerencia
  before insert or update of organization_id, conteudo_id on public.ticketeria_conteudo_itens
  for each row execute function public.fn_ticketeria_conteudo_item_coerencia();
create or replace trigger ticketeria_conteudo_itens_updated_at
  before update on public.ticketeria_conteudo_itens
  for each row execute function public.fn_ticketeria_updated_at();

alter table public.ticketeria_conteudos enable row level security;
alter table public.ticketeria_conteudo_itens enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array['ticketeria_conteudos', 'ticketeria_conteudo_itens'] loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || ': le') then
      execute format('create policy %I on public.%I for select to authenticated using (public.auth_ticketeria_pode(organization_id, ''ler''))', t || ': le', t);
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || ': insere') then
      execute format('create policy %I on public.%I for insert to authenticated with check (public.auth_ticketeria_pode(organization_id, ''editar''))', t || ': insere', t);
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || ': edita') then
      execute format('create policy %I on public.%I for update to authenticated using (public.auth_ticketeria_pode(organization_id, ''editar'')) with check (public.auth_ticketeria_pode(organization_id, ''editar''))', t || ': edita', t);
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || ': apaga') then
      execute format('create policy %I on public.%I for delete to authenticated using (public.auth_ticketeria_pode(organization_id, ''editar''))', t || ': apaga', t);
    end if;
  end loop;
end
$$;

revoke all on public.ticketeria_conteudos, public.ticketeria_conteudo_itens from anon, authenticated;
grant select, insert, update, delete on public.ticketeria_conteudos to authenticated;
grant select, insert, update, delete on public.ticketeria_conteudo_itens to authenticated;

comment on table public.ticketeria_conteudos is 'Cadastro de conteúdo da casa (Notícias, Elenco…), com os campos que a pessoa escolheu. Alimenta o site da loja.';
comment on table public.ticketeria_conteudo_itens is 'Um item de um conteúdo (uma notícia, uma pessoa do elenco): o rascunho nas colunas, e o que o site mostra em no_ar.';
