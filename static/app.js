'use strict';

// CineMatch AI — enhanced frontend; existing Flask API and model remain unchanged.
const $ = (id) => document.getElementById(id);
const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const genres = ['All', 'Action', 'Comedy', 'Drama', 'Animation', 'Horror', 'Romance', 'Thriller', 'Adventure', 'Sci-Fi'];
const state = { movies: [], saved: [], view: 'discover', genre: '', request: 0, searchRequest: 0, searchTimer: null, searchResults: [], selectedSuggestion: -1 };

try {
  const stored = JSON.parse(localStorage.getItem('cinematch') || '[]');
  state.saved = Array.isArray(stored) ? stored.filter((movie) => movie && Number.isInteger(Number(movie.id))) : [];
} catch { state.saved = []; }

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function toast(message) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  $('toastStack').append(el);
  window.setTimeout(() => el.remove(), reduceMotion ? 2500 : 3000);
}

function setNotice(message) {
  $('notice').hidden = !message;
  $('notice').textContent = message || '';
}

async function api(url) {
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) {
    let reason = 'Unable to connect to the movie server.';
    try { const json = await response.json(); reason = json.error || reason; } catch { /* non-JSON error */ }
    throw new Error(reason);
  }
  return response.json();
}

function updateSavedCount() {
  $('count').textContent = state.saved.length;
}

function isSaved(id) {
  return state.saved.some((movie) => Number(movie.id) === Number(id));
}

function setView(view) {
  state.view = view;
  $('discover').classList.toggle('active', view === 'discover');
  $('saved').classList.toggle('active', view === 'saved');
  $('discover').setAttribute('aria-current', view === 'discover' ? 'page' : 'false');
  $('saved').setAttribute('aria-current', view === 'saved' ? 'page' : 'false');
  $('genres').hidden = view === 'saved' || view === 'recommend';
  $('reset').hidden = view === 'discover' && !state.genre;
}

function toggleWatchlist(movie) {
  if (!movie) return;
  if (isSaved(movie.id)) {
    state.saved = state.saved.filter((savedMovie) => Number(savedMovie.id) !== Number(movie.id));
    toast('Removed from your watchlist');
  } else {
    state.saved = [...state.saved, movie];
    toast('Added to your watchlist ✦');
  }
  try { localStorage.setItem('cinematch', JSON.stringify(state.saved)); }
  catch { toast('Watchlist could not be stored on this device.'); }
  updateSavedCount();
  if (state.view === 'saved') renderMovies(state.saved);
  else refreshSaveButtons();
}

function refreshSaveButtons() {
  $('grid').querySelectorAll('[data-save]').forEach((button) => {
    const saved = isSaved(button.dataset.save);
    button.classList.toggle('is-saved', saved);
    button.textContent = saved ? '♥' : '+';
    button.setAttribute('aria-label', saved ? 'Remove from watchlist' : 'Add to watchlist');
    button.setAttribute('aria-pressed', String(saved));
  });
}

function movieCard(movie, index) {
  const title = escapeHTML(movie.title);
  const poster = movie.poster
    ? `<img loading="lazy" src="${escapeHTML(movie.poster)}" alt="${title} poster" onerror="this.style.display='none'" />`
    : `<div class="poster-fallback">${title}</div>`;
  const rating = Number(movie.rating);
  const score = Number.isFinite(rating) && rating > 0 ? rating.toFixed(1) : 'N/A';
  const year = escapeHTML(movie.year || 'Unknown year');
  const genre = escapeHTML(movie.genres || 'Movie');
  const liked = isSaved(movie.id);

  return `<article class="movie-card" style="--delay:${Math.min(index, 11) * 44}ms">
      <div class="poster" data-detail="${movie.id}" role="button" tabindex="0" aria-label="View details for ${title}">
        ${poster}
        <span class="poster-rating" aria-label="Rating ${score}"><b>★</b> ${score}</span>
        <button type="button" class="save-btn${liked ? ' is-saved' : ''}" data-save="${movie.id}" aria-pressed="${liked}" aria-label="${liked ? 'Remove from watchlist' : 'Add to watchlist'}">${liked ? '♥' : '+'}</button>
        <div class="poster-overlay"><button type="button" class="similar-btn" data-rec="${movie.id}">✦ &nbsp; Find similar movies</button></div>
      </div>
      <div class="card-info"><h3 title="${title}">${title}</h3><p>${year} &nbsp;·&nbsp; ${genre}</p></div>
    </article>`;
}

