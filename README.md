# Laboratório D T.I e Nivelamento

Atividades: https://ianakiles.github.io/LABORATORIOT.I/

Sala secreta: https://ianakiles.github.io/LABORATORIOT.I/jam.html

Painel do professor: https://laboratorio-ti-nivelamento-ian.akilesian424.chatgpt.site/admin

## Atualizar a Jam

1. Inicie uma Jam no Spotify e copie o convite em **Convidar → Compartilhar link**.
2. Entre no painel com a mesma conta ChatGPT usada para criar este projeto.
3. Cole o link. O painel gera um QR Code sem enviar o link a um gerador externo.
4. Confira a prévia e clique em **Publicar para a turma**.
5. Para usar a imagem original, abra **Prefiro enviar a imagem do QR Code**, selecione PNG, JPG ou WebP e informe o link da mesma Jam.
6. **Ocultar convite** retira o convite do laboratório. Encerre a Jam no Spotify separadamente.

O novo convite aparece ao abrir a sala. Páginas já abertas conferem atualizações a cada 30 segundos. O laboratório não exige conta dos alunos; a participação na Jam segue as regras e o login do Spotify.

Na sala Lado B, escaneie o QR da capa de vinil ou toque em **Entrar no Spotify** no celular. Na página do laboratório, pressione `Tab` e use **Ir direto às atividades** para pular o cabeçalho.

## Capa do álbum e cores automáticas

No painel do professor, clique em **Conectar Spotify e mostrar capa**. Autorize a leitura da música atual. Com um convite publicado, a sala exibe capa, faixa e artista e colore suavemente o fundo com uma cor da capa. O QR permanece branco e legível.

O Client ID público fica em `SPOTIFY_CLIENT_ID` no ambiente do serviço. Também é possível alterá-lo na configuração protegida do painel. A Redirect URI cadastrada no app Spotify precisa ser exatamente:

`https://laboratorio-ti-nivelamento-ian.akilesian424.chatgpt.site/spotify/callback`

O OAuth usa PKCE e apenas `user-read-currently-playing`. Tokens ficam no armazenamento privado do serviço, nunca no GitHub nem no navegador dos alunos. A leitura é da conta conectada, sem identificar a Jam: enquanto o convite estiver publicado, músicas tocadas fora dela também poderão aparecer. Oculte o convite ao terminar a aula ou desconecte o Spotify no painel.

A sala consulta atualizações a cada 10 segundos, com cache compartilhado e respeito ao limite de requisições do Spotify. Faixas locais, anúncios, erros e ausência de reprodução não exibem uma capa inventada. Pausas são identificadas. Na indisponibilidade da imagem, a música continua identificada e o tema volta ao azul.

## Estrutura

- `index.html`: entrada do GitHub Pages, encaminha ao laboratório.
- `laboratorio-ti.html`: atividades e botão discreto em formato de disco.
- `jam.html`, `assets/jam.css`, `assets/jam.js`: sala pública da turma.
- `assets/now-playing.js` e `assets/now-playing.css`: capa, metadados e tema por álbum.
- `jam-config.js`: endereço público do serviço, sem credenciais.
- `jam-service/`: cópia do código do serviço publicado com Sites, painel e testes.

O serviço guarda apenas o convite atual em R2. As escritas exigem identidade validada pela hospedagem, email autorizado no segredo `JAM_ADMIN_EMAIL`, origem da própria aplicação e JSON validado. O botão secreto é uma brincadeira de descoberta; a proteção do painel acontece no servidor. A edição usa a versão do registro para evitar sobrescritas entre abas. Os alunos têm acesso somente à leitura pública.

O serviço consulta a música atual da conta conectada, mas não confirma se a Jam ainda está aberta e não controla reprodução ou fila. O professor deve ocultar convites antigos. Se o serviço ficar indisponível, a sala remove o convite exibido e oferece uma nova tentativa.

## Verificação

```sh
node --test tests/jam.test.mjs tests/now-playing.test.mjs
cd jam-service
node build.mjs
node --test test.mjs spotify.test.mjs
```

Para republicar o serviço, use o fluxo de publicação do projeto Sites indicado em `jam-service/.openai/hosting.json`; copiar esses arquivos para o GitHub não atualiza o serviço automaticamente. O GitHub Pages publica a interface estática a partir de `main`.

Biblioteca QR: `qrcode-generator`, Kazuhiko Arase, licença MIT preservada no arquivo. Origem: https://github.com/kazuhikoarase/qrcode-generator/blob/master/js/dist/qrcode.js

Logo Spotify: arquivo oficial `Full_Logo_Black_RGB.svg`, obtido em https://developer.spotify.com/images/guidelines/design/2024-spotify-full-logo.zip e preservado sem alteração.

## Conferir as atividades antes da aula

Abra [a página de atividades](laboratorio-ti.html) em uma janela privada e confira cada cartão até o início efetivo do exercício. Um portal que abre não garante que os sites externos estejam disponíveis. Faça a checagem final na rede da escola e, para exercícios de digitação, teste também em um computador com teclado físico. Use dados fictícios no teste e não peça que um aluno se cadastre só para conferir um link.
