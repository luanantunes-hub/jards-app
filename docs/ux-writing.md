# UX writing do Jards: os dois pilares

Decidido por Luan em 18/12/2026. Todo texto de tela do Jards (CRM, Ticketeria, Produção, e-mails do sistema e o que a IA escreve para a pessoa) parte destes dois livros:

1. **Writing Is Designing**, Michael J. Metts e Andy Welfle (Rosenfeld Media, 2020). Diz o que é um bom texto de interface.
2. **Strategic Writing for UX**, Torrey Podmajersky (O'Reilly, 2019). Diz como chegar nele: quadro de voz, padrões por tipo de texto e edição em quatro fases.

Os livros não ficam no repositório (são pagos). Este documento resume as ideias deles com palavras nossas e as aplica ao Jards.

Ele soma com a regra que já existe, a **interface implícita**: reconhecer antes de explicar, nenhuma palavra repetida, o botão não repete o que a tela já diz.

---

## Pilar 1 — Escrever é desenhar (Metts e Welfle)

**O texto é parte do desenho, não acabamento.** Escreve-se a conversa da tela antes de desenhar a tela. Se não dá para dizer em uma frase o que a tela faz, o problema é do desenho, não do texto.

Três testes para cada palavra:

- **Usável:** a pessoa entende e age sem ajuda.
- **Útil:** serve ao que a pessoa quer fazer, não ao que a empresa quer empurrar. Nada de truque, como aceite escondido, "Não, prefiro perder dinheiro" ou caixa já marcada.
- **Responsável:** não confunde, não culpa e não exclui ninguém.

Clareza:

- **Saber o que se está desenhando.** Antes de escrever, responder: qual é o objetivo desta tela, para quem, e o que a pessoa faz depois?
- **Reconhecer é melhor que lembrar.** O mesmo nome para a mesma coisa, em todas as telas (na Ticketeria, `docs/i18n/glossario-ticketeria.md`). Se o menu diz "Programação", a tela não chama de "Agenda".
- **Menos carga na cabeça.** Uma ideia por frase. Palavra comum vence termo técnico.

Erros e casos de aperto:

- **Primeiro evitar.** O melhor texto de erro é o erro que o desenho não deixa acontecer.
- **Explicar e resolver.** O que aconteceu, em linguagem comum, e o que fazer agora.
- **Sem culpa.** Nem da pessoa ("você digitou errado") nem do sistema em tom de drama.
- **Casos de aperto.** Pensar em quem está no pior momento: porta lotada, Pix que não caiu, evento cancelado. O texto precisa funcionar ali.

Inclusão e acessibilidade:

- Nada de "clique no botão à direita" ou "veja abaixo": leitor de tela não tem esquerda nem direita.
- Ícone sem palavra precisa de nome para o leitor de tela (`aria-label`).
- Linguagem que não atribui valor a traços de ninguém. Gênero e pronome só são pedidos quando são necessários, e com o motivo dito.

Voz e tom:

- **Voz** é quem o Jards é, e não muda.
- **Tom** é como essa voz fala em cada situação. Muda de canal conforme o momento da pessoa; não é um botão de volume de "simpatia".
- Em pagamento, erro e dinheiro, o tom é neutro e direto. Graça e festa só onde a pessoa está tranquila (evento publicado, primeira venda).

---

## Pilar 2 — Escrita estratégica (Podmajersky)

### Começar pelos objetivos

Cada texto atende dois objetivos ao mesmo tempo:

- o da **pessoa** (vender ingresso, conferir a entrada, saber quanto entrou);
- o do **Jards** (que a casa venda mais e o público volte).

Se um texto não serve a nenhum dos dois, sai.

### Conversa primeiro

Escrever a tela como um diálogo:

- títulos, descrições, avisos e erros são o **Jards falando**;
- botões e opções são a **pessoa respondendo**.

Ler em voz alta. Se o botão soa como algo que a pessoa não diria, troque. Por exemplo, "Submeter" → "Publicar evento".

### Quadro de voz

Uma tabela que transforma os princípios do produto em decisões de texto. Cada princípio é uma coluna; cada linha é um aspecto do texto:

- **Conceitos:** de que ideias falamos.
- **Vocabulário:** que palavras usamos e quais evitamos.
- **Tamanho:** curto ou completo.
- **Gramática:** tempo verbal e tipo de frase.
- **Pontuação.**
- **Maiúsculas.**

Serve para desempatar entre duas boas opções e para revisar sem gosto pessoal. O rascunho do Jards está mais abaixo.

### Padrões por tipo de texto (ponto de partida, não lei)

| Tipo | Para que serve | Como fazemos no Jards |
|---|---|---|
| Título | Dizer onde a pessoa está e o que faz ali | Substantivo da coisa ou verbo da tarefa: "Vendas", "Nova data" |
| Botão | A pessoa diz o que quer | 1 ou 2 palavras, verbo + objeto, a palavra que ela usaria. Com dinheiro, o valor no botão: "Pagar R$ 40" |
| Descrição | Ajudar a seguir em frente | Só se o título não basta. Uma frase. |
| Estado vazio | Mostrar que o vazio é normal e o primeiro passo | "Para vender, crie a primeira data." O passo é o botão. |
| Rótulo | Nomear um campo ou dado | Substantivo curto, sem dois-pontos, igual ao glossário |
| Controle (chave, opção) | Dizer o que liga e em que estado está | O rótulo diz o que fica ligado: "Lista de espera", não "Ativar lista de espera?" |
| Campo de texto | Ajudar a preencher certo | O exemplo vai no rótulo de apoio, não como placeholder que some |
| Transição | Dizer que algo está acontecendo | Gerúndio + reticências: "Enviando…", "Gerando ingressos…" |
| Confirmação | Dizer que deu certo e o que mudou | "Evento publicado. A página já está no ar." |
| Notificação | Chamar para algo que vale agora | Começa pelo verbo da ação: "Confira 3 pedidos com Pix pendente" |
| Erro | Levar a pessoa aonde ela queria ir | O que fazer, no imperativo e sem culpa: "Digite o CNPJ com 14 números". Nunca "inválido". |

### Editar em quatro fases

Nesta ordem:

1. **Com propósito.** Pôr tudo que o texto precisa cumprir. Ele vai ficar longo, e tudo bem.
2. **Conciso.** Cortar e reordenar até sobrar o núcleo. A palavra que a pessoa procura vem no começo; o que deve ficar na memória vem no fim.
3. **De conversa.** Ler em voz alta. Se ficou seco ou robótico, devolver as palavras que fazem soar humano.
4. **Claro.** Voltar ao lugar da pessoa: ela entende sem pensar? Palavra comum vence a técnica. Expressão idiomática ganha uma versão simples para tradução.

Limites práticos:

- Botão com até 3 palavras; o ideal é 1 ou 2.
- Linha com até uns 50 caracteres e bloco com até 3 linhas.
- Na Ticketeria, que vai para 10 idiomas, deixar folga no desenho: alemão e russo crescem bastante.

---

## Quadro de voz do Jards (rascunho para Luan validar)

Os três princípios saem do que já está decidido: interface implícita, linguagem sem jargão e a proposta de valor da Ticketeria (para quem vive do público que volta).

| | **Reconhece sem explicar** | **Fala a língua de quem produz** | **O público é da casa** |
|---|---|---|---|
| Conceitos | Ação, estado, próximo passo | Evento, data, ingresso, porta, público, captação: o mundo do produtor | Relação que volta: quem veio, quem volta, quem sumiu |
| Vocabulário | Verbos de ação curtos: criar, vender, publicar, conferir | O glossário da Ticketeria (`docs/i18n/glossario-ticketeria.md`). Sem "lead", "funil", "engajamento", "churn" nem "otimizar" | "Seu público", "quem comprou", nunca "usuários" nem "clientes da plataforma" |
| Tamanho | O mínimo que não deixa dúvida | Frase inteira quando é dinheiro ou prazo | Frase inteira em convite e novidade para o público |
| Gramática | Imperativo em botão; presente em estado | Voz ativa; o Jards faz, a pessoa decide | "Você" para o produtor; o nome da casa para o público final |
| Pontuação | Sem ponto em botão, rótulo e título; reticências só em transição | Sem exclamação em erro e cobrança | Exclamação rara, só em celebração |
| Maiúsculas | Só a primeira letra ("Nova data", não "Nova Data") | Siglas como estão: CPF, CNPJ, Pix | Nome do evento como o produtor escreveu |

---

## Texto que a IA escreve

No Jards pós-IA, a IA preenche o sistema e faz perguntas. Tudo o que ela mostra à pessoa segue este guia:

- o quadro de voz entra no prompt de sistema;
- o glossário vale para ela também;
- a resposta é uma ação ou uma pergunta curta, nunca uma explicação de como a IA funciona.

---

## Checklist antes de publicar uma tela

Tirado do quadro de notas de Podmajersky e adaptado:

- [ ] Fica claro o que a pessoa pode fazer aqui, e isso serve ao objetivo dela e ao do Jards?
- [ ] Cada palavra é nova? Nada repete o que o título ou o contexto já dizem (interface implícita)?
- [ ] Botões com até 3 palavras, na voz da pessoa; títulos e avisos na voz do Jards?
- [ ] O mesmo termo significa a mesma coisa em todo lugar (glossário)?
- [ ] O erro diz o que fazer, sem culpa e sem "inválido"? Quando não há saída, diz isso?
- [ ] Funciona com leitor de tela: nada de "à direita" ou "abaixo", e todo ícone tem nome?
- [ ] O tom combina com o momento (neutro em dinheiro e erro)?
- [ ] Lido em voz alta, soa como gente?
