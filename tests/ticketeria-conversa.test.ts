import assert from "node:assert/strict";
import test from "node:test";
import { continuaConversa, conversarSobre, ehPergunta, lerBlocosDaConversa, lerPedacos, pareceConversa, pedePainel, separarSeguir } from "../lib/ticketeria/conversa";
import { resumoDaCasa, sessoesPassadas, taxasEmTexto } from "../lib/ticketeria/resumo-da-casa";
import type { DadosDosPaineis } from "../lib/ticketeria/paineis-calculo";

test("pergunta técnica, de mercado ou de porquê é conversa", () => {
  for (const f of [
    "minha lotação está boa comparada com o mercado?", "Minha lotação está boa para o mercado?", "quanto cobram as outras ticketeiras?", "qual a taxa da Sympla?", "benchmark de ticket médio", "bench mark do setor",
    "o que é ponto de equilíbrio?", "o que significa no-show", "como funciona a meia-entrada?", "como calculo o preço do ingresso?", "por que as vendas caíram?", "Por que as vendas caíram", "pq vendi menos em dezembro?", "porque caiu?",
    "vale a pena dar desconto na estreia?", "Devo cobrar mais no sábado?", "meu ticket médio é baixo?", "me explica o ECAD", "explique a cota de meia", "quais as regras da meia-entrada?", "qual a diferença entre pix e cartão?",
    "Quanto as casas gastam com divulgação no mercado?", "o que as outras casas estão fazendo?", "como aumentar a venda antecipada?", "o que você recomenda?", "preciso de alvará?", conversarSobre("quem é o público do Rio").frase,
  ]) assert.equal(pareceConversa(f), true, f);
});

test("imaginar um show que ainda não existe é conversa, não dado que falta", () => {
  for (const f of [
    "a previsão de demanda para um show que ainda não existe", "Previsão de demanda para um show que ainda não existe", "qual a demanda de um show de jazz?", "quanto venderia um show do Djavan aqui?", "quantas pessoas viriam num festival de samba?",
    "e se eu fizer duas sessões no sábado?", "simule um show de rock para 300 pessoas", "estime o público de uma peça infantil", "quanto cobrar num show de MPB?", "qual o preço ideal para um festival?", "um show novo lotaria o teatro?",
  ]) assert.equal(pareceConversa(f), true, f);
});

test("dado que o Jards não tem abre com a saída de conversar", async () => {
  const { readFile } = await import("node:fs/promises");
  const ler = (f: string) => readFile(f, "utf8");
  assert.match(await ler("components/ticketeria/AcompanhamentoDoPainel.tsx"), /a\.pedir && <button[^\n]*conversar\.frase/);
  assert.match(await ler("app/api/ticketeria/lojas/[id]/paineis/route.ts"), /r\.tipo === "conversa"\) return resposta\(\{ conversa: true \}\)/);
  assert.match(await ler("components/ticketeria/PaineisView.tsx"), /resultado\.erro === "conversa"[^\n]*conversa\.perguntar\(q\)/);
  assert.match(await ler("lib/ticketeria/conversa-ia.ts"), /Sempre dê uma estimativa/);
});

test("painel e comando continuam na tela", () => {
  for (const f of [
    "Vendas por canal no mês", "Quanto falta para esgotar Macbeth", "quanto vendi esta semana?", "Como está Hamlet?", "Pix e cartão mês a mês", "A que horas compram em cada dia da semana", "Compradores novos e os que voltaram",
    "Gasto com divulgação por semana", "Tire as sessões", "Ponha as compras no topo", "por as vendas no topo", "Traga os reembolsos para cá", "Reenvie os ingressos da Ana", "a compra da Ana Souza", "20% para estudante até sexta, 50 usos",
    "Novo evento: Hamlet no sábado às 20h", "Crie Hamlet no Teatro Guaíra dia 20", "pode criar", "sim", "não", "desfazer", "Só os ativos", "crie o cupom MERCADO10", "vendas no Mercado Pago", "qual a minha lotação?", "sessões no Mercado Municipal", "quem mais compra", "previsão de vendas", "previsão", "Previsão de vendas?",
  ]) assert.equal(pareceConversa(f), false, f);
  assert.equal(pareceConversa("vendas de O Mercado de Veneza", ["O Mercado de Veneza"]), false);
  assert.equal(pareceConversa("vendas do mercado", ["O"]), true);
});

test("com a conversa aberta, a frase curta continua o assunto; comando e confirmação não", () => {
  for (const f of ["e no Rio?", "mas isso é por sessão?", "qual a fonte?", "tem certeza?", "resuma"]) assert.equal(continuaConversa(f), true, f);
  for (const f of ["sim", "ok", "tire as sessões", "vendas de ontem", "pode criar"]) assert.equal(continuaConversa(f), false, f);
  assert.equal(ehPergunta("quem dirige Hamlet"), true);
  assert.equal(ehPergunta("abacaxi"), false);
  assert.equal(pedePainel("Pode montar um painel de lotação?"), true);
  assert.equal(pedePainel("Como encher as próximas sessões?"), false);
});

