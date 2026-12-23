import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

// A conta do teto de IA no banco (migration ticketeria_ia_gastos), rodada de verdade num Postgres em memória.

const ORG = "8b0e7a52-1f7c-4a59-9a3d-2f6c1b0d4e11";

test("reserva até o limite, recusa o que passaria dele e troca pelo gasto de verdade", async () => {
  const nome = (await readdir("supabase/migrations")).find(n => n.endsWith("_ticketeria_ia_gastos.sql"));
  assert.ok(nome);
  const sql = await readFile(`supabase/migrations/${nome}`, "utf8");
  assert.doesNotMatch(sql.replace(/--.*$/gm, ""), /\bdrop\b/i, "aditiva");
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create table public.organizations (id uuid primary key); insert into public.organizations values ('${ORG}');`);
  await db.exec(`begin; ${sql} commit;`);
  await db.exec(`begin; ${sql} commit;`); // reaplicável
  const reservar = async (valor: number, limite: number, mes = "2026-12-01") => (await db.query<{ ok: boolean }>("select public.fn_ticketeria_ia_reservar($1, $2, $3, $4) as ok", [ORG, mes, valor, limite])).rows[0].ok;
  const gasto = async (mes = "2026-12-01") => Number((await db.query<{ g: string }>("select gasto_reais as g from public.ticketeria_ia_gastos where organization_id = $1 and mes = $2", [ORG, mes])).rows[0].g);
  await db.exec("set role service_role");

  assert.equal(await reservar(50, 92.8), true);
  assert.equal(await reservar(50, 92.8), false, "passaria de R$ 92,80");
  assert.equal(await gasto(), 50, "a recusada não soma");
  await db.query("select public.fn_ticketeria_ia_acertar($1, '2026-12-01', $2)", [ORG, -20]);
  assert.equal(await gasto(), 30, "a reserva vira o gasto de verdade");
  assert.equal(await reservar(62.8, 92.8), true, "cabe exatamente");
  assert.equal(await reservar(0.01, 92.8), false);
  assert.equal(await reservar(60, 160), true, "no plano de R$ 160 o mês continua de onde parou");
  assert.equal(await gasto(), 152.8);
  assert.equal(await reservar(10, 92.8, "2027-01-01"), true, "mês novo começa do zero");
  await assert.rejects(reservar(-5, 92.8), "valor negativo não devolve saldo");

  await db.exec("reset role; set role authenticated");
  await assert.rejects(reservar(1, 92.8), /permission denied/, "só o servidor chama");
  await assert.rejects(db.query("select * from public.ticketeria_ia_gastos"), /permission denied/);
  await db.close();
});
