// Вариативность мышек (TODO «Косметические правки»): каждой мышке независимо
// выдаются множители размеров четырёх частей тела — длина хвоста, размер
// тела, головы и ушей. Каждый множитель — одна из трёх позиций
// (0.8, 1.0, 1.2) с вероятностями срабатывания (0.2, 0.6, 0.2).
// Модуль чистый (без three) — удобно для юнит-тестов.

export const VARIANT_SIZES = [0.8, 1.0, 1.2];
export const VARIANT_PROBS = [0.2, 0.6, 0.2]; // вероятности позиций выше
export const VARIANT_PARTS = ['tail', 'body', 'head', 'ear'];

/**
 * Бросает набор множителей одной мышки: {tail, body, head, ear}.
 * Части бросаются независимо друг от друга. rng — функция, дающая [0, 1);
 * по умолчанию Math.random.
 */
export function rollMouseVariant(rng = Math.random) {
    const pick = () => {
        const r = rng();
        let acc = 0;
        for (let i = 0; i < VARIANT_PROBS.length; i++) {
            acc += VARIANT_PROBS[i];
            if (r < acc) return VARIANT_SIZES[i];
        }
        return VARIANT_SIZES[VARIANT_SIZES.length - 1]; // страховка от погрешности суммы вероятностей
    };
    return { tail: pick(), body: pick(), head: pick(), ear: pick() };
}
