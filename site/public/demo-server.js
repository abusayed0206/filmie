// <source> fallback only covers a source that fails before it loads. When a sample fails later (a mirror drops the
// connection mid-film), switch to the next source at the same time, a few times at most, instead of showing an error.
(() => {
  const video = document.querySelector('video');
  if (!video) return;
  const urls = [...video.querySelectorAll('source')].map(s => s.src);
  let retries = 0;
  const retry = () => {
    if (retries++ >= 4) return;
    const at = video.currentTime || 0;
    video.src = urls[(urls.indexOf(video.currentSrc) + 1) % urls.length];
    video.addEventListener('loadedmetadata', () => {
      if (at) video.currentTime = at;
      video.play().catch(() => {});
    }, { once: true });
    video.load();
  };
  // The credit links open in the person's browser through window.open, the path Filmie hands to the default browser.
  document.addEventListener('click', e => {
    const a = e.target.closest('a[target="_blank"]');
    if (!a) return;
    e.preventDefault();
    window.open(a.href);
  });
  // Errors on <source> don't bubble, so listen in the capture phase. Only the last one means the browser gave up.
  video.addEventListener('error', e => {
    const sources = video.querySelectorAll('source');
    if (e.target === video || e.target === sources[sources.length - 1]) setTimeout(retry, 1000);
  }, true);
})();