function renderMovies(movies) {
  const valid = Array.isArray(movies) ? movies : [];
  state.movies = valid;
  $('grid').setAttribute('aria-busy', 'false');
  $('grid').innerHTML = valid.map(movieCard).join('');
  $('emptyState').hidden = valid.length !== 0;
  if (!valid.length) $('grid').replaceChildren();
}

function showSkeletons() {
  $('emptyState').hidden = true;
  $('grid').setAttribute('aria-busy', 'true');
  $('grid').innerHTML = Array.from({ length: 12 }, () => '<div class="skeleton-card" aria-hidden="true"><div class="skeleton-poster"></div><div class="skeleton-line"></div><div class="skeleton-line short"></div></div>').join('');
}

function updateGenreChips() {
  $('genres').querySelectorAll('[data-genre]').forEach((chip) => {
    const active = chip.dataset.genre === (state.genre || 'All');
    chip.classList.toggle('active', active);
    chip.setAttribute('aria-pressed', String(active));
  });
}

function updateHero(movie) {
  const backdrop = $('heroBackdrop');
  if (movie && movie.backdrop) {
    // URLs originate from the existing application backend, not search input.
    backdrop.style.backgroundImage = `url("${String(movie.backdrop).replace(/["\\]/g, '')}")`;
    backdrop.classList.add('has-image');
    $('intro').textContent = `Because you enjoyed ${movie.title}, here are more stories with something in common.`;
  } else {
    backdrop.style.backgroundImage = '';
    backdrop.classList.remove('has-image');
    $('intro').textContent = 'Less scrolling. More stories worth watching. Discover films matched to your taste with the power of machine learning.';
  }
}

function scrollToCatalog() {
  $('catalog').scrollIntoView({ behavior: reduceMotion ? 'instant' : 'smooth', block: 'start' });
}

async function loadMovies(url, heading, description, shouldScroll = false) {
  const token = ++state.request;
  $('heading').textContent = heading;
  $('catalogDescription').textContent = description;
  showSkeletons();
  setNotice('');
  if (shouldScroll) scrollToCatalog();
  try {
    const data = await api(url);
    if (token !== state.request) return;
    if (data && data.movie) {
      $('heading').textContent = `More like ${data.movie.title}`;
      updateHero(data.movie);
    } else if (state.view === 'discover') updateHero(null);
    renderMovies(Array.isArray(data) ? data : data.recommendations);
  } catch (error) {
    if (token !== state.request) return;
    renderMovies([]);
    $('emptyState').querySelector('h3').textContent = 'The projector needs a moment.';
    $('emptyState').querySelector('p').textContent = 'We could not load movies right now. Please try again.';
    setNotice(error.message || 'Unable to load movies.');
  }
}

function discover(genre = '', scroll = false) {
  setView('discover');
  state.genre = genre;
  updateGenreChips();
  $('reset').hidden = !genre;
  $('emptyState').querySelector('h3').textContent = 'Nothing in the frame.';
  $('emptyState').querySelector('p').textContent = 'No movies found here. Try another genre or explore the collection.';
  loadMovies(`/api/discover?genre=${encodeURIComponent(genre)}`, genre ? `${genre} movies` : 'Discover something great.', genre ? `A little something for your ${genre.toLowerCase()} mood.` : 'Explore popular picks, jump into a genre, or find something similar to a film you love.', scroll);
}

function recommend(id) {
  const number = Number(id);
  if (!Number.isInteger(number) || number < 0) return;
  hideSuggestions();
  if ($('detail').open) $('detail').close();
  setView('recommend');
  loadMovies(`/api/recommend/${number}`, 'Finding your next favorite...', 'Our content-based AI finds movies with similar characteristics.', true);
}

function showWatchlist() {
  ++state.request; // Cancel an in-flight discovery/recommendation render.
  setView('saved');
  state.genre = '';
  updateHero(null);
  $('heading').textContent = 'Your watchlist';
  $('catalogDescription').textContent = 'Keep the movies that caught your eye all in one place.';
  $('emptyState').querySelector('h3').textContent = 'Your watchlist is waiting.';
  $('emptyState').querySelector('p').textContent = 'Tap the + on any movie to save it here for later.';
  setNotice('');
  renderMovies(state.saved);
  scrollToCatalog();
}

