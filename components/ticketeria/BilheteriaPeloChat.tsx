"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { ListPageHeader, PrimaryListAction } from "@/components/list/ListPagePrimitives";
import { BilheteirosDaLoja, CadastroDeBilheteiros, EnderecoDaBilheteria } from "@/components/ticketeria/BilheteirosView";
import { ChatDaTela, type Marca } from "@/components/ticketeria/ChatDaTela";
import { usePecasDePedidos } from "@/components/ticketeria/PecasDePedidos";
import { TelaMontavel, idNaTela } from "@/components/ticketeria/TelaMontavel";
import { useReescrita, type PerguntarATela } from "@/components/ticketeria/useReescrita";
import { irPara, useTelaPeloChat } from "@/components/ticketeria/useTelaPeloChat";
import { lerNovoBilheteiro, type BilheteiroParaLista } from "@/lib/ticketeria/bilheteria";
import { entenderNaBilheteria, type EntendidoNaBilheteria, type PessoaNova } from "@/lib/ticketeria/chat-da-bilheteria";
import { acharPorNome, juntarNomes } from "@/lib/ticketeria/chat-de-tela";
import type { Duvida } from "@/lib/ticketeria/duvida-do-chat";
import { TELA_DA_BILHETERIA as TELA, entenderMontagem, idDoItem, temPecaDePedidos } from "@/lib/ticketeria/montagem";
import type { AcoesDaMontagem } from "@/lib/ticketeria/paineis-cliente";
import { CONTEUDO } from "@/components/ticketeria/EstiloDaTela";
import { TelaCarregando } from "@/components/ticketeria/PolvoCarregando";

export type AcoesDaBilheteria = AcoesDaMontagem & {
  /** null = deu certo; senão, a frase do erro. */ cadastrar: (p: PessoaNova) => Promise<string | null>; mudar: (id: string, m: { nome?: string; ativo?: boolean }) => Promise<string | null>;
  recarregar: () => Promise<void>; perguntarAIA: PerguntarATela;
};

const SO_QUEM_EDITA = "Só quem edita a Ticketeria mexe em quem vende.";
const SAIDAS = [{ rotulo: "Cadastrar alguém", frase: "nova bilheteira" }, { rotulo: "Desligar um acesso", frase: "desligar acesso" }, { rotulo: "Copiar o endereço", frase: "copie o endereço" }];

