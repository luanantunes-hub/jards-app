-- Apagar os dados pessoais de quem comprou, a pedido dessa pessoa (LGPD, art. 18; 21/12/2026, da comparação com o Hi.Events). Quem organiza o evento é o
-- controlador: no Público, abre a pessoa e apaga. Vale para toda a organização, pelo e-mail.
--   - Pedidos: nome vira "Pessoa anônima", o e-mail vira um endereço inventado (o mesmo para todos os pedidos dessa pessoa, para as contas de "quantos
--     compraram" continuarem certas), sem WhatsApp e sem as respostas da compra. Ficam os valores, as datas e os códigos: a lei fiscal e a do consumidor
--     pedem o registro da venda (LGPD, art. 16, I). Os ingressos continuam valendo pelo código.
--   - Ingressos que essa pessoa RECEBEU de outra: o mesmo (nome e e-mail de quem recebeu).
--   - Lista de espera, contatos importados e preferências de e-mail: apagados.
--   - Histórico de envios e reembolsos pedidos por e-mail: o e-mail vira o inventado (os números dos envios continuam certos).
--   - Avisos do provedor de pagamento e webhooks enviados: o e-mail e o nome dela, onde aparecem no conteúdo guardado, viram os inventados.
--   - Fica só o pedido de "não quero mais receber" (ticketeria_saidas), com o e-mail: é ele que garante que ela não volte a receber divulgação se o
--     e-mail aparecer de novo numa planilha importada.
--   - Um registro sem o e-mail (ticketeria_anonimizacoes): quando, por quem e quanto foi apagado, para a organização provar que atendeu ao pedido.
-- `fn_ticketeria_apagar_dados_da_pessoa(loja, email)`: só quem edita a Ticketeria da organização. Aditiva; sem DROP.

set local lock_timeout = '10s';

alter table public.ticketeria_pedidos add column if not exists anonimizado_em timestamptz;

create table if not exists public.ticketeria_anonimizacoes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  loja_id uuid references public.ticketeria_lojas (id) on delete set null,
  feito_por uuid references auth.users (id) on delete set null,
  feito_em timestamptz not null default now(),
  pedidos integer not null default 0,
  outros integer not null default 0
);
create index if not exists ticketeria_anonimizacoes_org_idx on public.ticketeria_anonimizacoes (organization_id, feito_em desc);
alter table public.ticketeria_anonimizacoes enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'ticketeria_anonimizacoes' and policyname = 'ticketeria_anonimizacoes: le') then
    create policy "ticketeria_anonimizacoes: le" on public.ticketeria_anonimizacoes for select to authenticated using (public.auth_ticketeria_pode(organization_id, 'ler'));
  end if;
end $$;
grant select on public.ticketeria_anonimizacoes to authenticated;

