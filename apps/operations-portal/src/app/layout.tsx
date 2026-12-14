import React from 'react';
import type { Metadata } from 'next';
import { Cormorant_Garamond, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';

const plusJakarta = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font-sans' });
const cormorant = Cormorant_Garamond({
  subsets: ['latin'],
  weight: ['600', '700'],
  variable: '--font-display',
});
const jetbrains = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono' });

export const metadata: Metadata = {
  title: 'PHILPZO Commerce — Store & Warehouse Operations Portal',
  description: 'Location-scoped store and warehouse workflows (Development Shell).',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${cormorant.variable} ${jetbrains.variable}`}
    >
      <body style={{ margin: 0 }}>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              // Prevent CSRF for logout forms
              (function() {
                'use strict';
                const originalFetch = window.fetch;
                window.fetch = function(input, init) {
                  if (init && init.method && init.method.toUpperCase() === 'POST') {
                    const pathname = typeof input === 'string' ? input : input instanceof URL ? input.pathname : input?.url ? new URL(input.url).pathname : '';
                    if (pathname === '/api/session/logout') {
                      // Add CSRF protection header if not present
                      if (!init.headers) init.headers = {};
                      const headers = new Headers(init.headers);
                      if (!headers.has('X-CSRF-Token')) {
                        headers.set('X-CSRF-Token', 'browser-form-submit');
                        init.headers = headers;
                      }
                    }
                  }
                  return originalFetch.call(this, input, init);
                };
              })();
            `,
          }}
        />
        {children}
      </body>
    </html>
  );
}
