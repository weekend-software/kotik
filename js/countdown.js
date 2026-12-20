// Отсчёт старта «3-2-1-Старт!» — общий для обоих режимов (кошка и мышка).
// Тайминг чистый (по dt), DOM — только показ слов; element берётся из game.html
// (#countdown), там же классы .hidden и .start-word.
import { playClick } from './audio.js';

const COUNT_WORDS = ['3', '2', '1', 'Старт!'];
const COUNTDOWN_STEP = 0.7;    // секунды на цифру отсчёта
const START_WORD_TIME = 0.5;   // показ «Старт!»
const WORD_TIMES = [COUNTDOWN_STEP, COUNTDOWN_STEP, COUNTDOWN_STEP, START_WORD_TIME];

export function createCountdown(el, onDone) {
    let active = false;
    let t = 0;      // время внутри текущего слова
    let idx = 0;    // индекс текущего слова (последнее = «Старт!»)

    function showWord() {
        el.textContent = COUNT_WORDS[idx];
        el.classList.toggle('start-word', idx === COUNT_WORDS.length - 1);
        el.classList.remove('hidden');
    }

    function hideWord() {
        el.classList.add('hidden');
        el.textContent = '';
        el.classList.remove('start-word');
    }

    function start() {
        active = true;
        t = 0;
        idx = 0;
        showWord();
    }

    function update(dt) {
        if (!active) return;
        t += dt;
        if (t < WORD_TIMES[idx]) return;
        t -= WORD_TIMES[idx];
        idx += 1;
        if (idx >= COUNT_WORDS.length) {
            // отсчёт окончен — слово «Старт!» больше не показываем
            active = false;
            hideWord();
            onDone();
            return;
        }
        playClick();
        showWord();
    }

    function stop() {
        active = false;
        hideWord();
    }

    return { start, update, stop };
}