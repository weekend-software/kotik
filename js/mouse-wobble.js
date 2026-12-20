// Боковое покачивание бегущей мышки («пьяная дорожка»).
// Мышка бежит вдоль дорожки (z — от коробок к сыру), а поперёк дорожки к её
// позиции добавляется смещение: сумма двух синусоид со случайными параметрами,
// у каждой мышки свой рисунок. Амплитуды — в метрах, частоты — колебаний на весь путь.
//
// Чистая математика: без THREE и DOM, поэтому модуль покрыт тестами Node (node --test).

const TAU = Math.PI * 2;

// Доля начального пути, на которой амплитуда плавно нарастает:
// мышка не «сыпется» боком в момент появления из-за коробок.
export const RAMP = 0.15;

function smooth01(x) {
    const t = Math.min(1, Math.max(0, x));
    return t * t * (3 - 2 * t);
}

// Огибающая амплитуды: 0 в начале дорожки, 1 к моменту RAMP и дальше.
export function envelope(u) {
    return smooth01(u / RAMP);
}

function envelopeSlope(u) {
    const t = u / RAMP;
    if (t <= 0 || t >= 1) return 0;
    return (6 * t * (1 - t)) / RAMP;
}

// Случайные параметры покачивания одной мышки: основная синусоида и мелкая
// вторая гармоника — чтобы рисунок бега не был метрономным.
export function createWobble(rand = Math.random) {
    return {
        amp1: 0.05 + rand() * 0.07,
        freq1: 1.2 + rand() * 1.0,
        phase1: rand() * TAU,
        amp2: 0.015 + rand() * 0.03,
        freq2: 2.5 + rand() * 2.0,
        phase2: rand() * TAU,
    };
}

// Максимально возможное модуль смещения (сумма амплитуд).
export function wobbleAmp(w) {
    return w.amp1 + w.amp2;
}

// Сумма синусоид без огибающей.
function waves(w, u) {
    return w.amp1 * Math.sin(TAU * w.freq1 * u + w.phase1)
         + w.amp2 * Math.sin(TAU * w.freq2 * u + w.phase2);
}

function wavesSlope(w, u) {
    return w.amp1 * TAU * w.freq1 * Math.cos(TAU * w.freq1 * u + w.phase1)
         + w.amp2 * TAU * w.freq2 * Math.cos(TAU * w.freq2 * u + w.phase2);
}

// Боковое смещение в метрах на прогрессе пути u ∈ [0, 1].
export function wobbleOffset(w, u) {
    return envelope(u) * waves(w, u);
}

// Производная смещения по u — наклон траектории; используется для разворота
// модели по направлению движения.
export function wobbleSlope(w, u) {
    return envelopeSlope(u) * waves(w, u) + envelope(u) * wavesSlope(w, u);
}