create or replace function public.fn_ticketeria_apagar_dados_da_pessoa(p_loja uuid, p_email text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_org uuid;
  v_falso text := 'anonimo-' || substr(md5(gen_random_uuid()::text), 1, 12) || '@anonimizado.invalid';
  v_pedidos integer := 0;
  v_recebidos integer := 0;
  v_espera integer := 0;
  v_importados integer := 0;
  v_preferencias integer := 0;
  v_envios integer := 0;
  v_reembolsos integer := 0;
  v_avisos integer := 0;
  v_pedidos_ids uuid[];
  v_nomes text[];
  v_nome text;
  v_regex_email text;
begin
  select organization_id into v_org from public.ticketeria_lojas where id = p_loja;
  if v_org is null or not public.auth_ticketeria_pode(v_org, 'editar') then raise exception 'sem_permissao' using errcode = '42501'; end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or v_email like '%@anonimizado.invalid' then raise exception 'email_invalido' using errcode = 'check_violation'; end if;

  select coalesce(array_agg(id), '{}'), coalesce(array_agg(distinct btrim(comprador_nome)) filter (where char_length(btrim(comprador_nome)) >= 3), '{}')
    into v_pedidos_ids, v_nomes
    from public.ticketeria_pedidos where organization_id = v_org and lower(comprador_email) = v_email;
  select v_nomes || coalesce(array_agg(distinct btrim(titular_nome)) filter (where char_length(btrim(titular_nome)) >= 3), '{}') into v_nomes
    from public.ticketeria_ingressos_emitidos where organization_id = v_org and titular_email = v_email;
  v_regex_email := regexp_replace(v_email, '([.^$*+?()\[\]{}|\\-])', '\\\1', 'g');

  update public.ticketeria_pedidos
     set comprador_nome = 'Pessoa anônima', comprador_email = v_falso, comprador_whatsapp = null, respostas = null, anonimizado_em = now()
   where organization_id = v_org and lower(comprador_email) = v_email;
  get diagnostics v_pedidos = row_count;

  update public.ticketeria_ingressos_emitidos
     set titular_nome = 'Pessoa anônima', titular_email = v_falso
   where organization_id = v_org and titular_email = v_email;
  get diagnostics v_recebidos = row_count;

  delete from public.ticketeria_espera where organization_id = v_org and email = v_email;
  get diagnostics v_espera = row_count;
  delete from public.ticketeria_contatos_importados where organization_id = v_org and email = v_email;
  get diagnostics v_importados = row_count;
  delete from public.ticketeria_preferencias where organization_id = v_org and email = v_email;
  get diagnostics v_preferencias = row_count;

  update public.ticketeria_envio_destinatarios set email = v_falso, nome = 'Pessoa anônima' where organization_id = v_org and email = v_email;
  get diagnostics v_envios = row_count;
  update public.ticketeria_envio_comparacao set email = v_falso, nome = '' where organization_id = v_org and email = v_email;
  update public.ticketeria_reembolsos set remetente = v_falso where organization_id = v_org and lower(remetente) = v_email;
  get diagnostics v_reembolsos = row_count;

  -- O conteúdo guardado dos avisos de pagamento (dos pedidos dela) e dos webhooks já enviados (onde o e-mail aparece): troca o e-mail e os nomes.
  update public.ticketeria_notificacoes_provedor
     set payload = regexp_replace(payload::text, v_regex_email, v_falso, 'gi')::jsonb
   where pedido_id = any (v_pedidos_ids) and payload is not null;
  get diagnostics v_avisos = row_count;
  update public.ticketeria_webhook_entregas
     set dados = regexp_replace(dados::text, v_regex_email, v_falso, 'gi')::jsonb
   where organization_id = v_org and dados is not null and position(v_email in lower(dados::text)) > 0;
  foreach v_nome in array v_nomes loop
    update public.ticketeria_notificacoes_provedor set payload = replace(payload::text, to_json(v_nome)::text, '"Pessoa anônima"')::jsonb
     where pedido_id = any (v_pedidos_ids) and payload is not null and position(to_json(v_nome)::text in payload::text) > 0;
    update public.ticketeria_webhook_entregas set dados = replace(dados::text, to_json(v_nome)::text, '"Pessoa anônima"')::jsonb
     where organization_id = v_org and dados is not null and position(to_json(v_nome)::text in dados::text) > 0;
  end loop;

  insert into public.ticketeria_anonimizacoes (organization_id, loja_id, feito_por, pedidos, outros)
  values (v_org, p_loja, auth.uid(), v_pedidos, v_recebidos + v_espera + v_importados + v_preferencias + v_envios + v_reembolsos + v_avisos);

  return jsonb_build_object('pedidos', v_pedidos, 'ingressos_recebidos', v_recebidos, 'espera', v_espera, 'importados', v_importados,
                            'preferencias', v_preferencias, 'envios', v_envios, 'reembolsos', v_reembolsos);
end;
$$;

revoke execute on function public.fn_ticketeria_apagar_dados_da_pessoa(uuid, text) from public, anon;
grant execute on function public.fn_ticketeria_apagar_dados_da_pessoa(uuid, text) to authenticated, service_role;

comment on column public.ticketeria_pedidos.anonimizado_em is 'Quando os dados pessoais de quem comprou foram apagados a pedido dela (LGPD). O pedido fica, sem nome, e-mail, WhatsApp nem respostas.';
