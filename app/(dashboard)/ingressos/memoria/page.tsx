"use client";

import { useMemo, useState } from "react";
import { useOrganizationId } from "@/contexts/OrganizationContext";
import { MemoriaDaIA, type AcoesDaMemoria } from "@/components/ticketeria/MemoriaDaIA";
import { TelaEsperando } from "@/components/ticketeria/TelaEsperando";
import { NOMES_DAS_TELAS, menuDeFabrica } from "@/lib/ticketeria/meu-espaco";
import { espacoAgora, guardarParte, naoArrumada, useMeuEspaco } from "@/lib/ticketeria/meu-espaco-guardado";
import { TELAS, montagemPadrao } from "@/lib/ticketeria/montagem";
import { mudarOutraTela } from "@/lib/ticketeria/montagem-guardada";
import { trocarNoEspaco } from "@/lib/ticketeria/pedir-ao-app";
import { esquecerPerguntas, perguntasLembradas } from "@/lib/ticketeria/visualizacoes";

/** O que a IA guarda da pessoa: ver, corrigir e apagar. */
export default function MemoriaPage() {
  const organizationId = useOrganizationId(), { carregado, falhou, lojaId, pessoa, espaco, arrumadas } = useMeuEspaco(organizationId);
  const [versao, setVersao] = useState(0);
  const perguntas = useMemo(() => (carregado && organizationId && versao >= 0 ? perguntasLembradas(organizationId) : []), [carregado, organizationId, versao]);
  const acoes = useMemo<AcoesDaMemoria>(() => ({
    mudar: (memoria, texto) => trocarNoEspaco("memoria", memoria, texto),
    esquecerPerguntas: qual => { esquecerPerguntas(organizationId ?? "", qual); setVersao(v => v + 1); },
    async original(id) {
      const falha = "Não deu para desfazer. Tente de novo.";
      if (id === "menu") { const antes = espacoAgora().espaco.menu; return (await guardarParte("menu", [])) ? async () => ((await guardarParte("menu", antes)) ? null : falha) : null; }
      const tela = TELAS[id], r = await mudarOutraTela(tela, lojaId ?? "", pessoa, () => montagemPadrao(tela));
      if (!r || r === "recusada") return null;
      naoArrumada(id, true);
      return async () => { const v = await mudarOutraTela(tela, lojaId ?? "", pessoa, () => r.antes); if (!v || v === "recusada") return falha; naoArrumada(id, false); return null; };
    },
  }), [organizationId, lojaId, pessoa]);

  if (!carregado || !organizationId) return <TelaEsperando titulo="Memória da IA" aviso={null} carregando="Carregando a memória" />;
  if (falhou) return <TelaEsperando titulo="Memória da IA" aviso={{ texto: "Não foi possível carregar a memória. Só quem edita a Ticketeria vê esta página.", erro: true }} carregando="" />;
  const nomes = [...(menuDeFabrica(espaco) ? [] : [{ id: "menu", nome: "Menu lateral" }]), ...arrumadas.filter(id => NOMES_DAS_TELAS[id]).map(id => ({ id, nome: NOMES_DAS_TELAS[id] }))];
  return <div className="flex min-h-full flex-col"><MemoriaDaIA lojaId={lojaId} memoria={espaco.memoria} perguntas={perguntas} arrumadas={nomes} acoes={acoes} /></div>;
}
