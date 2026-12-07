/**
 * Walkthrough UI strings for the Suzume flooded-courtyard experience in
 * English (en), Vietnamese (vi), and Japanese (ja).
 *
 * Compatible with both the site's `L([en, vi, ja])` tuple style and the
 * `I18N[lang][key]` dictionary style. Designed as a standalone module for
 * the A+B worker (sat-learning-44) to wire into the walkthrough and app shell.
 */

export const SUPPORTED_LANGS = ['en', 'vi', 'ja'];

const LANG_INDEX = { en: 0, vi: 1, ja: 2 };

/**
 * Tuple table: each key maps to `[en, vi, ja]`.
 */
export const COURTYARD_STRINGS = {
  // Title & intro
  title: [
    'The Flooded Courtyard',
    'Sân trong ngập nước',
    '水没した中庭',
  ],
  canvasAria: [
    'First-person view of the flooded courtyard',
    'Góc nhìn thứ nhất trong sân trong ngập nước',
    '水没した中庭の一人称視点',
  ],
  intro: [
    'Explore the sunlit ruins and the door standing in the water.',
    'Khám phá phế tích ngập nắng và cánh cửa đứng giữa mặt nước.',
    '陽射しの差す廃墟と、水の中に立つ扉をめぐる。',
  ],
  introMidnight: [
    'Explore the moonlit ruins and the door standing in the water.',
    'Khám phá phế tích dưới ánh trăng và cánh cửa đứng giữa mặt nước.',
    '月明かりの廃墟と、水の中に立つ扉をめぐる。',
  ],

  // Start buttons & loading
  loading: [
    'Loading courtyard…',
    'Đang tải sân trong…',
    '中庭を読み込み中…',
  ],
  enter: [
    'Enter the courtyard',
    'Vào sân trong',
    '中庭へ入る',
  ],
  startMeadow: [
    'Start at the arcade',
    'Bắt đầu từ hành lang',
    '回廊から始める',
  ],
  continueExploring: [
    'Continue exploring',
    'Tiếp tục khám phá',
    '探索を続ける',
  ],

  // Controls help & touch navigation
  helpDesktop: [
    'WASD to walk · Shift to move faster · Mouse to look · T to change light · E to try the latch · Esc to pause',
    'WASD để đi · Shift để đi nhanh · Chuột để nhìn quanh · T để đổi ánh sáng · E để thử mở chốt · Esc để tạm dừng',
    'WASDで移動 · Shiftで速く歩く · マウスで視点移動 · Tで時間帯を切替 · Eでドアノブを試す · Escで一時停止',
  ],
  moveForward: [
    'Forward',
    'Tiến lên',
    '前進',
  ],
  moveLeft: [
    'Left',
    'Sang trái',
    '左',
  ],
  moveBack: [
    'Back',
    'Lùi lại',
    '後退',
  ],
  moveRight: [
    'Right',
    'Sang phải',
    '右',
  ],

  // "Try the latch" prompt & locked feedback
  tryLatch: [
    'Try the latch',
    'Thử mở chốt',
    'ドアノブを試す',
  ],
  tryLatchKey: [
    'E · Try the latch',
    'E · Thử mở chốt',
    'E · ドアノブを試す',
  ],
  doorLocked: [
    'The door is locked.',
    'Cửa đang khóa.',
    '扉には鍵がかかっている。',
  ],

  // Sound & Music toggles
  soundLabel: [
    'Sound',
    'Âm thanh',
    'サウンド',
  ],
  soundOn: [
    'Sound on',
    'Âm thanh: bật',
    'サウンド：オン',
  ],
  soundOff: [
    'Sound off',
    'Âm thanh: tắt',
    'サウンド：オフ',
  ],
  musicLabel: [
    'Music',
    'Nhạc',
    '音楽',
  ],
  musicOn: [
    'Music on',
    'Nhạc: bật',
    '音楽：オン',
  ],
  musicOff: [
    'Music off',
    'Nhạc: tắt',
    '音楽：オフ',
  ],

  // Day / Midnight switch
  timeOfDay: [
    'Time of day',
    'Thời gian trong ngày',
    '時間帯',
  ],
  daytime: [
    'Daytime',
    'Ban ngày',
    '昼',
  ],
  midnight: [
    'Midnight',
    'Nửa đêm',
    '真夜中',
  ],
  switchToMidnight: [
    'Switch to Midnight',
    'Chuyển sang Nửa đêm',
    '真夜中に切り替える',
  ],
  switchToDaytime: [
    'Switch to Daytime',
    'Chuyển sang Ban ngày',
    '昼に切り替える',
  ],

  // Pause & overlay controls
  pause: [
    'Pause',
    'Tạm dừng',
    '一時停止',
  ],
  paused: [
    'Paused',
    'Đã tạm dừng',
    '一時停止中',
  ],
  resume: [
    'Resume',
    'Tiếp tục',
    '再開',
  ],
  close: [
    'Close',
    'Đóng',
    '閉じる',
  ],
  leaveCourtyard: [
    'Leave courtyard',
    'Rời sân trong',
    '中庭を出る',
  ],
};

