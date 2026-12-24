"use client";

import { TetoDaIA, fecharTeto } from "@/components/ticketeria/TetoDaIA";
import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { ROTULO_DA_CLASSIFICACAO, lerEvento, lerSessao, mensagemDoErroDoEvento, partesNoFuso, quandoDaSessao } from "@/lib/ticketeria/eventos";
import type { ClassificacaoIndicativa, SituacaoDoEvento } from "@/lib/ticketeria/estados";
import { salaDaSessao, type SalaDoEspaco } from "@/lib/ticketeria/salas";
import { normalizar } from "@/lib/ticketeria/assistente";
import { hojeEmBrasilia } from "@/lib/ticketeria/comecar";
import { abreNaPagina, entenderNoEvento, type AbrirNaPagina, type AcaoDoEvento } from "@/lib/ticketeria/chat-do-evento";
import { DE_INGRESSO, entenderNoCatalogo } from "@/lib/ticketeria/chat-dos-ingressos";
import { DA_PAGINA_DE_COMPRA } from "@/lib/ticketeria/pagina-de-compra";
import { DA_PORTA } from "@/lib/ticketeria/porta-blocos";
import { ajustarPagina, desfazerPagina } from "@/components/ticketeria/PaginaDeCompraDoEvento";
import { apagarIngresso, executarNoCatalogo } from "@/components/ticketeria/acoes-do-catalogo";
import type { DadosDoCatalogo } from "@/components/ticketeria/CatalogoDoEvento";
import { AssistentePequeno } from "@/components/ticketeria/AssistenteDaProgramacao";
import { proximosPassosDoEvento, type ProximoPasso } from "@/lib/ticketeria/proximos-passos-do-evento";

/**
 * O chat da página do evento, preso ao pé da tela ("tudo vira chat", dono, 18/12/2026): no lugar das janelas de editar o evento, de
 * nova sessão e de editar sessão, e das confirmações de cancelar e apagar. A frase vira ação (lib/ticketeria/chat-do-evento.ts) e
 * grava na hora, com "Desfazer" na linha logo acima do campo; cancelar e apagar o evento pedem um "sim" ali mesmo, sem janela.
 */

export type EventoDoChat = { id: string; titulo: string; descricao: string | null; imagem_url: string | null; classificacao: string | null; artista?: string | null; situacao: SituacaoDoEvento };
export type SessaoDaPagina = { id: string; local_id: string; sala_id: string | null; inicio: string; fim: string | null; abertura_portas: string | null; cancelada_em: string | null };
export type LocalDaPagina = { id: string; nome: string; fuso: string; arquivado: boolean };
export type Confirmacao = { tipo: "cancelar-evento" } | { tipo: "apagar-evento" } | { tipo: "apagar-ingresso"; id: string; nome: string };
/** Onde o chat está: uma sessão (o Editar da linha), um ingresso ou um lote (a aba Ingressos). */
export type FocoDoChat = { tipo: "sessao" | "ingresso" | "lote"; id: string };
type Marca = { texto: string; desfazer?: () => Promise<string | null> };
type Resultado = Marca | { aviso: string } | { confirmar: Confirmacao };

const FUSO = "America/Sao_Paulo";
const CHIP = "inline-flex h-7 items-center rounded-full border border-black/12 bg-white px-3 text-[0.75rem] text-[#282525] transition hover:border-[#7259B5]/50 hover:bg-[#7259B5]/[.06] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7259B5] disabled:opacity-50";
const lista = (itens: string[]) => (itens.length <= 1 ? itens.join("") : `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`);

