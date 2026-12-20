// Процедурные звуки на Web Audio API. Аудиофайлы не используются.
// AudioContext создаётся лениво — только после жеста пользователя (политика автоплея).

let ctx = null;

function ensureContext() {
    if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
    }
    if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
    }
    return ctx;
}

/** Вызывать при первом жесте пользователя, чтобы "разбудить" аудио. */
export function initAudio() {
    ensureContext();
}

/**
 * Одна нота с AD-огибающей.
 * @param {{freq?: number, dur?: number, type?: OscillatorType, gain?: number,
 *          when?: number, slideTo?: number}} opts
 */
function tone({ freq = 440, dur = 0.15, type = 'sine', gain = 0.2, when = 0, slideTo = null }) {
    const c = ensureContext();
    if (!c) return;
    const t0 = c.currentTime + when;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo !== null) {
        osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
}

/** Клик по кнопке интерфейса. */
export function playClick() {
    tone({ freq: 620, slideTo: 880, dur: 0.09, type: 'triangle', gain: 0.14 });
}

/** Набор очков. */
export function playScore() {
    tone({ freq: 880, dur: 0.08, type: 'square', gain: 0.1 });
    tone({ freq: 1318, dur: 0.12, type: 'square', gain: 0.1, when: 0.08 });
}

/** Победа. */
export function playWin() {
    const notes = [523, 659, 784, 1047];
    notes.forEach((f, i) => {
        tone({ freq: f, dur: 0.18, type: 'triangle', gain: 0.14, when: i * 0.12 });
    });
}

/** Проигрыш. */
export function playLose() {
    tone({ freq: 392, dur: 0.25, type: 'sawtooth', gain: 0.1 });
    tone({ freq: 262, dur: 0.45, type: 'sawtooth', gain: 0.1, when: 0.22 });
}
