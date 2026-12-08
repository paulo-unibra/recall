# Recall

SaaS de telefonia digital empresarial. Fundação do MVP: catálogo simulado, contratação de linha fictícia e caixa de SMS de demonstração. Não provisiona números reais, não realiza chamadas e não recebe SMS reais.

O modelo comercial previsto é uma assinatura acessível para entrar na plataforma e acompanhar a linha do chip contratado, incluindo a consulta aos SMS recebidos. O uso de chips reais depende da integração com a operadora.

## Desenvolvimento local

Requisitos: Node.js 22, npm e Docker Compose.

```sh
cp .env.example .env
docker compose up -d --wait postgres
npm install
npm run db:generate
npx dotenv -e .env -- npm run db:migrate -w @recall/api
npm run dev:api
```

O painel completo está em http://127.0.0.1:3333/app. Para entrar localmente, use o e-mail e a senha da conta de teste, com pelo menos seis caracteres. Em outro terminal, rode `npm run dev:web` para abrir o front-end Next.js em http://localhost:3000. A saúde da API está em http://127.0.0.1:3333/api/health. Use `npm test` para testar e `npm run build` para compilar.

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
A [landing page pública](https://paulo-unibra.github.io/recall/) usa `docs/index.html` e `docs/assets/` como fonte. O GitHub Pages serve a branch `gh-pages`, que recebe os arquivos estáticos da landing e da prévia administrativa. Para visualizar localmente, rode `python3 -m http.server 3001 --bind 127.0.0.1 --directory docs`. Na landing, os planos Pessoa física e Empresas têm contratação e pagamento simulados. O painel público abre com o limite de chips do plano escolhido. A simulação roda no navegador e é descartada ao recarregar a página.

## Prévia remota e CI
A configuração de deploy privado do back-end está em `render.yaml`; consulte [o guia](docs/deploy.md). A migração inicial destina-se a bancos vazios; ambientes antigos precisam de baseline revisado. A demonstração pública do GitHub Pages permanece isolada.

## Painel administrativo local
Após aplicar as migrações, crie uma conta fictícia pelo front-end. Somente o operador com acesso ao banco e ao terminal pode conceder ou retirar o perfil administrativo. O cadastro público nunca atribui esse perfil.

```sh
npx dotenv -e .env -- npm run admin:role -w @recall/api -- admin@example.test grant
```

Use `revoke` para retirar o perfil. As sessões anteriores são revogadas. Em **Administração**, edite nome, descrição, mensalidade, limite de chips e visibilidade dos planos do site. As alterações valem para novas cobranças e preservam o histórico. Em **Vendas de teste**, filtre as cobranças registradas por status. As simulações anônimas da landing ficam na sessão do navegador.

A landing consulta `GET /api/catalog/plans`. Esse endpoint público retorna apenas os dados dos planos publicados. Se a API estiver indisponível, a landing apresenta um catálogo de demonstração identificado na página.

## Painel remoto de homologação
Abra https://recall-api-preview.onrender.com/app. A interface e a API compartilham a mesma origem. O operador digita a PREVIEW_ACCESS_KEY configurada no Render, que permanece apenas na memória da página e é enviada como cabeçalho nas chamadas à API. Não compartilhe a chave com clientes, não a coloque no GitHub nem em URLs. Use somente contas e dados fictícios. O painel tem login, cadastro, linhas, SMS simulados e indicadores administrativos quando o perfil permite. A versão pública do GitHub Pages permanece fictícia.

## Financeiro demonstrativo
O catálogo de teste acompanha a oferta da landing. Pessoa física custa R$ 10,99 por mês para 1 chip, Empresas custa R$ 29,99 por mês para até 3 chips e Pro é personalizado por contato comercial. Os planos com preço fixo podem ser selecionados no painel para simular a assinatura e a cobrança inicial. A simulação não ativa chips nem renova a assinatura. Uma assinatura ativa por organização. O histórico preserva o valor e o nome de cada cobrança.

## Asaas Sandbox
Consulte [o guia de configuração, webhook e conciliação](docs/asaas.md). O webhook Sandbox é opcional e atualiza as faturas de demonstração após consulta ao Asaas. Não há cobranças reais nem renovação automática.
