# Worker de credenciais TURN — Sala 16

Worker Cloudflare que gera credenciais TURN de curta duração para o site da
Sala 16. O TURN é **opcional**: sem endpoint configurado, ou se ele falhar, o
site continua funcionando com STUN e tenta a conexão direta.

O endpoint é público por natureza (o navegador precisa chamá-lo), mas não
expõe o token da API TURN. A API oficial da Cloudflare recebe o token apenas
no servidor do Worker.

## Contrato do endpoint

- Métodos: `GET`, `POST` e `OPTIONS` (preflight CORS).
- Resposta de sucesso: `200` com `{ "iceServers": [ ... ] }`, no formato
  `RTCIceServer` aceito pelo navegador.
- Erros: JSON `{ "error": "..." }` com `403` (origem bloqueada), `405`
  (método), `500` (chave ausente) ou `502` (falha na Cloudflare).
- Cabeçalhos: `Cache-Control: no-store`, `Vary: Origin` e CORS.
- `ALLOWED_ORIGINS` vazio/ausente libera qualquer origem (`*`). Use isso
  apenas em teste.
- `TURN_TTL_SECONDS` padrão `3600`, limitado entre `300` e `86400`.

## Passo a passo pelo dashboard (sem instalar nada)

1. Crie uma conta gratuita na Cloudflare e abra **Realtime → TURN**.
   Crie uma TURN key e copie o **Key ID** e o **API token**. O token costuma
   aparecer uma única vez; guarde-o com cuidado. Nunca coloque esse token no
   repositório nem no cliente.

2. Em **Workers & Pages → Create → Worker**, crie o worker `sala16-turn`.
   No editor, substitua o conteúdo pelo arquivo `worker.mjs` deste diretório
   e clique em **Deploy**.

3. Abra **Settings → Variables and Secrets** e adicione:

   | Nome | Tipo | Valor |
   | --- | --- | --- |
   | `TURN_KEY_ID` | Texto | Key ID copiado da Cloudflare |
   | `TURN_KEY_API_TOKEN` | **Secret** | API token da TURN key |
   | `ALLOWED_ORIGINS` | Texto | `https://marlonvitorinoo.github.io` |
   | `TURN_TTL_SECONDS` | Texto | `3600` |

   `ALLOWED_ORIGINS` é uma lista separada por vírgulas de **origens** (sem
   caminho). Para testar em desenvolvimento local, acrescente também
   `http://127.0.0.1:5173`. Não inclua `/sala16/`: origem é só
   `protocolo://host[:porta]`.

4. Faça o deploy e copie a URL do Worker, algo como
   `https://sala16-turn.SEU-SUBDOMINIO.workers.dev`.

5. No repositório do site, abra **Settings → Secrets and variables →
   Actions → Variables** e crie a variável `VITE_TURN_ENDPOINT` com a URL do
   Worker. Ela é embutida no build; não é um segredo.

6. Faça push na `main`. O build passa a incluir o endpoint e o site busca as
   credenciais antes de entrar na sala.

7. Teste com o DevTools aberto em **Network**: deve aparecer uma chamada ao
   Worker retornando `iceServers`. No diagnóstico,
   `session.debugState().turnConfigured` deve ser `true`.

8. Segurança: o endpoint é público. `ALLOWED_ORIGINS` reduz abuso casual, mas
   **não é autenticação forte** (o cabeçalho `Origin` pode ser falsificado fora
   do navegador). Use TTL curto e, se necessário, rate limiting/limites de uso
   na Cloudflare. Nunca coloque `TURN_KEY_API_TOKEN` no cliente.

## Alternativa via CLI (opcional)

Quem preferir terminal pode usar o Wrangler sem instalar globalmente, a
partir deste diretório:

```powershell
npx wrangler deploy
npx wrangler secret put TURN_KEY_ID
npx wrangler secret put TURN_KEY_API_TOKEN
```

`ALLOWED_ORIGINS` e `TURN_TTL_SECONDS` podem ser definidas no dashboard ou em
`[vars]` no `wrangler.toml` (não são segredos). Para testar localmente:

```powershell
npx wrangler dev
```

## Configuração no site

- `VITE_TURN_ENDPOINT`: URL do Worker. Preferencial, pois as credenciais são
  de curta duração.
- `VITE_TURN_ICE_SERVERS`: fallback estático opcional, um JSON array de
  `RTCIceServer`, para provedores de credencial fixa (ex.: Metered). Use
  apenas se realmente precisar de um relay permanente.

Veja `.env.example` na raiz do projeto. Em produção, a variável
`VITE_TURN_ENDPOINT` deve ser definida no build (GitHub Actions), não em um
arquivo `.env` local.

## Diagnóstico

- `console.warn` com `[sala16] TURN indisponível; seguindo sem relay.` indica
  que o endpoint falhou, demorou mais de 4 s ou devolveu JSON inválido. A sala
  continua abrindo com o fallback estático.
- `403 origin not allowed`: confira `ALLOWED_ORIGINS` (origem exata, sem
  caminho) e se o site está sendo servido por essa origem.
- `500 TURN key not configured`: faltam `TURN_KEY_ID` ou
  `TURN_KEY_API_TOKEN` nas variáveis do Worker.
- `502 turn credential request failed`: a Cloudflare recusou a geração.
  Confira a TURN key, o token e os limites da conta.
