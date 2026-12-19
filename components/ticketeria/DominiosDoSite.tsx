"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, Check, Copy, Globe, MoreHorizontal, Search } from "lucide-react";
import { TopSheet } from "@/components/ui/TopSheet";
import { Aviso, CAMPO, ROTULO } from "@/components/ticketeria/FolhasDosEventos";
import { useDeleteConfirm } from "@/contexts/DeleteConfirmContext";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { dataCurta, nomeDoEndereco, PRECO_DO_COM_CENTAVOS, precoEmReais, rotuloDaCompra } from "@/lib/ticketeria/dominio-compra";
import type { SituacaoDaCompraDeDominio, SituacaoDoDominio } from "@/lib/ticketeria/estados";
import { lerDominio, registrosDeDns, type RegistroDeDns } from "@/lib/ticketeria/site";

// O domínio do site (Loja online), desenho aprovado pelo dono em 17/12/2026 (canvas "Domínio do site — compra"):
//   - sem endereço: um cartão com "Escolher um endereço" (o Jards compra um .com por R$ 67 por ano) e "Já tenho um domínio";
//   - comprado pelo Jards: o endereço, se está no ar, quando renova e, em "⋯", parar ou retomar a renovação;
//   - domínio próprio: o caminho de antes (os dois registros no DNS, conferir, tirar).
// Só o admin da organização compra (é cobrança no cartão da assinatura).

type Dominio = { id: string; dominio: string; situacao: SituacaoDoDominio; token_verificacao: string; erro: string | null; conferido_em: string | null; compra_id: string | null };
type Compra = { id: string; dominio: string; situacao: SituacaoDaCompraDeDominio; preco_centavos: number; expira_em: string | null; renovar: boolean; renovacao_tentativas: number; created_at?: string };

const BOTAO = "inline-flex h-9 items-center gap-1.5 rounded-xl border border-black/[.12] bg-white px-3 text-[0.75rem] font-normal text-black/60 transition hover:bg-black/[.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] disabled:opacity-50";
const PRINCIPAL = "inline-flex h-10 items-center gap-2 rounded-xl bg-[#6450D2] px-4 text-[0.75rem] font-normal text-white transition hover:bg-[#5342BA] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] disabled:opacity-50";
const TEXTO = "rounded-xl px-1 py-1 text-[0.75rem] font-normal text-black/55 underline underline-offset-2 transition hover:text-black/75 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";
const CANCELAR = "rounded-xl px-4 py-2.5 text-[0.75rem] font-normal text-black/35 transition hover:text-black/55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";
const CARTAO = "rounded-xl border bg-white";
const BORDA = { borderColor: "rgba(13,13,13,.08)" };
const ROTULO_DA_SITUACAO: Record<SituacaoDoDominio, string> = { aguardando: "Aguardando o DNS", verificando: "Conferindo", ativo: "No ar", erro: "Com problema" };
const VIVAS: SituacaoDaCompraDeDominio[] = ["cobrando", "registrando", "ativo"];

type RespostaDaApi = { ok: boolean; status: number; dados: Record<string, unknown> };

async function chamar(url: string, metodo: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", corpo?: object): Promise<RespostaDaApi> {
  const resposta = await fetch(url, { method: metodo, headers: corpo ? { "content-type": "application/json" } : undefined, body: corpo ? JSON.stringify(corpo) : undefined });
  return { ok: resposta.ok, status: resposta.status, dados: (await resposta.json().catch(() => ({}))) as Record<string, unknown> };
}

const mensagemDeErro = (dados: Record<string, unknown>, padrao: string) => (typeof dados.mensagem === "string" ? dados.mensagem : typeof dados.error === "string" && dados.error.includes(" ") ? dados.error : padrao);

