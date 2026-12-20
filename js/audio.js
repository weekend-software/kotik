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

/** Доступ к общему AudioContext (для music.js: музыка и эффекты в одном контексте). */
export function getAudioContext() {
    return ensureContext();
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

/** Вещь падает на пол — тяжёлое «тыдыщ!». */
export function playThud() {
    tone({ freq: 420, slideTo: 120, dur: 0.07, type: 'triangle', gain: 0.28 });         // «ты» — острая атака
    tone({ freq: 150, slideTo: 50, dur: 0.3, type: 'sine', gain: 0.5, when: 0.015 });   // «дыщ» — глухой удар
    tone({ freq: 90, slideTo: 42, dur: 0.22, type: 'triangle', gain: 0.26, when: 0.015 }); // низкий добивающий отскок
}

/** Грозное кошачье «мяяяяу!» — кошка готовится к прыжку. */
export function playCatMeow() {
    const c = ensureContext();
    if (!c) return;
    const t0 = c.currentTime;
    const dur = 0.9;
    const osc = c.createOscillator();
    const lfo = c.createOscillator();
    const lfoGain = c.createGain();
    const filter = c.createBiquadFilter();
    const g = c.createGain();
    osc.type = 'sawtooth';
    // контур: подъём «мя» — дрожащее удержание «я-я-я» — спад «у-у»
    osc.frequency.setValueAtTime(310, t0);
    osc.frequency.exponentialRampToValueAtTime(540, t0 + 0.18);
    osc.frequency.setValueAtTime(540, t0 + 0.5);
    osc.frequency.exponentialRampToValueAtTime(200, t0 + dur);
    // вибрато с нарастающей глубиной — «зловещее» урчание
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(7, t0);
    lfo.frequency.linearRampToValueAtTime(12, t0 + 0.5);
    lfoGain.gain.setValueAtTime(8, t0);
    lfoGain.gain.linearRampToValueAtTime(30, t0 + 0.5);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    // приглушающий фильтр, чтобы не резало слух
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, t0);
    filter.frequency.exponentialRampToValueAtTime(650, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.22, t0 + 0.06);
    g.gain.setValueAtTime(0.22, t0 + 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(filter);
    filter.connect(g);
    g.connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
    lfo.start(t0);
    lfo.stop(t0 + dur + 0.05);
}

/** Один импульс «вж» — короткий жужжащий тык с быстрой модуляцией громкости. */
function buzzPulse(when) {
    const c = ensureContext();
    if (!c) return;
    const t0 = c.currentTime + when;
    const dur = 0.11;
    const osc = c.createOscillator();
    const g = c.createGain();
    const lfo = c.createOscillator();
    const lfoGain = c.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(240, t0);
    osc.frequency.exponentialRampToValueAtTime(165, t0 + dur);
    // «вж»-дрожание: быстрая амплитудная модуляция громкости, к концу импульса уходит на нет
    lfo.type = 'square';
    lfo.frequency.setValueAtTime(30, t0);
    lfoGain.gain.setValueAtTime(0.05, t0);
    lfoGain.gain.linearRampToValueAtTime(0, t0 + dur);
    lfo.connect(lfoGain);
    lfoGain.connect(g.gain);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.11, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
    lfo.start(t0);
    lfo.stop(t0 + dur + 0.03);
}

/** Паучье «вж-вж-вж-ж»: пауки спускаются и плетут паутину. */
export function playSpiderBuzz(pulses = 4) {
    for (let i = 0; i < pulses; i++) buzzPulse(i * 0.14);
}
