// Grava no banco o que se pediu na página do evento, dito no chat ou tocado na tela, com o "Desfazer" de cada mudança. Usado por
// components/ticketeria/ChatDoEvento.tsx (a frase) e components/ticketeria/{DadosDoEvento,NovasSessoes}.tsx (o toque).

import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { ROTULO_DA_CLASSIFICACAO, lerEvento, lerSessao, mensagemDoErroDoEvento, partesNoFuso, quandoDaSessao } from "@/lib/ticketeria/eventos";
import type { ClassificacaoIndicativa, SituacaoDoEvento } from "@/lib/ticketeria/estados";
import { salaDaSessao, type SalaDoEspaco } from "@/lib/ticketeria/salas";
import type { AcaoDoEvento } from "@/lib/ticketeria/chat-do-evento";

export type EventoDoChat = { id: string; titulo: string; descricao: string | null; imagem_url: string | null; classificacao: string | null; artista?: string | null; situacao: SituacaoDoEvento };
export type SessaoDaPagina = { id: string; local_id: string; sala_id: string | null; inicio: string; fim: string | null; abertura_portas: string | null; cancelada_em: string | null };
export type LocalDaPagina = { id: string; nome: string; fuso: string; arquivado: boolean };
export type ContextoDoEvento = { organizationId: string; evento: EventoDoChat; sessoes: readonly SessaoDaPagina[]; locais: readonly LocalDaPagina[]; salas: readonly SalaDoEspaco[] };
/** O que mudou, com a volta. */
export type Marca = { texto: string; desfazer?: () => Promise<string | null> };
export type ResultadoDoEvento = Marca | { aviso: string } | { confirmar: { tipo: "cancelar-evento" } | { tipo: "apagar-evento" } };

const FUSO = "America/Sao_Paulo";
const lista = (itens: string[]) => (itens.length <= 1 ? itens.join("") : `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`);

