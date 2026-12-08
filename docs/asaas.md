# Asaas Sandbox — Recall

Esta versão usa exclusivamente https://api-sandbox.asaas.com/v3. Não há modo produção. Use uma conta Sandbox, um cliente de teste dedicado (sem notificações e sem dados pessoais reais) e uma chave Sandbox. Não informe dados de cartão no Recall. A fatura hospedada pelo Asaas permite selecionar os meios habilitados quando a opção UNDEFINED é utilizada.

1. Crie a conta em https://sandbox.asaas.com/ e gere uma chave API Sandbox.
2. Crie um cliente fictício no Sandbox, desative notificações e obtenha seu identificador cus_... (a API GET /customers permite localizar por nome). Este cliente é compartilhado **apenas** pela prévia privada; nunca use essa arquitetura em produção.
3. No Render, configure ASAAS_SANDBOX_API_KEY e ASAAS_SANDBOX_CUSTOMER_ID. Nunca registre a chave no GitHub.
4. Em /app, entre com conta fictícia, assine um plano e gere cobrança Sandbox (Pix, boleto ou escolha na fatura). Confirme o pagamento pelo painel Sandbox. Com o webhook ativo, o Recall concilia a cobrança em segundo plano. Use **Consultar status no Asaas** para consultar imediatamente. Os estados `RECEIVED` e `RECEIVED_IN_CASH` liquidam o pagamento simulado. `CONFIRMED` mantém o pagamento pendente.
5. Em erro ou timeout, a tentativa fica reservada e a consulta por externalReference permite recuperar a cobrança. Não há reenvio automático do POST. Se não localizar, um operador deve conferir o painel antes de qualquer intervenção manual. Cobranças pendentes vinculadas ao Asaas bloqueiam cancelamento local. Trate-as no Sandbox e concilie. A consulta trata estornos integrais e cobranças marcadas como excluídas pelo Asaas. Estornos parciais e assinaturas recorrentes seguem pendentes. A tela mostra apenas URLs HTTPS do domínio Sandbox aprovado. Se indisponível, use o painel Sandbox.

Documentação: https://docs.asaas.com/reference/criar-nova-cobranca e https://docs.asaas.com/reference/listar-cobrancas.

## Diagnóstico (v0.8)
No Financeiro, Testar conexão Asaas consulta o cliente via GET, sem cobrança. A resposta confirma apenas conexão e notificações, sem expor dados do cliente. O Render registra categoria de operação e status HTTP, nunca chave ou payload. 401: chave/ambiente; 403: permissões/IP; 404: cliente não encontrado. Antes de uma nova cobrança, o cliente deve ter notificações desativadas. Tentativas antigas sem ID permanecem reservadas. Consulte pela referência mostrada na tela e verifique o painel do Asaas. Nunca repita uma criação com resultado incerto.

## Webhook de cobranças Sandbox

1. Aplique as migrations Prisma e configure `ASAAS_SANDBOX_WEBHOOK_TOKEN` no ambiente da API. Use um segredo aleatório de 32 a 255 caracteres, diferente da chave da API do Asaas e de `PREVIEW_ACCESS_KEY`.
2. No **Asaas Sandbox**, cadastre o webhook com a URL HTTPS da prévia terminada em `/api/webhooks/asaas` e copie o mesmo valor para o token de autenticação do webhook. O Asaas envia o token no cabeçalho `asaas-access-token`.
3. Selecione `PAYMENT_CREATED`, `PAYMENT_CONFIRMED`, `PAYMENT_RECEIVED`, `PAYMENT_OVERDUE`, `PAYMENT_REFUNDED`, `PAYMENT_DELETED`, `PAYMENT_RESTORED` e `PAYMENT_RECEIVED_IN_CASH_UNDONE`.
4. Gere e liquide uma cobrança fictícia. Confira o HTTP 200 nos logs de entrega do Asaas e recarregue o Financeiro do Recall para ver o status. O 200 confirma o recebimento, e a conciliação ocorre em segundo plano.

O Recall grava apenas o ID do evento e o ID da cobrança, além dos campos de controle da fila. Entregas repetidas com o mesmo ID são ignoradas. A fila consulta a API Sandbox para obter o estado atual, verifica a referência, o cliente e o valor e aplica a atualização em uma transação. Falhas de consulta são reagendadas. Se a API deixar de retornar os dados de uma cobrança excluída, a exclusão fica pendente de conciliação, sem alteração automática baseada apenas no evento. O processamento retoma após reiniciar a API.

[Recebimento de webhooks](https://docs.asaas.com/docs/receive-asaas-events-at-your-webhook-endpoint) · [Eventos de cobrança](https://docs.asaas.com/docs/webhook-para-cobrancas)