function details(movie) {
  if (!movie) return;
  const title = escapeHTML(movie.title);
  const image = movie.poster ? `<img class="dialog-poster" src="${escapeHTML(movie.poster)}" alt="${title} poster" />` : `<div class="dialog-poster dialog-poster-fallback">${title}</div>`;
  const safeBackdrop = movie.backdrop ? String(movie.backdrop).replace(/["\\]/g, '') : '';
  const rating = Number(movie.rating);
  $('detailBody').innerHTML = `<div class="dialog-cover"></div><div class="dialog-content">${image}<div class="dialog-information"><h2 id="detailTitle">${title}</h2><p class="dialog-meta"><span class="dialog-rating">★ ${Number.isFinite(rating) && rating > 0 ? rating.toFixed(1) : 'N/A'}</span> &nbsp;·&nbsp; ${escapeHTML(movie.year || 'Unknown year')} &nbsp;·&nbsp; ${escapeHTML(movie.genres || 'Movie')}</p><p class="dialog-overview">${escapeHTML(movie.overview || 'No synopsis is available for this movie.')}</p><button type="button" class="primary-btn" id="similar">Find similar movies <span>↗</span></button></div></div>`;
  const cover = $('detailBody').querySelector('.dialog-cover');
  if (safeBackdrop) cover.style.backgroundImage = `url("${safeBackdrop}")`;
  $('similar').addEventListener('click', () => recommend(movie.id));
  if (!$('detail').open) $('detail').showModal();
}

function hideSuggestions() {
  $('suggestions').hidden = true;
  $('query').setAttribute('aria-expanded', 'false');
  state.selectedSuggestion = -1;
  state.searchResults = [];
}

function selectSuggestion(id) {
  const movie = state.searchResults.find((item) => Number(item.id) === Number(id));
  if (movie) $('query').value = movie.title;
  hideSuggestions();
  recommend(id);
}

function renderSuggestions(items) {
  const suggestions = $('suggestions');
  state.searchResults = Array.isArray(items) ? items : [];
  state.selectedSuggestion = -1;
  suggestions.innerHTML = state.searchResults.length
    ? state.searchResults.map((movie, index) => `<button type="button" class="suggestion-item" role="option" id="suggestion-${index}" aria-selected="false" data-id="${Number(movie.id)}"><span class="suggestion-title">${escapeHTML(movie.title)}</span><small>${escapeHTML(movie.genres || '')}</small></button>`).join('')
    : '<div class="suggestion-empty">No matches. Try another title.</div>';
  suggestions.hidden = false;
  $('query').setAttribute('aria-expanded', 'true');
}

function searchInput() {
  clearTimeout(state.searchTimer);
  const value = $('query').value.trim();
  const token = ++state.searchRequest;
  hideSuggestions();
  if (!value) { $('searchWorking').hidden = true; return; }
  $('searchWorking').hidden = false;
  state.searchTimer = window.setTimeout(async () => {
    try {
      const items = await api(`/api/search?q=${encodeURIComponent(value)}`);
      if (token !== state.searchRequest || $('query').value.trim() !== value) return;
      renderSuggestions(items);
    } catch { if (token === state.searchRequest) toast('Search is unavailable right now.'); }
    finally { if (token === state.searchRequest) $('searchWorking').hidden = true; }
  }, 280);
}

function submitSearch() {
  const first = state.searchResults[0];
  if (first) { selectSuggestion(first.id); return; }
  const q = $('query').value.trim();
  if (!q) { $('query').focus(); return; }
  clearTimeout(state.searchTimer);
  const token = ++state.searchRequest;
  $('searchWorking').hidden = false;
  api(`/api/search?q=${encodeURIComponent(q)}`).then((items) => {
    if (token !== state.searchRequest) return;
    if (items.length) selectSuggestionFromResponse(items[0]);
    else renderSuggestions([]);
  }).catch(() => toast('Search is unavailable right now.'))
    .finally(() => { if (token === state.searchRequest) $('searchWorking').hidden = true; });
}

function selectSuggestionFromResponse(movie) {
  $('query').value = movie.title;
  hideSuggestions();
  recommend(movie.id);
}

function initSearch() {
  $('query').addEventListener('input', searchInput);
  $('query').addEventListener('keydown', (event) => {
    const open = !$('suggestions').hidden;
    if (event.key === 'Escape') { hideSuggestions(); return; }
    if (open && ['ArrowDown', 'ArrowUp'].includes(event.key) && state.searchResults.length) {
      event.preventDefault();
      state.selectedSuggestion = event.key === 'ArrowDown' ? (state.selectedSuggestion + 1) % state.searchResults.length : (state.selectedSuggestion - 1 + state.searchResults.length) % state.searchResults.length;
      $('suggestions').querySelectorAll('[data-id]').forEach((item, index) => {
        item.setAttribute('aria-selected', String(index === state.selectedSuggestion));
        if (index === state.selectedSuggestion) { item.scrollIntoView({ block: 'nearest' }); $('query').setAttribute('aria-activedescendant', item.id); }
      });
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (open && state.selectedSuggestion >= 0) selectSuggestion(state.searchResults[state.selectedSuggestion].id);
      else submitSearch();
    }
  });
  $('searchButton').addEventListener('click', submitSearch);
  $('suggestions').addEventListener('click', (event) => {
    const button = event.target.closest('[data-id]');
    if (button) selectSuggestion(button.dataset.id);
  });
  document.addEventListener('pointerdown', (event) => {
    if (!$('searchWrap').contains(event.target)) hideSuggestions();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === '/' && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName) && !$('detail').open) {
      event.preventDefault(); $('query').focus(); window.scrollTo({ top: 0, behavior: reduceMotion ? 'instant' : 'smooth' });
    }
  });
  document.querySelectorAll('[data-query]').forEach((button) => button.addEventListener('click', () => {
    $('query').value = button.dataset.query;
    $('query').focus();
    searchInput();
  }));
}

