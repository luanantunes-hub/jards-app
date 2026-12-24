"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useOrganizationId } from "@/contexts/OrganizationContext";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { ListPageHeader } from "@/components/list/ListPagePrimitives";
import { TelaCarregando } from "@/components/ticketeria/PolvoCarregando";
import type { DadosEmComum } from "@/components/ticketeria/EventosEmComumView";
import type { PreviaDoEnvio } from "@/components/ticketeria/EnviosView";
import { PublicoPeloChat, type AcoesDoPublico, type DadosDosEnvios } from "@/components/ticketeria/PublicoPeloChat";
import { quemRecebe } from "@/lib/ticketeria/chat-do-publico";
import { CHAVE_DO_ENVIO_TRAZIDO, lerEnvioTrazido } from "@/lib/ticketeria/divulgar";
import { mensagemDoErroDoEnvio, type PessoaDoWhatsapp } from "@/lib/ticketeria/envios";
import { acoesDaMontagem } from "@/lib/ticketeria/paineis-cliente";
import { COTA_PADRAO_DE_EMAILS, MOTIVOS_DO_REMETENTE, PRECO_DO_EMAIL_CENTAVOS, type RemetenteParaATela } from "@/lib/ticketeria/remetente";
import type { PublicoDaLoja } from "@/lib/ticketeria/publico";

const SEM_EMAIL: RemetenteParaATela = { assinatura: "nenhuma", periodo_fim: null, cancela_no_fim: false, dominio: null, endereco_local: "ingressos", nome_exibicao: null, responder_para: null, situacao: "sem_dominio", registros: [], usados: 0, cota: COTA_PADRAO_DE_EMAILS, preco_centavos: PRECO_DO_EMAIL_CENTAVOS, pode_enviar: false };
const SEM_ENVIOS: DadosDosEnvios = { ligado: false, email: SEM_EMAIL, segmentos: [], sessoes: [], envios: [] };
const SEM_CONEXAO = "Sem conexão. Tente de novo.";
const ERROS_DO_EMAIL: Record<string, string> = {
  so_administrador: "Só quem administra a organização pode ativar o e-mail.",
  cobranca_nao_configurada: "A cobrança do e-mail ainda não está ligada. Fale com o suporte do Jards.",
  ja_assinado: "O e-mail já está ativo.",
  email_nao_ativo: "Ative o e-mail antes de escolher o domínio.",
  provedor_indisponivel: "O envio de e-mail ainda não está ligado. Fale com o suporte do Jards.",
  provedor_falhou: "O provedor de e-mail não respondeu direito. Tente de novo em instantes.",
  dominio_em_uso: "Esse domínio já está em uso em outra conta. Use outro ou fale com o suporte.",
  sem_dominio: "Escolha o domínio primeiro.",
  teste_falhou: "Não foi possível enviar o teste agora. Tente de novo em instantes.",
  sem_email_para_o_teste: "Sua conta não tem e-mail para receber o teste.",
  muitas_tentativas: "Muitas tentativas seguidas. Espere um pouco.",
};

function textoDoErroDoEmail(codigo: string | undefined, status: number) { return ERROS_DO_EMAIL[codigo ?? ""] ?? (status === 429 ? ERROS_DO_EMAIL.muitas_tentativas : "Não foi possível agora. Tente de novo em instantes."); }

