# SALA 16

**No ar:** https://marlonvitorinoo.github.io/sala16/

Cinema privado no navegador: qualquer pessoa da sala pode compartilhar a própria tela com áudio, cada uma escolhe um personagem e um assento, e todos assistem juntos na tela grande.

**Criado por Marlon Vitorino.**

- Site: GitHub Pages (estático, sem servidor de vídeo)
- Vídeo: WebRTC ponto a ponto via [Trystero](https://github.com/dmotz/trystero)
- Contas: nenhuma. A sala é um link privado.
- Capacidade: até 12 pessoas por sala, uma por assento desenhado.
- Resoluções de transmissão: **720p**, **1080p** e **4K** — todas a **60fps**.

## O que já funciona

- Criar sala privada com link de convite (`#/sala/CODIGO~host`).
- Escolher nome, cabelo, cor de cabelo, roupa e tom de pele.
- Cinema em pixel art 16-bit com personagens sentados e a tela grande.
- Modo **Sala**, **Foco** e **Tela cheia**.
- Host e convidados podem compartilhar a tela com áudio do sistema (quando o navegador entrega áudio do sistema), com detecção de áudio ausente.
- Três resoluções a 60fps, cada uma com bitrate próprio.
- Quem entra depois da transmissão começar recebe todas as telas ativas automaticamente.
- Cinema escurece durante a transmissão e os personagens ficam parados.
- Chat, reações flutuantes, troca de assento e expulsão pelo host.
- Host pode trancar a entrada; qualquer pessoa pode parar a própria transmissão por um botão dentro do app.
- Aviso com a captura real de quem transmite e com a resolução/fps que chega para cada espectador.
- Salas 1, 2, 3… até 12 aparecem quando mais de uma pessoa transmite; clicar troca a tela exibida no cinema e no foco.
- Sem cadastro, sem instalação e sem catálogo público de salas.

## 📱 Aplicativo Android (APK)

Baixe o APK mais recente na aba **[Releases](https://github.com/MarlonVitorinoo/sala16/releases/latest)**.

- Versão atual: **1.6** (release assinado)
- Requisitos: **Android 10+** (testado no Moto G15 / Android 15)
- SHA-256: `B54AD3E20D89A05BED3FA5E952F98ECDD27329E39C64DCC6F0D8CAA0D24C2F05`
- A 1.6 embute o site atual (chat de voz) e mantém a transmissão viva quando o app vai para segundo plano.

### Instalação
1. Baixe o `Sala16-1.6.apk` na release.
2. Permita instalar de fontes desconhecidas para o navegador/app de arquivos.
3. O Android/Google Play Protect pode avisar que o app não é verificado porque o APK não vem da Play Store. Toque em **Instalar mesmo assim** e, se aparecer, em **Manter app**.
4. Abra o Sala 16, entre na sala e inicie a transmissão. Aceite a captura de tela e a isenção de bateria.
5. Em **Ajustes → Apps → Sala 16 → Bateria**, escolha **Sem restrições** (na Motorola: **Bateria → Otimização de bateria → Todos os apps → Sala 16 → Não otimizar**).

O aviso do Play Protect é esperado para qualquer APK fora da Play Store; ele não indica um problema no app. Este APK é assinado em release e não é uma build de depuração.

> Se você instalou a versão de teste 1.3 (debug), desinstale antes de instalar esta. A assinatura é diferente.

## Rodar localmente

```bash
npm install
npm run dev
```

Abra `http://127.0.0.1:5173`. Para testar com duas pessoas no mesmo computador, abra a segunda sessão em outra janela anônima (ou outro navegador) para ter uma identidade separada.

Build de produção:

```bash
npm run build
npm run preview
```

## Como compartilhar a tela

Funciona em navegadores Chromium no computador — Chrome, Edge, Brave e Opera — e também em Firefox e Safari, com as limitações de áudio abaixo. Não é necessário trocar de navegador.

1. Clique em **Compartilhar tela** no topo da sala.
2. Para filmes, escolha a **guia** do vídeo e marque **Compartilhar áudio da guia**.
3. Para jogos, escolha a **janela** do jogo. A barra de aviso do navegador fica fora da captura.
4. Para som do computador inteiro, escolha **Tela inteira** e marque **Compartilhar áudio do sistema**.
5. Se a barra de aviso entrar na transmissão, clique em **Ocultar** nela.

No Windows, Chrome, Edge, Brave e Opera capturam áudio da tela inteira. Firefox e Safari compartilham vídeo, mas não entregam áudio do sistema; nesses casos o site continua funcionando e avisa que nenhum som foi capturado. No celular, use o app Android para transmitir em segundo plano.

A barra “O http://… está compartilhando sua tela” é uma proteção obrigatória do navegador. O site não consegue removê-la; escolher guia ou janela evita que ela apareça para quem assiste.

### 60fps de verdade

Todas as resoluções pedem 60fps ao navegador. Quem transmite vê no rodapé da sala a resolução e o fps que o navegador realmente entregou (ex.: `1920×1080 · 60fps`). Se aparecer 30fps, o navegador ou a fonte limitou a captura — normalmente acontece ao compartilhar uma guia em vez de uma janela/tela. Feche a transmissão e compartilhe a janela do jogo para tentar novamente.

Todas as resoluções usam `maintain-resolution`: o navegador segura a resolução cheia em vez de baixar para 720p ou 480p para salvar fps. Ao entrar em **Foco** ou **Tela cheia**, o app pede a quem está transmitindo para reaplicar a captura e o bitrate máximos, então a imagem grande usa a melhor qualidade que a fonte permite.

Quem transmite vê a captura real (ex.: `1920×1080 · 60fps`) e cada espectador vê no rodapé o que está chegando (ex.: `recebendo 1920×1080 · 60fps`). Se esse número vier menor que 1280 px, o navegador reduziu a transmissão por falta de banda — nesse caso, use cabo, feche downloads ou diminua a resolução.

No modo foco, o selo mostra `ampliado` quando o monitor do espectador tem mais pixels que o stream. Isso é física, não bug: 1080p num monitor 4K é esticado. A única forma de ganhar nitidez real nesse caso é quem está transmitindo usar a resolução 4K — o que exige uma tela 4K e upload forte.

O **4K** só sai em 4K se você compartilhar uma tela 4K e tiver upload de sobra. Como o vídeo é P2P em malha, cada pessoa que transmite envia uma cópia para cada espectador: 4K funciona bem com 1 ou 2 espectadores; em salas cheias, 1080p60 é mais realista.

## Tema de Natal automático

Entre **1º de dezembro e 6 de janeiro** (horário local), a interface ganha neve caindo sobre a tela e neve real acumulada nos painéis. A landing recebe luzes, guirlanda, árvore, boneco de neve, presentes, pipoca e rolo de filme; a sala recebe luzes no topo da barra e um gorro na marca.

Os botões da sala usam ícones em pixel art — play, pessoas, 4K e cadeado — mantendo o relevo dos CTAs. Fora do período o tema desliga sozinho: um timer recalculado à meia-noite remove a decoração mesmo se a aba ficar aberta durante a virada. Nada é salvo no navegador e não existe botão para ligar/desligar — é só data.

Quem prefere menos animação mantém o visual, mas a neve caindo é escondida pelo `prefers-reduced-motion`.

## Deploy no GitHub Pages

O workflow em `.github/workflows/deploy.yml` publica o build automaticamente a cada push na branch `main`.

1. Crie um repositório público chamado `sala16`.
2. Envie o projeto para a branch `main`.
3. No GitHub, vá em **Settings → Pages** e escolha **GitHub Actions** como fonte.
4. O site fica em `https://SEU-USUARIO.github.io/sala16/`.

As variáveis opcionais `VITE_TURN_ENDPOINT` e `VITE_TURN_ICE_SERVERS` são lidas de **Actions → Variables**; sem elas o site publica normal, só sem relay.

O `vite.config.ts` usa `base: './'`, então os arquivos funcionam tanto na raiz quanto em subpastas do Pages.

## Privacidade e arquitetura

Não existe backend de salas, banco de dados nem servidor de vídeo. O link da sala carrega o ID do host; a descoberta acontece por relays públicos do Nostr (Trystero) e o vídeo/áudio segue direto entre os navegadores por WebRTC. O estado da sala (assentos, chat, transmissão) é replicado entre os participantes.

## Conexão e TURN (opcional)

O vídeo usa WebRTC ponto a ponto. Na maioria das redes a conexão direta funciona; em redes corporativas, NAT simétrico ou CGNAT pode ser necessário um relay TURN. O site tenta o TURN quando `VITE_TURN_ENDPOINT` está configurado e cai para a conexão direta quando não está.

Para ativar com Cloudflare Realtime TURN:

1. Crie uma TURN key no painel da Cloudflare e publique o Worker de `workers/turn` (passo a passo em `workers/turn/README.md`).
2. No GitHub do projeto, em **Settings → Secrets and variables → Actions → Variables**, defina `VITE_TURN_ENDPOINT` com a URL do Worker.
3. Faça push na `main`. O build embute o endpoint e as credenciais de curta duração passam a ser buscadas antes de entrar na sala.

Também é possível usar credenciais fixas de outro provedor em `VITE_TURN_ICE_SERVERS` (JSON). Sem TURN configurado, a mensagem de erro avisa que a rede bloqueou a conexão direta e sugere tentar outra rede.

## Limites conhecidos

- O host precisa ficar com a aba aberta e conectada. Se ele sair, a sessão termina.
- Até 12 pessoas, uma por assento. Com várias transmissões ao mesmo tempo, o upload de cada sharer e a malha P2P pesam.
- Conteúdo com DRM (Netflix, Disney+, etc.) pode aparecer preto: o navegador bloqueia a captura.
- Não há gravação das transmissões. O chat de voz usa o microfone do navegador (no app Android, o microfone é pedido na primeira vez).
- Safari e navegadores móveis têm suporte limitado a compartilhamento de tela.

## Licença

MIT © 2026 Marlon Vitorino. Veja `LICENSE`.
