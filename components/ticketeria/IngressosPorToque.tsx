"use client";

import { useState, type ReactNode } from "react";
import { FraseComLacunas, type Lacuna } from "@/components/ticketeria/FraseComLacunas";
import { FAZER_TOQUE, FOLHA, FecharNoCanto, Grupo, OPCAO, PassoComNumero, SOLTO } from "@/components/ticketeria/PecasDoToque";
import { ReguaDePreco } from "@/components/ticketeria/ReguaDePreco";
import type { QuadroDoEvento } from "@/lib/ticketeria/precificacao";
import { partesDoLote } from "@/lib/ticketeria/regua-de-preco";
import { executarNoCatalogo, type ResultadoDoCatalogo } from "@/components/ticketeria/acoes-do-catalogo";
import type { Marca } from "@/components/ticketeria/acoes-do-evento";
import type { DadosDoCatalogo, IngressoDoCatalogo, LoteDoCatalogo } from "@/components/ticketeria/CatalogoDoEvento";
import { NOME_PADRAO, ROTULO_DA_CATEGORIA, nomeDoProximoLote, podeTerMeia, precoParaMostrar, semPreco, situacaoDoLote } from "@/lib/ticketeria/catalogo";
import type { AcaoDoCatalogo, FocoDoCatalogo } from "@/lib/ticketeria/chat-dos-ingressos";
import type { CategoriaDoIngresso } from "@/lib/ticketeria/estados";
import { partesNoFuso } from "@/lib/ticketeria/eventos";
import { emCentavos, lerValorEmReais } from "@/lib/producao/dinheiro";
import { rotuloDoSetor, temVariasSalas } from "@/lib/ticketeria/salas";

// Os ingressos por toque (Luan, 24/12/2026): toca-se num ingresso ou num lote e ele abre ali, com mais e menos e escolhas à vista. O que existe muda com Desfazer;
// o ingresso novo é uma frase com lacunas. Quem grava é acoes-do-catalogo.ts, o mesmo do chat.

type Ambiente = {
  dados: DadosDoCatalogo; /** A previsão e as noites passadas, para a régua de preço. */ quadro: QuadroDoEvento | null; organizationId: string; eventoId: string; /** Gravou: a página lê de novo e mostra o Desfazer. */ aoFazer: (m: Marca) => void;
  /** Apagar um ingresso leva os lotes e os cupons: pergunta antes. */ aoConfirmar: (c: { tipo: "apagar-ingresso"; id: string; nome: string }) => void;
  /** Sem ela (na lista de eventos), não há "Pedir de outro jeito". */ aoConversar?: (foco: FocoDoCatalogo | null) => void; aoFechar: () => void;
};
const PAINEL = `painel-entra mt-2 space-y-3 px-3 py-3 sm:px-4 ${FOLHA}`;
const ERRO = "text-[0.75rem] text-[#B23B3B]";
const inteiro = (t: string) => { const n = t.replace(/\D/g, ""); return n ? Number(n) : null; };
const centavosDoCampo = (t: string) => { const r = lerValorEmReais(t); return r === null || r <= 0 ? null : emCentavos(r); };
const numero = (n: number) => n.toLocaleString("pt-BR");
const passoDosLugares = (n: number) => (n < 20 ? 1 : n < 100 ? 5 : 10);

function useGravar({ dados, organizationId, eventoId, aoFazer, aoConfirmar }: Ambiente) {
  const [ocupado, setOcupado] = useState(false), [erro, setErro] = useState<string | null>(null);
  async function gravar(a: AcaoDoCatalogo): Promise<boolean> {
    setOcupado(true);
    setErro(null);
    const r: ResultadoDoCatalogo = await executarNoCatalogo(a, dados, { organizationId, eventoId });
    setOcupado(false);
    if ("aviso" in r) { setErro(r.aviso); return false; }
    if ("confirmar" in r) { aoConfirmar(r.confirmar); return false; }
    aoFazer(r);
    return true;
  }
  return { ocupado, erro, gravar };
}
const Painel = ({ rotulo, aoFechar, children }: { rotulo: string; aoFechar: () => void; children: ReactNode }) => (
  <div role="group" aria-label={rotulo} onKeyDown={e => { if (e.key === "Escape") { e.stopPropagation(); aoFechar(); } }} className={`relative ${PAINEL} pr-12 sm:pr-14`}>{children}<div className="absolute right-1.5 top-0 max-sm:right-1"><FecharNoCanto aoFechar={aoFechar} /></div></div>
);

