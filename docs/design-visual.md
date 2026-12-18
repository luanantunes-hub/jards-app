# Design visual do Jards: os pilares

Decidido por Luan em 18/12/2026, junto com os pilares de escrita (`docs/ux-writing.md`). Toda tela do Jards parte destas duas referências:

1. **Refactoring UI**, Adam Wathan e Steve Schoger (2018). É o manual prático: hierarquia, espaço, tipografia, cor, profundidade e acabamento, com exemplos de antes e depois.
2. **Less, but better**, palestra de Michael Garvey (designer da Zappos) na QCon sobre os 10 princípios de bom design de Dieter Rams. É o critério: o que torna um produto bonito e honesto.

As referências não ficam no repositório. Este documento resume as ideias com palavras nossas e as aplica ao Jards.

**Quem manda:** o `DESIGN.md` do repositório tem as decisões já tomadas (cores, botões, cantos, componentes). Onde um livro sugere outra coisa, vale o `DESIGN.md`. Os pilares servem para decidir o que ainda não está decidido e para explicar por que as regras existem.

---

## Pilar 1 — O critério: os 10 princípios de Rams

Rams resume o bom design em "menos, porém melhor". A palestra acrescenta uma ideia: o design **descreve valores**. Se o Jards diz que é simples, a tela tem de ser simples.

| Bom design é… | No Jards |
|---|---|
| Inovador, mas no ritmo da tecnologia | A IA entra onde de fato tira trabalho, não como enfeite |
| Útil | A função principal da tela é a mais visível; o que atrapalha sai ou some |
| Estético | Beleza faz parte da utilidade: quem trabalha o dia todo na tela merece uma tela bonita |
| Compreensível | A tela se explica pela forma (interface implícita) |
| Discreto | O conteúdo do produtor (evento, público, números) aparece; o Jards fica atrás |
| Honesto | Não promete mais do que faz; nada de truque nem de urgência falsa |
| Duradouro | Nada de moda que envelhece em um ano |
| Cuidadoso até o último detalhe | Estado vazio, carregando, erro e celular também são desenhados |
| Amigo do ambiente | Pouco peso: páginas leves e nada animado sem motivo |
| O mínimo de design possível | Tirar até sobrar o essencial, e parar aí |

---

## Pilar 2 — O ofício: Refactoring UI

### Começar

- **Começar pela função, não pelo leiaute.** Desenhe primeiro a ação ("vender uma data"), não a "página com menu e cabeçalho".
- **Detalhe depois.** Primeiro em cinza, sem cor nem sombra; quando a hierarquia funcionar sem cor, a cor entra.
- **Escolher a personalidade.** Fonte, cor, cantos e tom do texto juntos dizem quem o produto é. A do Jards já está escolhida no `DESIGN.md`: preciso e próximo, nem frio nem infantil.
- **Limitar as escolhas.** Escalas fixas de espaço, tamanho de letra, cor e sombra, decididas antes. Ninguém inventa um tamanho novo numa tela.

### Hierarquia é tudo

- **Nem tudo é igual.** Cada tela tem uma coisa principal, algumas secundárias e outras que só precisam ser achadas.
- **Tamanho não é a única ferramenta.** Peso e cor (escuro, médio, claro) fazem hierarquia sem deixar tudo gigante.
- **Destacar apagando.** Para o principal aparecer, apague o resto em vez de gritar mais alto.
- **Rótulo é o último recurso.** "R$ 4.320" com "vendidos hoje" pequeno embaixo vale mais que "Total de vendas de hoje: R$ 4.320". O dado vem primeiro, e o rótulo fica pequeno e claro.
- **Hierarquia visual ≠ hierarquia do HTML.** Um título de seção pode ser pequeno se o conteúdo é o que importa.
- **Ações em três níveis:**
  - principal: preenchida e forte;
  - secundária: contorno ou fundo leve;
  - terciária: só texto.
  
  Botão de apagar só fica vermelho e forte quando apagar é a ação principal da tela.

### Espaço

