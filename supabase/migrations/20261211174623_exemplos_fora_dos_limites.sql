-- Exemplos (cápsula do tempo) fora de TODOS os limites do plano gratuito.
--
-- O que faltava depois de 20261120040034_exemplos_capsula_do_tempo:
-- 1. A negociação de exemplo "aprovada" (Varig) cria sozinha um cliente em contas_patrocinio,
--    que não tinha a marca `exemplo` e ocupava 1 das 5 vagas de "clientes ativos".
-- 2. A tela Meu Plano contava com consultas próprias, sem tirar os exemplos: uma conta nova
--    via "6 de 1 projeto", "3 de 1 proponente" e o aviso "Você chegou ao limite".
--
-- A regra de quem ocupa vaga passa a morar numa função só, fn_vagas_ocupadas, usada pelo
-- gatilho que barra a criação e pela tela (via fn_uso_plano_gratuito).

-- 1. Clientes ganham a marca, e o cliente de uma empresa de exemplo é exemplo também.
alter table public.contas_patrocinio add column if not exists exemplo boolean not null default false;

create or replace function public.fn_conta_herda_exemplo()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if not coalesce(new.exemplo, false)
     and new.empresa_crm_id is not null
     and exists (select 1 from public.empresas_crm e where e.id = new.empresa_crm_id and e.exemplo) then
    new.exemplo := true;
  end if;
  return new;
end;
$function$;

-- O nome começa antes de "enforce_free_client_limit": no Postgres os gatilhos BEFORE da mesma
-- tabela rodam em ordem alfabética, e a marca precisa estar no registro antes da contagem.
drop trigger if exists conta_herda_exemplo on public.contas_patrocinio;
create trigger conta_herda_exemplo
  before insert on public.contas_patrocinio
  for each row execute function public.fn_conta_herda_exemplo();

-- Clientes já criados a partir dos exemplos (um por conta semeada).
update public.contas_patrocinio c
   set exemplo = true
  from public.empresas_crm e
 where e.id = c.empresa_crm_id
   and e.exemplo
   and not c.exemplo;

-- 2. A regra única: quantas vagas do plano gratuito estão ocupadas numa tabela da organização.
-- Exemplos nunca ocupam vaga. Inscrições e captadores não recebem exemplos (não há coluna).
create or replace function public.fn_vagas_ocupadas(p_org uuid, p_tabela text)
 returns integer
 language plpgsql
 stable
 security definer
 set search_path to 'public'
as $function$
declare
  v_count integer;
begin
  case p_tabela
    when 'projetos_crm' then
      select count(*) into v_count from public.projetos_crm
       where organization_id = p_org and not exemplo
         and coalesce(status_operacional, 'ativo') <> 'arquivado';
    when 'atividades' then
      select count(*) into v_count from public.atividades
       where organization_id = p_org and not exemplo
         and coalesce(feita, false) = false;
    when 'editais_user' then
      select count(*) into v_count from public.editais_user
       where organization_id = p_org
         and coalesce(status, 'interesse') in ('interesse', 'inscrito', 'em_analise');
    when 'captadores' then
      select count(*) into v_count from public.captadores
       where organization_id = p_org
         and coalesce(ativo, true);
    when 'proponentes' then
      select count(*) into v_count from public.proponentes
       where organization_id = p_org and not exemplo;
    when 'contas_patrocinio' then
      select count(*) into v_count from public.contas_patrocinio
       where organization_id = p_org and not exemplo
         and coalesce(status, 'ativa') <> 'encerrada';
    else
      raise exception 'Tabela sem limite do plano gratuito: %', p_tabela using errcode = '22023';
  end case;
  return v_count;
end;
$function$;

-- Só para uso interno (gatilho e fn_uso_plano_gratuito): roda como dono e não confere membro.
revoke all on function public.fn_vagas_ocupadas(uuid, text) from public, anon, authenticated;

-- 3. O que a tela Meu Plano mostra: as mesmas contas do gatilho, só para quem é da organização.
create or replace function public.fn_uso_plano_gratuito(p_org uuid)
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to 'public'
as $function$
begin
  if not exists (
       select 1 from public.organization_members m
        where m.organization_id = p_org and m.user_id = auth.uid()
     ) and not public.is_jards_super_admin() then
    raise exception 'Sem acesso a esta organização.' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'projetos',    public.fn_vagas_ocupadas(p_org, 'projetos_crm'),
    'atividades',  public.fn_vagas_ocupadas(p_org, 'atividades'),
    'inscricoes',  public.fn_vagas_ocupadas(p_org, 'editais_user'),
    'captadores',  public.fn_vagas_ocupadas(p_org, 'captadores'),
    'proponentes', public.fn_vagas_ocupadas(p_org, 'proponentes'),
    'clientes',    public.fn_vagas_ocupadas(p_org, 'contas_patrocinio')
  );
