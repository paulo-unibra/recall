# Recall engineering guidelines
- Node.js 22, TypeScript, NestJS, Next.js, PostgreSQL.
- Keep carrier-specific code behind a provider interface.
- Never commit credentials, customer data, real SMS or OTPs.
- Demo functionality must not imply actual service activation.
- Before production implement authentication, tenant-scoped authorization, KYC, webhook verification, rate limits, audit trails and billing.
- Use tests for provider contracts and authorization; keep README updated.
