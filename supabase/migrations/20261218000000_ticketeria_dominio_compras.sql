-- Compra de domínio .com pelo Jards (17/12/2026): o produtor escolhe um endereço .com na Loja online, paga ao Jards pela Stripe
-- (no cartão da assinatura) e o Jards compra o domínio na Vercel, no cartão do Jards. A renovação é anual e segue o mesmo
-- caminho: cobra o produtor antes e só então renova na Vercel. Quem tem domínio próprio continua ligando pelo DNS, como antes.
--
-- Só aditiva: uma tabela nova e uma coluna nova (anulável) em ticketeria_site_dominios.
--
-- ticketeria_dominio_compras: a compra (e as renovações) de um domínio. O navegador só lê; quem escreve é o servidor (chave de serviço).
--   situacao: cobrando (esperando o pagamento) → registrando (pago, pedido feito na Vercel) → ativo (comprado e ligado ao site)
--             falhou (a compra deu errado e o dinheiro foi devolvido) | cancelado (o pagamento não foi concluído) | expirado (não renovou)

create table if not exists public.ticketeria_dominio_compras (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  site_id uuid not null references public.ticketeria_sites (id) on delete cascade,
  dominio text not null,
  situacao text not null default 'cobrando',
  preco_centavos integer not null,
  preco_fornecedor numeric(10, 2) not null,
  stripe_customer_id text,
  stripe_payment_method_id text,
  stripe_payment_intent_id text,
  stripe_checkout_session_id text,
  pedido_fornecedor text,
  expira_em timestamptz,
  renovar boolean not null default true,
  renovacao_payment_intent_id text,
  renovacao_tentativas integer not null default 0,
  renovacao_tentada_em timestamptz,
  erro text,
  criado_por uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ticketeria_dominio_compras_dominio_check check (dominio = lower(dominio) and dominio ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.com$'),
  constraint ticketeria_dominio_compras_situacao_check check (situacao in ('cobrando', 'registrando', 'ativo', 'falhou', 'cancelado', 'expirado')),
  constraint ticketeria_dominio_compras_preco_check check (preco_centavos > 0 and preco_fornecedor > 0),
  constraint ticketeria_dominio_compras_tentativas_check check (renovacao_tentativas >= 0),
  constraint ticketeria_dominio_compras_erro_check check (erro is null or char_length(erro) <= 500)
);

-- Um domínio só tem uma compra viva por vez (as que falharam, foram canceladas ou expiraram ficam no histórico).
create unique index if not exists ticketeria_dominio_compras_dominio_vivo_idx on public.ticketeria_dominio_compras (dominio)
  where situacao in ('cobrando', 'registrando', 'ativo');
create index if not exists ticketeria_dominio_compras_org_idx on public.ticketeria_dominio_compras (organization_id);
create index if not exists ticketeria_dominio_compras_site_idx on public.ticketeria_dominio_compras (site_id);
create index if not exists ticketeria_dominio_compras_andamento_idx on public.ticketeria_dominio_compras (situacao, expira_em);
create index if not exists ticketeria_dominio_compras_criado_por_idx on public.ticketeria_dominio_compras (criado_por) where criado_por is not null;

create or replace trigger ticketeria_dominio_compras_coerencia
  before insert or update of organization_id, site_id on public.ticketeria_dominio_compras
  for each row execute function public.fn_ticketeria_site_filho_coerencia();
create or replace trigger ticketeria_dominio_compras_updated_at
  before update on public.ticketeria_dominio_compras
  for each row execute function public.fn_ticketeria_updated_at();

alter table public.ticketeria_dominio_compras enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ticketeria_dominio_compras' and policyname = 'ticketeria_dominio_compras: le') then
    create policy "ticketeria_dominio_compras: le" on public.ticketeria_dominio_compras for select to authenticated
      using (public.auth_ticketeria_pode(organization_id, 'ler'));
  end if;
end
$$;

revoke all on public.ticketeria_dominio_compras from anon, authenticated;
grant select on public.ticketeria_dominio_compras to authenticated;

-- O domínio comprado pelo Jards, quando ligado ao site, aponta para a compra: a posse já está provada (não pede o TXT).
alter table public.ticketeria_site_dominios add column if not exists compra_id uuid references public.ticketeria_dominio_compras (id) on delete set null;
create index if not exists ticketeria_site_dominios_compra_idx on public.ticketeria_site_dominios (compra_id) where compra_id is not null;

comment on table public.ticketeria_dominio_compras is 'Domínio .com comprado pelo Jards para o site da loja: cobrança na Stripe, compra e renovação na Vercel. Só o servidor escreve.';
comment on column public.ticketeria_site_dominios.compra_id is 'A compra pelo Jards, quando o domínio foi comprado aqui (a posse dispensa o TXT).';
