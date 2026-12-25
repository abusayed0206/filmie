// Runs before the page draws: an Android visitor gets the Android screenshots and download first, everyone else Windows.
if (/Android/i.test(navigator.userAgent)) document.documentElement.classList.add('android');

document.addEventListener('DOMContentLoaded', () => {
  // Moved in the document, not just on screen, so the keyboard and screen readers follow the same order.
  if (document.documentElement.classList.contains('android')) {
    document.querySelectorAll('[data-android]').forEach(el => el.parentElement.prepend(el));
  }
  // Without this script the link opens the video file itself.
  document.querySelector('.promo-play')?.addEventListener('click', e => {
    e.preventDefault();
    const link = e.currentTarget;
    const video = Object.assign(document.createElement('video'), {
      src: matchMedia('(max-width: 700px)').matches ? link.dataset.tall : link.href,
      poster: link.querySelector('img').currentSrc, controls: true, playsInline: true,
    });
    video.setAttribute('aria-label', link.getAttribute('aria-label'));
    link.replaceWith(video);
    video.focus({ preventScroll: true });
    video.play().catch(() => {}); // The controls are there if the browser refuses.
  });
  document.querySelectorAll('[data-reel]').forEach(button => {
    const reel = document.getElementById(button.dataset.reel);
    button.addEventListener('click', () => reel.scrollBy({ left: button.dataset.step * reel.firstElementChild.offsetWidth }));
  });
});
