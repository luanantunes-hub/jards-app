import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

// As tabelas dos conteúdos da casa (migration ticketeria_conteudos), rodadas de verdade num Postgres em memória: quem lê, quem escreve, o que vai ao ar.

const A = "8b0e7a52-1f7c-4a59-9a3d-2f6c1b0d4e11", B = "8b0e7a52-1f7c-4a59-9a3d-2f6c1b0d4e22", LA = "11111111-1111-4111-8111-111111111111", LB = "22222222-2222-4222-8222-222222222222";

async function banco() {
  const nome = (await readdir("supabase/migrations")).find(n => n.endsWith("_ticketeria_conteudos.sql"));
  assert.ok(nome);
  const sql = await readFile(`supabase/migrations/${nome}`, "utf8");
  assert.doesNotMatch(sql.replace(/--.*$/gm, ""), /\bdrop\b/i, "aditiva");
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create table public.organizations (id uuid primary key); insert into public.organizations values ('${A}'), ('${B}');
    create table public.ticketeria_lojas (id uuid primary key, organization_id uuid not null references public.organizations (id)); insert into public.ticketeria_lojas values ('${LA}', '${A}'), ('${LB}', '${B}');
    -- As funções que já existem no banco: quem pode (aqui, quem o teste disser), a coerência do site e a hora da mudança.
    create function public.auth_ticketeria_pode(p_org uuid, p_acao text) returns boolean language sql stable as $f$ select p_org::text = current_setting('teste.org', true) and (p_acao = 'ler' or current_setting('teste.edita', true) = 'sim') $f$;
    create function public.fn_ticketeria_updated_at() returns trigger language plpgsql as $f$ begin new.updated_at := now(); return new; end $f$;`);
  const doSite = await readFile("supabase/migrations/20261118233242_ticketeria_lojas_site.sql", "utf8");
  await db.exec(/create or replace function public\.fn_ticketeria_site_coerencia\(\)[\s\S]*?\n\$\$;/.exec(doSite)![0]);
  for (let i = 0; i < 2; i++) await db.exec(`begin; ${sql} commit;`); // reaplicável
  const como = async (org: string, edita = true) => { await db.exec(`reset role; set teste.org = '${org}'; set teste.edita = '${edita ? "sim" : "nao"}'; set role authenticated;`); };
  const conteudo = async (org: string, loja: string, slug: string) => (await db.query<{ id: string }>("insert into public.ticketeria_conteudos (organization_id, loja_id, nome, singular, slug) values ($1, $2, 'Notícias', 'notícia', $3) returning id", [org, loja, slug])).rows[0].id;
  const item = async (org: string, c: string, slug: string, titulo = "Estreia") => (await db.query<{ id: string }>("insert into public.ticketeria_conteudo_itens (organization_id, conteudo_id, slug, titulo, valores) values ($1, $2, $3, $4, '{\"texto\": \"oi\"}') returning id", [org, c, slug, titulo])).rows[0].id;
  return { db, como, conteudo, item };
}

test("cada casa só vê e só mexe no que é dela, e quem só lê não escreve", async () => {
  const { db, como, conteudo, item } = await banco();
  await como(A);
  const c = await conteudo(A, LA, "noticias"), i = await item(A, c, "estreia");
  await assert.rejects(conteudo(B, LB, "noticias"), /row-level security/);
  await assert.rejects(conteudo(A, LB, "elenco"), /loja_de_outra_organizacao/);
  await assert.rejects(conteudo(A, LA, "noticias"), /slug_key/, "um endereço por conteúdo");
  await assert.rejects(conteudo(A, LA, "e"), /slug_check/, "/e/ é o endereço dos eventos");
  await como(B);
  assert.equal((await db.query("select 1 from public.ticketeria_conteudos")).rows.length, 0);
  await assert.rejects(item(B, c, "x"), /conteudo_de_outra_organizacao/);
  assert.equal((await db.query<{ n: number }>("select public.fn_ticketeria_conteudo_publicar(array[$1::uuid], true) as n", [i])).rows[0].n, 0, "não publica o item de outra casa");
  await como(A, false);
  assert.equal((await db.query("select 1 from public.ticketeria_conteudo_itens")).rows.length, 1);
  await assert.rejects(item(A, c, "y"), /row-level security/);
  assert.equal((await db.query<{ n: number }>("select public.fn_ticketeria_conteudo_publicar(array[$1::uuid], true) as n", [i])).rows[0].n, 0);
  await db.exec("reset role; set role anon");
  await assert.rejects(db.query("select 1 from public.ticketeria_conteudos"), /permission denied/);
  await assert.rejects(db.query("select public.fn_ticketeria_conteudo_publicar('{}', true)"), /permission denied/);
  await db.close();
});

test("publicar copia o rascunho; mudar depois não mexe no que está no ar; tirar do ar guarda o rascunho", async () => {
  const { db, como, conteudo, item } = await banco();
  await como(A);
  const c = await conteudo(A, LA, "noticias"), i = await item(A, c, "estreia"), ev = "33333333-3333-4333-8333-333333333333";
  await db.query("update public.ticketeria_conteudo_itens set eventos = array[$2::uuid] where id = $1", [i, ev]);
  assert.equal((await db.query<{ n: number }>("select public.fn_ticketeria_conteudo_publicar(array[$1::uuid], true) as n", [i])).rows[0].n, 1);
  await db.query("update public.ticketeria_conteudo_itens set titulo = 'Adiada' where id = $1", [i]);
  const ler = async () => (await db.query<{ titulo: string; no_ar: unknown; no_ar_em: Date | null }>("select titulo, no_ar, no_ar_em from public.ticketeria_conteudo_itens where id = $1", [i])).rows[0];
  assert.deepEqual((await ler()).no_ar, { titulo: "Estreia", valores: { texto: "oi" }, eventos: [ev] });
  assert.equal((await db.query("select 1 from public.ticketeria_conteudo_itens where no_ar @> $1", [JSON.stringify({ eventos: [ev] })])).rows.length, 1, "acha pelo evento que está no ar");
  await db.query("select public.fn_ticketeria_conteudo_publicar(array[$1::uuid], false)", [i]);
  const fora = await ler();
  assert.deepEqual([fora.titulo, fora.no_ar, fora.no_ar_em], ["Adiada", null, null]);
  await assert.rejects(db.query("update public.ticketeria_conteudo_itens set valores = '[]' where id = $1", [i]), /valores_check/);
  await db.query("delete from public.ticketeria_conteudos where id = $1", [c]);
  assert.equal((await db.query("select 1 from public.ticketeria_conteudo_itens")).rows.length, 0, "os itens saem com o conteúdo");
  await db.close();
});
