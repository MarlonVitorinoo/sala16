# SALA 16

**No ar:** https://marlonvitorinoo.github.io/sala16/

Cinema privado no navegador: o host compartilha a tela com áudio, cada pessoa escolhe um personagem e um assento, e todos assistem juntos na tela grande.

**Criado por Marlon Vitorino.**

- Site: GitHub Pages (estático, sem servidor de vídeo)
- Vídeo: WebRTC ponto a ponto via [Trystero](https://github.com/dmotz/trystero)
- Contas: nenhuma. A sala é um link privado.
- Capacidade: até 8 pessoas por sala, 12 assentos desenhados.
- Modos de transmissão: Filme, Jogo, Trabalho e **4K** — todos a **60fps**.

## O que já funciona

- Criar sala privada com link de convite (`#/sala/CODIGO~host`).
- Escolher nome, cabelo, cor de cabelo, roupa e tom de pele.
- Cinema em pixel art 16-bit com personagens sentados e a tela grande.
- Modo **Sala**, **Foco** e **Tela cheia**.
- Compartilhar tela com áudio do sistema, com detecção de áudio ausente.
- Quatro presets de qualidade a 60fps, todos com resolução e bitrate próprios.
- Quem entra depois da transmissão começar recebe o stream automaticamente.
- Cinema escurece durante a transmissão e os personagens ficam parados.
- Chat, reações flutuantes, troca de assento e expulsão pelo host.
- Host pode trancar a entrada e parar a transmissão por um botão dentro do app.
- Aviso com a captura real do host e com a resolução/fps que chega para cada convidado.
- Sem cadastro, sem instalação e sem catálogo público de salas.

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

1. Use **Chrome ou Edge no computador**.
2. Clique em **Compartilhar tela** no topo da sala.
3. Para filmes, escolha a **guia** do vídeo e marque **Compartilhar áudio da guia**.
4. Para jogos, escolha a **janela** do jogo. A barra de aviso do Chrome fica fora da captura.
5. Se usar **Tela inteira**, a barra do Chrome entra na transmissão; clique em **Ocultar** nela.

A barra “O http://… está compartilhando sua tela” é uma proteção obrigatória do navegador. O site não consegue removê-la; escolher guia ou janela evita que ela apareça para quem assiste.

### 60fps de verdade

Todos os presets pedem 60fps ao navegador. O host vê no rodapé da sala a resolução e o fps que o Chrome realmente entregou (ex.: `1920×1080 · 60fps`). Se aparecer 30fps, o navegador ou a fonte limitou a captura — normalmente acontece ao compartilhar uma guia em vez de uma janela/tela. Feche a transmissão e compartilhe a janela do jogo para tentar novamente.

O modo **Filme/Trabalho** usa `maintain-resolution`: o Chrome segura a resolução cheia em vez de baixar para 720p ou 480p para salvar fps. Ao entrar em **Foco** ou **Tela cheia**, o app pede ao host para reaplicar a captura e o bitrate máximos, então a imagem grande usa a melhor qualidade que a fonte permite.

O host vê a captura real (ex.: `1920×1080 · 60fps`) e cada convidado vê no rodapé o que está chegando (ex.: `recebendo 1920×1080 · 60fps`). Se esse número vier menor que 1280 px, o Chrome reduziu a transmissão por falta de banda — nesse caso, use cabo, feche downloads ou diminua o preset.

No modo foco, o selo mostra `ampliado` quando o monitor do espectador tem mais pixels que o stream. Isso é física, não bug: 1080p num monitor 4K é esticado. A única forma de ganhar nitidez real nesse caso é o host transmitir em 4K — o que exige uma tela 4K e upload forte.

O **4K** só sai em 4K se você compartilhar uma tela 4K e tiver upload de sobra. Como o vídeo é P2P em malha, o host envia uma cópia para cada pessoa: 4K funciona bem com 1 ou 2 espectadores; em salas cheias, 1080p60 é mais realista.

## Deploy no GitHub Pages

O workflow em `.github/workflows/deploy.yml` publica o build automaticamente a cada push na branch `main`.

1. Crie um repositório público chamado `sala16`.
2. Envie o projeto para a branch `main`.
3. No GitHub, vá em **Settings → Pages** e escolha **GitHub Actions** como fonte.
4. O site fica em `https://SEU-USUARIO.github.io/sala16/`.

O `vite.config.ts` usa `base: './'`, então os arquivos funcionam tanto na raiz quanto em subpastas do Pages.

## Privacidade e arquitetura

Não existe backend de salas, banco de dados nem servidor de vídeo. O link da sala carrega o ID do host; a descoberta acontece por relays públicos do Nostr (Trystero) e o vídeo/áudio segue direto entre os navegadores por WebRTC. O estado da sala (assentos, chat, transmissão) é replicado entre os participantes.

O TURN fica **desligado por padrão** de propósito: um TURN morto faz o Trystero esperar por candidatos de relay e pode derrubar conexões que funcionariam direto. Para redes corporativas muito restritas, configure um TURN próprio em `src/config.ts` (Cloudflare Realtime TURN, por exemplo) e teste antes de publicar.

## Limites conhecidos

- O host precisa ficar com a aba aberta e conectada. Se ele sair, a sessão termina.
- Até 8 pessoas. Acima disso, o upload do host e a malha P2P pesam.
- Conteúdo com DRM (Netflix, Disney+, etc.) pode aparecer preto: o navegador bloqueia a captura.
- Não há gravação nem chat de voz; para voz, o Discord continua funcionando.
- Safari e navegadores móveis têm suporte limitado a compartilhamento de tela.

## Licença

MIT © 2026 Marlon Vitorino. Veja `LICENSE`.
