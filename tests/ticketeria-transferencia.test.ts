import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import {
  RECUSAS_DA_TRANSFERENCIA, emailParaQuemPassou, emailParaQuemRecebe, erroDoBanco, lerCorpoDaTransferencia, transferirIngresso,
  type IngressoRecebido, type PortasDaTransferencia,
} from "../lib/ticketeria/transferencia";
import { emailDosIngressos, type IngressosDoPedido } from "../lib/ticketeria/pagamento/ingressos";
import { podePedirReembolsoNaPagina, lerMotivoDaRecusa } from "../lib/ticketeria/pagamento/reembolso-pagina";
import { decidirReembolso } from "../lib/ticketeria/pagamento/reembolso";
import { TelaIngressoRecebido, TelaIngressos } from "../components/ticketeria/CompraView";

// Casos de verdade: a Rita comprou dois ingressos e passa um para a irmã, que vai no lugar dela.
const PEDIDO = "3f0c2b1e-8a4d-4c7e-9b2a-1d5e6f7a8b9c";
const RECEBIDO: IngressoRecebido = {
  loja_id: "loja-1", evento: "Macbeth", inicio: "2027-03-20T23:00:00Z", fuso: "America/Sao_Paulo", local: "Teatro Municipal", cidade: "Niterói", uf: "RJ",
  sessao_cancelada: false, titular_nome: "Ana Souza", comprador_nome: "Rita Souza",
  ingresso: { codigo: "KM7P2QX9HT", nome: "Inteira", assento: "Plateia · Fileira C · lugar 7", usado: false, cancelado: false },
};

function portas(extra: Partial<PortasDaTransferencia> = {}) {
  const emails: { para: string; assunto: string; chave: string }[] = [];
  const chamadas: unknown[] = [];
  const p: PortasDaTransferencia = {
    pedido: async () => ({ comprador_email: "rita.souza@gmail.com", codigo: "AB23CD45" }),
    transferir: async (pedido, corpo) => { chamadas.push({ pedido, corpo }); return { acesso: "9e1d", titular_nome: corpo.nome, comprador_nome: "Rita Souza", ingresso: "Inteira" }; },
    ingressoDoTitular: async () => RECEBIDO,
    enviarEmail: async (para, m, chave) => { emails.push({ para, assunto: m.assunto, chave }); return true; },
    enderecoDoIngresso: acesso => `https://jards.com.br/ingresso/${acesso}`,
    ...extra,
  };
  return { p, emails, chamadas };
}

test("transferência: lê nome e e-mail como a pessoa digita e recusa o que não serve", () => {
  const ok = lerCorpoDaTransferencia({ codigo: " km7p2qx9ht ", nome: "  Ana   Souza ", email: " Ana.Souza@Gmail.com " }, "rita.souza@gmail.com");
  assert.deepEqual(ok, { ok: true, corpo: { codigo: "KM7P2QX9HT", nome: "Ana Souza", email: "ana.souza@gmail.com" } });
  assert.deepEqual(lerCorpoDaTransferencia({ codigo: "KM7P2QX9HT", nome: "A", email: "ana@x.com" }), { ok: false, erro: "nome_invalido" });
  assert.deepEqual(lerCorpoDaTransferencia({ codigo: "KM7P2QX9HT", nome: "Ana", email: "ana arroba gmail" }), { ok: false, erro: "email_invalido" });
  assert.deepEqual(lerCorpoDaTransferencia({ codigo: "KM7P2QX9HT", nome: "Ana", email: "RITA.souza@gmail.com" }, "rita.souza@gmail.com"), { ok: false, erro: "mesmo_email" });
  assert.deepEqual(lerCorpoDaTransferencia({ codigo: "IIII", nome: "Ana", email: "ana@x.com" }), { ok: false, erro: "ingresso_nao_encontrado" });
  assert.deepEqual(lerCorpoDaTransferencia(null), { ok: false, erro: "corpo_invalido" });
});

test("transferência: passa, manda o ingresso a quem recebeu e avisa quem comprou", async () => {
  const { p, emails, chamadas } = portas();
  const r = await transferirIngresso(PEDIDO, { codigo: "km7p2qx9ht", nome: "Ana Souza", email: "ana.souza@gmail.com" }, p);
  assert.equal(r.status, 200);
  assert.deepEqual(r.corpo, { transferido: true, titular_nome: "Ana Souza", email_enviado: true });
  assert.deepEqual(chamadas, [{ pedido: PEDIDO, corpo: { codigo: "KM7P2QX9HT", nome: "Ana Souza", email: "ana.souza@gmail.com" } }]);
  assert.deepEqual(emails.map(e => e.para), ["ana.souza@gmail.com", "rita.souza@gmail.com"]);
  assert.equal(emails[0].assunto, "Rita passou um ingresso para você: Macbeth");
  assert.equal(emails[1].assunto, "Você passou um ingresso: Macbeth");
  // Cada e-mail sai uma vez só, mesmo que a pessoa clique de novo.
  assert.deepEqual(emails.map(e => e.chave), ["ticketeria-transferencia-9e1d", "ticketeria-transferencia-aviso-9e1d"]);
});