- **Começar com espaço demais** e ir tirando.
- **Escala de espaço fixa**, com saltos que crescem: 4, 8, 12, 16, 24, 32, 48, 64… Diferenças pequenas não se percebem.
- **Não precisa ocupar a tela toda.** Um formulário não fica melhor esticado em 1.400 px.
- **Grade não é lei.** Barra lateral com largura fixa e conteúdo flexível costuma funcionar melhor que tudo em porcentagem.
- **Espaço sem ambiguidade.** O espaço entre grupos é maior que o espaço dentro do grupo: rótulo colado ao seu campo, longe do campo anterior.

### Texto

- **Escala tipográfica fixa** (no Jards, em `rem`, conforme o `DESIGN.md`).
- **Linha com 45 a 75 caracteres** em textos corridos.
- **Altura de linha proporcional:** maior em texto pequeno e linha longa, menor em título grande.
- **Alinhar pela linha de base**, não pelo centro, quando tamanhos diferentes ficam lado a lado.
- **Nem todo link precisa de cor.** Em lista ou tabela, peso ou sublinhado ao passar o mouse bastam.
- **Texto corrido alinhado à esquerda; número alinhado à direita** em tabela.
- **Espaçamento entre letras:** um pouco mais aberto em caixa alta pequena e um pouco mais fechado em título grande.

### Cor

- **Paleta completa definida antes:** cinzas, a cor principal e as cores de aviso, cada uma com vários tons (de 5 a 10), do mais claro ao mais escuro.
- **Pensar em HSL** (matiz, saturação, luz) para criar tons coerentes.
- **Contraste suficiente sem perder beleza.** Às vezes, texto escuro sobre cor clara resolve melhor que texto branco sobre cor forte.
- **Não depender só da cor.** Estado também leva ícone ou palavra, por causa do daltonismo.
- **Não usar texto cinza sobre fundo colorido.** É a mesma ideia do "nunca tom sobre tom" do `DESIGN.md`.

### Profundidade

- **Luz vem de cima.** Elementos elevados levam a sombra embaixo; rebaixados, como campos, levam sombra interna em cima.
- **Sombra indica altura:**
  - pequena para botão;
  - média para menu;
  - grande para modal.
- **Sombra em duas camadas:** uma difusa e larga, outra curta e firme junto do objeto.
- **Até design chapado tem profundidade:** um tom mais claro parece estar à frente, e um mais escuro parece estar atrás.
- **Sobrepor elementos** cria camadas, como a pasta com a folha na frente do `DESIGN.md`.

### Imagens

- Use foto boa ou nenhuma.
- Texto sobre foto precisa de contraste garantido (camada escura ou fundo).
- Cada imagem tem um tamanho certo: ícone pequeno não se amplia, e capa grande não se espreme.
- **Cuidado com o que o usuário envia:** foto de evento de qualquer proporção tem de caber num quadro fixo (recorte centralizado), e fundo branco ganha borda sutil.

### Acabamento

- **Valorizar o padrão.** Uma lista com marcador vira lista com ícone, e uma citação ganha aspas grandes.
- **Borda de destaque:** uma linha de cor no topo de um card ou ao lado de um aviso dá cor sem pesar.
- **Estado vazio é a primeira impressão.** Ilustração e o primeiro passo, nunca uma tabela vazia.
- **Menos bordas.** Para separar, use primeiro espaço, depois diferença de fundo e só por último a borda.
- **Fugir do óbvio.** Nem toda lista precisa ser tabela, e nem todo menu precisa ser lista.

---

## Checklist visual antes de publicar uma tela

- [ ] Em cinza, sem cor, já dá para saber o que é principal?
- [ ] Existe uma ação principal só, e as outras estão em segundo e terceiro plano?
- [ ] Todos os espaços, tamanhos e cores saem das escalas, sem valor inventado?
- [ ] Entre grupos há mais espaço do que dentro deles?
- [ ] O dado vem antes do rótulo? Algum rótulo pode sumir?
- [ ] Separei por espaço e fundo antes de pôr borda?
- [ ] O estado vazio, o carregando, o erro e a tela do celular estão desenhados?
- [ ] O conteúdo do produtor aparece mais que o Jards (Rams: discreto)?
- [ ] Algum elemento pode sair sem perda (Rams: o mínimo possível)?