/** O lote aberto: preço e quantidade no mais e menos, fechar e reabrir a venda, apagar. `novo`: o lote seguinte do ingresso, que nasce como o último. */
export function LoteAberto({ lote, ingresso, novo = false, ...ambiente }: Ambiente & { lote: LoteDoCatalogo | null; ingresso: IngressoDoCatalogo; novo?: boolean }) {
  const { dados, quadro, aoConversar, aoFechar } = ambiente, { ocupado, erro, gravar } = useGravar(ambiente);
  const [hora] = useState(() => Date.now());
  const setor = dados.setores.find(s => s.id === ingresso.setor_id), fuso = dados.locais.find(l => l.id === setor?.local_id)?.fuso ?? "America/Sao_Paulo";
  const modelo = lote ?? dados.lotes.filter(l => l.ingresso_id === ingresso.id).sort((a, b) => a.ordem - b.ordem).at(-1) ?? null;
  const pago = !semPreco(ingresso.categoria), max = Math.max(1, setor?.lugares ?? 200_000);
  const [preco, setPreco] = useState(modelo?.preco_centavos || 5000), [quantidade, setQuantidade] = useState(Math.min(max, modelo?.quantidade ?? max));
  const mudouPreco = pago && (novo || preco !== lote?.preco_centavos), mudouQuantidade = novo || quantidade !== lote?.quantidade;
  const encerrado = lote ? situacaoDoLote(lote) === "encerrado" : false, proprios = lote ? dados.precos.filter(p => p.lote_id === lote.id).length : 0;
  const de = modelo?.preco_centavos || 5000, partes = quadro && lote ? partesDoLote(lote, dados, quadro.linhas, hora) : null;
  const quantos = dados.lotes.filter(l => l.ingresso_id === ingresso.id).length;
  const fazer = async () => {
    if (novo) { if (await gravar({ tipo: "novo-lote", ingresso: ingresso.id, nome: null, preco: pago ? preco : null, quantidade, inicio: null, fim: null })) aoFechar(); return; }
    if (lote) await gravar({ tipo: "mudar-lote", lote: lote.id, ...(mudouPreco ? { preco } : {}), ...(mudouQuantidade ? { quantidade } : {}) });
  };
  const agora = () => { const p = partesNoFuso(new Date().toISOString(), fuso); return { dia: p.dia, hora: p.hora }; };
  const nome = lote?.nome ?? nomeDoProximoLote(quantos);
  return (
    <Painel rotulo={`${ingresso.nome}, ${nome}`} aoFechar={aoFechar}>
      <p className="text-[0.8125rem] font-medium text-[#282525]">{ingresso.nome} · {nome}</p>
      {pago && <ReguaDePreco de={de} valor={preco} aoMudar={setPreco} partes={partes?.length ? partes : null} noites={(quadro?.noites ?? []).filter(n => n.setorId === ingresso.setor_id)} quantas={new Set(partes?.map(p => p.sessaoId)).size} desabilitado={ocupado} />}
      <div className="flex flex-wrap gap-x-8 gap-y-3">
        <PassoComNumero rotulo="Por sessão" unidade="lugares" valor={quantidade} passo={passoDosLugares(quantidade)} min={1} max={max} mostrar={numero} ler={inteiro} aoMudar={setQuantidade} />
      </div>
      {mudouPreco && proprios > 0 && <p className="text-[0.75rem] text-black/55">{proprios === 1 ? "A sessão com preço próprio não muda" : `As ${proprios} sessões com preço próprio não mudam`}</p>}
      <div className="flex flex-wrap items-center gap-x-1 gap-y-2">
        {(mudouPreco || mudouQuantidade) && <button type="button" disabled={ocupado} onClick={() => void fazer()} className={`${FAZER_TOQUE} mr-1`}>{novo ? `Criar o ${nome}` : `Mudar para ${[mudouPreco ? precoParaMostrar(preco) : null, mudouQuantidade ? `${numero(quantidade)} por sessão` : null].filter(Boolean).join(" e ")}`}</button>}
        {lote && (encerrado
          ? <button type="button" disabled={ocupado} onClick={() => void gravar({ tipo: "mudar-lote", lote: lote.id, fim: null })} className={SOLTO}>Vender de novo até a sessão</button>
          : <button type="button" disabled={ocupado} onClick={() => void gravar({ tipo: "mudar-lote", lote: lote.id, fim: agora() })} className={SOLTO}>Encerrar a venda agora</button>)}
        {lote && <button type="button" disabled={ocupado} onClick={() => void gravar({ tipo: "apagar-lote", lote: lote.id }).then(ok => { if (ok) aoFechar(); })} className={SOLTO}>Apagar</button>}
        {aoConversar && <button type="button" onClick={() => aoConversar(lote ? { tipo: "lote", id: lote.id } : { tipo: "ingresso", id: ingresso.id })} className={SOLTO}>Pedir de outro jeito</button>}
      </div>
      {erro && <p role="alert" className={ERRO}>{erro}</p>}
    </Painel>
  );
}