test("transferência: a recusa do banco vira a frase certa, e o erro desconhecido não vaza", async () => {
  for (const codigo of ["ja_transferido", "ingresso_usado", "sessao_passou", "reembolso_em_andamento"] as const) {
    const { p } = portas({ transferir: async () => { throw new Error(codigo); } });
    const r = await transferirIngresso(PEDIDO, { codigo: "KM7P2QX9HT", nome: "Ana Souza", email: "ana@x.com" }, p);
    assert.equal(r.status, RECUSAS_DA_TRANSFERENCIA[codigo].status);
    assert.equal(r.corpo.mensagem, RECUSAS_DA_TRANSFERENCIA[codigo].mensagem);
  }
  const erros: unknown[] = [];
  const { p } = portas({ transferir: async () => { throw new Error("connection reset by peer"); } });
  const r = await transferirIngresso(PEDIDO, { codigo: "KM7P2QX9HT", nome: "Ana Souza", email: "ana@x.com" }, p, e => erros.push(e));
  assert.equal(r.status, 500);
  assert.doesNotMatch(String(r.corpo.mensagem), /connection/);
  assert.equal(erros.length, 1);
  assert.equal(erroDoBanco("duplicate key value"), null);
});

test("transferência: pedido que não existe não chama o banco, e e-mail que falha não desfaz", async () => {
  const sem = portas({ pedido: async () => null });
  const r1 = await transferirIngresso(PEDIDO, { codigo: "KM7P2QX9HT", nome: "Ana Souza", email: "ana@x.com" }, sem.p);
  assert.equal(r1.status, 404);
  assert.equal(sem.chamadas.length, 0);
  const falha = portas({ enviarEmail: async () => false });
  const r2 = await transferirIngresso(PEDIDO, { codigo: "KM7P2QX9HT", nome: "Ana Souza", email: "ana@x.com" }, falha.p);
  assert.equal(r2.status, 200);
  assert.equal(r2.corpo.email_enviado, false);
});

test("transferência: os e-mails dizem o código novo, o link e que o antigo não vale", () => {
  const m = emailParaQuemRecebe(RECEBIDO, "https://jards.com.br/ingresso/9e1d");
  assert.match(m.texto, /Olá, Ana! Rita passou um ingresso para você\./);
  assert.match(m.texto, /Inteira \(Plateia · Fileira C · lugar 7\): KM7P2QX9HT/);
  assert.match(m.html, /href="https:\/\/jards\.com\.br\/ingresso\/9e1d"/);
  const aviso = emailParaQuemPassou({ comprador_nome: "Rita Souza", titular_nome: "Ana Souza", evento: "Macbeth", ingresso: "Inteira", codigoDoPedido: "AB23CD45" });
  assert.match(aviso.texto, /foi passado para Ana Souza/);
  assert.match(aviso.texto, /O código antigo deste ingresso não vale mais na entrada\./);
  // Nome com < não vira HTML.
  assert.match(emailParaQuemPassou({ comprador_nome: "Rita", titular_nome: "<b>Ana</b>", evento: "Macbeth", ingresso: "Inteira", codigoDoPedido: "X" }).html, /&lt;b&gt;Ana/);
});

test("transferência: o e-mail dos ingressos de quem comprou não lista o ingresso passado", () => {
  const dados: IngressosDoPedido = {
    pedido_id: PEDIDO, codigo: "AB23CD45", comprador_nome: "Rita Souza", evento: "Macbeth", inicio: RECEBIDO.inicio, fuso: RECEBIDO.fuso, local: "Teatro Municipal", cidade: "Niterói", uf: "RJ", sessao_cancelada: false,
    ingressos: [
      { codigo: "QW3E4R5T6Y", nome: "Inteira", preco_centavos: 9000, usado: false, cancelado: false },
      { codigo: null, nome: "Inteira", preco_centavos: 9000, usado: false, cancelado: false, transferido_para: "Ana Souza" },
    ],
  };
  const m = emailDosIngressos(dados, "https://jards.com.br/pedido/x");
  assert.match(m.texto, /Inteira: QW3E4R5T6Y/);
  assert.doesNotMatch(m.texto, /null/);
});

