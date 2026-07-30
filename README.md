# Ebook Azure Foundry AI — Site de Vendas

Plataforma de venda do ebook **"Azure Foundry AI — Guia para Certificação AI-901 + Comparativo de Ferramentas"** com pagamento via Mercado Pago (Pix e Cartão).

Projeto educacional — criado durante aulas práticas de desenvolvimento web com pagamentos.

---

## Stack

| Camada | Tecnologia |
|--------|-----------|
| Runtime | Node.js 20 + Express 4 (CommonJS) |
| Frontend | EJS (server-side) + Tailwind CSS (CDN) |
| Banco | SQLite (`better-sqlite3`) com volume persistente |
| Pagamento | Mercado Pago — raw HTTP (sem SDK) |
| Email | Resend |
| Segurança | Helmet, rate-limit, HMAC, CSP |
| Deploy | Railway (hobby, volume `/data`) |

---

## Como rodar

```bash
# 1. Instalar dependências
npm install

# 2. Configurar variáveis de ambiente
cp .env.example .env
# Preencha MP_ACCESS_TOKEN, MP_PUBLIC_KEY, MP_WEBHOOK_SECRET, RESEND_API_KEY

# 3. Iniciar servidor
npm run dev
# Abrir http://localhost:3000
```

---

## Endpoints

| Rota | Método | Descrição |
|------|--------|-----------|
| `/` | GET | Landing page |
| `/test-pix` | GET | Página isolada para testar PIX |
| `/obrigado/:orderId` | GET | Confirmação de compra |
| `/download/:token` | GET | Download do PDF (token HMAC, 24h, 3 usos) |
| `/health` | GET | Liveness check |
| `/api/pix` | POST | Criar pagamento PIX |
| `/api/card` | POST | Criar pagamento com cartão (tokenizado no frontend) |
| `/api/checkout` | POST | Criar preferência Checkout Pro (redirect) |
| `/api/payment/:id/status` | GET | Consultar status do pagamento (consulta MP direto) |
| `/api/download/regenerate` | POST | Reenviar link de download por email |
| `/webhook/mp` | POST | Webhook do Mercado Pago (assinatura HMAC validada) |

---

## Fluxo de pagamento

### PIX
1. Usuário preenche formulário (nome, email, CPF) e seleciona PIX
2. Frontend chama `POST /api/pix` com dados do comprador
3. Servidor faz `POST https://api.mercadopago.com/v1/payments` (raw HTTP, sem SDK)
4. MP retorna QR Code (base64) e código copia-e-cola
5. Frontend exibe QR Code e inicia polling a cada 5s em `GET /api/payment/:id/status`
6. Quando usuário paga, o status endpoint consulta o MP diretamente e retorna `approved`
7. Frontend exibe tela de sucesso; servidor emite link de download e envia email

### Cartão
1. Usuário preenche formulário + dados do cartão e seleciona Cartão
2. Frontend tokeniza o cartão via SDK do MP (`MercadoPago.createCardToken`)
3. Token é enviado para `POST /api/card`
4. Servidor faz `POST https://api.mercadopago.com/v1/payments` (raw HTTP)
5. Se aprovado, exibe sucesso e envia email com link de download

---

## Por que raw HTTP em vez do SDK?

O SDK oficial `mercadopago` (v2.x) apresentou erros de "unauthorized" mesmo com credenciais válidas ao criar pagamentos PIX e cartão. A causa provável foi regressão em versões intermediárias do SDK (entre 2.0.10 e 2.13.0) no tratamento do header `X-Idempotency-Key` ou na serialização do body.

A solução foi substituir o SDK por chamadas `fetch` diretas para a API REST do MP (`api.mercadopago.com/v1/payments`), mesma abordagem usada com sucesso no projeto **OLX Hunter** (Python + httpx).

**Segurança**: a raw HTTP usa o mesmo endpoint HTTPS, mesma autenticação (Bearer token) e mesmo TLS. A única diferença é eliminar uma camada de abstração. O token de acesso nunca é exposto ao cliente.

---

## Idempotência

- Header `X-Idempotency-Key` enviado pelo frontend (UUID v4)
- Se ausente, o servidor gera automaticamente
- Middleware armazena resposta em tabela `idempotency_keys` por 24h
- Evita cobrança duplicada em caso de retry

---

## Polling de status (sem webhook)

O site usa polling ativo como fallback para o webhook:

```js
// Frontend: a cada 5s, até 5 minutos
setInterval(function () {
  fetch('/api/payment/' + orderId + '/status')
    .then(r => r.json())
    .then(st => { if (st.status === 'approved') mostrarSucesso(); })
}, 5000);
```

O endpoint `/api/payment/:id/status` consulta o MP diretamente (`GET /v1/payments/{id}`), atualiza o banco e retorna o status atual. Isso funciona independente de webhook configurado.

---

## Webhook (opcional, mas recomendado)

Configure no painel do Mercado Pago:
```
https://seudominio.com/webhook/mp
```

O webhook valida assinatura HMAC (`X-Signature`) com timing-safe compare, verifica timestamp contra replay attack (5 min de tolerância) e refetch o pagamento da API do MP antes de processar (não confia no body do webhook).

---

## Deploy no Railway

```bash
railway login
railway init
railway volume create --mount-path /data
railway up
```

Variáveis obrigatórias no dashboard do Railway:
- `MP_ACCESS_TOKEN`, `MP_PUBLIC_KEY`, `MP_WEBHOOK_SECRET`
- `DATABASE_PATH=/data/orders.db`
- `FILES_DIR=/data/files`
- `NODE_ENV=production`
- `PUBLIC_URL=https://seu-site.up.railway.app`

> O comando `railway up` sobe o código mas **não atualiza variáveis de ambiente**. Use `railway variables set` para isso.

---

## Segurança

- Webhook com assinatura HMAC + timing-safe compare + anti-replay
- Cartão tokenizado no frontend — servidor nunca vê o número
- Idempotency-Key evita cobrança duplicada
- Rate limit: 200/min landing, 5/min checkout, 1000/min webhook
- Helmet com CSP restritiva
- Token de download: HMAC-SHA256, 24h, 3 usos máximos
- Logs estruturados com Winston (sem vazar dados sensíveis)

---

## Lições aprendidas

1. **SDK nem sempre é a melhor opção** — raw HTTP deu mais controle e previsibilidade
2. **Cache do navegador** — `maxAge: 7d` causou bugs silenciosos; usar cache-busting (`?v=timestamp`)
3. **Railway env vars** — `railway up` não atualiza variáveis; usar `railway variables set`
4. **Polling + fallback** — não depender exclusivamente de webhook para confirmar pagamentos
5. **CPF no payload** — MP exige identification.type + number para PIX em produção
6. **Idempotency-Key obrigatória** — essencial para segurança em meios de pagamento