/** A Bilheteria sem janela: o endereço da equipe e a lista em blocos; cadastrar abre na página, e o nome e o acesso mudam na própria linha. O chat faz tudo isso por frase. */
export function BilheteriaPeloChat({ lojaId, pessoa, endereco, bilheteiros, podeEditar, acoes }: { lojaId: string; pessoa: string; endereco: string; bilheteiros: BilheteiroParaLista[]; podeEditar: boolean; acoes: AcoesDaBilheteria }) {
  const [novas, setNovas] = useState<PessoaNova[] | null>(null);
  const [filtro, setFiltro] = useState<{ busca: string } | { ativo: boolean } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [duvida, setDuvida] = useState<Duvida | null>(null);
  const [marca, setMarca] = useState<Marca | null>(null);
  const vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  const tela = useTelaPeloChat({ tela: TELA, lojaId, pessoa, acoes, avisarDuvida: setDuvida, avisarMarca: setMarca });
  const { montagem, pronta } = tela;
  const vendas = usePecasDePedidos(lojaId, temPecaDePedidos(montagem));
  const reescrever = useReescrita({ perguntar: acoes.perguntarAIA, avisarDuvida: setDuvida, saidas: podeEditar ? SAIDAS : SAIDAS.slice(2) });
  const visiveis = !filtro ? bilheteiros : "ativo" in filtro ? bilheteiros.filter(b => b.ativo === filtro.ativo) : acharPorNome(bilheteiros, filtro.busca, b => [b.nome, b.email]);

  const limpar = () => { setDuvida(null); setMarca(null); };
  const fechar = () => { setNovas(null); setErro(null); };
  function mostrar(peca: string, frase: string) {
    if (montagem.some(i => idDoItem(i) === peca)) return void irPara(idNaTela(TELA, peca));
    void tela.aplicar(entenderMontagem(`ponha ${TELA.pecas.find(p => p.id === peca)!.nome}`, TELA, montagem), frase);
  }
  function abrir(pessoas: PessoaNova[]) { setErro(null); setNovas(pessoas.length ? pessoas : [{ nome: "", email: "" }]); }

  async function cadastrar() {
    if (!novas || ocupado) return;
    const lidas = novas.map(p => lerNovoBilheteiro(p));
    const ruim = lidas.findIndex(l => !l.ok);
    if (ruim >= 0) { const l = lidas[ruim]; return setErro(`${novas.length > 1 ? `${novas[ruim].nome.trim() || `Pessoa ${ruim + 1}`}: ` : ""}${l.ok ? "" : l.erro}`); }
    setOcupado(true); setErro(null);
    const feitas: string[] = [], ficam: PessoaNova[] = [];
    let falha: string | null = null;
    for (const p of novas) {
      const e = await acoes.cadastrar(p);
      if (e) { falha ??= novas.length > 1 ? `${p.nome}: ${e}` : e; ficam.push(p); } else feitas.push(p.nome.trim());
    }
    if (feitas.length) await acoes.recarregar();
    if (!vivo.current) return;
    setOcupado(false);
    if (feitas.length) { setFiltro(null); setMarca({ texto: `${juntarNomes(feitas)} já ${feitas.length > 1 ? "podem" : "pode"} vender na porta` }); }
    if (ficam.length) { setNovas(ficam); return setErro(falha); }
    fechar(); mostrar("equipe", "");
  }

  /** Muda uma ou mais pessoas na hora, com “Desfazer”. */
  async function mudar(quem: readonly BilheteiroParaLista[], para: (b: BilheteiroParaLista) => { nome?: string; ativo?: boolean }, texto: string) {
    setOcupado(true);
    const feitas: BilheteiroParaLista[] = [];
    let falha: string | null = null;
    for (const b of quem) { falha = await acoes.mudar(b.id, para(b)); if (falha) break; feitas.push(b); }
    await acoes.recarregar();
    if (!vivo.current) return;
    setOcupado(false);
    const volta = { rotulo: "Desfazer", fazer: async () => { let e: string | null = null; for (const b of feitas) e = (await acoes.mudar(b.id, { nome: b.nome, ativo: b.ativo })) ?? e; await acoes.recarregar(); return e; } };
    if (falha) return setMarca(feitas.length ? { texto: `${falha} Só mudou: ${juntarNomes(feitas.map(b => b.nome))}`, volta } : { texto: falha });
    setMarca({ texto, volta });
  }
  function acesso(quem: readonly BilheteiroParaLista[], ligar: boolean) {
    limpar();
    const mudam = quem.filter(b => b.ativo !== ligar), nomes = juntarNomes(quem.map(b => b.nome)), estado = ligar ? "ligado" : "desligado";
    if (!mudam.length) return setMarca({ texto: `O acesso de ${nomes} já está ${estado}` });
    void mudar(mudam, () => ({ ativo: ligar }), `Acesso de ${juntarNomes(mudam.map(b => b.nome))} ${estado}`);
  }
  const renomear = (b: BilheteiroParaLista, nome: string) => { limpar(); void mudar([b], () => ({ nome }), `${b.nome} agora é ${nome}`); };

  async function aplicar(e: EntendidoNaBilheteria, frase: string): Promise<void> {
    if (!podeEditar && (e.tipo === "cadastrar" || e.tipo === "acesso" || e.tipo === "renomear")) return setDuvida({ frase, pergunta: SO_QUEM_EDITA, opcoes: [] });
    switch (e.tipo) {
      case "sim": return cadastrar();
      case "fechar": return fechar();
      case "duvida": return setDuvida({ frase, pergunta: e.pergunta, opcoes: e.opcoes });
      // Com os campos abertos, a pessoa nova entra embaixo das outras.
      case "cadastrar": return abrir(novas ? [...novas.filter(p => p.nome || p.email), ...e.pessoas].slice(0, 10) : e.pessoas);
      case "acesso": return acesso(e.quem, e.ligar);
      case "renomear": return renomear(e.quem, e.nome);
      case "copiar":
        try { await navigator.clipboard.writeText(endereco); setMarca({ texto: `Endereço copiado: ${endereco}` }); } catch { setMarca({ texto: `Quem vende entra em ${endereco}` }); }
        return;
      case "procurar": setFiltro({ busca: e.busca }); return mostrar("equipe", frase);
      case "acessos": setFiltro({ ativo: e.ativo }); return mostrar("equipe", frase);
      case "todas": setFiltro(null); return mostrar("equipe", frase);
    }
  }

  async function pedir(frase: string): Promise<{ aviso?: string; conversar?: boolean }> {
    if (ocupado) return { aviso: "Espere um instante." };
    const ctx = { pessoas: bilheteiros, novas };
    const e = entenderNaBilheteria(frase, ctx);
    if (!e && await tela.pedir(frase, marca, limpar)) return {};
    limpar();
    if (e) { await aplicar(e, frase); return {}; }
    return reescrever(frase, { montagem, montarPelaIA: tela.montarPelaIA, tentar: async c => { const x = entenderNaBilheteria(c, ctx); if (x) await aplicar(x, frase); return Boolean(x); } });
  }

  const partes: Record<string, ReactNode> = {
    ...vendas,
    endereco: endereco ? <EnderecoDaBilheteria endereco={endereco} /> : null,
    equipe: <section aria-label="Quem vende"><BilheteirosDaLoja bilheteiros={visiveis} vazio={bilheteiros.length === 0} sem={montagem.flatMap(i => ("peca" in i && i.peca === "equipe" ? i.sem ?? [] : []))} onRenomear={podeEditar ? renomear : undefined} onAcesso={podeEditar ? (b, ligar) => acesso([b], ligar) : undefined} /></section>,
  };
  const primeira = bilheteiros.find(b => b.ativo)?.nome;
  return (
    <>
      <ListPageHeader title="Bilheteria" actions={podeEditar && !novas ? <PrimaryListAction onClick={() => { limpar(); abrir([]); }}><Plus size={13} aria-hidden="true" /> Nova bilheteira</PrimaryListAction> : undefined} />
      <main className={`${CONTEUDO} ${pronta ? "" : "invisible"}`}>
        {/* A arrumação da pessoa ainda está chegando: o polvo continua até a tela poder aparecer já no lugar certo. */}
        {!pronta && <TelaCarregando />}
        {novas && <div className="mb-12 max-w-[52rem]"><CadastroDeBilheteiros pessoas={novas} erro={erro} salvando={ocupado} onMudar={p => { setNovas(p); setErro(null); }} onClose={fechar} onCadastrar={() => void cadastrar()} /></div>}
        <TelaMontavel versoes={tela.versoes} tela={TELA} montagem={montagem} dados={tela.dados} onTrocar={(m, t) => { limpar(); tela.montar(m, t); }} partes={partes} />
      </main>
      <ChatDaTela pedir={pedir} conversa={{ lojaId, tela: "Bilheteria", respondendo: Boolean(novas) }} dica={["Cadastre a Ana Souza, ana@exemplo.com", ...(primeira ? [`Desligue o acesso de ${primeira}`] : []), "Copie o endereço da bilheteria", "Quem está com o acesso desligado", "Ponha as vendas por canal"]}
        etiqueta={novas ? "Nova bilheteira" : !filtro ? null : "ativo" in filtro ? (filtro.ativo ? "Acesso ligado" : "Acesso desligado") : filtro.busca} aoLimpar={() => { if (novas) return fechar(); limpar(); setFiltro(null); }}
        duvida={duvida} aoFecharDuvida={() => setDuvida(null)} marca={marca} aoMudarMarca={setMarca} />
    </>
  );
}
