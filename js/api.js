/**
 * api.js — Qoorah API Layer
 * Handles all communication with the Quran.com v4 API.
 */

const API_BASE = 'https://api.quran.com/api/v4';

/**
 * Generic paginator: fetches all pages of a resource and
 * concatenates the results. Throws on non-ok HTTP responses.
 *
 * @param {string} url - Base URL (without page param)
 * @param {string} listKey - Key in the response JSON that holds the array
 * @returns {Promise<Array>}
 */
async function fetchAllPages(url, listKey) {
    const results = [];
    let page = 1;

    while (true) {
        const separator = url.includes('?') ? '&' : '?';
        const res = await fetch(`${url}${separator}page=${page}&per_page=50`);

        if (!res.ok) {
            throw new Error(`API request failed: ${res.status} ${res.statusText}`);
        }

        const data = await res.json();
        const items = data[listKey];

        if (!items || items.length === 0) break;

        results.push(...items);

        const nextPage = data.pagination?.next_page;
        if (!nextPage) break;
        page = nextPage;
    }

    return results;
}

/**
 * Normalises a raw audio URL from the API into a fully-qualified https URL.
 * @param {string} url
 * @returns {string}
 */
function normaliseAudioUrl(url) {
    if (!url) return '';
    if (url.startsWith('//')) return `https:${url}`;
    if (!url.startsWith('http')) return `https://verses.quran.com/${url}`;
    return url;
}

const Api = {
    /**
     * Fetches the list of all 114 surahs with Indonesian metadata.
     * @returns {Promise<Array>}
     */
    getSurahs: async () => {
        const res = await fetch(`${API_BASE}/chapters?language=id`);
        if (!res.ok) throw new Error(`Failed to load surah list: ${res.status}`);
        const data = await res.json();
        return data.chapters;
    },

    /**
     * Fetches all verses for a chapter, merging text, transliteration,
     * Indonesian translation (ID 33), and recitation audio (reciter 7).
     *
     * @param {number} chapterId
     * @returns {Promise<Array<{
     *   verseKey: string,
     *   textUthmani: string,
     *   latin: string,
     *   translation: string,
     *   audioUrl: string
     * }>>}
     */
    getSurahData: async (chapterId) => {
        const id = parseInt(chapterId, 10);

        // Run both paginated fetches in parallel for speed
        const [verses, audioFiles] = await Promise.all([
            fetchAllPages(
                `${API_BASE}/verses/by_chapter/${id}?language=id&words=true&translations=33&fields=text_uthmani`,
                'verses'
            ),
            fetchAllPages(
                `${API_BASE}/recitations/7/by_chapter/${id}`,
                'audio_files'
            ),
        ]);

        // Build a verse_key → audio_url lookup so we don't rely on index alignment
        const audioMap = new Map(
            audioFiles.map(af => [af.verse_key, normaliseAudioUrl(af.url)])
        );

        return verses.map(v => {
            const latin = v.words
                ? v.words
                      .filter(w => w.char_type_name === 'word')
                      .map(w => w.transliteration?.text ?? '')
                      .join(' ')
                : '';

            const translation =
                v.translations?.[0]?.text ?? 'Terjemahan tidak tersedia.';

            return {
                verseKey: v.verse_key,
                textUthmani: v.text_uthmani,
                latin,
                translation,
                audioUrl: audioMap.get(v.verse_key) ?? '',
            };
        });
    },
};