function initMovieGrid() {
  $('grid').addEventListener('click', (event) => {
    const button = event.target.closest('[data-save],[data-rec],[data-detail]');
    if (!button) return;
    const id = Number(button.dataset.save ?? button.dataset.rec ?? button.dataset.detail);
    const movie = state.movies.find((item) => Number(item.id) === id);
    if ('save' in button.dataset) toggleWatchlist(movie);
    else if ('rec' in button.dataset) recommend(id);
    else details(movie);
  });
  $('grid').addEventListener('keydown', (event) => {
    if (!['Enter', ' '].includes(event.key) || !event.target.matches('[data-detail]')) return;
    event.preventDefault();
    details(state.movies.find((movie) => Number(movie.id) === Number(event.target.dataset.detail)));
  });
  $('close').addEventListener('click', () => $('detail').close());
  $('detail').addEventListener('click', (event) => { if (event.target === $('detail')) $('detail').close(); });
}

function init() {
  $('year').textContent = new Date().getFullYear();
  updateSavedCount();
  initSearch();
  initMovieGrid();
  const container = $('genres');
  genres.forEach((genre) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'genre-chip';
    button.dataset.genre = genre;
    button.textContent = genre;
    button.addEventListener('click', () => discover(genre === 'All' ? '' : genre, false));
    container.append(button);
  });
  $('discover').addEventListener('click', () => discover('', true));
  $('saved').addEventListener('click', showWatchlist);
  $('reset').addEventListener('click', () => discover('', true));
  $('emptyReset').addEventListener('click', () => discover('', true));
  $('ctaSearch').addEventListener('click', () => { window.scrollTo({ top: 0, behavior: reduceMotion ? 'instant' : 'smooth' }); $('query').focus({ preventScroll: true }); });

  if ('IntersectionObserver' in window && !reduceMotion) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => { if (entry.isIntersecting) { entry.target.classList.add('visible'); observer.unobserve(entry.target); } });
    }, { threshold: .10 });
    document.querySelectorAll('.reveal-on-scroll').forEach((item) => observer.observe(item));
  } else document.querySelectorAll('.reveal-on-scroll').forEach((item) => item.classList.add('visible'));

  discover();
  api('/api/status').then((status) => {
    if (!status.tmdb_configured) setNotice('Add a TMDB API key in your .env file to display movie posters, ratings and backdrops. Recommendations will still work.');
  }).catch(() => { /* discover request handles server connection errors */ });
}

document.addEventListener('DOMContentLoaded', init);
