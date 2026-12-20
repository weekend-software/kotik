// Тесты каталога кошек (js/cat-variants.js): состав линейки, окрасы,
// соответствия ТЗ («Карамелька, Феликс, Бася, Сэм»).
// Запуск: node --test  (из корня репозитория) или node --test js/cat-variants.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { CAT_VARIANTS, DEFAULT_CAT, findCatVariant } from './cat-variants.js';

// Относительная яркость цвета (по каналам 0..255), 0..1
function lum(hex) {
    const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}
// Насыщенность: разброс каналов 0..255 (мало — серый оттенок)
function spread(hex) {
    const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
    return Math.max(r, g, b) - Math.min(r, g, b);
}
const byId = (id) => CAT_VARIANTS.find((v) => v.id === id);

test('линейка из четырёх кошек, id уникальны, первая — Карамелька по умолчанию', () => {
    assert.equal(CAT_VARIANTS.length, 4);
    assert.deepEqual(CAT_VARIANTS.map((v) => v.id), ['karamelka', 'felix', 'basya', 'sam']);
    assert.equal(new Set(CAT_VARIANTS.map((v) => v.id)).size, 4, 'id уникальны');
    assert.equal(DEFAULT_CAT, CAT_VARIANTS[0]);
    assert.equal(DEFAULT_CAT.id, 'karamelka');
});

test('имена соответствуют ТЗ', () => {
    assert.deepEqual(CAT_VARIANTS.map((v) => v.name), ['Карамелька', 'Феликс', 'Бася', 'Сэм']);
});

test('Карамелька — текущая рыжая: окрасы не изменились изначальной модели', () => {
    assert.equal(byId('karamelka').fur, 0xd08a45);       // рыжая шерсть как была
    assert.equal(byId('karamelka').lightFur, 0xecd9b8);  // кремовый пятачок/лапы/хвост
    assert.equal(byId('karamelka').fluffy, undefined);  // без пучков
});

test('Феликс — такседо: чёрное тело, белые только пятачок/лапы/хвост, жёлтые глаза', () => {
    const f = byId('felix');
    assert.ok(lum(f.fur) < 0.25, `тело чёрное, lum=${lum(f.fur).toFixed(3)}`);
    assert.equal(f.belly, undefined, 'отдельного цвета груди больше нет: всё тело однотонно чёрное');
    assert.ok(lum(f.lightFur) > 0.8, `пятачок/лапы/кончик хвоста белые`);
    // глаза жёлтые и контрастируют с чёрной шерстью (иначе их не видно)
    assert.ok(f.eyes !== undefined && lum(f.eyes) - lum(f.fur) > 0.3,
        `глаза контрастны шерсти: eyes lum=${f.eyes === undefined ? '—' : lum(f.eyes).toFixed(3)}`);
    const [r, g, b] = [(f.eyes >> 16) & 255, (f.eyes >> 8) & 255, f.eyes & 255];
    assert.ok(r > 200 && g > 170 && b < 120, `глаза жёлтые: rgb(${r}, ${g}, ${b})`);
    // глаза не выпученные: сжаты по z и посажены в череп
    assert.ok(f.eyeFlatten !== undefined && f.eyeFlatten < 1 && f.eyeFlatten >= 0.4,
        `глаза сплюснуты: eyeFlatten=${f.eyeFlatten}`);
    assert.ok(f.eyeSink !== undefined && f.eyeSink > 0, `глаза посажены глубже: eyeSink=${f.eyeSink}`);
    assert.match(f.desc, /такседо/i);
    assert.ok(!f.fluffy, 'такседо не «пушистая» — пучки не нужны');
});

test('Бася — полностью белая и очень пушистая', () => {
    const b = byId('basya');
    assert.ok(lum(b.fur) > 0.85, `шерсть белая, lum=${lum(b.fur).toFixed(3)}`);
    assert.ok(lum(b.lightFur) > 0.85, `светлые части белые`);
    assert.equal(b.fluffy, true, 'флаг пушистости — объёмные пучки');
    assert.match(b.desc, /пушист/i);
});

test('Сэм — тёмно-коричневый с серым оттенком', () => {
    const s = byId('sam');
    const l = lum(s.fur);
    assert.ok(l > 0.1 && l < 0.45, `тёмная шерсть, lum=${l.toFixed(3)}`);
    assert.ok(spread(s.fur) < 60, `серый оттенок: разброс каналов ${spread(s.fur)} < 60`);
    // тёплый подтон: красный канал ведущий (коричневый, не чисто серый)
    const r = (s.fur >> 16) & 255, g = (s.fur >> 8) & 255, b = s.fur & 255;
    assert.ok(r > g && g > b, `коричневый подтон: r=${r} > g=${g} > b=${b}`);
    assert.ok(lum(s.lightFur) > 0.4 && lum(s.lightFur) < 0.75, 'светлые части серовато-русые');
});

test('все цвета — валидные hex-целые 0..0xffffff', () => {
    for (const v of CAT_VARIANTS) {
        for (const key of ['fur', 'lightFur', 'eyes']) {
            if (v[key] === undefined) continue;
            assert.ok(Number.isInteger(v[key]) && v[key] >= 0 && v[key] <= 0xffffff,
                `${v.id}.${key}=${v[key]}`);
        }
        assert.ok(v.desc && v.desc.length > 0, `${v.id}: есть описание для подсказки`);
    }
});

test('findCatVariant: по id находит, неизвестный id — кошка по умолчанию', () => {
    assert.equal(findCatVariant('basya').name, 'Бася');
    assert.equal(findCatVariant('no-such-cat'), DEFAULT_CAT);
    assert.equal(findCatVariant(undefined), DEFAULT_CAT);
});
