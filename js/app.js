/**
 * app.js — Qoorah Application Controller
 * Orchestrates state, coordinates UI and AudioPlayer, handles user events.
 */

// ── Application state ─────────────────────────────────────────────────────────

const state = {
    surahData: [],       // Verse objects for the current surah
    ayatIndex: 0,        // Zero-based index of the active verse
    activeSurahId: null, // ID (1–114) of the open surah
    surahList: [],       // Full surah metadata from the API
    autoplay: false,     // Whether verses advance + play automatically
};

// ── Controls auto-hide ────────────────────────────────────────────────────────

let _controlsTimer = null;
const CONTROLS_HIDE_DELAY = 3000;

function showControls() {
    UI.setControlsVisible(true);
    scheduleHideControls();
}

function scheduleHideControls() {
    clearTimeout(_controlsTimer);
    _controlsTimer = setTimeout(() => {
        // Don't hide while the dropdown has focus — user is navigating
        if (document.activeElement?.id === 'controls-ayat-select') return;
        if (document.getElementById('reading-view').classList.contains('active')) {
            UI.setControlsVisible(false);
        }
    }, CONTROLS_HIDE_DELAY);
}

/**
 * Called on every user activity event inside the reading view.
 * When autoplay is on we still show controls, but they auto-hide after the
 * delay — exactly like a video player (VLC, YouTube fullscreen, etc.).
 */
function onUserActivity() {
    showControls(); // always show + schedule hide, regardless of autoplay
}

// ── Core playback logic ───────────────────────────────────────────────────────

/**
 * Displays the verse at `state.ayatIndex` and optionally starts audio.
 * @param {boolean} autoPlay
 */
async function displayCurrentAyat(autoPlay) {
    const ayat = state.surahData[state.ayatIndex];
    if (!ayat) return;

    UI.renderAyat(ayat);
    UI.syncAyatDropdown(state.ayatIndex);

    // Load the new audio src; start playing if autoPlay is requested
    const didPlay = await AudioPlayer.loadVerse(ayat.audioUrl, autoPlay);
    UI.updatePlayButton(autoPlay && didPlay);
}

/** Advances to the next verse, or prompts to continue to the next surah. */
async function nextAyat() {
    if (state.ayatIndex < state.surahData.length - 1) {
        state.ayatIndex++;
        // Use state.autoplay as the source of truth — AudioPlayer.isPlaying is
        // already false by the time the 'ended' event fires and calls nextAyat.
        await displayCurrentAyat(state.autoplay || AudioPlayer.isPlaying);
    } else {
        AudioPlayer.stop();
        UI.updatePlayButton(false);
        UI.showConfirmation(true);
    }
}

/** Advances to the next verse triggered by the user (always shows controls). */
async function nextAyatByUser() {
    showControls();
    await nextAyat();
}

/** Steps back one verse. */
async function prevAyat() {
    if (state.ayatIndex > 0) {
        state.ayatIndex--;
        await displayCurrentAyat(state.autoplay || AudioPlayer.isPlaying);
    }
}

// ── Surah loading ─────────────────────────────────────────────────────────────

/**
 * Loads a surah by ID: switches view, fetches data, then renders the first ayat.
 * @param {number} chapterId
 * @param {string} surahName
 */
async function loadSurah(chapterId, surahName) {
    state.activeSurahId = parseInt(chapterId, 10);

    AudioPlayer.stop();
    UI.updatePlayButton(false);
    UI.switchView('reading', surahName);
    UI.showLoadingState();
    showControls();

    try {
        state.surahData = await Api.getSurahData(state.activeSurahId);
        state.ayatIndex = 0;

        UI.clearLoadingState();
        UI.populateAyatDropdown(state.surahData.length, (index) => {
            state.ayatIndex = index;
            displayCurrentAyat(true);
        });

        // If autoplay is on when entering a new surah, start playing immediately
        await displayCurrentAyat(state.autoplay);
    } catch (err) {
        console.error('[Qoorah] Failed to load surah:', err);
        UI.showError('Gagal memuat surah. Periksa koneksi internet Anda dan coba lagi.');
    }
}

