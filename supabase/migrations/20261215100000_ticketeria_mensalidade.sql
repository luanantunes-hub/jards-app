-- Ticketeria por mensalidade (14/12/2026): a assinatura do Stripe passa a valer também para a ticketeria.
--
--   fn_processar_cobranca_modulo  aceita p_modulo 'ticketeria' (antes só 'prestacao'), com avisos próprios
--                                 (link /ingressos e /meu-plano); quem assinou ganha o acesso ao MÓDULO da
--                                 assinatura (antes era sempre a prestação).
--   modulo_vagas_limite           ticketeria assinada não cobra por pessoa: até 500 pessoas (a cortesia segue
--                                 com vagas_cortesia). Prestação, produção e captação não mudam.
--
-- Aditiva: só create or replace, mesmas assinaturas e permissões. Reaplicável.

set local lock_timeout = '10s';

create or replace function public.fn_processar_cobranca_modulo(
  p_event_id text,
  p_event_type text,
  p_organization_id uuid,
  p_modulo text,
  p_billing_user_id uuid,
  p_customer_id text,
  p_subscription_id text,
  p_item_modulo_id text,
  p_item_vagas_id text,
  p_vagas integer,
  p_stripe_status text,
  p_periodo_fim timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_contrato public.organization_modulos%rowtype;
  v_tem_contrato boolean;
  v_billing uuid;
  v_status text;
  v_estava_em_vigor boolean;
  v_inserido integer;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_titulo text;
  v_mensagem text;
  v_link text;
  v_destinatario record;
begin
  if coalesce(p_event_id, '') = '' then
    raise exception 'evento_sem_id' using errcode = '22023';
  end if;
  if p_modulo is null or p_modulo not in ('prestacao', 'ticketeria') then
    raise exception 'modulo_invalido' using errcode = '22023';
  end if;
  if p_stripe_status is null or p_stripe_status not in
     ('trialing', 'active', 'past_due', 'unpaid', 'paused', 'canceled', 'incomplete', 'incomplete_expired') then
    raise exception 'status_invalido' using errcode = '22023';
  end if;
  if p_vagas is null or p_vagas < 0 or p_vagas > 500 then
    raise exception 'vagas_invalidas' using errcode = '22023';
  end if;
  if coalesce(p_subscription_id, '') = '' then
    raise exception 'assinatura_sem_id' using errcode = '22023';
  end if;
  if not exists (select 1 from public.organizations where id = p_organization_id) then
    raise exception 'organizacao_inexistente' using errcode = 'P0002';
  end if;

  select id into v_billing from auth.users where id = p_billing_user_id;

  insert into public.stripe_billing_events (stripe_event_id, event_type, user_id, stripe_customer_id, stripe_subscription_id)
  values (p_event_id, p_event_type, v_billing, p_customer_id, p_subscription_id)
  on conflict do nothing;
  get diagnostics v_inserido = row_count;
  if v_inserido = 0 then
    return jsonb_build_object('processed', false, 'duplicate', true);
  end if;

  select * into v_contrato from public.organization_modulos
  where organization_id = p_organization_id and modulo = p_modulo
  for update;
  v_tem_contrato := found;

  v_status := case p_stripe_status
    when 'active' then 'ativo'
    when 'trialing' then 'teste'
    when 'past_due' then 'atraso'
    when 'unpaid' then 'atraso'
    when 'incomplete' then null
    else 'cancelado'
  end;

  if v_status is null then
    return jsonb_build_object('processed', true, 'ignorado', 'pagamento_pendente');
  end if;

  if v_status = 'cancelado' then
    -- Só a assinatura do contrato encerra o contrato.
    if not v_tem_contrato or v_contrato.stripe_subscription_id is distinct from p_subscription_id then
      return jsonb_build_object('processed', true, 'ignorado', 'outra_assinatura');
    end if;
    if v_contrato.cortesia_ate is not null and v_contrato.cortesia_ate >= v_hoje then
      v_status := 'cortesia';
    end if;
  elsif v_tem_contrato
        and v_contrato.stripe_subscription_id is not null
        and v_contrato.stripe_subscription_id <> p_subscription_id
        and v_contrato.status in ('ativo', 'teste')
        and v_status = 'atraso' then
    -- Atraso de uma assinatura antiga não derruba a atual, que está paga.
    return jsonb_build_object('processed', true, 'ignorado', 'outra_assinatura');
  end if;

  v_estava_em_vigor := v_tem_contrato
    and public.modulo_em_vigor(v_contrato.status, v_contrato.cortesia_ate, v_contrato.past_due_since);

  insert into public.organization_modulos as om (
    organization_id, modulo, status, billing_user_id, stripe_customer_id, stripe_subscription_id,
    stripe_item_modulo_id, stripe_item_vagas_id, vagas_compradas, past_due_since, periodo_fim, encerrado_em)
  values (
    p_organization_id, p_modulo, v_status, v_billing, p_customer_id, p_subscription_id,
    p_item_modulo_id, p_item_vagas_id, p_vagas,
    case when v_status = 'atraso' then now() end,
    p_periodo_fim,
    case when v_status = 'cancelado' then now() end)
  on conflict (organization_id, modulo) do update set
    status = excluded.status,
    billing_user_id = coalesce(excluded.billing_user_id, om.billing_user_id),
    stripe_customer_id = coalesce(excluded.stripe_customer_id, om.stripe_customer_id),
    stripe_subscription_id = excluded.stripe_subscription_id,
    stripe_item_modulo_id = excluded.stripe_item_modulo_id,
    stripe_item_vagas_id = excluded.stripe_item_vagas_id,
    vagas_compradas = excluded.vagas_compradas,
    past_due_since = case
      when excluded.status = 'atraso' then coalesce(case when om.status = 'atraso' then om.past_due_since end, now())
    end,
    periodo_fim = excluded.periodo_fim,
    encerrado_em = case
      when excluded.status = 'cancelado' then coalesce(om.encerrado_em, now())
      when excluded.status in ('ativo', 'teste') then null
      else om.encerrado_em
    end;

  -- Quem assinou usa o módulo desde a primeira ativação, se houver vaga.
  if v_status in ('ativo', 'teste') and not v_estava_em_vigor and v_billing is not null then
    update public.organization_members membro
    set modulos_acesso = array_append(membro.modulos_acesso, p_modulo)
    where membro.organization_id = p_organization_id
      and membro.user_id = v_billing
      and membro.papel not in ('captador', 'proponente')
      and not (p_modulo = any(membro.modulos_acesso))
      and public.modulo_vagas_em_uso(p_organization_id, p_modulo)
          < public.modulo_vagas_limite(p_organization_id, p_modulo);
  end if;

  -- Avisos a quem administra a organização e a quem paga, quando a situação muda.
  if not v_tem_contrato or v_status is distinct from v_contrato.status then
    if p_modulo = 'ticketeria' then
      if v_status = 'teste' and not v_estava_em_vigor then
        v_titulo := 'Ticketeria ativada';
        v_mensagem := 'O teste gratuito de 30 dias começou. A primeira cobrança vem no fim do teste.';
        v_link := '/ingressos';
      elsif v_status in ('ativo', 'teste') and not v_estava_em_vigor then
        v_titulo := 'Ticketeria ativada';
        v_mensagem := 'A assinatura da Ticketeria está ativa.';
        v_link := '/ingressos';
      elsif v_status in ('ativo', 'teste') and v_contrato.status = 'cortesia' then
        v_titulo := 'Assinatura da Ticketeria ativa';
        v_mensagem := 'A assinatura substituiu a cortesia. O acesso de quem já usa o módulo continua igual.';
        v_link := '/meu-plano';
      elsif v_status = 'ativo' and v_contrato.status = 'atraso' then
        v_titulo := 'Pagamento da Ticketeria em dia';
        v_mensagem := 'O pagamento foi confirmado e a Ticketeria segue ativa.';
        v_link := '/meu-plano';
      elsif v_status = 'atraso' then
        v_titulo := 'Pagamento da Ticketeria em atraso';
        v_mensagem := 'Regularize em Meu plano em até 15 dias para continuar vendendo.';
        v_link := '/meu-plano';
      elsif v_status = 'cancelado' then
        v_titulo := 'Ticketeria em somente leitura';
        v_mensagem := 'A assinatura terminou. Eventos, pedidos e o público continuam guardados para consulta; assine de novo para voltar a vender.';
        v_link := '/meu-plano';
      end if;
    elsif v_status in ('ativo', 'teste') and not v_estava_em_vigor then
      v_titulo := 'Prestação de contas ativada';
      v_mensagem := 'A assinatura do módulo de prestação de contas está ativa.';
      v_link := '/prestacoes';
    elsif v_status in ('ativo', 'teste') and v_contrato.status = 'cortesia' then
      v_titulo := 'Assinatura da prestação de contas ativa';
      v_mensagem := 'A assinatura substituiu a cortesia. O acesso de quem já usa o módulo continua igual.';
      v_link := '/meu-plano';
    elsif v_status in ('ativo', 'teste') and v_contrato.status = 'atraso' then
      v_titulo := 'Pagamento da prestação de contas em dia';
      v_mensagem := 'O pagamento foi confirmado e a prestação de contas segue ativa.';
      v_link := '/meu-plano';
    elsif v_status = 'atraso' then
      v_titulo := 'Pagamento da prestação de contas em atraso';
      v_mensagem := 'Regularize em Meu plano em até 15 dias para continuar editando as prestações.';
      v_link := '/meu-plano';
    elsif v_status = 'cancelado' then
      v_titulo := 'Prestação de contas em somente leitura';
      v_mensagem := 'A assinatura terminou. As prestações e os arquivos continuam guardados para consulta e exportação; assine de novo para voltar a editar.';
      v_link := '/meu-plano';
    end if;
    if v_titulo is not null then
      for v_destinatario in
        select membro.user_id from public.organization_members membro
        where membro.organization_id = p_organization_id
          and (membro.papel = 'admin' or membro.user_id = v_billing)
      loop
        perform public.fn_emit_notification(
          'modulo_cobranca', p_organization_id, v_destinatario.user_id,
          v_titulo, v_mensagem, v_link, 'sistema',
          case when v_status in ('atraso', 'cancelado') then 'alta' else 'normal' end,
          'organization_modulo', (select id from public.organization_modulos
                                  where organization_id = p_organization_id and modulo = p_modulo),
          null,
          'modulo_cobranca:' || p_event_id || ':' || v_destinatario.user_id,
          jsonb_build_object('modulo', p_modulo, 'status', v_status), null);
      end loop;
    end if;
  end if;

  return jsonb_build_object('processed', true, 'status', v_status, 'organization_id', p_organization_id);
end;
$$;
revoke all on function public.fn_processar_cobranca_modulo(text, text, uuid, text, uuid, text, text, text, text, integer, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.fn_processar_cobranca_modulo(text, text, uuid, text, uuid, text, text, text, text, integer, text, timestamptz)
  to service_role;

create or replace function public.modulo_vagas_limite(p_org uuid, p_modulo text)
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case p_modulo
    when 'captacao' then 1 + coalesce(
      (select seats.purchased_seats from public.organization_seats seats where seats.organization_id = p_org), 0)
    when 'prestacao' then coalesce(
      (select case when contrato.status = 'cortesia' then contrato.vagas_cortesia else 1 + contrato.vagas_compradas end
       from public.organization_modulos contrato
       where contrato.organization_id = p_org and contrato.modulo = 'prestacao'
         and public.modulo_em_vigor(contrato.status, contrato.cortesia_ate, contrato.past_due_since)), 0)
    when 'producao' then coalesce(
      (select case when contrato.status = 'cortesia' then contrato.vagas_cortesia else 1 + contrato.vagas_compradas end
       from public.organization_modulos contrato
       where contrato.organization_id = p_org and contrato.modulo = 'producao'
         and public.modulo_em_vigor(contrato.status, contrato.cortesia_ate, contrato.past_due_since)), 0)
    when 'ticketeria' then coalesce(
      (select case when contrato.status = 'cortesia' then contrato.vagas_cortesia else 500 end
       from public.organization_modulos contrato
       where contrato.organization_id = p_org and contrato.modulo = 'ticketeria'
         and public.modulo_em_vigor(contrato.status, contrato.cortesia_ate, contrato.past_due_since)), 0)
    else 0
  end;
$$;