function normalizeLang(value) {
  if (typeof value !== 'string') return null;
  const code = value.trim().toLowerCase();
  if (code.startsWith('vi')) return 'vi';
  if (code.startsWith('ja')) return 'ja';
  if (code.startsWith('en')) return 'en';
  return null;
}

/**
 * Resolve active language (`en`, `vi`, or `ja`) using an explicit argument,
 * the `?lang=` query parameter, the site's `LANG` global when present,
 * `kwd:lang` in localStorage, `<html lang>`, or `navigator.language`.
 */
export function resolveLang(explicitLang) {
  const direct = normalizeLang(explicitLang);
  if (direct) return direct;

  try {
    if (typeof location !== 'undefined' && location.search) {
      const paramLang = normalizeLang(new URLSearchParams(location.search).get('lang'));
      if (paramLang) return paramLang;
    }
  } catch {}

  if (typeof globalThis !== 'undefined' && typeof globalThis.LANG === 'string') {
    const globalLang = normalizeLang(globalThis.LANG);
    if (globalLang) return globalLang;
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem('kwd:lang');
      if (raw) {
        const parsed = raw.startsWith('"') ? JSON.parse(raw) : raw;
        const stored = normalizeLang(parsed);
        if (stored) return stored;
      }
    }
  } catch {}

  if (typeof document !== 'undefined') {
    const docLang = normalizeLang(document.documentElement?.lang);
    if (docLang) return docLang;
  }

  if (typeof navigator !== 'undefined') {
    const navLang = normalizeLang(navigator.language);
    if (navLang) return navLang;
  }

  return 'en';
}

/**
 * Site-style tuple selector: `L([en, vi, ja], lang?)`.
 */
export function L(tuple, lang) {
  if (!Array.isArray(tuple)) return String(tuple ?? '');
  const code = resolveLang(lang);
  return tuple[LANG_INDEX[code]] ?? tuple[0] ?? '';
}

/**
 * Site-style `I18N` dictionary keyed by language (`en`, `vi`, `ja`).
 */
export const I18N = Object.fromEntries(
  SUPPORTED_LANGS.map((code, index) => [
    code,
    Object.fromEntries(
      Object.entries(COURTYARD_STRINGS).map(([key, tuple]) => [key, tuple[index] ?? tuple[0]]),
    ),
  ]),
);

/**
 * Translate a string key for the active or specified language.
 */
export function t(key, lang) {
  const tuple = COURTYARD_STRINGS[key];
  return tuple ? L(tuple, lang) : key;
}

/**
 * Return a flat `{ [key]: string }` map for the active or specified language.
 */
export function getCourtyardStrings(lang) {
  const code = resolveLang(lang);
  return { ...I18N[code] };
}

const CourtyardStrings = {
  SUPPORTED_LANGS,
  COURTYARD_STRINGS,
  I18N,
  resolveLang,
  L,
  t,
  getCourtyardStrings,
};

if (typeof globalThis !== 'undefined') {
  globalThis.CourtyardStrings = CourtyardStrings;
}

export default CourtyardStrings;