// ── Initialisation ────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', async () => {
    UI.initClock();

    // Wire AudioPlayer: auto-advance when a verse finishes
    AudioPlayer.init(() => {
        nextAyat();
    });

    // ── Load surah list ───────────────────────────────────────────────────────
    try {
        state.surahList = await Api.getSurahs();
        UI.renderSurahGrid(state.surahList, loadSurah);
    } catch (err) {
        console.error('[Qoorah] Failed to load surah list:', err);
        document.getElementById('surah-grid').innerHTML =
            `<p class="error-message">Gagal memuat daftar surah. Periksa koneksi Anda.</p>`;
    }

    // ── Controls auto-hide triggers ──────────────────────────────────────────
    const readingView = document.getElementById('reading-view');
    readingView.addEventListener('mousemove', onUserActivity);
    readingView.addEventListener('click', onUserActivity);
    readingView.addEventListener('touchstart', onUserActivity, { passive: true });
    document.getElementById('controls-ayat-select')
        .addEventListener('blur', scheduleHideControls);

    // ── Theme toggle ──────────────────────────────────────────────────────────
    document.getElementById('btn-theme-toggle').addEventListener('click', () => {
        const body = document.body;
        const isDark = body.classList.contains('dark-theme');
        body.classList.toggle('dark-theme', !isDark);
        body.classList.toggle('light-theme', isDark);
        localStorage.setItem('qoorah-theme', isDark ? 'light' : 'dark');
    });

    // Restore saved theme preference
    const savedTheme = localStorage.getItem('qoorah-theme');
    if (savedTheme) {
        document.body.classList.remove('dark-theme', 'light-theme');
        document.body.classList.add(`${savedTheme}-theme`);
    }

    // ── Navigation ────────────────────────────────────────────────────────────
    document.getElementById('btn-back').addEventListener('click', () => {
        AudioPlayer.stop();
        clearTimeout(_controlsTimer);
        UI.switchView('home');
    });

    document.getElementById('btn-play-pause').addEventListener('click', async () => {
        const isPlaying = await AudioPlayer.toggle();
        UI.updatePlayButton(isPlaying);
    });

    document.getElementById('btn-next').addEventListener('click', nextAyatByUser);
    document.getElementById('btn-prev').addEventListener('click', prevAyat);

    document.getElementById('btn-fullscreen').addEventListener('click', () => {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen().catch(console.warn);
        } else {
            document.exitFullscreen();
        }
    });

    // ── Autoplay toggle ───────────────────────────────────────────────────────
    document.getElementById('btn-autoplay').addEventListener('click', () => {
        state.autoplay = !state.autoplay;
        UI.updateAutoplayButton(state.autoplay);

        // If turning autoplay on while paused, start playing current ayat
        if (state.autoplay && !AudioPlayer.isPlaying && state.surahData.length > 0) {
            AudioPlayer.play().then(playing => UI.updatePlayButton(playing));
        }
        // If turning autoplay off, leave audio as-is — user can stop manually
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
        if (!document.getElementById('reading-view').classList.contains('active')) return;
        if (document.activeElement.tagName === 'SELECT') return;

        switch (e.key) {
            case 'ArrowRight':
            case 'l':
                e.preventDefault();
                nextAyatByUser();
                break;
            case 'ArrowLeft':
            case 'j':
                e.preventDefault();
                prevAyat();
                break;
            case ' ':
            case 'k':
                e.preventDefault();
                AudioPlayer.toggle().then(playing => UI.updatePlayButton(playing));
                break;
            case 'Escape':
                AudioPlayer.stop();
                UI.switchView('home');
                break;
        }
    });

    // ── End-of-surah confirmation modal ──────────────────────────────────────
    document.getElementById('confirm-yes').addEventListener('click', () => {
        UI.showConfirmation(false);

        const nextId = state.activeSurahId + 1;
        if (nextId <= 114) {
            const nextSurah = state.surahList.find(s => s.id === nextId);
            if (nextSurah) {
                loadSurah(nextId, nextSurah.name_simple);
            }
        } else {
            UI.switchView('home');
        }
    });

    document.getElementById('confirm-no').addEventListener('click', () => {
        UI.showConfirmation(false);
        UI.switchView('home');
    });

    // Close modal on overlay click
    document.getElementById('confirmation-overlay').addEventListener('click', (e) => {
        if (e.target === e.currentTarget) UI.showConfirmation(false);
    });

    // Close modal on Escape
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && document.getElementById('confirmation-overlay').classList.contains('active')) {
            UI.showConfirmation(false);
        }
    });
});