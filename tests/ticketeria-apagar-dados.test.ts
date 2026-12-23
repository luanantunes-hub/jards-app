import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ApagarDadosDaPessoa, ContatosDoPublico } from "../components/ticketeria/PublicoView";
import { DOMINIO_ANONIMIZADO, montarPublico, type EntradaDoPublico } from "../lib/ticketeria/publico";

// Apagar os dados de quem comprou, a pedido dela (LGPD). O banco troca nome e e-mail por inventados; o Público não mostra mais a pessoa.

const ped = (id: string, email: string, nome: string) =>
  ({ id, sessao_id: "s1", comprador_nome: nome, comprador_email: email, comprador_whatsapp: null, novidades_aceitas_em: null, pago_em: "2026-11-10T12:00:00Z", created_at: "2026-11-10T12:00:00Z" });

test("apagar dados: o pedido anonimizado não volta ao Público nem aos envios", () => {
  const entrada: EntradaDoPublico = {
    pedidos: [ped("p1", `anonimo-1a2b3c4d5e6f${DOMINIO_ANONIMIZADO}`, "Pessoa anônima"), ped("p2", "carlos@email.com", "Carlos")],
    quantidadePorPedido: { p1: 2, p2: 1 }, espera: [], eventoDaSessao: { s1: "Hamlet" }, saidas: [],
  };
  const { contatos, resumo } = montarPublico(entrada);
  assert.deepEqual(contatos.map(c => c.email), ["carlos@email.com"]);
  assert.equal(resumo.contatos, 1);
});

test("apagar dados: o botão só aparece quando a tela oferece a ação, e a confirmação diz o que fica", () => {
  const entrada: EntradaDoPublico = { pedidos: [ped("p2", "carlos@email.com", "Carlos")], quantidadePorPedido: { p2: 1 }, espera: [], eventoDaSessao: { s1: "Hamlet" }, saidas: [] };
  const { contatos } = montarPublico(entrada);
  const props = { vazio: false, contatos, filtro: "todos" as const, busca: "" };
  assert.match(renderToStaticMarkup(createElement(ContatosDoPublico, { ...props, onApagar: () => {} })), /aria-label="Apagar os dados de Carlos"/);
  assert.doesNotMatch(renderToStaticMarkup(createElement(ContatosDoPublico, props)), /Apagar os dados/);
  const confirmacao = renderToStaticMarkup(createElement(ApagarDadosDaPessoa, { nome: "Carlos", email: "carlos@email.com" }));
  assert.match(confirmacao, /role="alertdialog"/);
  assert.match(confirmacao, /Apagar os dados de Carlos\?/);
  assert.match(confirmacao, /os ingressos seguem valendo e não dá para desfazer/i);
});

test("apagar dados: a função do banco confere quem edita, troca o e-mail em todo lugar e guarda o registro sem o e-mail", () => {
  const sql = readFileSync(join(__dirname, "..", "supabase", "migrations", "20261222200722_ticketeria_apagar_dados_da_pessoa.sql"), "utf8");
  assert.match(sql, /auth_ticketeria_pode\(v_org, 'editar'\)/);
  assert.match(sql, /'@anonimizado\.invalid'/);
  for (const tabela of ["ticketeria_pedidos", "ticketeria_ingressos_emitidos", "ticketeria_espera", "ticketeria_contatos_importados", "ticketeria_preferencias", "ticketeria_envio_destinatarios", "ticketeria_envio_comparacao", "ticketeria_reembolsos", "ticketeria_notificacoes_provedor", "ticketeria_webhook_entregas"]) {
    assert.match(sql, new RegExp(`(update|delete from) public\\.${tabela}\\b`), tabela);
  }
  assert.doesNotMatch(sql, /delete from public\.ticketeria_saidas/, "quem saiu da lista continua fora dela");
  assert.match(sql, /create table if not exists public\.ticketeria_anonimizacoes \([^;]*\);/);
  assert.doesNotMatch(/create table if not exists public\.ticketeria_anonimizacoes \(([^;]*)\);/.exec(sql)![1], /email/);
});