const SIM_NAO_MEIA = [{ v: true, r: "Com meia" }, { v: false, r: "Sem meia" }] as const, PUBLICO = [{ v: true, r: "Todos" }, { v: false, r: "Só a produção" }] as const;
/** O ingresso aberto: quantos por pedido, a meia e quem vê. Cada escolha vale na hora. */
export function IngressoAberto({ ingresso, aoNovoLote, ...ambiente }: Ambiente & { ingresso: IngressoDoCatalogo; aoNovoLote: () => void }) {
  const { dados, aoConversar, aoFechar } = ambiente, { ocupado, erro, gravar } = useGravar(ambiente);
  const [limite, setLimite] = useState(ingresso.limite_por_pedido), temMeia = dados.ingressos.some(i => i.meia_de === ingresso.id && !i.arquivado);
  return (
    <Painel rotulo={ingresso.nome} aoFechar={aoFechar}>
      <PassoComNumero rotulo="Por pedido" unidade="ingresso" valor={limite} passo={1} min={1} max={50} mostrar={numero} ler={inteiro} aoMudar={setLimite} />
      {limite !== ingresso.limite_por_pedido && <button type="button" disabled={ocupado} onClick={() => void gravar({ tipo: "mudar-ingresso", ingresso: ingresso.id, limite })} className={FAZER_TOQUE}>Mudar para até {limite} por pedido</button>}
      {podeTerMeia(ingresso.categoria) && <Grupo rotulo="Meia" opcoes={SIM_NAO_MEIA} valor={temMeia} desabilitado={ocupado} aoEscolher={v => { if (v !== temMeia) void gravar({ tipo: "mudar-ingresso", ingresso: ingresso.id, meia: v }); }} />}
      <Grupo rotulo="Quem vê" opcoes={PUBLICO} valor={ingresso.publico} desabilitado={ocupado} aoEscolher={v => { if (v !== ingresso.publico) void gravar({ tipo: "mudar-ingresso", ingresso: ingresso.id, publico: v }); }} />
      <div className="-ml-2 flex flex-wrap items-center gap-x-1">
        <button type="button" onClick={aoNovoLote} className={SOLTO}>Novo lote</button>
        <button type="button" disabled={ocupado} onClick={() => void gravar({ tipo: "apagar-ingresso", ingresso: ingresso.id })} className={SOLTO}>Apagar</button>
        {aoConversar && <button type="button" onClick={() => aoConversar({ tipo: "ingresso", id: ingresso.id })} className={SOLTO}>Pedir de outro jeito</button>}
      </div>
      {erro && <p role="alert" className={ERRO}>{erro}</p>}
    </Painel>
  );
}

