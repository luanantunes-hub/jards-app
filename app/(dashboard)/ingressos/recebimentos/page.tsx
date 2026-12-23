"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useOrganizationId, useOrganizationName, useOrganizationRole } from "@/contexts/OrganizationContext";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { podeEditarATicketeria } from "@/lib/ticketeria/permissoes";
import type { ContaCadastrada } from "@/components/ticketeria/ContaDeRecebimento";
import { RecebimentosPeloChat, RecebimentosSemCasa, type AcoesDosRecebimentos } from "@/components/ticketeria/RecebimentosPeloChat";
import { TelaEsperando } from "@/components/ticketeria/TelaEsperando";
import { perguntarATela } from "@/components/ticketeria/useReescrita";
import { acoesDaMontagem } from "@/lib/ticketeria/paineis-cliente";
import { mensagemDoErroDoParcelamento, parcelasDaLoja } from "@/lib/ticketeria/parcelas";
import type { EstadoDaTroca } from "@/lib/ticketeria/pagamento/troca-de-conta-textos";

type TrocaAberta = EstadoDaTroca & { minha?: boolean };

/** Recebimentos: a conta que recebe o valor das vendas. Sem conta, convida a cadastrar; com conta, mostra a situação (confere no Asaas enquanto está em análise). */
export default function RecebimentosPage() {
  const organizationId = useOrganizationId();
  const nomeDaOrganizacao = useOrganizationName();
  const podeEditar = podeEditarATicketeria(useOrganizationRole());
  const [estado, setEstado] = useState<{ lojaId: string | null; pessoa: string; parcelasMax: number; conta: ContaCadastrada | null } | undefined>(undefined);
  const [troca, setTroca] = useState<TrocaAberta | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);
  const conferidaNestaVersao = useRef(-1);
  const recarregar = useCallback(() => setVersao(atual => atual + 1), []);

  useEffect(() => {
    if (!organizationId) return;
    let ativo = true;
    void (async () => {
      const supabase = createClient(), ticketeria = clienteDaTicketeria(supabase);
      const [{ data: loja, error }, { data: sessao }] = await Promise.all([ticketeria.from("ticketeria_lojas").select("id, parcelas_max").eq("organization_id", organizationId).maybeSingle(), supabase.auth.getSession()]);
      const { data: conta, error: erroDaConta } = loja
        ? await ticketeria.from("ticketeria_contas_asaas").select("situacao, cpf_cnpj, banco_codigo, agencia, conta, conta_digito").eq("loja_id", loja.id).maybeSingle()
        : { data: null, error: null };
      if (!ativo) return;
      if (error || erroDaConta) { setErro("Não foi possível carregar os recebimentos. Recarregue a página."); return; }
      setErro(null);
      setEstado({ lojaId: loja?.id ?? null, pessoa: sessao.session?.user.id ?? "", parcelasMax: parcelasDaLoja(loja?.parcelas_max), conta: (conta ?? null) as ContaCadastrada | null });
      // Conta ativa: a troca da conta de saques que estiver aberta (a que passou das 24 horas é aplicada pelo servidor antes de responder).
      if (loja && conta && conta.situacao === "aprovada") {
        try {
          const resposta = await fetch(`/api/ticketeria/lojas/${loja.id}/troca-de-conta`);
          const dados = (await resposta.json().catch(() => ({}))) as { troca?: TrocaAberta | null };
          if (ativo && resposta.ok) setTroca(dados.troca ?? null);
        } catch { /* sem a troca na tela: a próxima visita mostra */ }
      } else if (ativo) setTroca(null);
      // Em análise: confere a situação no Asaas, uma vez por carga, e recarrega se ela mudou.
      if (loja && conta && conta.situacao === "pendente" && conferidaNestaVersao.current !== versao) {
        conferidaNestaVersao.current = versao;
        try {
          const resposta = await fetch(`/api/ticketeria/lojas/${loja.id}/conta-asaas`);
          const dados = (await resposta.json().catch(() => ({}))) as { situacao?: string };
          if (ativo && resposta.ok && dados.situacao && dados.situacao !== conta.situacao) recarregar();
        } catch { /* fica como está: se confere na próxima visita */ }
      }
    })();
    return () => { ativo = false; };
  }, [organizationId, versao, recarregar]);

  const lojaId = estado?.lojaId ?? "";
  const acoes = useMemo<AcoesDosRecebimentos>(() => ({
    ...acoesDaMontagem(lojaId, organizationId ?? ""),
    perguntarAIA: perguntarATela(lojaId, "recebimentos"),
    async parcelar(n) {
      const { data, error } = await clienteDaTicketeria(createClient()).from("ticketeria_lojas").update({ parcelas_max: n }).eq("id", lojaId).select("id");
      if (error) return mensagemDoErroDoParcelamento(error);
      // Sem erro e sem linha: a política do banco não deixou gravar.
      return data && data.length > 0 ? null : mensagemDoErroDoParcelamento({ code: "42501" });
    },
    async cancelarTroca() {
      const r = await fetch(`/api/ticketeria/lojas/${lojaId}/troca-de-conta`, { method: "DELETE" }).catch(() => null);
      return r?.ok ? null : "Não foi possível cancelar a troca. Tente de novo.";
    },
  }), [lojaId, organizationId]);

  if (!estado || !organizationId || erro) return <TelaEsperando titulo="Recebimentos" aviso={erro ? { texto: erro, erro: true } : null} carregando="Carregando os recebimentos" />;
  const comum = { podeEditar, organizationId, nomeDaOrganizacao, recarregar };
  return (
    <div className="flex min-h-full flex-col">
      {estado.lojaId ? <RecebimentosPeloChat {...comum} lojaId={estado.lojaId} pessoa={estado.pessoa} conta={estado.conta} troca={troca} parcelasMax={estado.parcelasMax} acoes={acoes} /> : <RecebimentosSemCasa {...comum} />}
    </div>
  );
}