test("transferência: a página do pedido mostra para quem foi, sem QR Code, e o botão nos outros", () => {
  const html = renderToStaticMarkup(createElement(TelaIngressos, {
    site: { titulo: "Teatro" }, evento: { titulo: "Macbeth", quando: "Sábado, 20/03/2027 às 20:00", local: "Teatro Municipal" }, comprador: "Rita", pedido: "AB23CD45", emailDeReembolso: "x@y.com",
    ingressos: [
      { codigo: "QW3E4R5T6Y", nome: "Inteira", acao: createElement("button", null, "Passar para outra pessoa") },
      { codigo: null, nome: "Inteira", transferidoPara: "Ana Souza" },
    ],
  }));
  assert.match(html, /Passado para Ana Souza, que recebeu o ingresso por e-mail\./);
  assert.equal((html.match(/QR Code do ingresso/g) ?? []).length, 1);
  assert.equal((html.match(/Passar para outra pessoa/g) ?? []).length, 1);
});

test("transferência: a página de quem recebeu mostra o ingresso dela com o QR Code", () => {
  const html = renderToStaticMarkup(createElement(TelaIngressoRecebido, {
    site: { titulo: "Teatro" }, evento: { titulo: "Macbeth", quando: "Sábado", local: "Teatro Municipal" }, titular: "Ana", deQuem: "Rita",
    ingresso: { codigo: "KM7P2QX9HT", nome: "Inteira", assento: "Plateia · Fileira C · lugar 7" },
  }));
  assert.match(html, /Olá, Ana\. Rita passou este ingresso para você\./);
  assert.match(html, /QR Code do ingresso KM7P2QX9HT/);
  assert.doesNotMatch(html, /Cancelado/);
});

test("transferência: pedido com ingresso passado não pede reembolso por quem comprou", () => {
  const base = { situacao: "pago", pago_em: new Date().toISOString(), reembolsado_em: null, total_centavos: 9000, provedor: "asaas", ingresso_usado: false };
  assert.equal(podePedirReembolsoNaPagina(base, new Date()), true);
  assert.equal(podePedirReembolsoNaPagina({ ...base, ingresso_transferido: true }, new Date()), false);
  assert.equal(lerMotivoDaRecusa("ingresso_transferido"), "ingresso_transferido");
  const pedido = { id: "p", loja_id: "l", codigo: "AB23CD45", comprador_nome: "Rita", comprador_email: "rita@x.com", situacao: "pago", total_centavos: 9000, taxa_centavos: 0, produtor_centavos: 9000, custo_meio_centavos: 0, pago_em: new Date().toISOString(), provedor: "asaas", provedor_ref: "pay_1", reembolsado_em: null, ingresso_usado: false, ingresso_transferido: true };
  const d = decidirReembolso({ pedido, remetente: "rita@x.com", recebidoEm: new Date().toISOString() });
  assert.deepEqual(d, { acao: "recusar", situacao: "nao_elegivel", motivo: "algum ingresso foi passado para outra pessoa" });
});

test("transferência: o banco troca o código, só o servidor chama, e a porta mostra quem recebeu", () => {
  const pasta = join(__dirname, "..", "supabase", "migrations");
  const ler = (sufixo: string) => readFileSync(join(pasta, readdirSync(pasta).find(f => f.endsWith(sufixo))!), "utf8");
  const sql = ler("_ticketeria_transferir_ingresso.sql");
  const porta = ler("_ticketeria_transferir_ingresso_porta.sql");
  assert.match(porta, /set codigo = v_novo, titular_nome = v_nome/);
  assert.match(porta, /v_s\.inicio <= now\(\) then raise exception 'sessao_passou'/);
  assert.match(porta, /set invalidado_em = now\(\) where pedido_id = v_p\.id/);
  assert.match(sql, /'codigo', case when x\.transferido_em is null then x\.codigo end/);
  for (const fn of ["fn_ticketeria_conferir_ingresso", "fn_ticketeria_porta_buscar", "fn_ticketeria_porta_lista"]) assert.match(porta, new RegExp(`function public\\.${fn}[\\s\\S]*?coalesce\\((v_ing|i)\\.titular_nome`));
  assert.match(porta, /'motivo', 'ingresso_transferido'/);
  assert.match(sql, /revoke execute on function public\.fn_ticketeria_transferir_ingresso\(uuid, text, text, text\) from authenticated;/);
  assert.doesNotMatch(sql + porta, /grant execute[^;]*to (anon|authenticated)/);
});