const CATEGORIAS: readonly CategoriaDoIngresso[] = ["inteira", "social", "gratuito", "cortesia", "outra"];
/** O que se acrescenta a um evento que já vende, dito pelo que faz: quem está começando não sabe o que é "social" ou "cortesia". */
const ACRESCENTAR: readonly { c: CategoriaDoIngresso; nome: string; para: string }[] = [
  { c: "outra", nome: "Com outro nome", para: "VIP, camarote, estudante" }, { c: "social", nome: "Ingresso social", para: "Preço menor, com doação" },
  { c: "gratuito", nome: "Entrada gratuita", para: "Aparece no site e não custa nada" }, { c: "cortesia", nome: "Cortesia", para: "Não aparece no site, sua equipe entrega" },
];
const NA_FRASE: Partial<Record<CategoriaDoIngresso, string>> = { inteira: "a inteira", social: "o ingresso social", gratuito: "a entrada gratuita", cortesia: "a cortesia", outra: "outro ingresso" };
/** O ingresso novo numa frase: já vem pronta com o setor e os lugares dele, e a pessoa troca o que quiser. Quando todo setor já vende, pergunta antes o que acrescentar. */
export function NovoIngresso(ambiente: Ambiente) {
  const { dados, aoConversar, aoFechar } = ambiente, { ocupado, erro, gravar } = useGravar(ambiente);
  const usados = new Set(dados.sessoes.filter(s => !s.cancelada_em).map(s => s.local_id)), vivos = dados.setores.filter(s => !s.arquivado);
  const doEvento = vivos.filter(s => usados.has(s.local_id)), setores = doEvento.length ? doEvento : vivos;
  const [v, setV] = useState<Record<string, string>>(() => {
    const semInteira = setores.find(s => !dados.ingressos.some(i => i.setor_id === s.id && !i.arquivado));
    return { categoria: semInteira ? "inteira" : "", setor: (semInteira ?? setores[0])?.id ?? "", preco: "", quantidade: "", meia: "sim", nome: "" };
  });
  if (setores.length === 0) return <div className={PAINEL}><p className="text-[0.8125rem] text-[#282525]">O ingresso é de um setor, e o espaço ainda não tem nenhum. Crie os setores em Espaços.</p><button type="button" onClick={aoFechar} className={SOLTO}>Agora não</button></div>;
  if (!v.categoria) return (
    <Painel rotulo="Novo ingresso" aoFechar={aoFechar}>
      <p className="text-[0.8125rem] text-[#282525]">Que ingresso você quer acrescentar?</p>
      <div className="flex flex-wrap gap-2">{ACRESCENTAR.map(o => <button key={o.c} type="button" onClick={() => setV(x => ({ ...x, categoria: o.c }))} className={`${OPCAO} max-w-full py-2 text-left`}><span className="block">{o.nome}</span><span className="block text-[0.75rem] text-black/60">{o.para}</span></button>)}</div>
    </Painel>
  );
  const categoria = v.categoria as CategoriaDoIngresso, setor = setores.find(s => s.id === v.setor), pago = !semPreco(categoria);
  const preco = pago ? centavosDoCampo(v.preco) : null, quantidade = inteiro(v.quantidade) ?? setor?.lugares ?? null, espacos = new Set(setores.map(s => s.local_id)).size;
  const nomeDoSetor = (s: (typeof setores)[number]) => (espacos > 1 || temVariasSalas(dados.salas, s.local_id)
    ? rotuloDoSetor({ espaco: espacos > 1 ? dados.locais.find(l => l.id === s.local_id)?.nome : null, sala: dados.salas.find(x => x.id === s.sala_id)?.nome, setor: s.nome, variasSalas: temVariasSalas(dados.salas, s.local_id) }) : s.nome);
  const partes: (string | Lacuna)[] = [
    pago ? "Vender " : "Dar ", { chave: "categoria", rotulo: "Que ingresso", valor: v.categoria, vazio: "qual ingresso", mostrar: NA_FRASE[categoria], opcoes: CATEGORIAS.map(c => ({ value: c, label: ROTULO_DA_CATEGORIA[c] })) },
    ...(categoria === "outra" ? [" chamado ", { chave: "nome", rotulo: "Nome do ingresso", valor: v.nome, vazio: "que nome", opcoes: [], campo: { tipo: "texto", exemplo: "Camarote", max: 120 } } satisfies Lacuna] : []),
    " em ", { chave: "setor", rotulo: "Setor", valor: v.setor, vazio: "qual setor", opcoes: setores.map(s => ({ value: s.id, label: nomeDoSetor(s) })) },
    ...(pago ? [" por ", { chave: "preco", rotulo: "Preço em reais", valor: v.preco, vazio: "que preço", opcoes: ["30", "50", "80", "120"].map(p => ({ value: p, label: `R$ ${p}` })), campo: { tipo: "dinheiro", exemplo: "50", max: 10 } } satisfies Lacuna] : []),
    ", ", { chave: "quantidade", rotulo: "Quantos por sessão", valor: quantidade ? String(quantidade) : "", vazio: "quantos", opcoes: [], campo: { tipo: "numero", max: 7 } }, " por sessão",
    ...(podeTerMeia(categoria) ? [", ", { chave: "meia", rotulo: "Meia-entrada", valor: v.meia, vazio: "com meia?", opcoes: [{ value: "sim", label: "com meia" }, { value: "nao", label: "sem meia" }] } satisfies Lacuna] : []),
  ];
  const falta = pago && !preco ? "Falta o preço" : categoria === "outra" && !v.nome.trim() ? "Falta o nome" : !setor || !quantidade ? "Falta o setor" : quantidade > setor.lugares ? `${setor.nome} tem ${numero(setor.lugares)} lugares` : null;
  const criar = async () => { if (await gravar({ tipo: "novo-ingresso", setor: v.setor, categoria, nome: categoria === "outra" ? v.nome.trim() : NOME_PADRAO[categoria], preco, quantidade, meia: podeTerMeia(categoria) && v.meia === "sim", limite: null })) aoFechar(); };
  return (
    <Painel rotulo="Novo ingresso" aoFechar={aoFechar}>
      <FraseComLacunas partes={partes} travada={ocupado} aoMudar={(chave, valor) => setV(x => ({ ...x, [chave]: valor, ...(chave === "setor" ? { quantidade: "" } : {}) }))} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={ocupado || falta !== null} onClick={() => void criar()} className={FAZER_TOQUE}>{falta ?? "Criar o ingresso"}</button>
        {aoConversar && <button type="button" onClick={() => aoConversar(null)} className={SOLTO}>Pedir de outro jeito</button>}
      </div>
      {erro && <p role="alert" className={ERRO}>{erro}</p>}
    </Painel>
  );
}