/** Chama uma rota do e-mail da loja e devolve a resposta lida (ou o texto do erro). */
async function chamarEmail(lojaId: string | null | undefined, caminho: string, metodo: "POST" | "PUT", corpo?: unknown): Promise<{ ok: true; dados: { remetente?: RemetenteParaATela; url?: string; teste?: boolean } } | { ok: false; erro: string; problemas?: string[] }> {
  try {
    const r = await fetch(`/api/ticketeria/lojas/${lojaId}/${caminho}`, { method: metodo, headers: { "content-type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
    const d = (await r.json().catch(() => ({}))) as { error?: string; problemas?: string[]; remetente?: RemetenteParaATela; url?: string; teste?: boolean };
    if (!r.ok) return { ok: false, erro: d.error === "dados_invalidos" && d.problemas?.length ? d.problemas.join(" ") : textoDoErroDoEmail(d.error, r.status), problemas: d.problemas };
    return { ok: true, dados: d };
  } catch {
    return { ok: false, erro: "Sem conexão. Tente de novo." };
  }
}

type Estado = { lojaId: string; lojaNome: string; pessoa: string; publico: PublicoDaLoja };
const varios = (n: number, um: string, muitos: string) => (n === 1 ? um : muitos);

/** Público: quem comprou ou entrou na lista de espera, com o aceite de novidades, e os envios de divulgação. Lê das rotas do servidor, que conferem quem edita a Ticketeria. */
export default function PublicoPage() {
  const organizationId = useOrganizationId();
  const [estado, setEstado] = useState<Estado | null>(null);
  const [semLoja, setSemLoja] = useState(false);
  const [envios, setEnvios] = useState<DadosDosEnvios>(SEM_ENVIOS);
  const [erro, setErro] = useState<string | null>(null);
  // O e-mail da casa: o que está acontecendo (pagamento, conferência do DNS, teste).
  const [trabalhandoEmail, setTrabalhandoEmail] = useState(false);
  const [erroDoEmail, setErroDoEmail] = useState<string | null>(null);
  const [avisoDoEmail, setAvisoDoEmail] = useState<string | null>(null);
  const [abrirEmail, setAbrirEmail] = useState(false);
  const lojaId = estado?.lojaId ?? "";
  // Veio de “Divulgar” (?envio=1) com um texto pronto: abre como envio, e o endereço volta ao normal.
  const [trazido] = useState(() => (typeof window === "undefined" || !new URLSearchParams(window.location.search).has("envio") ? null : lerEnvioTrazido(sessionStorage.getItem(CHAVE_DO_ENVIO_TRAZIDO))));
  useEffect(() => { if (trazido) { sessionStorage.removeItem(CHAVE_DO_ENVIO_TRAZIDO); window.history.replaceState(null, "", window.location.pathname); } }, [trazido]);

  const carregarEnvios = useCallback(async (loja: string) => {
    try {
      const r = await fetch(`/api/ticketeria/lojas/${loja}/envios`, { cache: "no-store" });
      if (r.ok) setEnvios((await r.json()) as DadosDosEnvios);
    } catch { /* a lista de envios fica como estava */ }
  }, []);
  const lerPublico = useCallback(async (loja: string): Promise<PublicoDaLoja> => {
    const r = await fetch(`/api/ticketeria/lojas/${loja}/publico`, { cache: "no-store" });
    if (!r.ok) throw new Error(String(r.status));
    return (await r.json()) as PublicoDaLoja;
  }, []);
  const recarregarPublico = useCallback((loja: string) => lerPublico(loja).then(publico => setEstado(e => (e ? { ...e, publico } : e))).catch(() => undefined), [lerPublico]);

  useEffect(() => {
    if (!organizationId) return;
    let ativo = true;
    void (async () => {
      const supabase = createClient();
      const [{ data: loja, error }, { data: sessao }] = await Promise.all([clienteDaTicketeria(supabase).from("ticketeria_lojas").select("id, nome").eq("organization_id", organizationId).maybeSingle(), supabase.auth.getSession()]);
      if (!ativo) return;
      if (error) { setErro("Não foi possível carregar o público. Recarregue a página."); return; }
      if (!loja) { setSemLoja(true); return; }
      try {
        const [publico] = await Promise.all([lerPublico(loja.id), carregarEnvios(loja.id)]);
        if (ativo) { setErro(null); setEstado({ lojaId: loja.id, lojaNome: loja.nome, pessoa: sessao.session?.user.id ?? "", publico }); }
      } catch {
        if (ativo) setErro("Não foi possível carregar o público. Só quem edita a Ticketeria vê esta página.");
      }
    })();
    return () => { ativo = false; };
  }, [organizationId, carregarEnvios, lerPublico]);

  // ─── O e-mail da casa ───
  const guardarEmail = useCallback((email: RemetenteParaATela) => setEnvios(e => ({ ...e, email })), []);
  const limparEmail = () => { setErroDoEmail(null); setAvisoDoEmail(null); };
  async function assinarEmail() {
    setTrabalhandoEmail(true); limparEmail();
    const r = await chamarEmail(lojaId, "remetente/assinar", "POST");
    if (r.ok && r.dados.url) { window.location.assign(r.dados.url); return; }
    setErroDoEmail(r.ok ? "Não foi possível abrir o pagamento." : r.erro);
    setTrabalhandoEmail(false);
  }
  async function gerenciarAssinatura() {
    limparEmail();
    try {
      const r = await fetch("/api/stripe/portal", { method: "POST" });
      const d = (await r.json().catch(() => ({}))) as { url?: string };
      if (r.ok && d.url) { window.location.assign(d.url); return; }
    } catch { /* cai na mensagem abaixo */ }
    setErroDoEmail("Não foi possível abrir a gestão da assinatura agora. Tente de novo em instantes.");
  }
  const verificarDominio = useCallback(async (silencioso = false) => {
    if (!lojaId) return;
    if (!silencioso) { setTrabalhandoEmail(true); setErroDoEmail(null); setAvisoDoEmail(null); }
    const r = await chamarEmail(lojaId, "remetente/verificar", "POST");
    if (!silencioso) setTrabalhandoEmail(false);
    if (!r.ok) { if (!silencioso) setErroDoEmail(r.erro); return; }
    if (r.dados.remetente) {
      guardarEmail(r.dados.remetente);
      if (!silencioso) setAvisoDoEmail(r.dados.remetente.situacao === "verificado" ? "Domínio verificado. O e-mail já pode sair." : "Ainda não deu para confirmar: o provedor do domínio pode levar um tempo para valer. Tente de novo mais tarde.");
    }
  }, [lojaId, guardarEmail]);
  async function testeDoEmail() {
    setTrabalhandoEmail(true); limparEmail();
    const r = await chamarEmail(lojaId, "remetente/teste", "POST");
    setTrabalhandoEmail(false);
    if (r.ok) setAvisoDoEmail("Enviamos um teste para o seu e-mail."); else setErroDoEmail(r.erro);
  }

  // A volta do checkout do Stripe (?aba=email&assinatura=ok&session_id=…): confere o pagamento e ativa na hora; o endereço volta ao normal.
  useEffect(() => {
    if (!lojaId || typeof window === "undefined") return;
    const q = new URLSearchParams(window.location.search);
    if (q.get("aba") !== "email") return;
    const sessao = q.get("assinatura") === "ok" ? q.get("session_id") : null;
    const cancelada = q.get("assinatura") === "cancelada";
    window.history.replaceState(null, "", window.location.pathname);
    void (async () => {
      await Promise.resolve();
      setAbrirEmail(true);
      if (cancelada) { setAvisoDoEmail("O pagamento foi cancelado. Nada foi cobrado."); return; }
      if (!sessao) return;
      setTrabalhandoEmail(true);
      for (let tentativa = 0; tentativa < 4; tentativa++) {
        const r = await chamarEmail(lojaId, "remetente/confirmar", "POST", { session_id: sessao });
        if (r.ok) { if (r.dados.remetente) guardarEmail(r.dados.remetente); setAvisoDoEmail("Pagamento confirmado. Agora escolha o seu domínio."); break; }
        if (tentativa === 3) setErroDoEmail("Ainda não conseguimos confirmar o pagamento. Se você pagou, aguarde um instante e recarregue a página.");
        else await new Promise(ok => setTimeout(ok, 2500));
      }
      setTrabalhandoEmail(false);
    })();
  }, [lojaId, guardarEmail]);

  // Esperando o DNS: confere de tempos em tempos (a cada 30 s), sem ruído, com a página à vista.
  const aguardandoDns = envios.email.assinatura === "ativa" && envios.email.situacao === "aguardando_dns";
  useEffect(() => {
    if (!aguardandoDns) return;
    const timer = setInterval(() => { if (!document.hidden) void verificarDominio(true); }, 30_000);
    return () => clearInterval(timer);
  }, [aguardandoDns, verificarDominio]);

  // Enquanto um envio de e-mail está na fila ("enviando"), a lista se atualiza sozinha a cada 5 segundos.
  const enviandoEmail = envios.envios.some(e => e.canal === "email" && e.situacao === "enviando");
  useEffect(() => {
    if (!enviandoEmail || !lojaId) return;
    const timer = setInterval(() => { void carregarEnvios(lojaId); }, 5000);
    return () => clearInterval(timer);
  }, [enviandoEmail, lojaId, carregarEnvios]);

  // ─── O que a tela pede ───
  const acoes = useMemo<AcoesDoPublico>(() => {
    const base = `/api/ticketeria/lojas/${lojaId}`;
    const mandar = (caminho: string, corpo: unknown) => fetch(`${base}/${caminho}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });
    return {
      ...acoesDaMontagem(lojaId, organizationId ?? ""),
      async importar(corpo) {
        try {
          const r = await mandar("publico/importar", corpo);
          const d = (await r.json().catch(() => ({}))) as { novos?: number; ja_existiam?: number };
          if (!r.ok) return { erro: r.status === 413 ? "O arquivo é grande demais para uma vez só. Divida em partes menores." : r.status === 429 ? "Muitas tentativas seguidas. Espere um pouco." : "Não foi possível importar agora. Tente de novo em instantes." };
          await Promise.all([recarregarPublico(lojaId), carregarEnvios(lojaId)]);
          const novos = d.novos ?? 0, ja = d.ja_existiam ?? 0;
          return { aviso: `${novos === 0 ? "Nenhum contato novo" : `${novos.toLocaleString("pt-BR")} ${varios(novos, "contato novo importado", "contatos novos importados")}`}${ja ? `; ${ja.toLocaleString("pt-BR")} ${varios(ja, "já estava no Público e foi atualizado", "já estavam no Público e foram atualizados")}` : ""}` };
        } catch { return { erro: SEM_CONEXAO }; }
      },
      async enviar(d, teste) {
        try {
          const r = await mandar("envios", { ...d, teste });
          const c = (await r.json().catch(() => ({}))) as { error?: string; total?: number; limite?: number; motivo?: string; restante?: number; envio?: string; pessoas?: PessoaDoWhatsapp[] };
          if (!r.ok) return { erro: mensagemDoErroDoEnvio(c.error ?? "", c) };
          if (!teste) await carregarEnvios(lojaId);
          return { ok: true, ...(d.canal === "whatsapp" && c.envio ? { lista: { envio: c.envio, assunto: d.assunto, pessoas: c.pessoas ?? [] } } : {}) };
        } catch { return { erro: SEM_CONEXAO }; }
      },
      async previa(d) {
        const r = await mandar("envios/previa", { segmento: d.segmento, sessao_id: d.sessao_id, comparacao: d.comparacao, so_ultimo_ano: d.so_ultimo_ano }).catch(() => null);
        return r && r.ok ? ((await r.json()) as PreviaDoEnvio) : null;
      },
      async listaDoWhatsapp(envio) {
        const r = await fetch(`${base}/envios/${envio}/whatsapp`, { cache: "no-store" }).catch(() => null);
        return r && r.ok ? ((await r.json()) as { pessoas: PessoaDoWhatsapp[] }).pessoas : null;
      },
      async marcarEnviada(envio, pessoa) {
        const r = await mandar(`envios/${envio}/whatsapp`, { destinatario: pessoa }).catch(() => null);
        if (r?.ok) void carregarEnvios(lojaId);
        return Boolean(r?.ok);
      },
      async apagar(email) {
        const { error } = await clienteDaTicketeria(createClient()).rpc("fn_ticketeria_apagar_dados_da_pessoa", { p_loja: lojaId, p_email: email });
        if (error) return { erro: error.message.includes("sem_permissao") ? "Só quem edita a Ticketeria pode apagar os dados de alguém." : "Não foi possível apagar agora. Tente de novo em instantes." };
        await Promise.all([recarregarPublico(lojaId), carregarEnvios(lojaId)]);
        return { ok: true };
      },
      async mudarLimite(limite) {
        const r = await mandar("envios/limite", { limite }).catch(() => null);
        if (!r?.ok) return { erro: r ? "Não foi possível mudar o limite agora. Tente de novo em instantes." : SEM_CONEXAO };
        setEnvios(e => ({ ...e, limite_por_semana: limite }));
        return { ok: true };
      },
      async emComum(evento) {
        const r = await fetch(`${base}/publico/em-comum${evento ? `?evento=${evento}` : ""}`, { cache: "no-store" }).catch(() => null);
        return r && r.ok ? ((await r.json()) as DadosEmComum) : null;
      },
      async perguntarAIA(frase, r, montagem) {
        try {
          const x = await mandar("publico/chat", { frase, montagem, rascunho: r && { canal: r.canal, assunto: r.assunto, mensagem: r.mensagem, sessao: r.sessao, quem: r.segmento ? quemRecebe(r.segmento.rotulo) : "" } });
          return x.ok ? await x.json() : { aviso: "Não deu agora. Tente de novo." };
        } catch { return { aviso: SEM_CONEXAO }; }
      },
    };
  }, [lojaId, organizationId, carregarEnvios, recarregarPublico]);

  if (estado) {
    const bloqueio = envios.ligado && envios.email.pode_enviar ? null : !envios.ligado ? "O envio de e-mail ainda não está ligado. Fale com o suporte do Jards."
      : `${envios.email.assinatura !== "ativa" ? MOTIVOS_DO_REMETENTE.sem_assinatura : envios.email.situacao === "sem_dominio" ? MOTIVOS_DO_REMETENTE.sem_dominio : MOTIVOS_DO_REMETENTE.dominio_nao_verificado} Veja o bloco E-mail da casa.`;
    return (
      <div className="flex min-h-full flex-col">
        <PublicoPeloChat lojaId={estado.lojaId} lojaNome={estado.lojaNome} pessoa={estado.pessoa} origem={window.location.origin} publico={estado.publico} envios={envios} bloqueio={bloqueio} acoes={acoes} abrirEmail={abrirEmail} trazido={trazido}
          email={{
            ocupado: trabalhandoEmail, aviso: avisoDoEmail, erro: erroDoEmail, onAtivar: () => void assinarEmail(), onVerificar: () => void verificarDominio(), onGerenciar: () => void gerenciarAssinatura(), onTeste: () => void testeDoEmail(),
            salvarDominio: async d => {
              const r = await chamarEmail(lojaId, "remetente", "PUT", { dominio: d.dominio, endereco_local: d.endereco_local, nome_exibicao: d.nome_exibicao, responder_para: d.responder_para });
              if (!r.ok) return { erro: r.erro };
              if (r.dados.remetente) guardarEmail(r.dados.remetente);
              setAvisoDoEmail(null);
              return { ok: true };
            },
          }} />
      </div>
    );
  }
  return (
    <div className="flex min-h-full flex-col">
      <ListPageHeader title="Público" />
      {erro ? <p role="alert" className="mx-4 mt-4 rounded-xl border bg-white px-4 py-2.5 text-[0.75rem] text-[#B23B3B] md:mx-8" style={{ borderColor: "#B23B3B47" }}>{erro}</p>
        : semLoja ? <p className="mx-4 mt-5 rounded-xl border border-black/[.08] bg-white px-4 py-16 text-center text-[0.875rem] text-black/55 md:mx-8">Nenhum contato ainda</p>
        : <TelaCarregando rotulo="Carregando o público" />}
    </div>
  );
}
