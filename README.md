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

O Prisma utiliza DATABASE_URL definida na raiz (carregada pelos scripts via dotenv-cli). O front-end chama um proxy Next local; API e PostgreSQL escutam apenas no loopback. Não exponha este protótipo na internet: a autenticação e o isolamento inicial ainda precisam de testes de integração, revisão de segurança, limitação de tentativas, verificação de e-mail e recuperação de conta. Use exclusivamente dados fictícios. O armazenamento é persistente no Postgres local.

## Roadmap
- Autenticação e organizações: base implementada; testes de integração e endurecimento pendentes.
- Fornecedor real: contrato, KYC e integração homologada.
- SMS inbound: assinatura de webhook, deduplicação, criptografia e retenção.
- Assinaturas, pagamentos e provisionamento assíncrono.
- Telefonia SIP/WebRTC após confirmar suporte a voz no mesmo número.

## Contas e atualização do banco
A API local usa sessões opacas de oito horas armazenadas como hash, senha com scrypt e organização própria por cadastro. O token fica em memória no front-end e é revogado no logout. Não use dados reais nem exponha a API.
A mudança de schema exige atribuir as linhas antigas a uma organização. Para um banco novo, siga os comandos acima. Se já existirem linhas fictícias, faça backup e migre manualmente; não aceite perda de dados automaticamente.
## Hospedagem
GitHub Pages publica `docs/index.html` a partir da pasta `/docs`. A demonstração não acessa a API e não coleta dados reais. O HTML em `demo/` destina-se a uma prévia equivalente em hospedagem estática.

## Prévia remota e CI
A configuração de deploy privado do back-end está em `render.yaml`; consulte [o guia](docs/deploy.md). A migração inicial destina-se a bancos vazios; ambientes antigos precisam de baseline revisado. A demonstração pública do GitHub Pages permanece isolada.

## Painel administrativo local
Após aplicar as migrações, crie uma conta fictícia pelo front-end. Somente o operador com acesso ao banco e ao terminal pode conceder ou retirar o perfil administrativo. O cadastro público nunca atribui esse perfil.

```sh
npx dotenv -e .env -- npm run admin:role -w @recall/api -- admin@example.test grant
```

Use `revoke` para retirar o perfil. As sessões anteriores são revogadas; faça login novamente. A opção Administração aparece no painel. Os endpoints são somente leitura, paginados e não retornam senhas, tokens ou conteúdo de SMS. Não é um painel financeiro: assinatura e faturamento ainda não foram implementados.

## Painel remoto de homologação
Abra https://recall-api-preview.onrender.com/app. A interface e a API compartilham a mesma origem. O operador digita a PREVIEW_ACCESS_KEY configurada no Render, que permanece apenas na memória da página e é enviada como cabeçalho nas chamadas à API. Não compartilhe a chave com clientes, não a coloque no GitHub nem em URLs. Use somente contas e dados fictícios. O painel tem login, cadastro, linhas, SMS simulados e indicadores administrativos quando o perfil permite. A versão pública do GitHub Pages permanece fictícia.

## Financeiro demonstrativo
Planos de exemplo (R$ 29,90 / 59,90 / 99,90), assinatura, cobrança inicial com vencimento em sete dias, cancelamento e confirmação simulada de pagamento. Os valores são definidos no servidor em centavos. A assinatura é apenas um estado de demonstração; não concede direitos de telefonia, não há renovação automática ou dinheiro real. Uma assinatura ativa por organização. O histórico preserva valor e nome do plano. Os indicadores administrativos também são fictícios. O Asaas e uma carteira de créditos real serão implementados separadamente. A migration de financeiro deve ser aplicada antes do deploy; no Supabase, manter schema privado e RLS, sem acesso direto para anon/authenticated.

## Asaas Sandbox
Consulte [o guia de configuração e conciliação](docs/asaas.md). Não há cobranças reais nem renovação automática.
