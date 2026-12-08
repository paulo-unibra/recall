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
- Autenticação e organizações: implementadas, com limite de tentativas, troca de senha e auditoria. Faltam verificação de e-mail e recuperação de senha (dependem de um provedor de e-mail).
- Fornecedor real: contrato, KYC e integração homologada.
- SMS inbound: assinatura de webhook, deduplicação, criptografia e retenção.
- Assinaturas: direito de uso, limite de chips, renovação mensal e troca de plano implementados em modo demonstração. Faltam cobrança real e provisionamento assíncrono.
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
Abra https://recall-api-preview.onrender.com/app. A interface e a API usam o mesmo endereço. Qualquer pessoa pode criar uma conta de teste e entrar só com e-mail e senha, que precisa ter no mínimo 12 caracteres no servidor. A proteção vem do login, do isolamento por organização e do limite de tentativas. Use somente contas e dados fictícios.

Para voltar a exigir uma chave de acesso (por exemplo, numa homologação fechada), defina `PREVIEW_KEY_REQUIRED=1` e `PREVIEW_ACCESS_KEY` (com pelo menos 32 caracteres). O painel passa a pedir a chave e a enviá-la no cabeçalho `X-Preview-Key`.

## Financeiro demonstrativo
O catálogo de teste acompanha a oferta da landing. Pessoa física custa R$ 10,99 por mês para 1 chip, Empresas custa R$ 29,99 por mês para até 3 chips e Pro é personalizado por contato comercial. Os planos com preço fixo podem ser selecionados no painel para simular a assinatura e a cobrança inicial. A simulação não ativa chips nem renova a assinatura. Uma assinatura ativa por organização. O histórico preserva o valor e o nome de cada cobrança.

### Direito de uso dos chips
A API decide em um único lugar (`apps/api/src/billing/entitlement.ts`) se a conta pode usar os chips:

| Situação | Adicionar chip | Ler e simular SMS |
| --- | --- | --- |
| Sem assinatura | Não | Não |
| Assinatura nova com a primeira cobrança em aberto e não vencida | Sim | Sim |
| Período pago em vigor | Sim, até o limite do plano | Sim |
| Cobrança vencida e nenhum período pago em vigor | Não | Não |
| Cancelada, dentro do período já pago | Não | Sim |
| Cancelada, período pago encerrado | Não | Não |

- Cada pagamento libera um mês a partir da data do pagamento ou do fim do período anterior, o que for maior. Pagar a renovação antes do vencimento não encurta o acesso. Por exemplo, um pagamento em 31/01 vale até 28/02 ou 29/02.
- O limite de chips do plano (`maxChips`) vale ao adicionar chips. O plano Pro não tem limite.
- A renovação é automática: sete dias antes do fim do período pago, um worker horário emite a próxima cobrança com o preço atual do plano. A tela de cobranças também verifica isso. Para desligar o worker, use `RENEWAL_WORKER=0`.
- A troca de plano vale na hora para o limite de chips. O novo preço passa a valer nas cobranças pendentes que ainda não foram enviadas ao Asaas e nas próximas. Não é possível trocar para um plano com limite menor que o número de chips em uso: remova chips antes.
- O cancelamento não pode ser desfeito. Ele cancela as cobranças pendentes e mantém o acesso de leitura até o fim do período pago.

## Segurança operacional
- **Limite de tentativas** (`apps/api/src/security/rate-limit.ts`), contado por IP: 10 tentativas de login, cadastro ou troca de senha a cada 15 minutos, 60 escritas por minuto e 300 requisições por minuto. Quando o limite estoura, a resposta é `429` com `Retry-After`. O webhook do Asaas não é limitado. O contador fica em memória e vale para uma única instância; com várias réplicas, use um armazenamento compartilhado. No Render, `TRUST_PROXY=1` faz a API usar o IP real do cliente.
- **Auditoria:** a tabela `AuditLog` registra cadastro, login (inclusive os recusados), troca de senha, assinatura, troca de plano, cancelamento, pagamentos, renovações, mudanças de status no Asaas, chips adicionados e removidos, edições do catálogo e mudanças de perfil administrativo. Os registros aparecem em **Administração → Cadastros → Auditoria**. Nunca grave senhas, tokens ou conteúdo de SMS em `detail`.
- **Sessões:** as sessões vencidas são apagadas sempre que uma nova sessão é criada. A troca de senha (`POST /api/auth/password`) encerra as outras sessões do usuário.

## Asaas Sandbox
Consulte [o guia de configuração, webhook e conciliação](docs/asaas.md). O webhook Sandbox é opcional e atualiza as faturas de demonstração após consulta ao Asaas. Não há cobranças reais nem renovação automática.
