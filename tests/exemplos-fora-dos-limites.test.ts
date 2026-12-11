// Exemplos da conta nova (cápsula do tempo) não ocupam vaga do plano gratuito.
// Roda a migration de verdade num Postgres embutido (PGlite), com as tabelas reduzidas
// às colunas que o limite usa, e cria registros reais até o limite.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const root = process.cwd();
const ORG = "00000000-0000-0000-0000-00000000000a";
const OUTRA_ORG = "00000000-0000-0000-0000-00000000000b";
const ADMIN = "00000000-0000-0000-0000-0000000000a1";
const ESTRANHO = "00000000-0000-0000-0000-0000000000b1";

// O que já existia no banco antes da migration nova (versões em produção, reduzidas).
const ESQUEMA_ANTES = `
  create role anon; create role authenticated; create role service_role;
  create schema auth;
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('teste.uid', true), '')::uuid $$;
  create function public.is_jards_super_admin() returns boolean language sql stable as $$ select false $$;

  create table public.profiles (id uuid primary key, plano text not null default 'gratuito');
  create table public.organization_members (
    organization_id uuid not null, user_id uuid not null, papel text not null default 'admin',
    created_at timestamptz not null default now());
  create table public.empresas_crm (
    id uuid primary key default gen_random_uuid(), organization_id uuid, nome text,
    exemplo boolean not null default false);
  create table public.projetos_crm (
    id uuid primary key default gen_random_uuid(), organization_id uuid, account_id uuid, nome text,
    status_operacional text default 'ativo', exemplo boolean not null default false);
  create table public.atividades (
    id uuid primary key default gen_random_uuid(), organization_id uuid, account_id uuid, nome text,
    feita boolean default false, exemplo boolean not null default false);
  create table public.proponentes (
    id uuid primary key default gen_random_uuid(), organization_id uuid, account_id uuid, nome text,
    exemplo boolean not null default false);
  create table public.editais_user (
    id uuid primary key default gen_random_uuid(), organization_id uuid, account_id uuid,
    status text default 'interesse');
  create table public.captadores (
    id uuid primary key default gen_random_uuid(), organization_id uuid, account_id uuid,
    ativo boolean default true);
  create table public.contas_patrocinio (
    id uuid primary key default gen_random_uuid(), organization_id uuid, account_id uuid,
    empresa_crm_id uuid references public.empresas_crm(id), status text default 'ativa');

  create function public.organization_uses_free_plan(p_organization_id uuid) returns boolean
    language sql stable security definer set search_path to 'public' as $$
      select not exists (
        select 1 from public.organization_members member
        join public.profiles profile on profile.id = member.user_id
        where member.organization_id = p_organization_id and member.papel = 'admin'
          and profile.plano::text <> 'gratuito')
    $$;
`;

const GATILHOS = `
  create trigger enforce_free_project_limit before insert or update of organization_id, status_operacional
    on public.projetos_crm for each row execute function public.enforce_free_plan_entity_limit();
  create trigger enforce_free_activity_limit before insert or update of organization_id, feita
    on public.atividades for each row execute function public.enforce_free_plan_entity_limit();
  create trigger enforce_free_registration_limit before insert or update of organization_id, status
    on public.editais_user for each row execute function public.enforce_free_plan_entity_limit();
  create trigger enforce_free_captador_limit before insert or update of organization_id, ativo
    on public.captadores for each row execute function public.enforce_free_plan_entity_limit();
  create trigger enforce_free_proponente_limit before insert or update of organization_id
    on public.proponentes for each row execute function public.enforce_free_plan_entity_limit();
  create trigger enforce_free_client_limit before insert or update of organization_id, status
    on public.contas_patrocinio for each row execute function public.enforce_free_plan_entity_limit();
`;

async function bancoComExemplos() {
  const db = new PGlite();
  await db.exec(ESQUEMA_ANTES);
  await db.exec(`
    insert into profiles (id, plano) values ('${ADMIN}', 'gratuito'), ('${ESTRANHO}', 'gratuito');
    insert into organization_members (organization_id, user_id, papel) values ('${ORG}', '${ADMIN}', 'admin');
    -- A semeadura: 10 empresas, 3 proponentes, 6 projetos, 5 atividades (4 em aberto)...
    insert into empresas_crm (organization_id, nome, exemplo)
      select '${ORG}', 'Exemplo ' || i, true from generate_series(1, 10) i;
    insert into proponentes (organization_id, nome, exemplo)
      select '${ORG}', 'Produtora ' || i, true from generate_series(1, 3) i;
    insert into projetos_crm (organization_id, nome, exemplo)
      select '${ORG}', 'Filme ' || i, true from generate_series(1, 6) i;
    insert into atividades (organization_id, nome, feita, exemplo)
      select '${ORG}', 'Atividade ' || i, i = 5, true from generate_series(1, 5) i;
    -- ...e o cliente que a negociação aprovada criou sozinho, ainda sem marca.
    insert into contas_patrocinio (organization_id, empresa_crm_id)
      select '${ORG}', id from empresas_crm where nome = 'Exemplo 1';
  `);
  const migrationAnterior = await readFile(
    path.join(root, "supabase/migrations/20261120040034_exemplos_capsula_do_tempo.sql"), "utf8");
  // Só o gatilho de limite da migration anterior (a semeadura depende do esquema completo).
  const gatilhoAnterior = migrationAnterior.match(
    /create or replace function public\.enforce_free_plan_entity_limit\(\)[\s\S]*?\$function\$;/)![0];
  await db.exec(gatilhoAnterior);
  await db.exec(GATILHOS);

  const migration = await readFile(
    path.join(root, "supabase/migrations/20261211120000_exemplos_fora_dos_limites.sql"), "utf8");
  await db.exec(migration);
  await db.exec(`select set_config('teste.uid', '${ADMIN}', false)`);
  return db;
}

