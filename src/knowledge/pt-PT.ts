import type { Article } from './types'

const articles: Article[] = [
  {
    id: 'what-is-a-pdf',
    title: 'O que é, afinal, um PDF?',
    summary: 'De onde veio o formato e porque tem o mesmo aspeto em todo o lado.',
    group: 'O essencial',
    body: `PDF significa Portable Document Format («formato de documento portátil»). A Adobe apresentou-o em 1993 para resolver um problema simples: um documento que ficava bem num computador ficava muitas vezes mal noutro, porque o outro computador tinha tipos de letra diferentes, outra impressora ou outra versão do software.

Um PDF fixa a página. Em vez de dizer «aqui está um parágrafo, disponha-o o melhor possível», diz, na prática, «desenhe estas letras, neste tipo de letra, exatamente nestas posições, numa página exatamente deste tamanho». É por isso que um PDF tem o mesmo aspeto num telemóvel, num portátil ou na máquina de uma gráfica.

## A quem pertence

Hoje em dia, a ninguém. A Adobe publicou a especificação desde cedo e, em 2008, o PDF tornou-se uma norma internacional aberta, a ISO 32000. A versão atual, o PDF 2.0, surgiu em 2017. Qualquer pessoa pode criar software que leia ou crie PDF, e é por isso que tantas apps o fazem.

## O que um PDF pode conter

- Texto, com os tipos de letra necessários para o desenhar
- Imagens, incluindo páginas digitalizadas inteiras
- Desenhos e formas
- Campos de formulário preenchíveis
- Ligações, marcadores e comentários
- Informações sobre o próprio documento, como o título e o autor
- Uma proteção com palavra-passe, se alguém a tiver adicionado

## Alguns tipos de PDF de que pode ouvir falar

**PDF/A** é uma versão mais rigorosa, destinada ao arquivo a longo prazo e normalizada como ISO 19005. Exige que tudo o que é necessário para mostrar o documento, como os tipos de letra, esteja dentro do ficheiro e não permite encriptação, para que o documento ainda possa ser aberto daqui a décadas.

**Formulários preenchíveis** contêm campos onde é possível escrever. A maioria usa um sistema que faz parte da própria norma PDF. Uma minoria usa um formato mais antigo chamado XFA, que mais tarde foi retirado da norma e que muitas apps, incluindo esta, só suportam parcialmente.

## O reverso da medalha

Aquilo que torna um PDF fiável é também o que o torna difícil de alterar. Foi concebido para ser uma página acabada, não um rascunho. O artigo seguinte explica porquê.`,
  },
  {
    id: 'inside-a-pdf',
    title: 'Porque é tão difícil editar um PDF?',
    summary: 'Texto versus imagens digitalizadas, tipos de letra incorporados e as informações escondidas num ficheiro.',
    group: 'O essencial',
    body: `Quem já tentou alterar uma palavra num PDF e viu que o resto da linha não se mexia para abrir espaço já se deparou com a forma como os PDF são construídos.

## O texto é posicionado, não flui

Um processador de texto guarda parágrafos e calcula onde as linhas quebram sempre que se edita. Um PDF normalmente guarda o resultado: pequenos grupos de letras, cada um fixado numa posição exata. Muitas vezes, nada no ficheiro diz «estas linhas formam um parágrafo» ou «isto é uma tabela». Ao alterar uma palavra, nada sabe como reorganizar o que vem a seguir.

## Os tipos de letra estão muitas vezes incompletos

Para ter o mesmo aspeto em todo o lado, um PDF costuma levar os tipos de letra dentro de si. Para manter os ficheiros pequenos, muitas vezes leva apenas as letras que o documento realmente usa. Assim, mesmo que fosse possível acrescentar texto novo no tipo de letra original, a letra necessária pode simplesmente não estar no ficheiro.

## Alguns PDF não têm texto nenhum

Um documento digitalizado é um PDF que contém uma fotografia de cada página. Parece texto, mas para um computador é uma imagem: não é possível pesquisá-lo, selecioná-lo nem copiar a partir dele.

O Universal PDF pode resolver isso com **Tornar pesquisável (OCR)**. A app lê as palavras na imagem e coloca uma camada invisível de texto sobre a página, nas mesmas posições. A página continua com exatamente o mesmo aspeto, mas passa a ser possível pesquisá-la e selecionar texto. O reconhecimento nunca é perfeito, por isso convém verificar tudo o que for importante.

## Os ficheiros contêm informações sobre si próprios

A maioria dos PDF inclui dados como um título, um autor, o software que criou o ficheiro e quando foi criado ou alterado. Estes dados não aparecem na página, mas qualquer pessoa que abra as propriedades do documento pode vê-los. O Universal PDF permite consultá-los e, ao exportar, é possível optar por mantê-los ou removê-los.

## Então, como se edita um PDF?

Sobretudo acrescentando elementos por cima, em vez de reescrever o que está por baixo: caixas de texto, destaques, desenhos, assinaturas e campos de formulário preenchidos. É assim que o Universal PDF funciona. As suas adições ficam separadas e editáveis enquanto trabalha e são integradas nas páginas quando guarda.`,
  },
  {
    id: 'flattening-and-redaction',
    title: 'O que significa «achatar»?',
    summary: 'Integrar as alterações na página e porque um retângulo preto nem sempre é uma rasura.',
    group: 'O essencial',
    body: `«Achatar» significa integrar algo na página de forma que deixe de poder ser separado ou alterado como elemento individual. Há alguns tipos, e convém saber distingui-los.

## Achatar as suas adições

Enquanto trabalha no Universal PDF, o texto, os destaques, os desenhos e as assinaturas são elementos separados que pode mover ou eliminar. Quando transfere o PDF final, estes elementos são desenhados de forma permanente nas páginas, e os campos de formulário preenchidos passam a ser texto comum. Quem abrir o ficheiro transferido vê-os como parte do documento, em qualquer app de PDF.

O documento aberto não é alterado por isto. Pode continuar a editar e transferir novamente.

## Converter páginas em imagens

Nas opções de Exportação avançada pode ir mais longe e transformar cada página numa imagem. Assim, ninguém consegue selecionar, copiar, pesquisar ou editar o texto, o que pode ser útil para um documento que assinou. A desvantagem é que o texto deixa de ser texto: não pode ser pesquisado e os leitores de ecrã não o conseguem ler em voz alta. A cópia transferida é achatada; o documento aberto mantém o texto.

## Porque um retângulo preto não é uma rasura

Um erro comum e grave é esconder texto sensível desenhando um retângulo preto por cima. O texto continua no ficheiro, por baixo. Muitas vezes, qualquer pessoa consegue selecioná-lo, copiá-lo ou remover o retângulo.

A ferramenta de rasura do Universal PDF funciona de outra forma. Ao guardar, exportar ou enviar um documento com rasuras, cada página afetada é convertida numa imagem com os retângulos pretos gravados, e a página é reconstruída a partir dessa imagem. O texto que estava por baixo dos retângulos é removido da cópia guardada para sempre. Como isto não pode ser anulado, a app pede confirmação antes de o fazer.

Alguns pontos práticos:

- A rasura só remove o que o retângulo cobre, por isso verifique as margens de cada retângulo.
- As informações sobre o documento, como o título e o autor, são independentes das páginas. Verifique-as também antes de partilhar um documento rasurado.
- Guarde o original sem rasuras num local seguro, se ainda precisar dele.`,
  },
  {
    id: 'where-the-work-happens',
    title: 'Onde o trabalho acontece',
    summary: 'O que o Universal PDF faz no seu dispositivo e as poucas coisas que vão para a internet.',
    group: 'Como funciona',
    body: `Quase tudo o que o Universal PDF faz acontece no seu próprio dispositivo. O PDF não é carregado para ser aberto, desenhado ou guardado.

## No seu dispositivo

- **Abrir e mostrar páginas.** A app lê o ficheiro e desenha cada página no seu dispositivo, com o PDF.js, de código aberto, da Mozilla.
- **Editar, preencher formulários e assinar.** As suas adições, e o ficheiro final que transfere, são criados no seu dispositivo.
- **Tornar digitalizações pesquisáveis (OCR).** O reconhecimento propriamente dito é feito no seu dispositivo. Na primeira utilização, a app transfere o motor de reconhecimento e os dados do idioma, que depois conserva para não ter de os voltar a obter.
- **Converter ficheiros Word e OpenDocument.** Um ficheiro .docx ou .odt é convertido em PDF no seu dispositivo. O resultado é composto de novo, por isso não corresponderá exatamente à paginação do original.
- **Proteger e desproteger com palavra-passe.** Feito no seu dispositivo. A palavra-passe nunca é enviada para lado nenhum.

Pode comprová-lo: depois de a app carregar, desligue a ligação à internet e continue a trabalhar.

## O que a app guarda neste dispositivo

Os ficheiros abertos recentemente ficam guardados no armazenamento do próprio navegador, neste dispositivo, para que uma atualização da página os volte a abrir. As assinaturas e os carimbos que guardar também ficam aí. Limpar os dados do navegador relativos ao site remove-os. Não nos são enviados.

## Manter uma cópia

A opção **Fazer uma cópia de segurança** oferece dois níveis, ambos do seu lado:

1. **Guardar no navegador.** Automático e apenas neste dispositivo.
2. **Guardar no computador.** Transfere um ficheiro de cópia de segurança com o PDF original e as suas edições, que continuam editáveis. Importe-o mais tarde, em qualquer dispositivo, para continuar onde parou. O ficheiro não é encriptado, por isso trate-o com o mesmo cuidado que o próprio PDF.

## Assinar no telemóvel

Se optar por desenhar a assinatura no telemóvel, o desenho passa do telemóvel para a app através do nosso servidor, como uma mensagem de curta duração. Não fica guardado no servidor. A app só o aceita se o PIN que mostra for introduzido no telemóvel.

## O que a app envia mesmo quando o PDF não sai do dispositivo

No site e na app para computador pode iniciar sessão com um Universal ID e, enquanto tiver sessão iniciada, a app regista que foi aberta, para a página de atividade da sua conta. As apps para telemóvel e a extensão do navegador não têm início de sessão. No site, na primeira vez que abre a app em cada dia, soma também um à contagem anónima de aberturas do dia, enviada depois do seu primeiro clique ou da primeira tecla premida. Essa contagem contém apenas o nome da app e o tipo de plataforma («web» no site): nenhum identificador, nenhuma conta e nada sobre o que faz. Uma marca de «já contado hoje» fica no seu dispositivo e nunca é enviada. As apps para telemóvel e computador e a extensão do navegador não a enviam. Nada do que a app envia inclui algo sobre os seus ficheiros. Não há publicidade nem rastreio por terceiros.

O Universal PDF nunca lhe pede para iniciar sessão para o usar. Se já tiver sessão iniciada, por exemplo noutra app da UNI·SIM no mesmo navegador, o nome no topo mostra-o, como “PDFs de Bradley”, e a sua conta e **Terminar sessão** estão em **Ajustar esta aplicação**. Terminar sessão aí termina-a em todas as apps da UNI·SIM nesse navegador.

No site, por baixo dos ícones de transferência, também é possível pedir um aviso quando a app para computador estiver pronta. O endereço de email só nos é enviado se for escrito aí, e é a única coisa guardada: é enviado um único email quando a app para computador estiver pronta, e o endereço é eliminado até 30 dias depois, ou ao fim de 24 meses se a app ainda não estiver pronta.`,
  },
  {
    id: 'signing-a-pdf',
    title: 'Assinar um PDF pessoalmente',
    summary: 'O que é uma assinatura colocada na app, e o que não é.',
    group: 'Como funciona',
    body: `Pode assinar um PDF desenhando a assinatura com o rato, o trackpad ou o dedo, desenhando-a no telemóvel ou importando uma imagem da sua assinatura. Pode guardar assinaturas e carimbos para reutilizar e acrescentar o seu nome e a data por baixo. Nada disto exige conta.

Quando coloca uma assinatura, trata-se de uma imagem posicionada na página. Quando transfere o PDF, essa imagem é integrada na página como qualquer outra adição. Tudo isto acontece no seu dispositivo.

## Caixas de assinatura

Se estiver a preparar um documento para outra pessoa, pode colocar uma caixa «Assinar aqui» na página e pedir com ela o nome e a data. Também pode exigir que uma caixa seja assinada à mão, e não com uma imagem carregada. Desenhar no telemóvel conta como assinatura à mão.

Quando guarda ou partilha o PDF, cada caixa que não assinou passa a ser um verdadeiro campo de assinatura, do tipo que outras apps de PDF entendem. A pessoa a quem o enviar pode assiná-lo no Universal PDF, no Adobe Acrobat ou Reader, ou na Pré-visualização da Apple. Quando o Universal PDF abre um PDF com um campo de assinatura vazio, nosso ou de outra app, mostra-o como uma caixa em que se toca para assinar. Veja «Enviar um PDF para assinatura».

## O que é este tipo de assinatura

É aquilo a que normalmente se chama **assinatura eletrónica**: uma marca num documento que mostra que uma pessoa pretendia assiná-lo. Muitos países consideram as assinaturas eletrónicas válidas para uma grande variedade de acordos do dia a dia, e muitas organizações aceitam-nas.

## O que não é

Não é uma **assinatura digital** no sentido técnico. Uma assinatura digital usa um certificado, muitas vezes emitido por uma entidade de confiança, para selar o ficheiro criptograficamente, de modo que qualquer alteração posterior possa ser detetada pela app de PDF. O Universal PDF não acrescenta esse tipo de selo a um ficheiro que o próprio utilizador assine.

Isto importa porque a imagem de uma assinatura num PDF não prova, por si só, quem a colocou nem que o documento não foi alterado depois. Se precisar de um registo de quem assinou e quando, use uma **assinatura certificada** no site do Universal PDF ou na app para computador, que guarda um registo de atividade no servidor e uma impressão digital de cada versão assinada. Os próximos artigos explicam como.

## Uma nota sobre a lei

Isto não é aconselhamento jurídico. A aceitação de uma assinatura eletrónica depende do local onde se encontra, do tipo de documento e daquilo que a outra parte aceita. Alguns documentos, como certas transações imobiliárias, testamentos ou documentos que têm de ser testemunhados, estão muitas vezes sujeitos a regras mais rigorosas. Se um documento for importante, confirme o que é exigido antes de confiar em qualquer assinatura eletrónica.`,
  },
  {
    id: 'send-to-sign',
    title: 'Enviar um PDF para assinatura',
    summary: 'Basta partilhar o ficheiro, ou obtenha uma assinatura certificada no site ou na app para computador.',
    group: 'Como funciona',
    body: `Há duas formas de pedir a outra pessoa que assine um PDF. A forma simples funciona em todo o lado, não exige conta e não carrega nada. A forma certificada, no site e na app para computador, acrescenta um registo de quem assinou e quando.

## Enviar para assinatura

1. **Marque onde assinar.** Abra **Assinar**, escolha **Pedido** e coloque uma caixa «Assinar aqui» onde cada assinatura deve ficar. Ative antes **Pedir nome e data** para ter campos de nome e data por baixo da caixa, ou **Etiqueta “Assine aqui”** para uma etiqueta por cima.
2. **Assine a sua parte, se também assinar.** Toque na sua caixa e assine-a antes de enviar.
3. **Envie.** Escolha **Enviar para assinatura**. No telemóvel abre-se a folha de partilha, para que possa enviar o PDF por mensagem, por email ou por qualquer app. No computador, o PDF é guardado ou transferido, e o navegador pode também propor partilhá-lo.

Cada caixa que deixou por assinar passa a ser um verdadeiro campo de assinatura. Quem receber o ficheiro pode assiná-lo no Universal PDF, no Adobe Acrobat ou Reader, ou na Pré-visualização ou em Ficheiros da Apple, e devolvê-lo da mesma forma. Não precisa de conta, e nada passa por nós.

## Assinatura certificada (site e app para computador)

Se precisar de prova de quem assinou e quando, o site do Universal PDF e a app para computador oferecem a assinatura certificada. Precisa de um Universal ID gratuito; quem assina não. O seu PDF é guardado online, o signatário recebe uma ligação e ambos recebem um certificado com um registo de atividade. As apps para telemóvel não a oferecem.

1. **Marque onde assinar**, como acima.
2. **Escolha Enviar para assinatura e depois Assinatura certificada.**
3. **Escolha quem o pode abrir.** Qualquer pessoa com a ligação, ou só a pessoa a quem o dirigir. Veja «Qual é a segurança de uma assinatura certificada?» para saber o que essa escolha muda.
4. **Envie.** Copie a ligação e envie-a o próprio, ou introduza o endereço de email e nós enviamo-la por si. Com uma ligação aberta, o email inclui o PDF em anexo. Com uma ligação protegida não, porque o anexo contornaria a proteção.

## Dois signatários, por qualquer ordem

Um pedido certificado tem dois signatários: o utilizador e a pessoa a quem o enviou. Cada um recebe a sua própria ligação, e podem assinar por qualquer ordem. Quem assina em segundo lugar trabalha na cópia que já tem a primeira assinatura. Quando ambos tiverem assinado, o pedido fica concluído e ambos recebem um email com uma ligação para o certificado.

## O certificado

Cada pedido certificado tem uma página de certificado. Mostra o documento, o endereço de email de cada signatário, se cada um assinou e o registo de atividade: quando o documento foi aberto, o que foi acrescentado, de que país veio o pedido e uma impressão digital do documento em cada passo. Pode transferir dali o PDF assinado final enquanto a cópia guardada existir. Um pedido concluído é guardado durante 7 anos. Um proprietário ou administrador da empresa (num pedido sem empresa, quem o enviou) pode eliminar mais cedo um pedido concluído; as cópias assinadas são então removidas durante a noite.

## Limites

As ligações de assinatura expiram ao fim de 30 dias. Os ficheiros guardados podem ter até 50 MB, e um ficheiro enviado em anexo tem de ter menos de 30 MB.`,
  },
  {
    id: 'page-scrolling',
    title: 'Páginas umas por baixo das outras ou lado a lado',
    summary: 'A definição Deslocamento das páginas: uma página por baixo da outra, ou as páginas em fila.',
    group: 'Como funciona',
    body: `O Universal PDF dispõe as páginas de um documento lado a lado, em fila, tanto num computador como num telemóvel, e passa-se de uma página para a seguinte para o lado, como quem vira as páginas de um livro: deslizando num telemóvel, ou com a roda do rato ou o touchpad num computador. Se preferir deslocar para baixo, pode colocá-las umas por baixo das outras.

## Como alterar

1. Abra o menu no canto superior direito (com um documento aberto, chama-se **Ações**), e escolha **Ajustar esta aplicação**.
2. Em **Deslocamento das páginas**, escolha **Vertical** para ter uma página por baixo da outra, ou **Horizontal** para as ter lado a lado.

A definição pode ser alterada no ecrã inicial, antes de abrir qualquer documento, ou com um documento já aberto. Um documento aberto muda de imediato e mantém-se na página que estava a ser lida.

## Ler em fila

- **Ao abrir um documento**, a página é ajustada à altura da janela: fica inteira no ecrã e não há nada para deslocar para cima ou para baixo. A primeira página aparece no meio do ecrã.
- **A roda do rato** avança pela fila: rodar para baixo passa à página seguinte e rodar para cima volta atrás. Se o zoom tiver sido aumentado ao ponto de a página ficar mais alta do que a janela, a roda desloca primeiro essa página até ao fim e só depois passa à seguinte.
- **O touchpad** percorre a fila com um deslize lateral, como em qualquer outro lado.
- **Ir para uma página**, a partir da lista **Páginas** ou de uma ligação no documento, traz essa página para o meio do ecrã.

Ao mudar para Horizontal com um documento já aberto, este mantém o zoom atual. O ajuste à altura da janela é feito quando um documento é aberto.

## Onde a escolha fica guardada

A definição fica guardada no armazenamento do browser, neste dispositivo. Com sessão iniciada, também é guardada na sua conta, e os seus outros dispositivos seguem-na: vale a alteração mais recente. Sem sessão iniciada, fica neste dispositivo. **Repor predefinições**, no fundo de Ajustar esta aplicação, volta a pô-la em Horizontal e, com sessão iniciada, os seus outros dispositivos também a seguem.`,
  },
  {
    id: 'select-several',
    title: 'Selecionar várias anotações de uma vez',
    summary: 'Desenhe uma caixa à volta de várias anotações e mova-as ou elimine-as em conjunto.',
    group: 'Como funciona',
    body: `Pode selecionar várias anotações de uma vez (retângulos, vistos, destaques, texto e o resto) e depois movê-las ou eliminá-las em conjunto.

## Num telemóvel ou tablet

1. Confirme que não tem nenhuma ferramenta de desenho ativa. Na app para telemóvel, toque em **Concluído** para fechar **Anotar**, ou toque em **Preencher**.
2. Toque sem soltar numa parte vazia da página. Passado um instante, aparece um pequeno ponto cor de laranja debaixo do seu dedo. (Tocar sem soltar numa palavra seleciona antes a palavra, com um botão **Copiar** por cima.)
3. Sem levantar o dedo, arraste. Uma caixa acompanha-o.
4. Solte. Ficam selecionadas todas as anotações em que a caixa toca.

Um deslize rápido continua a passar as páginas, e um toque numa parte vazia da página limpa a seleção.

## Num computador

Com a ferramenta **Selecionar**, arraste por uma parte vazia da página. Clique numa anotação com Shift premido para a juntar à seleção ou a retirar.

## Depois de selecionadas

- Arraste qualquer uma delas para as mover todas.
- Toque no caixote do lixo vermelho ao lado delas para as eliminar todas. **Anular** volta a trazê-las todas num só passo.

Num computador, a caixa deixa de fora os traços de marcador, para não apanhar o destaque debaixo do texto que está a enquadrar. Clique num destaque para o selecionar sozinho. Num telemóvel ou tablet, a caixa apanha também os destaques, porque **Anotar** começa com o marcador.`,
  },
  {
    id: 'send-to-sign-security',
    title: 'Qual é a segurança de uma assinatura certificada?',
    summary: 'O que é encriptado, o que o nosso servidor consegue ver e como funciona o registo de auditoria.',
    group: 'Privacidade e segurança',
    body: `A assinatura certificada, disponível no site do Universal PDF e na app para computador, é a única funcionalidade em que o seu documento tem de sair do seu dispositivo: é guardado para que o signatário o possa abrir e para que fique um registo. Eis exatamente o que isso implica. Enviar um PDF para assinatura sem ela não carrega nada; o ficheiro só vai para onde o enviar.

## A encriptação, em termos simples

- **Em trânsito:** tudo o que circula entre a app e o nosso servidor passa por HTTPS, por isso vai encriptado pelo caminho.
- **Em repouso:** o documento guardado fica num armazenamento privado e encriptado, que não é de leitura pública.
- **Não é ponto a ponto:** somos nós que detemos as chaves desse armazenamento, por isso os nossos sistemas conseguem ler o documento. Isso é necessário para que o servidor o entregue ao signatário e calcule a impressão digital de cada versão. A sua proteção é um compromisso sobre a forma como gerimos o serviço, não uma garantia matemática. Se isso for importante para um determinado documento, não o envie desta forma.

O email é uma questão à parte. Se a app enviar o PDF como anexo, este fica tão privado quanto a caixa de correio do destinatário e qualquer local para onde o email seja reencaminhado.

## A ligação é a chave

A ligação de cada signatário contém um código aleatório longo que, na prática, não pode ser adivinhado. Quando é aberta, o nosso servidor verifica o código e, se for válido, dá ao navegador um endereço temporário para o documento, que funciona durante 10 minutos. As ligações deixam de funcionar ao fim de 30 dias e, depois de uma pessoa assinar, a sua ligação não pode ser usada para assinar novamente.

## Qualquer pessoa com a ligação, ou só o destinatário

Com **Qualquer pessoa com a ligação**, quem tiver a ligação pode abrir e assinar. Se o email for reencaminhado, o novo leitor pode assinar.

Com **Só a pessoa a quem é endereçado**, o documento só abre quando o visitante prova que consegue ler o endereço introduzido:

- O visitante escreve o endereço. Se corresponder, é enviado um código de 6 dígitos para o endereço introduzido pelo remetente, nunca para algo que o visitante tenha escrito.
- O código é válido durante 10 minutos e permite 5 tentativas, partilhadas com o PIN, se existir. Podem ser enviados no máximo 5 códigos por ligação, com pelo menos um minuto de intervalo.
- Depois da verificação, o visitante tem 4 horas para ler e assinar.
- Também é possível exigir um PIN de 6 dígitos, que a app gera para ser comunicado por telefone ou mensagem. Só é guardada uma impressão digital SHA-256 do PIN, com salt, e é por isso que não pode voltar a ser mostrado.

## O registo de auditoria

Sempre que uma cópia assinada é devolvida, o nosso servidor calcula a respetiva impressão digital SHA-256 e regista-a juntamente com a impressão digital da versão que substituiu. Basta alterar um único byte do ficheiro para que a impressão digital mude por completo, por isso qualquer pessoa pode comparar uma cópia do documento com o certificado. Cada evento é registado com a hora indicada pelo nosso servidor, o endereço de email do signatário, o respetivo endereço IP e os dados do navegador. O certificado público mostra apenas o país, nunca o endereço IP completo.

A página do certificado pode ser vista por qualquer pessoa que tenha a respetiva ligação, por isso partilhe-a com o mesmo cuidado que o documento.`,
  },
  {
    id: 'locking-a-pdf',
    title: 'Proteger um PDF com palavra-passe',
    summary: 'A encriptação usada, porque a palavra-passe é tudo e o que fazer se a esquecer.',
    group: 'Privacidade e segurança',
    body: `Nas opções de Exportação avançada pode proteger um PDF com uma palavra-passe ou um PIN. A partir daí, quem abrir o ficheiro precisa da palavra-passe para ver qualquer conteúdo, em qualquer app de PDF que suporte a encriptação PDF moderna.

## O que a proteção faz realmente

O Universal PDF usa a encriptação mais forte que a norma PDF oferece: **AES-256**, tal como definida no PDF 2.0. O texto, as imagens e o restante conteúdo são selados com uma chave aleatória de 256 bits criada para esse ficheiro. Essa chave, por sua vez, é protegida com a sua palavra-passe.

A encriptação é feita no seu dispositivo. A palavra-passe nunca é enviada para lado nenhum, e nós nunca a vemos.

## Porque a palavra-passe é tudo

O AES-256 em si não é o ponto fraco. A única forma prática de entrar num ficheiro bem protegido é adivinhar a palavra-passe, vezes sem conta. O PDF 2.0 torna cada tentativa deliberadamente lenta, o que ajuda muito, mas alguém com hardware potente e tempo pode ainda assim experimentar um número muito elevado de tentativas.

Por isso, a app mostra aproximadamente quanto tempo a palavra-passe resistiria a um atacante determinado, e é deliberadamente prudente. Um PIN de 4 dígitos cai em instantes. Uma frase-passe longa, com várias palavras sem relação entre si, pode resistir mais tempo do que alguém estará disposto a esperar. Escolha a palavra-passe de acordo com a importância do documento.

## O que não faz

Algumas apps permitem impedir que as pessoas imprimam ou copiem um PDF sem palavra-passe. Essas restrições são apenas pedidos à app de leitura e são fáceis de remover, por isso o Universal PDF não as oferece. Quem tiver a palavra-passe pode fazer tudo com o documento.

## Se esquecer a palavra-passe

Ninguém a consegue recuperar, nem mesmo nós. Não existe reposição nem porta das traseiras. Guarde a palavra-passe num local seguro, ou mantenha uma cópia desprotegida num local seguro.

## Abrir PDF protegidos

O Universal PDF consegue abrir PDF protegidos com AES-256 por outras apps. Pede a palavra-passe e desprotege o ficheiro no seu dispositivo. Alguns PDF usam esquemas de encriptação mais antigos que a app não consegue abrir; nesse caso, use a app que os protegeu.

Sugestão: as palavras-passe compostas por letras da Europa Ocidental, números e símbolos comuns funcionam de forma fiável em qualquer app de PDF. Algumas apps tratam outros carateres, como letras gregas, cirílicas ou chinesas, ou emoji, de forma diferente, por isso a app avisa se a palavra-passe incluir algum.`,
  },
]

export default articles
