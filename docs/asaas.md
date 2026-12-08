# Asaas Sandbox — Recall

Esta versão usa exclusivamente https://api-sandbox.asaas.com/v3. Não há modo produção. Use uma conta Sandbox, um cliente de teste dedicado (sem notificações e sem dados pessoais reais) e uma chave Sandbox. Não informe dados de cartão no Recall. A fatura hospedada pelo Asaas permite selecionar os meios habilitados quando a opção UNDEFINED é utilizada.

1. Crie a conta em https://sandbox.asaas.com/ e gere uma chave API Sandbox.
2. Crie um cliente fictício no Sandbox, desative notificações e obtenha seu identificador cus_... (a API GET /customers permite localizar por nome). Este cliente é compartilhado **apenas** pela prévia privada; nunca use essa arquitetura em produção.
3. No Render, configure ASAAS_SANDBOX_API_KEY e ASAAS_SANDBOX_CUSTOMER_ID. Nunca registre a chave no GitHub.
4. Em /app, entre com conta fictícia, assine um plano e gere cobrança Sandbox (Pix, boleto ou escolha na fatura). Confirme o pagamento pelo painel Sandbox e clique em Consultar status no Asaas. Somente RECEIVED/RECEIVED_IN_CASH atualizam o pagamento simulado; CONFIRMED não é liquidação. Não há renovação automática.
5. Em erro ou timeout, a tentativa fica reservada e a consulta por externalReference permite recuperar a cobrança. Não há reenvio automático do POST. Se não localizar, um operador deve conferir o painel antes de qualquer intervenção manual. Cobranças pendentes vinculadas ao Asaas bloqueiam cancelamento local; trate-as no Sandbox e concilie. Estornos integrais e exclusões são tratados na consulta; estornos parciais, webhooks e assinatura recorrente ainda precisam de implementação. A tela mostra apenas URLs HTTPS do domínio Sandbox aprovado; se indisponível, use o painel Sandbox.

Documentação: https://docs.asaas.com/reference/criar-nova-cobranca e https://docs.asaas.com/reference/listar-cobrancas.

## Diagnóstico (v0.8)
No Financeiro, Testar conexão Asaas consulta o cliente via GET, sem cobrança. A resposta confirma apenas conexão e notificações, sem expor dados do cliente. O Render registra categoria de operação e status HTTP, nunca chave ou payload. 401: chave/ambiente; 403: permissões/IP; 404: cliente não encontrado. Antes de uma nova cobrança, o cliente deve ter notificações desativadas. Tentativas antigas sem ID permanecem reservadas; consulte pela referência mostrada na tela e verifique o painel do Asaas. Nunca repita uma criação com resultado incerto. Webhooks ainda pendentes.
