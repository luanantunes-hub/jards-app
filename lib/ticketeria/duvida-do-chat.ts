/**
 * O acompanhamento de quando o chat da Programação não entendeu a frase, ou entendeu só uma parte (Luan, 18/12/2026: "não
 * entendeu, coloca acompanhamento"). Nada que a pessoa escreva cai num aviso escondido no campo: aparece em cima do chat a
 * frase dela, o que faltou e respostas prontas para tocar.
 */
export type Duvida = { frase: string; pergunta: string; opcoes: { rotulo: string; frase: string }[] };

const curta = (frase: string) => (frase.length > 60 ? `${frase.slice(0, 57).trimEnd()}…` : frase);

export function duvidaDoChat(frase: string, aviso: string, tela: "eventos" | "espacos"): Duvida {
  const f = frase.trim();
  const temTexto = /\p{L}{3,}/u.test(f);
  // Sem conexão ou muitos pedidos: a mesma frase de novo.
  if (/tente de novo|espere/i.test(aviso)) return { frase: f, pergunta: aviso, opcoes: [{ rotulo: "Tentar de novo", frase: f }] };
  const naoEntendeu = /^n[aã]o entendi/i.test(aviso);
  const pergunta = naoEntendeu ? `Não entendi “${curta(f)}”. Era para:` : aviso;
  const opcoes: Duvida["opcoes"] = [];
  if (tela === "eventos") {
    if (temTexto) opcoes.push({ rotulo: "Criar um evento", frase: `crie ${f}` });
    opcoes.push({ rotulo: "Ver os rascunhos", frase: "só os rascunhos" }, { rotulo: "Ver os espaços", frase: "espaços" });
  } else {
    if (temTexto) opcoes.push({ rotulo: "Criar um espaço", frase: `crie o espaço ${f}` });
    opcoes.push({ rotulo: "Ver os arquivados", frase: "mostre os arquivados" }, { rotulo: "Ver os eventos", frase: "eventos" });
  }
  return { frase: f, pergunta, opcoes };
}