async function uso(db: PGlite) {
  const r = await db.query<{ uso: Record<string, number> }>(
    `select public.fn_uso_plano_gratuito('${ORG}') as uso`);
  return r.rows[0].uso;
}

async function criarAteBarrar(db: PGlite, insert: string, limite: number) {
  for (let i = 1; i <= limite; i++) await db.exec(insert);
  await assert.rejects(db.exec(insert), /Limite do plano gratuito atingido/);
}

test("o cliente criado pela negociação de exemplo vira exemplo (antigo e novo)", async () => {
  const db = await bancoComExemplos();
  const antigos = await db.query<{ exemplo: boolean }>(`select exemplo from contas_patrocinio`);
  assert.deepEqual(antigos.rows.map(r => r.exemplo), [true]);

  await db.exec(`insert into contas_patrocinio (organization_id, empresa_crm_id)
    select '${ORG}', id from empresas_crm where nome = 'Exemplo 2'`);
  const novo = await db.query<{ exemplo: boolean }>(
    `select c.exemplo from contas_patrocinio c join empresas_crm e on e.id = c.empresa_crm_id where e.nome = 'Exemplo 2'`);
  assert.equal(novo.rows[0].exemplo, true);
  await db.close();
});

test("a tela Meu Plano vê zero vagas ocupadas numa conta só com exemplos", async () => {
  const db = await bancoComExemplos();
  assert.deepEqual(await uso(db), {
    projetos: 0, atividades: 0, inscricoes: 0, captadores: 0, proponentes: 0, clientes: 0,
  });
  await db.close();
});

test("conta com exemplos ainda pode criar até o limite do plano gratuito", async () => {
  const db = await bancoComExemplos();

  await criarAteBarrar(db, `insert into projetos_crm (organization_id, nome) values ('${ORG}', 'Meu projeto')`, 1);
  await criarAteBarrar(db, `insert into atividades (organization_id, nome) values ('${ORG}', 'Ligar')`, 5);
  await criarAteBarrar(db, `insert into proponentes (organization_id, nome) values ('${ORG}', 'Minha produtora')`, 1);
  await criarAteBarrar(db, `insert into editais_user (organization_id) values ('${ORG}')`, 5);
  await criarAteBarrar(db, `insert into captadores (organization_id) values ('${ORG}')`, 1);
  await db.exec(`insert into empresas_crm (id, organization_id, nome)
    select gen_random_uuid(), '${ORG}', 'Cliente real ' || i from generate_series(1, 6) i`);
  for (let i = 1; i <= 5; i++) {
    await db.exec(`insert into contas_patrocinio (organization_id, empresa_crm_id)
      select '${ORG}', id from empresas_crm where nome = 'Cliente real ${i}'`);
  }
  await assert.rejects(
    db.exec(`insert into contas_patrocinio (organization_id, empresa_crm_id)
      select '${ORG}', id from empresas_crm where nome = 'Cliente real 6'`),
    /5 clientes ativos/,
  );

  // A tela mostra exatamente o que o gatilho contou.
  assert.deepEqual(await uso(db), {
    projetos: 1, atividades: 5, inscricoes: 5, captadores: 1, proponentes: 1, clientes: 5,
  });
  await db.close();
});

test("só quem é da organização vê o uso do plano", async () => {
  const db = await bancoComExemplos();
  await db.exec(`select set_config('teste.uid', '${ESTRANHO}', false)`);
  await assert.rejects(uso(db), /Sem acesso a esta organização/);
  await assert.rejects(
    db.query(`select public.fn_uso_plano_gratuito('${OUTRA_ORG}')`),
    /Sem acesso a esta organização/,
  );
  await db.close();
});

test("Meu Plano conta pela função do banco, não por consultas próprias", async () => {
  const page = await readFile(path.join(root, "app/(dashboard)/meu-plano/page.tsx"), "utf8");
  assert.match(page, /rpc\("fn_uso_plano_gratuito", \{ p_org: organizationId \}\)/);
  for (const tabela of ["projetos_crm", "atividades", "editais_user", "captadores", "proponentes", "contas_patrocinio"]) {
    assert.doesNotMatch(page, new RegExp(`from\\("${tabela}"\\)\\.select\\("id", \\{ count: "exact"`));
  }
});