end;
$function$;

revoke all on function public.fn_uso_plano_gratuito(uuid) from public, anon;
grant execute on function public.fn_uso_plano_gratuito(uuid) to authenticated;

-- 4. O gatilho que barra a criação passa a contar pela regra única.
create or replace function public.enforce_free_plan_entity_limit()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_organization_id uuid;
  v_account_id uuid;
  v_count integer;
  v_limit integer;
  v_label text;
  v_new_counts boolean := true;
  v_old_counts boolean := false;
begin
  -- Exemplos não ocupam vaga do plano gratuito.
  if coalesce((to_jsonb(new)->>'exemplo')::boolean, false) then
    return new;
  end if;

  v_organization_id := nullif(to_jsonb(new)->>'organization_id', '')::uuid;
  v_account_id := nullif(to_jsonb(new)->>'account_id', '')::uuid;

  if v_organization_id is null then
    select member.organization_id
      into v_organization_id
    from public.organization_members member
    where member.user_id = coalesce(v_account_id, auth.uid())
    order by member.created_at
    limit 1;
  end if;

  if v_organization_id is null or not public.organization_uses_free_plan(v_organization_id) then
    return new;
  end if;

  case tg_table_name
    when 'projetos_crm' then
      v_limit := 1;
      v_label := '1 projeto ativo';
      v_new_counts := coalesce(to_jsonb(new)->>'status_operacional', 'ativo') <> 'arquivado';
      if tg_op = 'UPDATE' then
        v_old_counts := coalesce(to_jsonb(old)->>'status_operacional', 'ativo') <> 'arquivado';
      end if;
    when 'atividades' then
      v_limit := 5;
      v_label := '5 atividades em aberto';
      v_new_counts := coalesce((to_jsonb(new)->>'feita')::boolean, false) = false;
      if tg_op = 'UPDATE' then
        v_old_counts := coalesce((to_jsonb(old)->>'feita')::boolean, false) = false;
      end if;
    when 'editais_user' then
      v_limit := 5;
      v_label := '5 inscricoes em andamento';
      v_new_counts := coalesce(to_jsonb(new)->>'status', 'interesse') in ('interesse', 'inscrito', 'em_analise');
      if tg_op = 'UPDATE' then
        v_old_counts := coalesce(to_jsonb(old)->>'status', 'interesse') in ('interesse', 'inscrito', 'em_analise');
      end if;
    when 'captadores' then
      v_limit := 1;
      v_label := '1 captador ativo';
      v_new_counts := coalesce((to_jsonb(new)->>'ativo')::boolean, true);
      if tg_op = 'UPDATE' then
        v_old_counts := coalesce((to_jsonb(old)->>'ativo')::boolean, true);
      end if;
    when 'proponentes' then
      v_limit := 1;
      v_label := '1 proponente';
      v_new_counts := true;
      v_old_counts := tg_op = 'UPDATE';
    when 'contas_patrocinio' then
      v_limit := 5;
      v_label := '5 clientes ativos';
      v_new_counts := coalesce(to_jsonb(new)->>'status', 'ativa') <> 'encerrada';
      if tg_op = 'UPDATE' then
        v_old_counts := coalesce(to_jsonb(old)->>'status', 'ativa') <> 'encerrada';
      end if;
    else
      return new;
  end case;

  if tg_op = 'UPDATE'
     and nullif(to_jsonb(old)->>'organization_id', '')::uuid is distinct from v_organization_id then
    v_old_counts := false;
  end if;

  if not v_new_counts or v_old_counts then
    return new;
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(v_organization_id::text || ':' || tg_table_name, 0)
  );

  v_count := public.fn_vagas_ocupadas(v_organization_id, tg_table_name);

  if v_count >= v_limit then
    raise exception 'Limite do plano gratuito atingido: %.', v_label
      using
        errcode = 'P0001',
        detail = format('FREE_PLAN_LIMIT:%s:%s', tg_table_name, v_limit),
        hint = 'Arquive ou conclua um item existente, ou altere o plano para continuar.';
  end if;

  return new;
end;
$function$;
