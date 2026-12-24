"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { hojeEmBrasilia } from "@/lib/ticketeria/comecar";
import { pedeEventoNovo } from "@/lib/ticketeria/pede-evento";
import { NADA_EXTRAIDO, comandoDoRascunho, emendarEvento, type EventoExtraido } from "@/lib/ticketeria/extrair-evento";
import { useCasa } from "@/components/ticketeria/useCasa";
import { completarComCasa } from "@/lib/ticketeria/costume-da-casa";
import { RascunhoDoEvento, criarDoRascunho, type LocalDoRascunho } from "@/components/ticketeria/RascunhoDoEvento";

/**
 * O bloco que CRIA a venda, para qualquer chat da Ticketeria (princípio do dono, 18/12/2026: os blocos leem e também criam dados).
 * A frase que pede um evento ("cria Hamlet no Teatro Guaíra sábado às 20h, R$ 50 com meia") vira o rascunho do evento (o mesmo da
 * Programação): o leitor local entende, a IA completa só o que faltou, as frases seguintes corrigem, "pode criar" grava evento,
 * sessões e ingressos, e a pessoa vai para a página do evento com os próximos passos (?criado=1). Nada grava sem o toque em Criar.
 */

export function useRascunhoDoEvento({ organizationId, nomeDaOrganizacao, lojaId }: { organizationId: string | null; nomeDaOrganizacao: string; lojaId: string | null }) {
  const router = useRouter();
  const [rascunho, setRascunho] = useState<EventoExtraido | null>(null);
  const casa = useCasa(organizationId, rascunho !== null), [criando, setCriando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [locais, setLocais] = useState<LocalDoRascunho[]>([]);
  // A IA desligada (sem chave) responde vazio: aí não pergunta de novo.
  const semIA = useRef(false);

  useEffect(() => {
    if (!organizationId) return;
    let ativo = true;
    void clienteDaTicketeria(createClient()).from("ticketeria_locais").select("id, nome, cidade, uf, fuso, arquivado").eq("organization_id", organizationId).eq("arquivado", false).then(({ data }) => {
      if (ativo) setLocais((data ?? []).map(l => ({ id: l.id, titulo: l.nome, cidade: l.cidade, uf: l.uf, fuso: l.fuso, arquivado: l.arquivado })));
    });
    return () => { ativo = false; };
  }, [organizationId]);

  // A IA (quando ligada) completa só o que a leitura local não achou na frase.
  const completarComIA = useCallback((frase: string) => {
    if (!lojaId || semIA.current || frase.trim().length < 20) return;
    void fetch(`/api/ticketeria/lojas/${lojaId}/assistente`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ extrair: frase }) })
      .then(r => (r.ok ? r.json() : null))
      .then((r: { extraido?: EventoExtraido | null } | null) => {
        if (r && r.extraido === null) { semIA.current = true; return; }
        const x = r?.extraido;
        if (x) setRascunho(atual => atual && {
          ...atual, titulo: atual.titulo ?? x.titulo, espaco: atual.espaco ?? (atual.espacoNovo ? null : x.espaco), espacoNovo: atual.espacoNovo ?? (atual.espaco ? null : x.espacoNovo),
          cidade: atual.cidade ?? x.cidade, uf: atual.uf ?? x.uf, ...(atual.datas.length ? {} : { datas: x.datas, periodo: x.periodo }),
          ...(atual.horas.length ? {} : { horas: x.horas, hora: x.horas[0] ?? null }), duracao: atual.duracao ?? x.duracao,
          lugares: atual.lugares ?? x.lugares, preco: atual.preco ?? x.preco, meia: atual.meia ?? x.meia,
        });
      })
      .catch(() => undefined);
  }, [lojaId]);

  const criar = useCallback(async () => {
    if (!rascunho || !organizationId || criando) return;
    const completo = completarComCasa(rascunho, casa);
    setCriando(true);
    setErro(null);
    const r = await criarDoRascunho(completo.r, locais, organizationId, nomeDaOrganizacao, completo.preco?.prontos);
    if ("erro" in r) { setCriando(false); setErro(r.erro); return; }
    router.push(`/ingressos/eventos/${r.evento}?criado=1`);
  }, [casa, criando, locais, nomeDaOrganizacao, organizationId, rascunho, router]);

  const descartar = useCallback(() => { setRascunho(null); setErro(null); }, []);

  /**
   * A frase é do rascunho? Com rascunho aberto: "pode criar" grava, "descarta" desiste e o que ela trouxer o corrige.
   * Sem rascunho: a frase que pede um evento e traz algo além do nome (data, lugar, preço ou lotação) abre o rascunho.
   * Devolve true quando tratou a frase (o chat não precisa fazer mais nada).
   */
  const tratar = useCallback((frase: string): boolean => {
    const hoje = hojeEmBrasilia();
    if (rascunho) {
      const comando = comandoDoRascunho(frase);
      if (comando === "criar") { void criar(); return true; }
      if (comando === "descartar") { descartar(); return true; }
      const { rascunho: novo, mudou } = emendarEvento(rascunho, frase, locais, hoje);
      if (!mudou) return false;
      setRascunho(novo);
      setErro(null);
      if (!rascunho.titulo) completarComIA(frase);
      return true;
    }
    if (!pedeEventoNovo(frase)) return false;
    const { rascunho: novo } = emendarEvento(NADA_EXTRAIDO, frase, locais, hoje);
    if (!novo.titulo && !novo.datas.length && !novo.espaco && !novo.espacoNovo && novo.preco === null && !novo.lugares) return false;
    setRascunho(novo);
    setErro(null);
    completarComIA(frase);
    return true;
  }, [completarComIA, criar, descartar, locais, rascunho]);

  const bloco = rascunho && (
    <RascunhoDoEvento completo={completarComCasa(rascunho, casa)} casa={casa} locais={locais} hoje={hojeEmBrasilia()} criando={criando} erro={erro}
      onCriar={() => void criar()} onDescartar={descartar} aoResponder={frase => { tratar(frase); }} />
  );
  return { rascunho, tratar, bloco };
}
