# Recall

SaaS de telefonia digital empresarial. Fundação do MVP: catálogo simulado, contratação de linha fictícia e caixa de SMS de demonstração. Não provisiona números reais, não realiza chamadas e não recebe SMS reais.

## Desenvolvimento local

Requisitos: Node.js 22, npm e Docker Compose.

```sh
cp .env.example .env
docker compose up -d --wait postgres
npm install
npm run db:generate
npm run db:push
npm run dev:api
```

Em outro terminal: `npm run dev:web`. Abra http://localhost:3000. API: http://127.0.0.1:3333/api/health. Para testar: `npm test`. Para compilar: `npm run build`.

O Prisma utiliza DATABASE_URL definida na raiz (carregada pelos scripts via dotenv-cli). O front-end chama um proxy Next local; API e PostgreSQL escutam apenas no loopback. Não exponha este protótipo na internet: ainda não possui autenticação, isolamento de clientes ou autorização. Use exclusivamente dados fictícios. O armazenamento é persistente no Postgres local.

## Roadmap
- Autenticação e organizações com isolamento de dados.
- Fornecedor real: contrato, KYC e integração homologada.
- SMS inbound: assinatura de webhook, deduplicação, criptografia e retenção.
- Assinaturas, pagamentos e provisionamento assíncrono.
- Telefonia SIP/WebRTC após confirmar suporte a voz no mesmo número.
