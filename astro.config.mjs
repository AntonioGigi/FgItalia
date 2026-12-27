import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://www.fgitalia.it',
  trailingSlash: 'ignore',
  build: { format: 'directory' },
  // spazi fra gli elementi come li scrive l'HTML: con la regola nuova di Astro 7 sparirebbero alcuni spazi nei testi
  compressHTML: true,
  security: {
    // Content Security Policy: il browser esegue solo gli script del sito (impronta SHA-256),
    // così un eventuale codice iniettato non può leggere dati o sessioni dei clienti
    csp: {
      algorithm: 'SHA-256',
      directives: [
        "default-src 'self'",
        "img-src 'self' data: blob: https://*.cdninstagram.com https://*.fbcdn.net",
        "font-src 'self' data:",
        "connect-src 'self'",
        "form-action 'self'",
        "base-uri 'self'",
        "object-src 'none'",
        "frame-src 'self' blob: https://maps.google.com https://www.google.com",
        'upgrade-insecure-requests',
      ],
    },
  },
  vite: {
    // tiene nei fogli di stile i prefissi che servono ai telefoni e browser di qualche anno fa
    build: { cssTarget: ['chrome111', 'edge111', 'firefox114', 'safari16.4', 'ios16.4'] },
  },
});
