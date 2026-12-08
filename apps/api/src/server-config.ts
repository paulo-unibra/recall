export function serverConfig() {
  const host = process.env.HOST || '127.0.0.1';
  const publicHost = !['127.0.0.1', 'localhost', '::1'].includes(host);
  // The panel is open to customers. The preview key gate is opt-in for private staging only.
  const requiresPreviewKey = process.env.PREVIEW_KEY_REQUIRED === '1';
  return { host, requiresPreviewKey, minimumPasswordLength: publicHost ? 12 : 6 };
}
