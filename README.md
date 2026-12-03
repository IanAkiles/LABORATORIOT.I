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

## Estrutura

- `index.html`: entrada do GitHub Pages, encaminha ao laboratório.
- `laboratorio-ti.html`: atividades e botão discreto em formato de disco.
- `jam.html`, `assets/jam.css`, `assets/jam.js`: sala pública da turma.
- `jam-config.js`: endereço público do serviço, sem credenciais.
- `jam-service/`: cópia do código do serviço publicado com Sites, painel e testes.

O serviço guarda apenas o convite atual em R2. As escritas exigem identidade validada pela hospedagem, email autorizado no segredo `JAM_ADMIN_EMAIL`, origem da própria aplicação e JSON validado. O botão secreto é uma brincadeira de descoberta; a proteção do painel acontece no servidor. A edição usa a versão do registro para evitar sobrescritas entre abas. Os alunos têm acesso somente à leitura pública.

O serviço não consulta o estado da sessão no Spotify e não controla reprodução ou fila. O professor deve ocultar convites antigos. Se o serviço ficar indisponível, a sala remove o convite exibido e oferece uma nova tentativa.

## Verificação

```sh
node --test tests/jam.test.mjs
cd jam-service
node build.mjs
node --test test.mjs
```

Para republicar o serviço, use o fluxo de publicação do projeto Sites indicado em `jam-service/.openai/hosting.json`; copiar esses arquivos para o GitHub não atualiza o serviço automaticamente. O GitHub Pages publica a interface estática a partir de `main`.

Biblioteca QR: `qrcode-generator`, Kazuhiko Arase, licença MIT preservada no arquivo. Origem: https://github.com/kazuhikoarase/qrcode-generator/blob/master/js/dist/qrcode.js
