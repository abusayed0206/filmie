// The trailer window (`trailer_open` in lib.rs): YouTube's player filling the window, exactly as YouTube serves it.
// Its WebView2 profile runs no extensions, and nothing covers or changes the player.
const trailer = window.__filmieTrailer;
if (trailer && /^[\w-]+$/.test(trailer.key)) {
  const frame = document.createElement('iframe');
  frame.src = `https://www.youtube.com/embed/${trailer.key}?autoplay=1&rel=0`;
  frame.title = trailer.title || 'Trailer';
  frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  frame.allowFullscreen = true;
  // YouTube's terms require the Referer this policy sends.
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  document.body.append(frame);
}
