// Runs before the page draws: an Android visitor gets the Android screenshots and download first, everyone else Windows.
if (/Android/i.test(navigator.userAgent)) document.documentElement.classList.add('android');

document.addEventListener('DOMContentLoaded', () => {
  // Moved in the document, not just on screen, so the keyboard and screen readers follow the same order.
  if (document.documentElement.classList.contains('android')) {
    document.querySelectorAll('[data-android]').forEach(el => el.parentElement.prepend(el));
  }
  document.querySelectorAll('[data-reel]').forEach(button => {
    const reel = document.getElementById(button.dataset.reel);
    button.addEventListener('click', () => reel.scrollBy({ left: button.dataset.step * reel.firstElementChild.offsetWidth }));
  });
});
