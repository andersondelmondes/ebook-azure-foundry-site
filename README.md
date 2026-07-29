# Ebook Azure Foundry AI - Sales Site

Plataforma de venda do ebook **"Azure Foundry AI - Guia para Certificacao AI-901 + Comparativo de Ferramentas"**.
Pagamento via Mercado Pago (Pix e cartao), deploy no Railway. Specs em `../sdd-ebook-site.md` e ADRes em `../docs/adr/`.

## Stack

- Node.js 20 + Express 4 (CommonJS)
- EJS (views server-side) + Tailwind CSS via CDN
- SQLite (`better-sqlite3`) com volume persistente no Railway
- Mercado Pago SDK 2.x (tokenizacao no frontend)
- Resend (email) + Winston (logs) + Helmet (seguranca) + express-rate-limit
- Zod (validacao), uuid, node-cache

## Quick start

```bash
# 1. Instalar deps
npm install

# 2. Configurar env
cp .env.example .env
# preencha MP_ACCESS_TOKEN, MP_PUBLIC_KEY, MP_WEBHOOK_SECRET...

# 3. Criar banco + produto de exemplo
npm run seed

# 4. (opcional) colocar PDF do ebook em ./data/files/ebook-azure-foundry.pdf
#    para testar o download de verdade. Sem o arquivo, /download/:token
#    retorna 404 mas o fluxo de checkout continua funcionando.

# 5. Rodar
npm run dev
# abrir http://localhost:3000
```

## Endpoints

| Rota | Metodo | Descricao |
|------|--------|-----------|
| `/` | GET | Landing page |
| `/obrigado/:orderId` | GET | Confirmacao de compra |
| `/download/:token` | GET | Download do PDF (HMAC token, expira em 24h, max 3 usos) |
| `/health` | GET | Liveness |
| `/ready` | GET | Readiness (DB, env, disk) |
| `/api/pix` | POST | Cria pagamento Pix no MP |
| `/api/card` | POST | Cria pagamento cartao (token gerado pelo SDK JS) |
| `/api/download/regenerate` | POST | Reemite link de download por email |
| `/webhook/mp` | POST | Webhook do Mercado Pago (HMAC validado) |

## Deploy no Railway

1. `railway login && railway init`
2. `railway volume create --mount-path /data`
3. Configure as variaveis (ver `.env.example`) no dashboard telefando:
   - `DATABASE_PATH=/data/orders.db`
   - `FILES_DIR=/data/files`
   - `LOGS_DIR=/data/logs`
   - `NODE_ENV=production`
   - `PUBLIC_URL=https://ebook.seudominio.com.br`
   - credenciais MP, Resend, secret de download
4. `railway up`
5. Adicione dominio custom no dashboard Railway (CNAME para `<app>.up.railway.app`)
6. Configure o webhook no painel MP: `https://ebook.seudominio.com.br/webhook/mp`
   e copie o secret para `MP_WEBHOOK_SECRET`.

## Credenciais de teste (Mercado Pago)

- Use `MP_ACCESS_TOKEN=TEST-...` e `MP_PUBLIC_KEY=TEST-...`
- Cartao aprovado: `5031 4332 1540 6351` (Mastercard, CVV qualquer, validade futura)
- Cartao recusado: `5031 4332 1540 6352`
- Pix: gera QR code, mas precisa simular pagamento via painel MP
  (Suas integracoes > Teste > Simular pagamento).

## Testes

```bash
npm test          # vitest run (quando houver testes unitarios/integracao)
```

## Seguranca (resumo)

- Webhook MP valida assinatura HMAC (`X-Signature`) com constante-time compare.
- Cartao nunca chega ao servidor - tokenizado no frontend pelo SDK MP.
- Idempotency-Key obrigatoria em /api/pix e /api/card (evita cobranca dupla).
- Rate limit: 200/min landing, 5/min checkout (por IP+email), 1000/min webhook.
- Helmet com CSP estrita (libera apenas dominios do Mercado Pago).
- Tokens de download: HMAC 256 bits, expira em 24h, max 3 usos.

Veja `../docs/adr/` para a justificativa de cada decisao.

## Custo estimado

- Railway Hobby: ~$5/mes (patrocinado - custo efetivo R$ 0)
- Volume 1 GB: ~$0.15/mes
- Resend (email): gratis ate 100/dia
- Mercado Pago: ~4% por transacao (R$ 1,20 em R$ 29,90)
- **Total**: ~R$ 30-50/mes + % sobre vendas