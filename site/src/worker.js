// Filmie's demo server: the Store build's one default server. Every movie plays one openly licensed sample film and every
// episode one sample episode, so the player can be tried without a server of one's own. Only /server/* reaches this code;
// everything else is served from public/ with _headers.

const FILMS = {
  movie: {
    title: 'Big Buck Bunny',
    sources: [
      ['https://archive.org/download/BigBuckBunny_124/Content/big_buck_bunny_720p_surround.mp4', 'video/mp4'],
      ['https://upload.wikimedia.org/wikipedia/commons/transcoded/c/c0/Big_Buck_Bunny_4K.webm/Big_Buck_Bunny_4K.webm.480p.vp9.webm', 'video/webm'],
    ],
    credit: 'Sample film: Big Buck Bunny &copy; 2008 Blender Foundation / <a target="_blank" rel="noopener" href="https://www.bigbuckbunny.org">www.bigbuckbunny.org</a>, <a target="_blank" rel="noopener" href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>. Filmie\'s demo server plays this same film for every movie.',
  },
  tv: {
    title: 'Pioneer One, season 1 episode 1',
    sources: [['https://archive.org/download/PioneerOneS01E01/Content/Pioneer.One.S01E01.REFIX.Xvid-VODO.mp4', 'video/mp4']],
    credit: 'Sample episode: Pioneer One, season 1 episode 1 &copy; 2010 Josh Bernhard and Bracey Smith, released through VODO, <a target="_blank" rel="noopener" href="https://creativecommons.org/licenses/by-nc-sa/3.0/">CC BY-NC-SA 3.0</a>. Filmie\'s demo server plays this same episode for every show.',
  },
};

const HEADERS = {
  'Content-Security-Policy': "default-src 'none'; style-src 'self'; media-src https://archive.org https://*.archive.org https://upload.wikimedia.org; base-uri 'none'; form-action 'none'; frame-ancestors http://tauri.localhost https://tauri.localhost",
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Type': 'text/html; charset=utf-8',
};

/** Which sample a path asks for: 'movie', 'tv', or null for anything that is not a demo server address. */
export function route(path) {
  if (/^\/server\/movie\/\d+\/?$/.test(path)) return 'movie';
  if (/^\/server\/tv\/\d+\/\d+\/\d+\/?$/.test(path)) return 'tv';
  return null;
}

const html = (title, body) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>${title} | Filmie demo server</title>
  <link rel="stylesheet" href="/demo-server.css">
</head>
<body>
${body}
</body>
</html>
`;

export function page(kind) {
  const f = FILMS[kind];
  const sources = f.sources.map(([src, type]) => `    <source src="${src}" type="${type}">`).join('\n');
  return html(f.title, `  <video controls playsinline preload="metadata">
${sources}
  </video>
  <p>${f.credit} Add your own server in Settings to play this title.</p>`);
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith('/server/') && pathname !== '/server') return env.ASSETS.fetch(request);
    const kind = route(pathname);
    if (!kind) {
      return new Response(html('Not found', '  <p>The demo server only answers /server/movie/{id} and /server/tv/{id}/{season}/{episode}.</p>'), {
        status: 404,
        headers: HEADERS,
      });
    }
    return new Response(page(kind), { headers: { ...HEADERS, 'Cache-Control': 'public, max-age=86400' } });
  },
};
