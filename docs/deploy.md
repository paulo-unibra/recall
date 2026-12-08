# Deploy privado da API (ambiente de teste)
O GitHub Pages continua independente. A API remota é uma prévia privada, exclusivamente para dados fictícios. Não é uma versão de produção.

1. Crie um PostgreSQL exclusivo e vazio em um serviço externo, por exemplo Neon, conforme limites do plano.
2. No Render, importe o repositório como Blueprint usando render.yaml. Escolha o plano free e confira as condições antes de confirmar. Informe DATABASE_URL apenas no painel de variáveis secretas (com TLS conforme o provedor).
3. O Render gera PREVIEW_ACCESS_KEY e disponibiliza o serviço em um subdomínio. O deploy aplica a migração inicial e inicia a API.
4. /api/health é público e consulta o banco. Os demais endpoints exigem o cabeçalho X-Preview-Key e, quando aplicável, autenticação Bearer.
5. Não coloque a chave na página estática, no JavaScript público nem no GitHub. Use um cliente privado ou proxy servidor. A interface pública continua demonstrativa.

Para testes locais: copie .env.example, suba o PostgreSQL de desenvolvimento, instale dependências, gere Prisma, aplique a migração em banco vazio e inicie a API. Execute node scripts/smoke.mjs.

Se o banco já foi criado por db push, não execute a migração inicial às cegas. Faça backup e compare o schema; faça baseline somente após verificar que corresponde à migração. Nunca force reset em um banco com dados.

Antes de produção: CI verde, revisão de segurança, rate limiting distribuído, verificação de e-mail, recuperação de conta, auditoria, backup, política LGPD, homologação da operadora e configuração de domínio. Não há telefonia real.
