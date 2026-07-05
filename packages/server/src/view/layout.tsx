/** @jsxImportSource hono/jsx */
import type { Child } from 'hono/jsx';
import { config } from '@tldl/shared';

interface HeadProps {
  title: string;
  stylesheet?: string;
}

export function Head({ title, stylesheet = '/app.css' }: HeadProps) {
  return (
    <head>
      <meta charset="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      <meta name="theme-color" content="#6366f1" />
      <meta name="apple-mobile-web-app-capable" content="yes" />
      <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
      <meta name="extension-id" content={config.EXTENSION_ID} />
      <title>{title}</title>
      <link rel="stylesheet" href={stylesheet} />
      <link rel="manifest" href="/manifest.json" />
      <link rel="icon" href="/icon-192.svg" />
      <link rel="apple-touch-icon" href="/icon-192.svg" />
    </head>
  );
}

interface LayoutProps {
  title: string;
  stylesheet?: string;
  bodyClass?: string;
  scripts?: string[];
  children: Child;
}

export function Layout({ title, stylesheet, bodyClass, scripts, children }: LayoutProps) {
  return (
    <html lang="en">
      <Head title={title} stylesheet={stylesheet} />
      <body class={bodyClass}>
        {children}
        {scripts?.map((src) => (
          <script src={src} />
        ))}
      </body>
    </html>
  );
}
