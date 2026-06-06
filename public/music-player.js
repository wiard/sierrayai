function setupMusicPlayer() {
  const dataNode = document.getElementById('music-player-data');
  if (!dataNode) {
    return;
  }

  let tracks;
  try {
    tracks = JSON.parse(dataNode.textContent || '[]');
  } catch {
    return;
  }

  if (!Array.isArray(tracks) || !tracks.length) {
    return;
  }

  const titleNode = document.querySelector('[data-music-title]');
  const artistNode = document.querySelector('[data-music-artist]');
  const sourceBadgeNode = document.querySelector('[data-music-source-badge]');
  const coverNode = document.querySelector('[data-music-cover]');
  const audioNode = document.querySelector('[data-music-audio]');
  const externalPlayerNode = document.querySelector('[data-music-external-player]');
  const embedNode = document.querySelector('[data-music-embed]');
  const previousButton = document.querySelector('[data-music-previous]');
  const nextButton = document.querySelector('[data-music-next]');
  const playlistItems = Array.from(document.querySelectorAll('[data-track-index]'));

  if (!titleNode || !artistNode || !sourceBadgeNode || !coverNode || !audioNode || !externalPlayerNode || !embedNode) {
    return;
  }

  let currentIndex = 0;

  function renderTrack(index) {
    const track = tracks[index];
    if (!track) {
      return;
    }

    currentIndex = index;
    titleNode.textContent = track.title || 'Untitled track';
    artistNode.textContent = track.artist || 'Independent local track';
    if (track.source_type === 'soundcloud') {
      sourceBadgeNode.classList.remove('is-hidden');
      audioNode.pause();
      audioNode.removeAttribute('src');
      audioNode.load();
      audioNode.classList.add('is-hidden');
      externalPlayerNode.classList.remove('is-hidden');
      embedNode.src = track.embed_url || '';
    } else {
      sourceBadgeNode.classList.add('is-hidden');
      embedNode.removeAttribute('src');
      externalPlayerNode.classList.add('is-hidden');
      audioNode.classList.remove('is-hidden');
      audioNode.src = track.audio_url;
    }

    if (track.cover_url) {
      coverNode.src = track.cover_url;
      coverNode.alt = `Cover image for ${track.title || 'track'}`;
      coverNode.classList.remove('music-cover-placeholder');
    } else {
      coverNode.removeAttribute('src');
      coverNode.alt = '';
      coverNode.classList.add('music-cover-placeholder');
    }

    playlistItems.forEach((item, itemIndex) => {
      item.classList.toggle('is-active', itemIndex === index);
    });
  }

  function stepTrack(direction) {
    const nextIndex = (currentIndex + direction + tracks.length) % tracks.length;
    renderTrack(nextIndex);
  }

  playlistItems.forEach((item) => {
    item.addEventListener('click', () => {
      const index = Number.parseInt(item.getAttribute('data-track-index') || '', 10);
      if (!Number.isInteger(index)) {
        return;
      }
      renderTrack(index);
    });
  });

  previousButton?.addEventListener('click', () => stepTrack(-1));
  nextButton?.addEventListener('click', () => stepTrack(1));
  audioNode.addEventListener('ended', () => stepTrack(1));

  renderTrack(0);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', setupMusicPlayer, { once: true });
} else {
  setupMusicPlayer();
}