function Copiar({ valor }: { valor: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <button type="button" aria-label={`Copiar ${valor}`} onClick={() => { void navigator.clipboard.writeText(valor).then(() => setCopiado(true)); }} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-black/45 transition hover:bg-black/[.05] focus-visible:outline-2 focus-visible:outline-[#7259B5]">
      {copiado ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
    </button>
  );
}

/** Os dois registros que a pessoa cria no DNS do domínio dela (quem registrou o domínio: Registro.br, GoDaddy, Hostinger, Cloudflare...). */
function RegistrosDeDns({ registros }: { registros: RegistroDeDns[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border bg-white" style={{ borderColor: "rgba(13,13,13,.1)" }}>
      <table className="w-full min-w-[34rem] border-collapse text-left">
        <caption className="sr-only">Registros para criar no DNS do domínio</caption>
        <thead><tr className="border-b border-black/[.06]">{["Para que serve", "Tipo", "Nome (host)", "Valor"].map(titulo => <th key={titulo} scope="col" className="px-3 py-2 text-[0.625rem] font-normal uppercase tracking-[.08em] text-black/45">{titulo}</th>)}</tr></thead>
        <tbody>
          {registros.map(registro => (
            <tr key={`${registro.tipo}-${registro.nome}`} className="border-b border-black/[.06] last:border-b-0">
              <td className="px-3 py-2 text-[0.75rem] text-black/60">{registro.para === "apontar" ? "Apontar o domínio para o Jards" : "Provar que o domínio é seu"}</td>
              <td className="px-3 py-2 text-[0.8125rem] font-normal text-[#282525]">{registro.tipo}</td>
              <td className="px-3 py-2 font-mono text-[0.75rem] text-[#282525]"><span className="inline-flex items-center gap-1">{registro.nome}{registro.nome.startsWith("@") ? null : <Copiar valor={registro.nome} />}</span></td>
              <td className="px-3 py-2 font-mono text-[0.75rem] text-[#282525]"><span className="inline-flex items-center gap-1 break-all">{registro.valor}<Copiar valor={registro.valor} /></span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Resultado = { dominio: string; livre: boolean; preco_centavos: number };

/** A folha "Escolher um endereço": procura o nome, mostra os .com livres e confirma a compra. */
function EscolherEnderecoSheet({ siteId, nomeSugerido, onClose, onComprado }: { siteId: string; nomeSugerido: string; onClose: () => void; onComprado: () => void }) {
  const [nome, setNome] = useState(nomeDoEndereco(nomeSugerido) ?? "");
  const [resultados, setResultados] = useState<Resultado[] | null>(null);
  const [procurando, setProcurando] = useState(!!nomeDoEndereco(nomeSugerido));
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const [comprando, setComprando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const buscar = useCallback(async (texto: string) => {
    const { ok, dados } = await chamar(`/api/ticketeria/sites/${siteId}/dominio/busca?nome=${encodeURIComponent(texto)}`, "GET");
    setProcurando(false);
    if (!ok) { setErro(mensagemDeErro(dados, "Não foi possível procurar agora. Tente de novo.")); setResultados(null); return; }
    setResultados((dados.resultados as Resultado[]) ?? []);
  }, [siteId]);

  function procurar(texto: string) {
    if (!nomeDoEndereco(texto)) { setErro("Escreva o nome do site com pelo menos 2 letras."); return; }
    setProcurando(true);
    setErro(null);
    void buscar(texto);
  }

  // Procura sozinha pelo nome do site quando a folha abre (o "procurando" já nasce ligado).
  const inicial = useRef(nomeDoEndereco(nomeSugerido));
  useEffect(() => {
    const texto = inicial.current;
    inicial.current = null;
    if (texto) void buscar(texto);
  }, [buscar]);

  async function comprar() {
    if (!escolhido) return;
    setComprando(true);
    setErro(null);
    const { ok, dados } = await chamar(`/api/ticketeria/sites/${siteId}/dominio/compra`, "POST", { dominio: escolhido });
    if (ok && typeof dados.url === "string") { window.location.href = dados.url; return; }
    setComprando(false);
    if (!ok) { setErro(mensagemDeErro(dados, "Não foi possível fazer a compra agora. Nada foi cobrado. Tente de novo.")); return; }
    onComprado();
  }

  if (escolhido) {
    return (
      <TopSheet titulo={escolhido} etiqueta="Confirmar a compra" onClose={onClose} footer={fechar => (
        <>
          <button type="button" onClick={() => { setEscolhido(null); setErro(null); }} disabled={comprando} className="mr-auto rounded-xl px-2 py-2.5 text-[0.75rem] font-normal text-black/55 transition hover:text-black/75 focus-visible:outline-2 focus-visible:outline-[#7259B5] disabled:opacity-50">← Outros nomes</button>
          <button type="button" onClick={fechar} disabled={comprando} className={CANCELAR}>Cancelar</button>
          <button type="button" onClick={() => void comprar()} disabled={comprando} className={PRINCIPAL}>{comprando ? "Comprando…" : "Comprar e pôr no ar"}</button>
        </>
      )}>
        <div className="space-y-4">
          {erro && <Aviso texto={erro} />}
          <dl className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-4 gap-y-3 rounded-xl border bg-white p-4 text-[0.8125rem]" style={BORDA}>
            <dt className="text-black/55">Hoje</dt>
            <dd className="text-[1.125rem] font-medium text-[#282525]">{precoEmReais(PRECO_DO_COM_CENTAVOS)}</dd>
            <dt className="text-black/55">Renovação</dt>
            <dd className="text-[#282525]">{precoEmReais(PRECO_DO_COM_CENTAVOS)} por ano, cobrada sozinha um mês antes de vencer</dd>
            <dt className="text-black/55">Pagamento</dt>
            <dd className="text-[#282525]">No cartão da assinatura</dd>
            <dt className="text-black/55">No ar</dt>
            <dd className="text-[#282525]">Em poucos minutos, com https</dd>
          </dl>
          <p className="text-[0.75rem] leading-relaxed text-black/55">Se você sair do Jards, o domínio vai com você.</p>
        </div>
      </TopSheet>
    );
  }

  return (
    <TopSheet titulo="Escolher um endereço" etiqueta="Domínio do site" onClose={onClose} footer={fechar => <button type="button" onClick={fechar} className={CANCELAR}>Cancelar</button>}>
      <div className="space-y-4">
        <form onSubmit={event => { event.preventDefault(); procurar(nome); }}>
          <label htmlFor="nome-do-endereco" className={ROTULO}>Nome do site</label>
          <div className="flex gap-2">
            <input id="nome-do-endereco" className={CAMPO} value={nome} onChange={event => setNome(event.target.value)} placeholder="casalumiar" autoComplete="off" autoFocus disabled={procurando} />
            <button type="submit" disabled={procurando} className={BOTAO} aria-label="Procurar"><Search size={13} aria-hidden="true" /> {procurando ? "Procurando…" : "Procurar"}</button>
          </div>
        </form>
        {erro && <Aviso texto={erro} />}
        {procurando && !resultados && <div className="h-28 rounded-xl border bg-black/[.02] motion-safe:animate-pulse" style={BORDA} />}
        {resultados && (
          <ul className="space-y-2" aria-label="Endereços">
            {resultados.map(r => (
              <li key={r.dominio} className={`flex items-center gap-3 rounded-xl border px-4 py-3 ${r.livre ? "bg-white" : "bg-black/[.02]"}`} style={BORDA}>
                <div className="min-w-0 flex-1">
                  <p className={`break-all text-[0.875rem] ${r.livre ? "font-medium text-[#282525]" : "text-black/45 line-through"}`}>{r.dominio}</p>
                  <p className="mt-0.5 text-[0.75rem] text-black/55">{r.livre ? `${precoEmReais(r.preco_centavos)} por ano · mesmo preço todo ano` : "Já tem dono"}</p>
                </div>
                {r.livre && <button type="button" onClick={() => setEscolhido(r.dominio)} className={BOTAO}>Escolher</button>}
              </li>
            ))}
            {resultados.length > 0 && !resultados.some(r => r.livre) && <li className="px-1 text-[0.75rem] text-black/55">Nenhum livre com esse nome. Tente outro, como o nome da casa com a cidade.</li>}
          </ul>
        )}
      </div>
    </TopSheet>
  );
}

/** A folha "Já tenho um domínio": cadastra o domínio próprio; os registros de DNS aparecem no cartão do domínio. */
function JaTenhoDominioSheet({ siteId, onClose, onLigado }: { siteId: string; onClose: () => void; onLigado: (id: string, registros: RegistroDeDns[]) => void }) {
  const [dominio, setDominio] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function ligar(fechar: () => void) {
    const leitura = lerDominio(dominio);
    if (!leitura.ok) { setErro(leitura.erro); return; }
    setSalvando(true);
    setErro(null);
    const { ok, dados } = await chamar(`/api/ticketeria/sites/${siteId}/dominio`, "POST", { dominio: leitura.dominio });
    setSalvando(false);
    if (!ok) { setErro(mensagemDeErro(dados, "Não foi possível ligar o domínio. Tente de novo.")); return; }
    onLigado(String(dados.id), (dados.registros as RegistroDeDns[]) ?? []);
    fechar();
  }

  return (
    <TopSheet titulo="Já tenho um domínio" etiqueta="Domínio do site" onClose={onClose} footer={fechar => (
      <>
        <button type="button" onClick={fechar} disabled={salvando} className={CANCELAR}>Cancelar</button>
        <button type="button" onClick={() => void ligar(fechar)} disabled={salvando} className={PRINCIPAL}>{salvando ? "Ligando…" : "Ligar ao site"}</button>
      </>
    )}>
      <form className="space-y-3" onSubmit={event => event.preventDefault()}>
        {erro && <Aviso texto={erro} />}
        <div>
          <label htmlFor="dominio-proprio" className={ROTULO}>Seu domínio</label>
          <input id="dominio-proprio" className={CAMPO} value={dominio} onChange={event => setDominio(event.target.value)} placeholder="www.casa.com.br" autoComplete="off" autoFocus disabled={salvando} />
        </div>
        <p className="text-[0.75rem] leading-relaxed text-black/55">Depois você cria dois registros no DNS dele, onde registrou o domínio (Registro.br, GoDaddy, Hostinger…). O Jards mostra quais.</p>
      </form>
    </TopSheet>
  );
}

/** O cartão do domínio comprado pelo Jards: a caminho, no ar ou com problema, e o "⋯" para a renovação. */
function CartaoDaCompra({ compra, dominio, podeComprar, onRenovar }: { compra: Compra; dominio: Dominio | undefined; podeComprar: boolean; onRenovar: (renovar: boolean) => void }) {
  const [menu, setMenu] = useState(false);
  const noAr = compra.situacao === "ativo" && dominio?.situacao === "ativo";
  const aCaminho = compra.situacao === "cobrando" || compra.situacao === "registrando" || (compra.situacao === "ativo" && !noAr);
  const linha = compra.situacao === "ativo" && !noAr ? "Comprado. Ligando ao site: leva alguns minutos." : rotuloDaCompra(compra);
  return (
    <section aria-labelledby="dominio-comprado" className={`${CARTAO} flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4`} style={BORDA}>
      <div className="min-w-0 flex-1 basis-64">
        <p className={`mb-1 flex items-center gap-2 text-[0.75rem] ${noAr ? "text-[#1F7A33]" : aCaminho ? "text-[#8A5A0B]" : "text-black/50"}`}>
          <span aria-hidden="true" className={`h-2 w-2 rounded-full ${noAr ? "bg-[#2E8932]" : aCaminho ? "bg-[#D9A23A]" : "bg-black/25"}`} />
          {noAr ? "No ar" : aCaminho ? "A caminho" : "Fora do ar"}
        </p>
        <h3 id="dominio-comprado" className="break-all text-[1.125rem] font-medium text-[#282525]">{compra.dominio}</h3>
        <p className={`mt-1 text-[0.75rem] ${compra.renovacao_tentativas > 0 ? "text-[#B07A14]" : "text-black/55"}`}>{linha}</p>
      </div>
      <div className="relative flex flex-wrap gap-2">
        {noAr && <a href={`https://${compra.dominio}`} target="_blank" rel="noopener noreferrer" className={BOTAO}>Abrir o site <ArrowUpRight size={13} aria-hidden="true" /></a>}
        {podeComprar && compra.situacao === "ativo" && (
          <>
            <button type="button" aria-label="Mais opções do domínio" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(aberto => !aberto)} className={`${BOTAO} w-9 justify-center px-0`}><MoreHorizontal size={15} aria-hidden="true" /></button>
            {menu && (
              <div role="menu" className="absolute right-0 top-11 z-10 min-w-[13rem] rounded-xl border bg-white p-1 shadow-[0_8px_24px_rgba(13,13,13,.12)]" style={BORDA}>
                <button type="button" role="menuitem" onClick={() => { setMenu(false); onRenovar(!compra.renovar); }} className="block w-full rounded-lg px-3 py-2 text-left text-[0.8125rem] text-[#282525] transition hover:bg-black/[.04] focus-visible:outline-2 focus-visible:outline-[#7259B5]">
                  {compra.renovar ? "Parar a renovação" : "Retomar a renovação"}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}

/** O domínio do site: comprar um .com pelo Jards, ligar um domínio próprio, e o estado de cada um. */
export function DominiosDoSite({ siteId, podeEditar, podeComprar, nomeDoSite }: { siteId: string; podeEditar: boolean; podeComprar: boolean; nomeDoSite: string }) {
  const { confirmDelete } = useDeleteConfirm();
  const [dominios, setDominios] = useState<Dominio[] | null>(null);
  const [compras, setCompras] = useState<Compra[]>([]);
  const [folha, setFolha] = useState<"comprar" | "ja-tenho" | null>(null);
  const [conferindo, setConferindo] = useState<string | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);
  const [apontar, setApontar] = useState<Record<string, RegistroDeDns[]>>({});
  const [pendencias, setPendencias] = useState<Record<string, string[]>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [recenteId, setRecenteId] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);
  const recarregar = () => setVersao(atual => atual + 1);

  useEffect(() => {
    let ativo = true;
    void (async () => {
      const t = clienteDaTicketeria(createClient());
      const [d, c] = await Promise.all([
        t.from("ticketeria_site_dominios").select("id, dominio, situacao, token_verificacao, erro, conferido_em, compra_id").eq("site_id", siteId).order("created_at"),
        t.from("ticketeria_dominio_compras").select("id, dominio, situacao, preco_centavos, expira_em, renovar, renovacao_tentativas, created_at").eq("site_id", siteId).order("created_at", { ascending: false }).limit(5),
      ]);
      if (!ativo) return;
      setDominios((d.data ?? []) as Dominio[]);
      const lidas = (c.data ?? []) as Compra[];
      setCompras(lidas);
      // A compra que falhou ou venceu nos últimos 7 dias ganha um aviso (quando não há outra viva).
      const umaSemana = Date.now() - 7 * 86_400_000;
      setRecenteId(lidas.find(x => (x.situacao === "falhou" || x.situacao === "expirado") && x.created_at && new Date(x.created_at).getTime() > umaSemana)?.id ?? null);
      if (d.error) setErro("Não foi possível carregar os domínios. Recarregue a página.");
    })();
    return () => { ativo = false; };
  }, [siteId, versao]);

  // A volta do pagamento da Stripe (?dominio_compra=<id>, com &cancelado=1 se a pessoa desistiu): leva a compra adiante e limpa o endereço.
  useEffect(() => {
    const parametros = new URLSearchParams(window.location.search);
    const id = parametros.get("dominio_compra");
    if (!id) return;
    const desistir = parametros.get("cancelado") === "1";
    parametros.delete("dominio_compra");
    parametros.delete("cancelado");
    const resto = parametros.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${resto ? `?${resto}` : ""}`);
    void chamar(`/api/ticketeria/sites/${siteId}/dominio/compra`, "PUT", { id, desistir }).then(() => {
      if (desistir) setAviso("O pagamento não foi concluído. Nada foi cobrado.");
      recarregar();
    });
  }, [siteId]);

  const viva = compras.find(c => VIVAS.includes(c.situacao));
  const dominioDaCompra = viva ? dominios?.find(d => d.compra_id === viva.id) : undefined;
  const recente = !viva && recenteId ? compras.find(c => c.id === recenteId) : undefined;
  const proprios = (dominios ?? []).filter(d => !d.compra_id);

  // Enquanto a compra anda (pagamento, pedido na Vercel, DNS), confere a cada 8 segundos por até 2 minutos; depois a rodada do servidor segue.
  const emAndamento = !!viva && (viva.situacao === "registrando" || (viva.situacao === "ativo" && dominioDaCompra?.situacao !== "ativo"));
  const idEmAndamento = emAndamento ? viva?.id ?? null : null;
  const vezes = useRef<Record<string, number>>({});
  useEffect(() => {
    if (!idEmAndamento) return;
    const relogio = window.setInterval(() => {
      const feitas = (vezes.current[idEmAndamento] ?? 0) + 1;
      vezes.current[idEmAndamento] = feitas;
      if (feitas > 15) { window.clearInterval(relogio); return; }
      void chamar(`/api/ticketeria/sites/${siteId}/dominio/compra`, "PUT", { id: idEmAndamento }).then(recarregar);
    }, 8000);
    return () => window.clearInterval(relogio);
  }, [idEmAndamento, siteId]);

  async function conferir(dominio: Dominio) {
    setConferindo(dominio.id);
    setErro(null);
    const { ok, dados } = await chamar(`/api/ticketeria/sites/${siteId}/dominio`, "PUT", { id: dominio.id });
    setConferindo(null);
    if (!ok) { setErro(mensagemDeErro(dados, "Não foi possível conferir agora. Tente de novo.")); return; }
    setApontar(atual => ({ ...atual, [dominio.id]: (dados.registros as RegistroDeDns[]) ?? [] }));
    setPendencias(atual => ({ ...atual, [dominio.id]: (dados.pendencias as string[]) ?? [] }));
    recarregar();
  }

  function remover(dominio: Dominio) {
    confirmDelete({
      title: "Tirar o domínio do site?",
      description: `O site deixa de abrir em ${dominio.dominio}. Quem acessar vai ver "não encontrado" até o domínio ser ligado a outro site.`,
      confirmLabel: "Tirar", pendingLabel: "Tirando…", illustration: false,
      onConfirm: async () => {
        const { ok, dados } = await chamar(`/api/ticketeria/sites/${siteId}/dominio`, "DELETE", { id: dominio.id });
        if (!ok) throw new Error(mensagemDeErro(dados, "Não foi possível tirar o domínio."));
        recarregar();
      },
    });
  }

  async function mudarRenovacao(compra: Compra, renovar: boolean) {
    const salvar = async () => {
      const { ok, dados } = await chamar(`/api/ticketeria/sites/${siteId}/dominio/compra`, "PATCH", { id: compra.id, renovar });
      if (!ok) throw new Error(mensagemDeErro(dados, "Não foi possível salvar. Tente de novo."));
      recarregar();
    };
    if (renovar) { await salvar().catch((e: Error) => setErro(e.message)); return; }
    confirmDelete({
      title: `Parar a renovação de ${compra.dominio}?`,
      description: compra.expira_em ? `O site continua no ar até ${dataCurta(compra.expira_em)}. Depois o domínio vence e o site deixa de abrir nele. Dá para retomar antes disso.` : "O domínio vence no fim do período pago e o site deixa de abrir nele.",
      confirmLabel: "Parar a renovação", pendingLabel: "Salvando…", illustration: false,
      onConfirm: salvar,
    });
  }

  return (
    <section aria-labelledby="dominios-do-site" className="mt-10 max-w-2xl">
      <h2 id="dominios-do-site" className="mb-3 text-[0.625rem] font-normal uppercase tracking-[.08em] text-black/45">Domínio do site</h2>
      {erro && <p role="alert" className="mb-3 rounded-xl border bg-white px-4 py-2.5 text-[0.75rem] text-[#B23B3B]" style={{ borderColor: "#B23B3B47" }}>{erro}</p>}
      {aviso && <p role="status" className="mb-3 rounded-xl border bg-white px-4 py-2.5 text-[0.75rem] text-black/60" style={BORDA}>{aviso}</p>}
      {recente && <p role="status" className="mb-3 rounded-xl border bg-white px-4 py-2.5 text-[0.75rem] text-[#B07A14]" style={BORDA}>{recente.dominio}: {rotuloDaCompra(recente)}</p>}

      {dominios === null ? (
        <div className="h-24 rounded-xl border bg-black/[.02] motion-safe:animate-pulse" style={BORDA} />
      ) : (
        <div className="space-y-3">
          {viva && <CartaoDaCompra compra={viva} dominio={dominioDaCompra} podeComprar={podeComprar} onRenovar={renovar => void mudarRenovacao(viva, renovar)} />}

          {!viva && proprios.length === 0 && (
            <section className={`${CARTAO} flex flex-wrap items-center gap-x-6 gap-y-4 px-5 py-5`} style={BORDA}>
              <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#F3F0FC] text-[#6450D2]"><Globe size={22} /></span>
              <div className="min-w-0 flex-1 basis-60">
                <p className="text-[0.875rem] font-medium text-[#282525]">O site ainda não tem endereço</p>
                <p className="mt-0.5 text-[0.75rem] leading-relaxed text-black/55">Escolha um nome, como {nomeDoEndereco(nomeDoSite) ?? "suacasa"}.com. O Jards compra, liga ao site e renova todo ano.</p>
                {podeEditar && !podeComprar && <p className="mt-1 text-[0.6875rem] text-black/45">Só quem administra a organização compra o domínio.</p>}
              </div>
              {podeEditar && (
                <div className="flex flex-wrap items-center gap-3">
                  {podeComprar && <button type="button" onClick={() => setFolha("comprar")} className={PRINCIPAL}>Escolher um endereço</button>}
                  <button type="button" onClick={() => setFolha("ja-tenho")} className={TEXTO}>Já tenho um domínio</button>
                </div>
              )}
            </section>
          )}

          {proprios.map(dominio => (
            <div key={dominio.id} className={CARTAO} style={BORDA}>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="truncate text-[0.8125rem] font-normal text-[#282525]">{dominio.dominio}</p>
                  <p className="text-[0.6875rem] text-black/45">{ROTULO_DA_SITUACAO[dominio.situacao]}{dominio.conferido_em ? ` · conferido em ${dominio.conferido_em.slice(8, 10)}/${dominio.conferido_em.slice(5, 7)}` : ""}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {dominio.situacao === "ativo" && <a href={`https://${dominio.dominio}`} target="_blank" rel="noopener noreferrer" className={BOTAO}>Abrir o site <ArrowUpRight size={13} aria-hidden="true" /></a>}
                  {dominio.situacao !== "ativo" && <button type="button" onClick={() => setAberto(atual => (atual === dominio.id ? null : dominio.id))} aria-expanded={aberto === dominio.id} className={BOTAO}>{aberto === dominio.id ? "Esconder os registros" : "Ver os registros"}</button>}
                  {podeEditar && dominio.situacao !== "ativo" && <button type="button" onClick={() => void conferir(dominio)} disabled={conferindo === dominio.id} className={BOTAO}>{conferindo === dominio.id ? "Conferindo…" : "Conferir agora"}</button>}
                  {podeEditar && <button type="button" onClick={() => remover(dominio)} className={BOTAO}>Tirar</button>}
                </div>
              </div>
              {(pendencias[dominio.id]?.length ?? 0) > 0 && (
                <ul className="space-y-1 border-t px-4 py-3" style={{ borderColor: "rgba(13,13,13,.06)" }} aria-label="O que falta">
                  {pendencias[dominio.id].map(item => <li key={item} className="text-[0.75rem] text-[#B07A14]">{item}</li>)}
                </ul>
              )}
              {aberto === dominio.id && dominio.situacao !== "ativo" && (
                <div className="space-y-2 border-t px-4 py-3" style={{ borderColor: "rgba(13,13,13,.06)" }}>
                  <p className="text-[0.75rem] text-black/55">Crie estes dois registros no DNS de {dominio.dominio}. Depois clique em Conferir. O DNS pode levar de alguns minutos a algumas horas para atualizar.</p>
                  <RegistrosDeDns registros={apontar[dominio.id] ?? registrosDeDns(dominio.dominio, dominio.token_verificacao)} />
                </div>
              )}
            </div>
          ))}

          {!viva && proprios.length > 0 && podeEditar && (
            <div className="flex flex-wrap gap-4 px-1">
              {podeComprar && <button type="button" onClick={() => setFolha("comprar")} className={TEXTO}>Comprar um endereço .com</button>}
              <button type="button" onClick={() => setFolha("ja-tenho")} className={TEXTO}>Ligar outro domínio</button>
            </div>
          )}

          {!viva && proprios.length === 0 && <p className="px-1 text-[0.6875rem] text-black/45">Sem endereço, só você vê o site, pela prévia.</p>}
        </div>
      )}

      {folha === "comprar" && <EscolherEnderecoSheet siteId={siteId} nomeSugerido={nomeDoSite} onClose={() => setFolha(null)} onComprado={() => { setFolha(null); recarregar(); }} />}
      {folha === "ja-tenho" && <JaTenhoDominioSheet siteId={siteId} onClose={() => setFolha(null)} onLigado={(id, registros) => { setApontar(atual => ({ ...atual, [id]: registros })); setAberto(id); recarregar(); }} />}
    </section>
  );
}
