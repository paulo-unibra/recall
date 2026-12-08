export function serverConfig() {
  const host = process.env.HOST || '127.0.0.1';
  const requiresPreviewKey = !['127.0.0.1', 'localhost', '::1'].includes(host);
  return { host, requiresPreviewKey, minimumPasswordLength: requiresPreviewKey ? 12 : 6 };
}
