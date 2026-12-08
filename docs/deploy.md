# Deploy privado da API (ambiente de teste)
O GitHub Pages continua independente. A API remota é uma prévia privada, exclusivamente para dados fictícios. Não é uma versão de produção.

1. Use o projeto Recall já criado no Supabase; veja [supabase.md](supabase.md). A conexão deve usar o schema privado recall, TLS e o session pooler. O Blueprint está configurado especificamente para a base preexistente.
2. No Render, importe o repositório como Blueprint usando render.yaml. Escolha o plano free e confira as condições antes de confirmar. Informe DATABASE_URL apenas no painel de variáveis secretas (com TLS conforme o provedor).
3. O Render disponibiliza o serviço em um subdomínio. O deploy verifica a base existente, registra as migrations já aplicadas se o modelo corresponder, aplica migrations pendentes e inicia a API. Nenhuma rotina de reset é executada.
4. `GET /api/health` é público e consulta o banco. `POST /api/webhooks/asaas` exige o token dedicado descrito no [guia Asaas](asaas.md). Os endpoints da API usados pelo painel exigem autenticação Bearer quando aplicável. A chave `X-Preview-Key` só é exigida com `PREVIEW_KEY_REQUIRED=1`.
5. Não coloque a chave na página estática, no JavaScript público nem no GitHub. Use um cliente privado ou proxy servidor. A interface pública continua demonstrativa.

Para testes locais: copie .env.example, suba o PostgreSQL de desenvolvimento, instale dependências, gere Prisma, aplique a migração em banco vazio e inicie a API. Execute node scripts/smoke.mjs.

Se o banco já foi criado por db push, não execute a migração inicial às cegas. Faça backup e compare o schema; faça baseline somente após verificar que corresponde à migração. Nunca force reset em um banco com dados.

Antes de produção: CI verde, revisão de segurança, rate limiting distribuído, verificação de e-mail, recuperação de conta, auditoria, backup, política LGPD, homologação da operadora e configuração de domínio. Não há telefonia real.

## Deploy automático
Cada push na `main` passa pelo CI (build, testes e smoke tests). Se tudo passar, o job `deploy` chama o Deploy Hook do Render. Para ativar:
1. No Render, abra **recall-api-preview → Settings → Deploy Hook** e copie a URL.
2. No GitHub, crie o secret de Actions `RENDER_DEPLOY_HOOK` com essa URL. Pelo terminal: `gh secret set RENDER_DEPLOY_HOOK`.
3. No Render, desligue o Auto-Deploy (**Settings → Build & Deploy → Auto-Deploy: Off**) para não publicar duas vezes.

Sem o secret, o job apenas registra um aviso e não publica nada. A URL do hook é uma credencial: não a coloque no código nem em issues.
