# PostgreSQL remoto — Recall

O projeto Recall foi provisionado no Supabase, região São Paulo (sa-east-1). As cinco tabelas da aplicação foram inicializadas no schema privado `recall` com as migrations Prisma existentes até `20261208000100_platform_roles`. RLS está habilitada sem políticas de acesso ao cliente; os papéis anon, authenticated e service_role não receberam acesso ao schema. O front-end não deve acessar diretamente o banco nem receber uma credencial de banco.

## Conectar o servidor

No painel Supabase, use Connect > Session pooler (porta 5432) para obter a URI adequada ao ambiente IPv4. Configure a senha de banco no painel e guarde a URI exclusivamente em um gerenciador de segredos do servidor. Acrescente `schema=recall` e `sslmode=require` à URI, respeitando o separador dos parâmetros. Consulte a documentação do Supabase para configurar verificação de certificado e uma função de banco dedicada antes da produção. Não use a URI nem a senha em código, arquivos públicos, GitHub Pages ou variáveis NEXT_PUBLIC_.

## Baseline Prisma (apenas no banco remoto já inicializado)

As duas migrations foram aplicadas via ferramenta Supabase, não pelo Prisma. Antes de executar migrate deploy nesse banco, verifique a correspondência entre o schema remoto e as migrations da aplicação, e confirme que os comandos abaixo apontam exclusivamente para o banco Recall remoto com schema=recall. Use a credencial autorizada para migrations.

```sh
npm install
npm run db:generate -w @recall/api
npm exec -w @recall/api -- prisma migrate resolve --applied 20261207000100_initial
npm exec -w @recall/api -- prisma migrate resolve --applied 20261208000100_platform_roles
npm exec -w @recall/api -- prisma migrate status
npm run db:migrate -w @recall/api
```

Não faça baseline de migrations ainda não executadas. A inicialização do banco local continua seguindo o README. O Blueprint Render agora executa db:prepare, que compara o modelo v0.4 com o schema remoto antes de registrar as migrations existentes. Se houver divergência, o deploy para sem reset. O procedimento manual acima é uma alternativa para operadores autorizados; não o execute às cegas. O GitHub Pages continua exibindo somente dados fictícios e não usa o banco.

O acesso do NestJS, o provisionamento de uma credencial dedicada, o teste HTTP remoto e a hospedagem do back-end ainda não foram realizados.
