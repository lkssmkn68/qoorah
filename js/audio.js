/**
 * audio.js — Qoorah Audio Engine
 * Wraps the native HTMLAudioElement with promise-safe play/pause,
 * state tracking, and clean event handling.
 */

const AudioPlayer = (() => {
    const player = new Audio();
    player.preload = 'auto';

    let _isPlaying = false;
    let _onEndedCallback = null;

    // ── Internal helpers ──────────────────────────────────────────────────────

    /** Updates internal state and fires the ended callback. */
    player.addEventListener('ended', () => {
        _isPlaying = false;
        _onEndedCallback?.();
    });

    /** Resets playing flag if the browser suspends or errors out. */
    player.addEventListener('pause', () => {
        // Only reset if the pause wasn't triggered programmatically by us
        if (!player.seeking) _isPlaying = false;
    });

    player.addEventListener('play', () => {
        _isPlaying = true;
    });

    player.addEventListener('error', (e) => {
        console.warn('[AudioPlayer] Playback error:', e);
        _isPlaying = false;
    });

    // ── Public API ────────────────────────────────────────────────────────────

    return {
        get isPlaying() { return _isPlaying; },

        /**
         * Registers the callback fired when a verse finishes playing.
         * @param {() => void} callback
         */
        init(onEndedCallback) {
            _onEndedCallback = onEndedCallback;
        },

        /**
         * Loads a new audio URL and optionally starts playback.
         * @param {string} url
         * @param {boolean} [autoPlay=false]
         * @returns {Promise<void>}
         */
        async loadVerse(url, autoPlay = false) {
            player.src = url;
            _isPlaying = false;

            if (autoPlay && url) {
                await this.play();
            }
        },

        /**
         * Starts playback. Returns true on success, false if blocked.
         * @returns {Promise<boolean>}
         */
        async play() {
            if (!player.src) return false;
            try {
                await player.play();
                _isPlaying = true;
                return true;
            } catch (err) {
                // NotAllowedError = browser blocked autoplay; that's expected.
                if (err.name !== 'NotAllowedError') {
                    console.warn('[AudioPlayer] play() failed:', err);
                }
                _isPlaying = false;
                return false;
            }
        },

        /** Pauses playback. */
        pause() {
            player.pause();
            _isPlaying = false;
        },

        /**
         * Toggles between play and pause.
         * @returns {Promise<boolean>} New playing state.
         */
        async toggle() {
            if (_isPlaying) {
                this.pause();
                return false;
            } else {
                return await this.play();
            }
        },

        /** Stops playback and resets to the beginning. */
        stop() {
            player.pause();
            player.currentTime = 0;
            _isPlaying = false;
        },
    };
})();
