(() => {
  const timeFormatter = new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short'
  });
  const dateFormatter = new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric'
  });

  document.querySelectorAll('[data-local-time]').forEach((node) => {
    const date = new Date(node.getAttribute('datetime'));
    if (!Number.isNaN(date.getTime())) {
      node.textContent = timeFormatter.format(date);
    }
  });

  document.querySelectorAll('[data-local-date]').forEach((node) => {
    const date = new Date(`${node.getAttribute('datetime')}T12:00:00Z`);
    if (!Number.isNaN(date.getTime())) {
      node.textContent = dateFormatter.format(date);
    }
  });
})();
