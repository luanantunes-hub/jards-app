import assert from "node:assert/strict";
import test from "node:test";
import { faltaLocal, validarBloco, type Bloco } from "../lib/ticketeria/paineis";
import { calcularPainel, type DadosDosPaineis, type FatoDeMarketing, type GraficoCalculado, type PedidoDoPainel } from "../lib/ticketeria/paineis-calculo";

// O marketing nos painéis (18/12/2026): gasto, impressões, alcance e cliques dos anúncios, ações, visitas do site e e-mails,
// separados por tempo, canal, evento e campanha; o gasto por ingresso; e o convite para conectar quando a fonte não existe.

const AGORA = Date.parse("2026-12-18T18:00:00.000Z");
const pedido = (id: string, o: Partial<PedidoDoPainel> & { quando: string }): PedidoDoPainel => ({
  id, codigo: `C${id}`.padEnd(8, "X"), comprador_nome: `Pessoa ${id}`, comprador_email: `${id}@exemplo.com`, sessao_id: "s1",
  situacao: "pago", total_centavos: 10000, pago_em: o.quando, created_at: o.quando, meio: "pix", origem_canal: null, cupom_codigo: null, ...o,
});
const dia = (o: Partial<FatoDeMarketing> & { dia: string; canal: string }): FatoDeMarketing => ({
  evento: null, campanha: null, gasto: 0, impressoes: 0, alcance: 0, cliques: 0, visitas: 0, enviados: 0, aberturas: 0, cliquesEmail: 0, ...o,
});

function loja(fontes = { meta: true, google_ads: true, ga4: false, acoes: true }): DadosDosPaineis {
  return {
    agora: AGORA,
    tituloDoEvento: { e1: "Hamlet" },
    lugaresDaSala: { sala: 100 },
    sessoes: [{ id: "s1", evento_id: "e1", sala_id: "sala", inicio: "2026-12-20T23:00:00.000Z", cancelada_em: null }],
    pedidos: [
      pedido("a", { quando: "2026-12-16T13:00:00.000Z", origem_acao: "Cartaz" }),
      pedido("b", { quando: "2026-12-17T13:00:00.000Z" }),
    ],
    itens: [
      { pedido_id: "a", quantidade: 4, preco_centavos: 2500, categoria: "inteira" },
      { pedido_id: "b", quantidade: 1, preco_centavos: 10000, categoria: "inteira" },
    ],
    marketing: {
      fatos: [
        dia({ dia: "2026-12-15", canal: "Meta Ads", gasto: 3000, impressoes: 1000, cliques: 40 }),
        dia({ dia: "2026-12-16", canal: "Meta Ads", gasto: 2000, impressoes: 800, cliques: 30 }),
        dia({ dia: "2026-12-16", canal: "Google Ads", gasto: 1000, impressoes: 200, cliques: 10 }),
        dia({ dia: "2026-12-16", canal: "Instagram", evento: "e1", campanha: "Cartaz", gasto: 500 }),
        dia({ dia: "2026-12-17", canal: "E-mail", campanha: "Última semana", enviados: 100, aberturas: 40, cliquesEmail: 8 }),
        dia({ dia: "2025-01-10", canal: "Meta Ads", gasto: 99999 }), // fora do período
      ],
      porCampanha: [
        dia({ dia: "2026-12-15", canal: "Meta Ads", campanha: "Hamlet estreia", evento: "e1", gasto: 5000 }),
        dia({ dia: "2026-12-16", canal: "Google Ads", campanha: null, gasto: 1000 }),
        dia({ dia: "2026-12-16", canal: "Instagram", evento: "e1", campanha: "Cartaz", gasto: 500 }),
      ],
      fontes,
    },
  };
}
const bloco = (b: Partial<Extract<Bloco, { tipo: "grafico" }>>): Bloco => validarBloco({ tipo: "grafico", visual: "barras", medida: "gasto", por: null, serie: null, filtros: [], limite: 10, titulo: null, ...b })!;
const montar = (b: Bloco, d = loja()) => calcularPainel(d, { titulo: "T", periodo: "30d", evento: null, blocos: [b] }).blocos[0] as GraficoCalculado;

test("gasto, cliques e e-mail: somam no período e se separam por canal, campanha e tempo", () => {
  assert.equal(montar(bloco({ visual: "numero" })).total, 6500, "Meta + Google + ação, sem o que está fora do período");
  const porCanal = montar(bloco({ por: "canal" }));
  assert.deepEqual([porCanal.categorias, porCanal.series[0].valores], [["Meta Ads", "Google Ads", "Instagram"], [5000, 1000, 500]]);
  const porCampanha = montar(bloco({ por: "campanha" }));
  assert.deepEqual([porCampanha.categorias, porCampanha.series[0].valores], [["Hamlet estreia", "Sem campanha", "Cartaz"], [5000, 1000, 500]]);
  assert.equal(montar(bloco({ visual: "numero", medida: "cliques" })).total, 80);
  assert.equal(montar(bloco({ visual: "numero", medida: "aberturas", filtros: [{ campo: "campanha", valor: "última" }] })).total, 40);
  const linha = montar(bloco({ visual: "linha", medida: "impressoes", por: "canal" }));
  assert.deepEqual(linha.series.map(s => s.rotulo), ["Meta Ads", "Google Ads"], "o canal vira série; a ação sem impressão não aparece");
});

test("o gasto por ingresso divide o gasto pelos ingressos pagos do mesmo grupo e não se separa por canal", () => {
  assert.equal(montar(bloco({ visual: "numero", medida: "custo_por_ingresso" })).total, 1300, "6.500 ÷ 5 ingressos");
  const porCampanha = montar(bloco({ medida: "custo_por_ingresso", por: "campanha" }));
  assert.equal(porCampanha.series[0].valores[porCampanha.categorias.indexOf("Cartaz")], 125, "500 ÷ 4 ingressos que vieram pelo link da ação");
  assert.equal(validarBloco({ tipo: "grafico", visual: "barras", medida: "custo_por_ingresso", por: "canal" }), null);
  const semCupom = validarBloco({ tipo: "grafico", visual: "barras", medida: "gasto", por: "cupom" });
  assert.equal(semCupom, null, "marketing não se separa por cupom");
});

test("sem a fonte ligada, o bloco convida a conectar; a pergunta de anúncio só para quando falta a conexão", () => {
  const semAnuncio = montar(bloco({ visual: "numero", medida: "cliques" }), loja({ meta: false, google_ads: false, ga4: false, acoes: true }));
  assert.deepEqual(semAnuncio.conectar, ["meta", "google_ads"]);
  const visitas = montar(bloco({ visual: "numero", medida: "visitas" }));
  assert.deepEqual(visitas.conectar, ["ga4"]);
  assert.equal(montar(bloco({ visual: "numero", medida: "gasto" }), loja({ meta: false, google_ads: false, ga4: false, acoes: true })).conectar, undefined, "ação cadastrada já dá gasto");
  assert.equal(montar(bloco({ visual: "numero", medida: "aberturas" }), loja({ meta: false, google_ads: false, ga4: false, acoes: false })).conectar, undefined, "e-mail é do próprio Jards");
  assert.equal(faltaLocal("quanto gastei no instagram")?.fonte, "meta");
});
