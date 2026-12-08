import type { ReactNode } from 'react';
import './globals.css';
export const metadata = { title: 'Recall | Telefonia digital', description: 'Painel de demonstração Recall' };
export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="pt-BR"><body>{children}</body></html>;
}