export function ChatDoEvento({ organizationId, evento, sessoes, locais, salas, catalogo, foco, aoLimparFoco, dica, confirmar, setConfirmar, onMudou, aoMudarCatalogo, onApagado, criadoAgora = false, aoPedirDica, lojaId, naPaginaDeCompra = false, naPorta = false, aoMudarPagina, aoAbrir }: {
  organizationId: string; evento: EventoDoChat; sessoes: readonly SessaoDaPagina[]; locais: readonly LocalDaPagina[]; salas: readonly SalaDoEspaco[];
  /** Os ingressos e lotes do evento (a aba Ingressos), para o chat mexer neles. */ catalogo: DadosDoCatalogo | null; aoMudarCatalogo: () => void;
  foco: FocoDoChat | null; aoLimparFoco: () => void;
  dica: readonly string[]; confirmar: Confirmacao | null; setConfirmar: (c: Confirmacao | null) => void; onMudou: () => void; onApagado: () => void;
  /** Chegou agora da criação (Programação → Criar): mostra os próximos passos antes de qualquer ação. */ criadoAgora?: boolean;
  /** Põe um exemplo no campo e o foco nele (o próximo passo que depende de algo que só a pessoa sabe). */ aoPedirDica?: (dica: string) => void;
  /** A página de compra em blocos: com a aba dela aberta (ou a frase falando dela), o pedido vai para a IA da página. */
  lojaId?: string; naPaginaDeCompra?: boolean; aoMudarPagina?: () => void;
  /** Abre na página, já preenchido, o que a frase pediu (uma pergunta para quem compra, o preço dinâmico). Gravar e ligar ficam com a pessoa. */ aoAbrir?: (o: AbrirNaPagina) => void;
  /** A porta em blocos: o mesmo, com a aba Porta aberta (ou a frase falando da porta). */ naPorta?: boolean;
}) {
  const [marca, setMarca] = useState<Marca | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const t = () => clienteDaTicketeria(createClient());
  const fusoDe = (localId: string) => locais.find(l => l.id === localId)?.fuso ?? FUSO;
  const quando = (s: { inicio: string; local_id: string }) => quandoDaSessao(s.inicio, fusoDe(s.local_id));
  const sessaoEmFoco = foco?.tipo === "sessao" ? sessoes.find(s => s.id === foco.id) ?? null : null;
  const ingressoDoLote = (loteId: string) => { const l = catalogo?.lotes.find(x => x.id === loteId); return l ? { lote: l, ingresso: catalogo?.ingressos.find(i => i.id === l.ingresso_id) } : null; };
  const etiqueta = sessaoEmFoco ? quando(sessaoEmFoco)
    : foco?.tipo === "ingresso" ? catalogo?.ingressos.find(i => i.id === foco.id)?.nome ?? null
    : foco?.tipo === "lote" ? (() => { const x = ingressoDoLote(foco.id); return x ? `${x.ingresso?.nome ?? "Ingresso"} · ${x.lote.nome}` : null; })()
    : null;

  async function mudarEvento(campos: Partial<{ titulo: string; descricao: string; imagem: string; classificacao: string; artista: string }>, texto: string): Promise<Resultado> {
    const atual = { titulo: evento.titulo, descricao: evento.descricao ?? "", imagem: evento.imagem_url ?? "", classificacao: evento.classificacao ?? "", artista: evento.artista ?? "" };
    const novo = lerEvento({ ...atual, ...campos });
    if (!novo.ok) return { aviso: novo.erro };
    const antes = lerEvento(atual);
    const { error } = await t().from("ticketeria_eventos").update(novo.valor).eq("id", evento.id);
    if (error) return { aviso: mensagemDoErroDoEvento(error) };
    return { texto, desfazer: antes.ok ? async () => { const r = await t().from("ticketeria_eventos").update(antes.valor).eq("id", evento.id); return r.error ? mensagemDoErroDoEvento(r.error) : null; } : undefined };
  }

  async function executar(a: AcaoDoEvento): Promise<Resultado> {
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
        if (foco?.id === s.id) aoLimparFoco();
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

  async function confirmarAgora(c: Confirmacao) {
    setOcupado(true);
    if (c.tipo === "apagar-ingresso") {
      const falhou = await apagarIngresso(c.id);
      setOcupado(false);
      setConfirmar(null);
      setMarca({ texto: falhou ?? `Apagado: ${c.nome}` });
      if (!falhou && foco && foco.tipo !== "sessao") aoLimparFoco();
      aoMudarCatalogo();
      return;
    }
    const r = c.tipo === "cancelar-evento"
      ? await t().from("ticketeria_eventos").update({ situacao: "cancelado" }).eq("id", evento.id)
      : await t().from("ticketeria_eventos").delete().eq("id", evento.id);
    setOcupado(false);
    setConfirmar(null);
    if (r.error) { setMarca({ texto: mensagemDoErroDoEvento(r.error) }); return; }
    if (c.tipo === "apagar-evento") onApagado();
    else { setMarca({ texto: "Evento cancelado" }); onMudou(); }
  }

  async function pedir(frase: string): Promise<{ aviso?: string }> {
    fecharTeto();
    // Com a confirmação na tela, "sim" confirma e "não" desiste.
    if (confirmar) {
      const f = normalizar(frase).trim();
      if (/^(?:sim|pode|confirm\w*|isso|ok)\b/.test(f)) { await confirmarAgora(confirmar); return {}; }
      if (/^(?:nao|deixa|esquece|desist\w*)\b/.test(f)) { setConfirmar(null); return {}; }
    }
    // A página de compra e a porta em blocos: a frase que fala de uma delas vai direto para a IA dela, que ajusta os blocos e grava
    // ("Desfazer" volta os de antes). Palavra de bloco sem dono ("põe um aviso") vale para a aba aberta. Na aba delas, o resto passa
    // antes pelo evento e pelos ingressos ("sessão sábado 20h" é sessão); só o que eles não entendem vai para os blocos.
    const paraOsBlocos = async (parte: "compra" | "porta"): Promise<{ aviso?: string }> => {
      if (!lojaId) return { aviso: "Não entendi. Ex.: sessão sábado 20h" };
      const caminho = parte === "porta" ? "porta-blocos" : "pagina-de-compra";
      const r = await ajustarPagina(lojaId, evento.id, frase, caminho);
      if ("aviso" in r) return { aviso: r.aviso };
      setConfirmar(null);
      setMarca({ texto: r.resposta, desfazer: async () => { const erro = await desfazerPagina(lojaId, evento.id, r.antes, caminho); aoMudarPagina?.(); return erro; } });
      aoMudarPagina?.();
      return {};
    };
    const abrir = aoAbrir ? abreNaPagina(frase) : null;
    if (abrir) { setConfirmar(null); setMarca(null); aoAbrir?.(abrir); return {}; }
    const f = normalizar(frase);
    const parteDaFrase = /\b(?:pagina\s+de\s+(?:compra|venda)|checkout)\b/.test(f) ? "compra"
      : DA_PORTA.test(f) ? "porta"
        : DA_PAGINA_DE_COMPRA.test(f) ? (naPorta ? "porta" : "compra") : null;
    const parteDaAba = naPorta ? "porta" : naPaginaDeCompra ? "compra" : null;
    if (lojaId && parteDaFrase) return paraOsBlocos(parteDaFrase);
    // A aba Ingressos: com um ingresso ou lote em foco, ou quando a frase fala de ingresso, lote, meia, cortesia…
    if (catalogo && ((foco && foco.tipo !== "sessao") || DE_INGRESSO.test(normalizar(frase)))) {
      const usados = new Set(sessoes.map(s => s.local_id));
      const setores = catalogo.setores.filter(s => !s.arquivado && (usados.size === 0 || usados.has(s.local_id)));
      const doCatalogo = entenderNoCatalogo(frase, {
        ingressos: catalogo.ingressos, lotes: catalogo.lotes, setores: setores.length ? setores : catalogo.setores.filter(s => !s.arquivado),
        foco: foco && foco.tipo !== "sessao" ? { tipo: foco.tipo, id: foco.id } : null, hoje: hojeEmBrasilia(),
      });
      if (doCatalogo) {
        if ("aviso" in doCatalogo) return doCatalogo;
        const r = await executarNoCatalogo(doCatalogo, catalogo, { organizationId, eventoId: evento.id });
        if ("aviso" in r) return r;
        if ("confirmar" in r) { setMarca(null); setConfirmar(r.confirmar); return {}; }
        setConfirmar(null);
        setMarca(r);
        if (doCatalogo.tipo === "apagar-lote" && foco?.id === doCatalogo.lote) aoLimparFoco();
        aoMudarCatalogo();
        return {};
      }
    }
    const acao = entenderNoEvento(frase, {
      descricao: evento.descricao,
      sessoes: sessoes.map(s => ({ id: s.id, local_id: s.local_id, inicio: s.inicio, cancelada: Boolean(s.cancelada_em), fuso: fusoDe(s.local_id) })),
      locais: locais.map(l => ({ id: l.id, titulo: l.nome, fuso: l.fuso, arquivado: l.arquivado })),
      foco: foco?.tipo === "sessao" ? foco.id : null, hoje: hojeEmBrasilia(),
    });
    if (!acao) return parteDaAba ? paraOsBlocos(parteDaAba) : { aviso: "Não entendi. Ex.: sessão sábado 20h" };
    if ("aviso" in acao) return acao;
    const r = await executar(acao);
    if ("aviso" in r) return r;
    if ("confirmar" in r) { setMarca(null); setConfirmar(r.confirmar); return {}; }
    setConfirmar(null);
    setMarca(r);
    onMudou();
    return {};
  }

  const passos = catalogo ? proximosPassosDoEvento({
    situacao: evento.situacao, sessoesAtivas: sessoes.filter(s => !s.cancelada_em).length, ingressos: catalogo.ingressos.length,
    setores: catalogo.setores.filter(s => !s.arquivado).map(s => s.nome),
  }) : null;
  async function seguir(o: ProximoPasso) {
    if (o.dica) { aoPedirDica?.(o.dica); return; }
    if (!o.frase) return;
    setOcupado(true);
    const r = await pedir(o.frase);
    setOcupado(false);
    if (r.aviso) setMarca({ texto: r.aviso });
  }

  async function desfazer() {
    if (!marca?.desfazer) return;
    setOcupado(true);
    const erro = await marca.desfazer();
    setOcupado(false);
    setMarca(erro ? { texto: erro } : null);
    onMudou();
  }

  return (
    <div className="sticky bottom-0 z-20 mt-auto bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 md:px-8">
      <div className="w-full max-w-[68rem]">
        {confirmar ? (
          <div role="alert" className="painel-entra mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] text-[#282525]">
            <span>{confirmar.tipo === "cancelar-evento" ? `Cancelar “${evento.titulo}”? Não volta; as sessões ficam registradas.` : confirmar.tipo === "apagar-ingresso" ? `Apagar “${confirmar.nome}”? Leva a meia, os lotes e os cupons dele.` : `Apagar “${evento.titulo}” e as sessões dele?`}</span>
            <span className="flex items-center gap-1">
              <button type="button" onClick={() => setConfirmar(null)} disabled={ocupado} className="h-7 rounded px-2.5 text-[0.75rem] text-black/45 hover:text-black/70">Não</button>
              <button type="button" onClick={() => void confirmarAgora(confirmar)} disabled={ocupado} className="h-7 rounded bg-[#B23B3B] px-3 text-[0.75rem] text-white transition hover:bg-[#9b3232] disabled:opacity-50">{confirmar.tipo === "cancelar-evento" ? "Cancelar o evento" : "Apagar"}</button>
            </span>
          </div>
        ) : marca && (
          <p role="status" aria-live="polite" className="painel-entra mb-2 flex items-center gap-1 text-[0.75rem]">
            <span className="min-w-0 truncate text-[#5B4596]">{marca.texto}</span>
            {marca.desfazer && <button type="button" onClick={() => void desfazer()} disabled={ocupado} className="h-6 flex-none rounded-full px-2 text-black/50 transition-colors hover:bg-black/[.05] hover:text-[#282525] disabled:opacity-50">Desfazer</button>}
          </p>
        )}
        {/* Os próximos passos (padrão "Follow-up"): depois de criar o evento ou de uma mudança pelo chat, o que falta agora, com o
            motivo à frente e uma saída para outro assunto. Convite leve, separado do que mudou. */}
        {!confirmar && passos && (marca || criadoAgora) && (
          <div className="painel-entra mb-2 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[0.75rem] text-black/45">{passos.motivo}</span>
            {passos.opcoes.map(o => o.href ? (
              <Link key={o.rotulo} href={o.href} className={CHIP}>{o.rotulo}</Link>
            ) : (
              <button key={o.rotulo} type="button" disabled={ocupado} onClick={() => void seguir(o)} className={CHIP}>{o.rotulo}</button>
            ))}
          </div>
        )}
        <TetoDaIA aoRepetir={frase => void pedir(frase).then(r => { if (r.aviso) setMarca({ texto: r.aviso }); })} className="mb-2 rounded border border-black/10" />
        <AssistentePequeno pedir={pedir} dica={dica} etiqueta={etiqueta} aoLimpar={aoLimparFoco} aoResponder={() => undefined} aoAtender={() => setMarca(null)} className="w-full" />
      </div>
    </div>
  );
}

/** "Sessão 26/12 às 21:00": a frase que o chat entende, para os exemplos ("e se eu acrescentar uma sessão?"). */
export const fraseDaSessao = (dia: string, hora: string) => `Sessão ${dia.slice(8, 10)}/${dia.slice(5, 7)} às ${hora}`;
export const horaDe = (iso: string, fuso: string) => partesNoFuso(iso, fuso).hora;