test("as próximas perguntas saem do texto, mesmo pela metade", () => {
  assert.deepEqual(separarSeguir("Resposta.\n\nSEGUIR: Como encher? | Qual canal vende mais? | c"), { corpo: "Resposta.", seguir: ["Como encher?", "Qual canal vende mais?"] });
  for (const m of ["\nS", "\n\nSEG", "\nSEGUIR", "\nSEGUIR: Com"]) assert.equal(separarSeguir(`Resposta.${m}`).corpo, "Resposta.", m);
  assert.equal(separarSeguir("Vale seguir assim.").corpo, "Vale seguir assim.");
});

test("a resposta vira parágrafo, lista e tabela, sem HTML", () => {
  const b = lerBlocosDaConversa("**Cota**<br>São 40%[[3]].\n\n| O que | Sua casa | Mercado |\n|---|---|---|\n| Lotação | 45% | 40%[[1]] |\n\n- um\n- dois\n<script>x</script>");
  assert.deepEqual(b.map(x => x.tipo), ["paragrafo", "paragrafo", "tabela", "lista", "paragrafo"]);
  const t = b[2];
  assert.ok(t.tipo === "tabela" && t.cabeca.length === 3 && t.linhas.length === 1 && t.linhas[0][2].some(p => p.tipo === "fonte" && p.n === 1));
  assert.ok(!JSON.stringify(b).includes("<"));
  assert.deepEqual(lerPedacos("a[[1]][[1]] b"), [{ tipo: "texto", v: "a" }, { tipo: "fonte", n: 1 }, { tipo: "texto", v: " b" }]);
});

const AGORA = Date.parse("2026-12-23T15:00:00Z");
const dados = (vazia = false): DadosDosPaineis => ({
  agora: AGORA, tituloDoEvento: { e: "Hamlet" }, lugaresDaSala: { x: 100 },
  sessoes: [{ id: "s1", evento_id: "e", sala_id: "x", inicio: "2026-12-10T23:00:00Z", cancelada_em: null }, { id: "s2", evento_id: "e", sala_id: "x", inicio: "2026-12-30T23:00:00Z", cancelada_em: null }, { id: "s3", evento_id: "e", sala_id: "x", inicio: "2026-12-11T23:00:00Z", cancelada_em: "2026-12-01T00:00:00Z" }],
  pedidos: vazia ? [] : [{ id: "p", codigo: "SEGREDO1", comprador_nome: "Ana Secreta", comprador_email: "ana@secreto.com", sessao_id: "s1", situacao: "pago", total_centavos: 9000, pago_em: "2026-12-05T12:00:00Z", created_at: "2026-12-05T12:00:00Z", meio: "pix", origem_canal: null, cupom_codigo: null }],
  itens: vazia ? [] : [{ id: "i", pedido_id: "p", quantidade: 2, preco_centavos: 4500, categoria: "inteira" }], entradas: { i: 1 },
} as DadosDosPaineis);

test("o resumo da casa tem só totais, e diz quando a amostra é vazia", () => {
  const r = resumoDaCasa(dados());
  assert.ok(!/secret|segredo|@/i.test(r), r);
  assert.match(r, /Preço médio por ingresso: R\$\s45,00/);
  assert.match(r, /Valor médio por compra \(ticket médio\): R\$\s90,00/);
  assert.match(r, /Lotação média: 2% \(2 de 100 lugares\)/);
  assert.match(r, /Faltaram: 50%/);
  assert.match(r, /Ingressos por sessão: média 2, a menor 2, a maior 2/);
  assert.match(r, /em cada evento: Hamlet 2 de 100 lugares \(1 sessão\)/);
  assert.match(r, /em cada dia da semana: quinta-feira 2 de 100/);
  assert.equal(sessoesPassadas(dados()).sessoes, 1);
  assert.match(resumoDaCasa(dados(true)), /ainda não tem nenhuma compra paga/);
});

test("as taxas em palavras; sem regra, manda não dizer valor", () => {
  const t = taxasEmTexto({ percentual_bps: 250, fixo_centavos: 0, quem_paga: "produtor" }, [{ meio: "pix", parcelas_de: 1, parcelas_ate: 1, percentual_bps: 0, fixo_centavos: 199 }, { meio: "cartao", parcelas_de: 2, parcelas_ate: 6, percentual_bps: 349, fixo_centavos: 49 }]);
  assert.match(t, /2,5%, paga pelo produtor/);
  assert.match(t, /do Pix, por compra: R\$ 1,99/);
  assert.match(t, /em 2 a 6 vezes, por compra: 3,49% \+ R\$ 0,49/);
  assert.match(taxasEmTexto(null, []), /não diga um valor/);
});
