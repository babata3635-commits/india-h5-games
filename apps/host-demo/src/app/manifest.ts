import type { MetadataRoute } from 'next';

export const dynamic = 'force-static';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'khelo24',
    short_name: 'khelo24',
    description: 'Original mobile games powered by Sun.',
    start_url: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#1a0f2b',
    theme_color: '#1a0f2b',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