export async function executarNoEvento(a: AcaoDoEvento, { organizationId, evento, sessoes, locais, salas }: ContextoDoEvento): Promise<ResultadoDoEvento> {
  const t = () => clienteDaTicketeria(createClient());
  const fusoDe = (localId: string) => locais.find(l => l.id === localId)?.fuso ?? FUSO;
  const quando = (s: { inicio: string; local_id: string }) => quandoDaSessao(s.inicio, fusoDe(s.local_id));

  async function mudarEvento(campos: Partial<{ titulo: string; descricao: string; imagem: string; classificacao: string; artista: string }>, texto: string): Promise<ResultadoDoEvento> {
    const atual = { titulo: evento.titulo, descricao: evento.descricao ?? "", imagem: evento.imagem_url ?? "", classificacao: evento.classificacao ?? "", artista: evento.artista ?? "" };
    const novo = lerEvento({ ...atual, ...campos });
    if (!novo.ok) return { aviso: novo.erro };
    // Só os campos trocados vão ao banco, na ida e na volta: o Desfazer não apaga o que mudou em outro campo depois.
    const antes = lerEvento(atual), so = (v: typeof novo.valor) => ({
      ...(campos.titulo !== undefined ? { titulo: v.titulo } : {}), ...(campos.descricao !== undefined ? { descricao: v.descricao } : {}), ...(campos.imagem !== undefined ? { imagem_url: v.imagem_url } : {}),
      ...(campos.classificacao !== undefined ? { classificacao: v.classificacao } : {}), ...(campos.artista !== undefined ? { artista: v.artista ?? null } : {}),
    });
    const { error } = await t().from("ticketeria_eventos").update(so(novo.valor)).eq("id", evento.id);
    if (error) return { aviso: mensagemDoErroDoEvento(error) };
    return { texto, desfazer: antes.ok ? async () => { const r = await t().from("ticketeria_eventos").update(so(antes.valor)).eq("id", evento.id); return r.error ? mensagemDoErroDoEvento(r.error) : null; } : undefined };
  }

  switch (a.tipo) {
    case "renomear": return mudarEvento({ titulo: a.titulo }, `Nome: ${a.titulo} (antes: ${evento.titulo})`);
    case "artista": return mudarEvento({ artista: a.artista ?? "" }, a.artista ? `Artista: ${a.artista}` : "Sem artista");
    case "classificacao": return mudarEvento({ classificacao: a.classificacao ?? "" }, a.classificacao ? `Classificação: ${ROTULO_DA_CLASSIFICACAO[a.classificacao as ClassificacaoIndicativa]}` : "Sem classificação");
    case "descricao": return mudarEvento({ descricao: a.descricao ?? "" }, a.descricao ? "Descrição nova" : "Sem descrição");
    case "imagem": return mudarEvento({ imagem: a.imagem ?? "" }, a.imagem ? "Imagem nova" : "Sem imagem");
    case "situacao": {
      if (evento.situacao === a.situacao) return { aviso: a.situacao === "publicado" ? "Já está publicado." : "Já está em rascunho." };
      if (evento.situacao === "cancelado") return { aviso: "O evento foi cancelado." };
      const antes = evento.situacao;
      const { error } = await t().from("ticketeria_eventos").update({ situacao: a.situacao }).eq("id", evento.id);
      if (error) return { aviso: mensagemDoErroDoEvento(error) };
      return { texto: a.situacao === "publicado" ? "Publicado" : "De volta a rascunho", desfazer: async () => { const r = await t().from("ticketeria_eventos").update({ situacao: antes }).eq("id", evento.id); return r.error ? mensagemDoErroDoEvento(r.error) : null; } };
    }
    case "cancelar-evento":
      return evento.situacao === "rascunho" ? { aviso: "Em rascunho, o evento se apaga: diga \"apague o evento\"." } : { confirmar: { tipo: "cancelar-evento" } };
    case "apagar-evento":
      return evento.situacao === "rascunho" ? { confirmar: { tipo: "apagar-evento" } } : { aviso: "Só rascunho se apaga. Diga \"cancele o evento\"." };
    case "sessoes-novas": {
      const fuso = fusoDe(a.local);
      const sala = salaDaSessao(salas, a.local) || null;
      const criadas: { id: string; inicio: string }[] = [];
      for (const dia of a.dias) {
        const s = lerSessao({ dia, hora: a.hora, fim: a.fim ?? "", portas: a.portas ?? "" }, fuso);
        if (!s.ok) return { aviso: s.erro };
        const { data, error } = await t().from("ticketeria_sessoes").insert({ organization_id: organizationId, evento_id: evento.id, local_id: a.local, ...(sala ? { sala_id: sala } : {}), ...s.valor }).select("id, inicio").single();
        if (error || !data) return { aviso: mensagemDoErroDoEvento(error ?? {}) };
        criadas.push(data);
      }
      const nomes = criadas.map(c => quandoDaSessao(c.inicio, fuso));
      return {
        texto: `${criadas.length === 1 ? "Sessão nova" : `${criadas.length} sessões novas`}: ${lista(nomes)}`,
        desfazer: async () => {
          const ids = criadas.map(c => c.id);
          const apagou = await t().from("ticketeria_sessoes").delete().in("id", ids);
          // Publicado, o banco não apaga sessão: ela se cancela.
          if (apagou.error) { const r = await t().from("ticketeria_sessoes").update({ cancelada_em: new Date().toISOString() }).in("id", ids); return r.error ? mensagemDoErroDoEvento(r.error) : null; }
          return null;
        },
      };
    }
    case "mudar-sessao": {
      const s = sessoes.find(x => x.id === a.sessao);
      if (!s) return { aviso: "Não achei essa sessão." };
      if (s.cancelada_em) return { aviso: "Essa sessão está cancelada." };
      const fusoAntes = fusoDe(s.local_id);
      const local = a.local ?? s.local_id;
      const fuso = fusoDe(local);
      const p = partesNoFuso(s.inicio, fusoAntes);
      const leitura = lerSessao({ dia: a.dia ?? p.dia, hora: a.hora ?? p.hora, fim: a.fim ?? (s.fim ? partesNoFuso(s.fim, fusoAntes).hora : ""), portas: a.portas ?? (s.abertura_portas ? partesNoFuso(s.abertura_portas, fusoAntes).hora : "") }, fuso);
      if (!leitura.ok) return { aviso: leitura.erro };
      const sala = (local === s.local_id ? s.sala_id : salaDaSessao(salas, local)) || undefined;
      const { error } = await t().from("ticketeria_sessoes").update({ local_id: local, sala_id: sala, ...leitura.valor }).eq("id", s.id);
      if (error) return { aviso: mensagemDoErroDoEvento(error) };
      const partes = [
        a.dia || a.hora ? quandoDaSessao(leitura.valor.inicio, fuso) : null,
        a.local ? locais.find(l => l.id === local)?.nome ?? null : null,
        a.portas ? `portas às ${a.portas}` : null,
        a.fim ? `até ${a.fim}` : null,
      ].filter(Boolean) as string[];
      return {
        texto: `Sessão: ${partes.join(" · ")} (antes: ${quando(s)})`,
        desfazer: async () => { const r = await t().from("ticketeria_sessoes").update({ local_id: s.local_id, sala_id: s.sala_id ?? undefined, inicio: s.inicio, fim: s.fim, abertura_portas: s.abertura_portas }).eq("id", s.id); return r.error ? mensagemDoErroDoEvento(r.error) : null; },
      };
    }
    case "cancelar-sessao": {
      const s = sessoes.find(x => x.id === a.sessao);
      if (!s) return { aviso: "Não achei essa sessão." };
      if (a.cancelar && evento.situacao === "rascunho") return { aviso: "Em rascunho, a sessão se apaga: diga \"apague\"." };
      if (Boolean(s.cancelada_em) === a.cancelar) return { aviso: a.cancelar ? "Essa sessão já está cancelada." : "Essa sessão não está cancelada." };
      const { error } = await t().from("ticketeria_sessoes").update({ cancelada_em: a.cancelar ? new Date().toISOString() : null }).eq("id", s.id);
      if (error) return { aviso: mensagemDoErroDoEvento(error) };
      return {
        texto: `${a.cancelar ? "Cancelada" : "Reaberta"}: ${quando(s)}`,
        desfazer: async () => { const r = await t().from("ticketeria_sessoes").update({ cancelada_em: s.cancelada_em }).eq("id", s.id); return r.error ? mensagemDoErroDoEvento(r.error) : null; },
      };
    }
    case "apagar-sessao": {
      const s = sessoes.find(x => x.id === a.sessao);
      if (!s) return { aviso: "Não achei essa sessão." };
      if (evento.situacao !== "rascunho") return { aviso: "Publicado, a sessão se cancela: diga \"cancele\"." };
      const { error } = await t().from("ticketeria_sessoes").delete().eq("id", s.id);
      if (error) return { aviso: mensagemDoErroDoEvento(error) };
      return {
        texto: `Apagada: ${quando(s)}`,
        desfazer: async () => {
          const r = await t().from("ticketeria_sessoes").insert({ organization_id: organizationId, evento_id: evento.id, local_id: s.local_id, ...(s.sala_id ? { sala_id: s.sala_id } : {}), inicio: s.inicio, fim: s.fim, abertura_portas: s.abertura_portas });
          return r.error ? mensagemDoErroDoEvento(r.error) : null;
        },
      };
    }
  }
}
