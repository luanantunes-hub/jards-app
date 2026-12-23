import { ehPergunta } from "@/lib/ticketeria/conversa";
import type { Receita } from "@/lib/ticketeria/paineis";
import type { PainelCalculado } from "@/lib/ticketeria/paineis-calculo";
import { arquivarVisualizacao, guardarVisualizacaoEm } from "@/lib/ticketeria/visualizacoes";

// O que uma tela que se monta (components/ticketeria/useTelaPeloChat.ts) pede ao servidor dos painéis: calcular os gráficos que estão nela, montar um novo a
// partir de uma pergunta e guardar um gráfico no Início. Separado da tela para ela poder ser testada com dados inventados.

export type AvisoDoPainel = { aviso: string; alternativas?: string[]; /** Falta ligar uma conta de anúncios. */ conectar?: boolean; /** Não é painel, mas dá para conversar. */ conversar?: boolean };
export type AcoesDaMontagem = {
  /** Os dados do Início que estão na tela, calculados (null = não deu). */ calcular: (receitas: Receita[]) => Promise<(PainelCalculado | null)[] | null>;
  /** Uma pergunta aos painéis do Início; `pronto`: veio um painel do catálogo, do qual só cabe uma peça. */
  perguntarPainel: (pergunta: string) => Promise<{ receita: Receita; pronto: boolean } | AvisoDoPainel>;
  /** Põe um gráfico entre os painéis do Início; devolve como desfazer, ou null se não deu. */ guardarNoInicio: (receita: Receita) => Promise<(() => Promise<void>) | null>;
};

export function acoesDaMontagem(lojaId: string, orgId: string): AcoesDaMontagem {
  const mandar = (corpo: unknown) => fetch(`/api/ticketeria/lojas/${lojaId}/paineis`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });
  return {
    async calcular(receitas) {
      try {
        const r = await mandar({ lista: receitas.map(receita => ({ receita })) });
        return r.ok ? ((await r.json()) as { paineis: ({ painel: PainelCalculado } | null)[] }).paineis.map(p => p?.painel ?? null) : null;
      } catch { return null; }
    },
    async perguntarPainel(pergunta) {
      try {
        const r = await mandar({ pergunta });
        const d = (await r.json().catch(() => ({}))) as { receita?: Receita; id?: string; painel?: PainelCalculado; fora?: boolean; falta?: { motivo: string; alternativas: string[]; conectar?: string[] }; erro?: string };
        // O período e o evento ditos na pergunta valem mais do que os do painel pronto.
        if (r.ok && d.receita && d.painel) return { receita: { ...d.receita, periodo: d.painel.periodo, evento: d.painel.evento?.id ?? null }, pronto: Boolean(d.id) };
        if (d.falta) return { aviso: d.falta.motivo, alternativas: d.falta.alternativas, conectar: Boolean(d.falta.conectar?.length), conversar: !d.falta.conectar?.length && ehPergunta(pergunta) };
        return { aviso: r.status === 429 || d.erro === "ocupada" ? "Muitos pedidos seguidos. Espere um minuto." : d.erro === "desligada" ? "A IA está desligada. Dá para trazer vendas, ingressos ou compras, por dia, evento ou canal." : "Não consegui montar esse dado. Diga o que medir e o período.", conversar: d.fora === true && ehPergunta(pergunta) };
      } catch { return { aviso: "Sem conexão. Tente de novo." }; }
    },
    async guardarNoInicio(receita) {
      const vid = await guardarVisualizacaoEm(orgId, receita);
      return vid ? () => arquivarVisualizacao(vid, true) : null;
    },
  };
}
