document.addEventListener('DOMContentLoaded', () => {
  const textarea = document.querySelector('textarea[data-word-limit]');
  const counter = document.querySelector('[data-word-counter]');

  if (!textarea || !counter) {
    return;
  }

  const limit = Number(textarea.dataset.wordLimit || 140);
  const label = textarea.dataset.wordText || 'words used';

  const countWords = (value) => {
    const trimmed = value.trim();
    return trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
  };

  const updateCounter = () => {
    const words = countWords(textarea.value);
    counter.textContent = `${words} / ${limit} ${label}`;
    counter.classList.toggle('counter-over-limit', words > limit);
  };

  textarea.addEventListener('input', updateCounter);
  updateCounter();
});
