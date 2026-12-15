-- Mensalidade da Ticketeria (migration ticketeria_mensalidade): a cobrança do Stripe grava o contrato da ticketeria.
--
-- Confere: a assinatura em teste (trialing) vira contrato 'teste'; quem assinou ganha o acesso à ticketeria (não à prestação);
-- a assinatura não limita pessoas (500); o aviso é o da Ticketeria; a prestação segue igual; módulo sem cobrança (produção) é recusado.
-- Ids f5000000-0000-4000-8000-0000000003XX; tudo desfeito no fim. Sem DELETE (o conector recusa).

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(9);

create schema tm_teste;
create function tm_teste.id(sufixo text) returns uuid language sql immutable as $$
  select ('f5000000-0000-4000-8000-0000000003' || sufixo)::uuid;
$$;

do $cenario$
begin
  insert into auth.users (id, email, aud, role, raw_user_meta_data, email_confirmed_at)
  select tm_teste.id(sufixo), 'tm-03' || sufixo || '@teste.invalid', 'authenticated', 'authenticated', '{}'::jsonb, now()
  from unnest(array['a1', 'b1']) as sufixo;
  insert into public.organizations (id, nome) values (tm_teste.id('a0'), 'TM organização A'), (tm_teste.id('b0'), 'TM organização B');
  insert into public.organization_members (organization_id, user_id, papel, modulos_acesso) values
    (tm_teste.id('a0'), tm_teste.id('a1'), 'admin', '{captacao}'),
    (tm_teste.id('b0'), tm_teste.id('b1'), 'admin', '{captacao}');
end
$cenario$;

select lives_ok($t$select public.fn_processar_cobranca_modulo('evt_tm_1', 'customer.subscription.created', 'f5000000-0000-4000-8000-0000000003a0', 'ticketeria',
  'f5000000-0000-4000-8000-0000000003a1', 'cus_tm', 'sub_tm', 'si_tm', null, 0, 'trialing', now() + interval '30 days')$t$,
  'a assinatura da ticketeria é aceita');
select is((select status from public.organization_modulos where organization_id = tm_teste.id('a0') and modulo = 'ticketeria'), 'teste',
  'trialing vira teste');
select ok((select 'ticketeria' = any(modulos_acesso) and not ('prestacao' = any(modulos_acesso)) from public.organization_members
  where organization_id = tm_teste.id('a0') and user_id = tm_teste.id('a1')), 'quem assinou ganha a ticketeria, não a prestação');
select is(public.modulo_vagas_limite(tm_teste.id('a0'), 'ticketeria'), 500, 'a assinatura da ticketeria não limita pessoas');
select ok((select 'ticketeria' = any(modulos_ativos) from public.organizations where id = tm_teste.id('a0')), 'a organização passa a ter a ticketeria');
select is((select count(*)::int from public.notificacoes where organization_id = tm_teste.id('a0') and titulo = 'Ticketeria ativada'), 1,
  'o aviso é o da Ticketeria');

select lives_ok($t$select public.fn_processar_cobranca_modulo('evt_tm_2', 'customer.subscription.created', 'f5000000-0000-4000-8000-0000000003b0', 'prestacao',
  'f5000000-0000-4000-8000-0000000003b1', 'cus_tm2', 'sub_tm2', 'si_tm2', null, 2, 'active', now() + interval '30 days')$t$,
  'a prestação segue aceita');
select is(public.modulo_vagas_limite(tm_teste.id('b0'), 'prestacao'), 3, 'a prestação segue com 1 mais as compradas');
select throws_ok($t$select public.fn_processar_cobranca_modulo('evt_tm_3', 'customer.subscription.created', 'f5000000-0000-4000-8000-0000000003b0', 'producao',
  null, 'cus_tm3', 'sub_tm3', 'si_tm3', null, 0, 'active', null)$t$, '22023', 'modulo_invalido', 'a produção não tem cobrança');

select * from finish();
rollback;
