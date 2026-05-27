/**
 * ui.js — Qoorah UI Module
 * All DOM reads/writes live here. No business logic.
 */

const UI = (() => {
    // ── Element cache ─────────────────────────────────────────────────────────
    // Resolved lazily so this file can be parsed before the DOM is ready.
    const el = (id) => document.getElementById(id);

    // ── Clock ─────────────────────────────────────────────────────────────────

    let _clockInterval = null;

    function _tickClock() {
        const now = new Date();
        el('clock').textContent = now.toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
        });
    }

    // ── Ayat animation ───────────────────────────────────────────────────────
    // State machine: idle → leaving → entering → idle
    // Uses a single CSS class swap instead of the previous broken triple-swap.

    let _animationTimer = null;

    // ── Public API ────────────────────────────────────────────────────────────

    return {
        /** Starts the live clock. Safe to call multiple times. */
        initClock() {
            if (_clockInterval) return;
            _tickClock(); // Populate immediately; no blank flash
            _clockInterval = setInterval(_tickClock, 1000);
        },

        /**
         * Renders the surah list grid.
         * @param {Array} surahs
         * @param {(id: number, name: string) => void} onSelect
         */
        renderSurahGrid(surahs, onSelect) {
            const grid = el('surah-grid');

            grid.innerHTML = surahs.map(s => {
                const type = s.revelation_place === 'makkah' ? 'Makkiyah' : 'Madaniyah';
                return `
                    <div class="surah-card" data-id="${s.id}" data-name="${s.name_simple}" role="button" tabindex="0" aria-label="Baca ${s.name_simple}">
                        <div class="card-left-group">
                            <div class="surah-number" aria-hidden="true">${s.id}</div>
                            <div>
                                <div class="surah-name-en">${s.name_simple}</div>
                                <div class="surah-meta">${s.verses_count} Ayat &mdash; ${type}</div>
                            </div>
                        </div>
                        <div class="surah-name-ar" lang="ar" dir="rtl">${s.name_arabic}</div>
                    </div>
                `.trim();
            }).join('');

            // Single delegated listener — avoids 114 individual listeners
            grid.addEventListener('click', (e) => {
                const card = e.target.closest('.surah-card');
                if (card) onSelect(parseInt(card.dataset.id, 10), card.dataset.name);
            });

            grid.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    const card = e.target.closest('.surah-card');
                    if (card) onSelect(parseInt(card.dataset.id, 10), card.dataset.name);
                }
            });
        },

        /**
         * Fills the ayat jump dropdown.
         * @param {number} total - Number of verses
         * @param {(index: number) => void} onChange
         */
        populateAyatDropdown(total, onChange) {
            const select = el('controls-ayat-select');
            const fragment = document.createDocumentFragment();

            for (let i = 0; i < total; i++) {
                const opt = document.createElement('option');
                opt.value = i;
                opt.textContent = `Ayat ${i + 1}`;
                fragment.appendChild(opt);
            }

            select.replaceChildren(fragment);
            select.onchange = (e) => onChange(parseInt(e.target.value, 10));
        },

        /** Keeps the dropdown in sync with the current ayat index. */
        syncAyatDropdown(index) {
            const select = el('controls-ayat-select');
            if (select && select.value !== String(index)) {
                select.value = index;
            }
        },

        /**
         * Switches between home and reading views.
         * @param {'home'|'reading'} viewName
         * @param {string} [surahName]
         */
        switchView(viewName, surahName = '') {
            document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
            el(`${viewName}-view`).classList.add('active');

            const titleEl = el('topbar-title');
            if (viewName === 'reading' && surahName) {
                titleEl.textContent = surahName;
                titleEl.removeAttribute('lang');
                titleEl.removeAttribute('dir');
            } else {
                titleEl.textContent = 'السلام عليكم';
                titleEl.setAttribute('lang', 'ar');
                titleEl.setAttribute('dir', 'rtl');
            }
        },

        /**
         * Animates the ayat card out, swaps content, then animates in.
         * @param {{ textUthmani: string, latin: string, translation: string }} ayat
         * @param {() => void} [onSwapped] - Called mid-transition when DOM is updated
         */
        renderAyat(ayat, onSwapped) {
            const display = el('ayat-display');

            // Clear any in-flight animation
            if (_animationTimer) {
                clearTimeout(_animationTimer);
                _animationTimer = null;
            }

            // Phase 1: fade/slide out
            display.classList.remove('state-visible', 'state-entering');
            display.classList.add('state-leaving');

            _animationTimer = setTimeout(() => {
                // Phase 2: swap DOM content while invisible
                el('arabic-text').textContent = ayat.textUthmani;
                el('latin-text').textContent = ayat.latin || '';
                el('translation-text').innerHTML = ayat.translation;
                onSwapped?.();

                display.classList.remove('state-leaving');
                display.classList.add('state-entering');

                // Trigger reflow so the browser registers the class change
                void display.offsetWidth;

                // Phase 3: fade/slide in
                display.classList.remove('state-entering');
                display.classList.add('state-visible');
                _animationTimer = null;
            }, 350);
        },

        /** Shows a loading skeleton while a surah is being fetched. */
        showLoadingState() {
            el('arabic-text').textContent = '';
            el('latin-text').textContent = '';
            el('translation-text').textContent = '';

            const display = el('ayat-display');
            display.classList.remove('state-leaving', 'state-entering');
            display.classList.add('state-loading', 'state-visible');
        },

        /** Clears the loading state. */
        clearLoadingState() {
            el('ayat-display').classList.remove('state-loading');
        },

        /** Displays an inline error message. */
        showError(message) {
            el('arabic-text').textContent = '';
            el('latin-text').textContent = '';
            el('translation-text').textContent = message;
            el('ayat-display').classList.remove('state-loading', 'state-leaving');
            el('ayat-display').classList.add('state-visible');
        },

        /**
         * Updates the play/pause button icon.
         * @param {boolean} isPlaying
         */
        updatePlayButton(isPlaying) {
            const icon = el('play-icon');
            icon.innerHTML = isPlaying
                ? `<path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>`  // pause
                : `<path d="M8 5v14l11-7z"/>`;                     // play
            el('btn-play-pause').setAttribute('aria-label', isPlaying ? 'Jeda' : 'Putar');
        },

        /**
         * Updates the autoplay button's visual state.
         * @param {boolean} isActive
         */
        updateAutoplayButton(isActive) {
            const btn = el('btn-autoplay');
            const icon = el('autoplay-icon');

            btn.classList.toggle('autoplay-active', isActive);
            btn.setAttribute('aria-pressed', String(isActive));
            btn.setAttribute('aria-label', isActive ? 'Putar otomatis: aktif' : 'Putar otomatis: nonaktif');
            btn.title = isActive ? 'Putar otomatis (aktif)' : 'Putar otomatis';

            // Swap icon: loop-play when active, stop-square when inactive
            icon.innerHTML = isActive
                ? `<path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/>` // loop/repeat
                : `<path d="M17 17H7V7h10v10zm2-14H5C3.9 3 3 3.9 3 5v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z"/>`;         // stop square
        },

        /**
         * Shows or hides the end-of-surah confirmation modal.
         * @param {boolean} show
         */
        showConfirmation(show) {
            const overlay = el('confirmation-overlay');
            if (show) {
                overlay.classList.add('active');
                el('confirm-yes').focus();
            } else {
                overlay.classList.remove('active');
            }
        },

        /**
         * Shows/hides the floating controls + back button.
         * @param {boolean} visible
         */
        setControlsVisible(visible) {
            const bar = document.querySelector('.controls-bar');
            const back = el('btn-back');
            bar.classList.toggle('interactive-visible', visible);
            back.classList.toggle('interactive-visible', visible);
        },
    };
})();
