import { el, svg, mount } from '../dom.js';
import { getTemplate, getWorkouts, getOverrides, getProfile } from '../store.js';
import { allExercises } from '../logic/exercises.js';
import { templateProgress, sparkPoints, filterRange } from '../logic/progress.js';
import { formatNumber, formatDayMonth } from '../logic/summary.js';
import { lineChart } from '../components/line-chart.js';
import { STATUS } from './progress.js';
import { tr, BACK, FORWARD, isRtl } from '../i18n.js';

const RANGE_LABELS = [['month', tr('חודש')], ['quarter', tr('3 חודשים')], ['all', tr('הכל')]];
const SPARK_W = 76, SPARK_H = 30;
const LRI = '⁦', PDI = '⁩'; // בידוד כיוון: חץ ומספרים בעברית לא מתהפכים

/** גרף קטן לתרגיל: איך הערך הטוב ביותר השתנה מאימון לאימון. */
function sparkline(points, flat) {
  const pts = sparkPoints(points.map((p) => p.v), SPARK_W, SPARK_H, 4, isRtl());
  const color = flat ? '#8E88B0' : '#5B3DF5';
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' ');
  const last = pts[pts.length - 1];
  return svg(`<svg class="trow__spark" width="${SPARK_W}" height="${SPARK_H}" viewBox="0 0 ${SPARK_W} ${SPARK_H}" aria-hidden="true">` +
    (pts.length > 1 ? `<path d="${path}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>` : '') +
    `<circle cx="${last.x}" cy="${last.y}" r="3.2" fill="${color}"/></svg>`);
}

/** ההתקדמות בתבנית אימון: גרף כולל, וגרף קטן ושיפור לכל תרגיל בה. #/template-progress?id=TEMPLATE_ID */
export function templateProgressScreen(params) {
  const template = getTemplate(params.get('id') ?? '');
  const main = el('main', { class: 'screen' });
  if (!template) {
    mount(main,
      el('div', { class: 'topbar' }, el('a', { class: 'back', href: '#/workouts', 'aria-label': tr('חזרה') }, BACK()), el('h1', { class: 'title' }, tr('התקדמות בתבנית'))),
      el('div', { class: 'card' }, el('p', { class: 'muted', style: 'margin:0' }, tr('התבנית לא נמצאה.'))));
    return main;
  }

  const byId = new Map(allExercises().map((e) => [e.id, e]));
  const history = getWorkouts().filter((w) => w.endedAt !== null);
  const unit = getProfile()?.unit === 'lb' ? tr('פאונד') : tr('ק״ג');
  const prog = templateProgress(template, history, getOverrides());
  let range = 'quarter';

  const topbar = el('div', { class: 'topbar' },
    el('a', { class: 'back', href: '#/workouts', 'aria-label': tr('חזרה לאימונים') }, BACK()),
    el('div', { class: 'topbar__text' },
      el('h1', { class: 'title' }, template.name),
      el('span', { class: 'muted wk__sub' }, tr('התקדמות בתבנית'))));

  if (prog.workouts === 0) {
    mount(main, topbar,
      el('div', { class: 'card' },
        el('p', { style: 'margin:0 0 4px;font-size:16px;font-weight:700' }, tr('עוד אין נתונים לתבנית הזאת')),
        el('p', { class: 'muted', style: 'margin:0;font-size:14px' }, tr('אחרי האימון הראשון מהתבנית תראה כאן גרף לכל תרגיל, ואחרי כמה אימונים גם את ההתקדמות הכוללת.'))),
      el('a', { class: 'btn btn--block', href: `#/workout?template=${encodeURIComponent(template.id)}` }, tr('התחל אימון')));
    return main;
  }

  function rowFor(r) {
    const e = byId.get(r.exerciseId);
    const status = STATUS[r.status];
    const flat = r.status === 'stagnant' || r.status === 'new';
    const u = r.metric === 'reps' ? tr('חזרות') : unit;
    return el('a', { class: 'trow', href: `#/progress?ex=${encodeURIComponent(r.exerciseId)}`, 'data-ex': r.exerciseId },
      el('div', { class: 'trow__main' },
        el('div', { class: 'mrow__top' },
          el('span', { class: 'mrow__name' }, e?.he ?? r.exerciseId),
          el('span', { class: `tag ${status.cls}` }, status.label),
          el('span', { class: 'mrow__pct' }, r.stats.pct === null ? '—' : `${LRI}${r.stats.pct > 0 ? '+' : ''}${r.stats.pct}%${PDI}`)),
        el('span', { class: 'muted trow__sub' },
          r.points.length > 1
            ? `${tr('מ-{a} ל-{b} {u}', { a: formatNumber(r.stats.first), b: formatNumber(r.stats.best), u })} · ${tr('{n} אימונים', { n: r.points.length })}`
            : `${LRI}${formatNumber(r.stats.best)}${PDI} ${u} · ${tr('אימון אחד')}`)),
      sparkline(r.points, flat),
      el('span', { class: 'muted', 'aria-hidden': 'true' }, FORWARD()));
  }

  function render() {
    const pts = filterRange(prog.overall.points, range, Date.now());
    const shown = pts.length ? pts : prog.overall.points.slice(-1);
    const chart = shown.length
      ? lineChart(shown.map((p) => ({ t: p.t, v: p.v, mark: 'up', value: `${p.v}%`, note: '', cells: [formatDayMonth(p.t), `${p.v}%`] })), {
          format: (v) => `${v}%`, headers: [tr('תאריך'), tr('התקדמות כוללת')],
          ariaLabel: tr('גרף התקדמות בתבנית {name}: {v} אחוזים מהנקודה הראשונה', { name: template.name, v: shown.at(-1).v }),
        })
      : null;
    const missing = prog.untrained.map((id) => byId.get(id)?.he).filter(Boolean);

    mount(main, topbar,
      el('section', { class: 'card chartcard' },
        el('div', { class: 'chartcard__head' },
          el('div', { class: 'chartcard__big' },
            el('span', { class: 'muted chartcard__cap' }, tr('התקדמות כוללת בתבנית')),
            el('span', { class: 'chartcard__num' }, prog.overall.pct === null ? '—' : `${LRI}${prog.overall.pct > 0 ? '↑ ' : ''}${prog.overall.pct}%${PDI}`)),
          prog.overall.count > 0 ? el('span', { class: 'tag tag--main' }, tr('מחושב מ-{n} תרגילים', { n: prog.overall.count })) : null),
        chart
          ? chart.node
          : el('p', { class: 'muted', style: 'margin:8px 0;font-size:14px' }, tr('כדי לראות גרף צריך לפחות שני אימונים מהתבנית.')),
        el('div', { class: 'chartcard__foot' },
          el('span', { class: 'muted legend__item' }, tr('הממוצע של כל התרגילים')),
          el('div', { class: 'ranges' }, RANGE_LABELS.map(([r, label]) =>
            el('button', { class: 'ranges__btn', type: 'button', 'aria-pressed': r === range ? 'true' : 'false', onclick: () => { range = r; render(); } }, label)))),
        chart ? chart.toggle : null),
      el('div', { class: 'duo' },
        el('div', { class: 'card mini' }, el('span', { class: 'muted mini__cap' }, tr('אימונים מהתבנית')), el('span', { class: 'mini__val' }, String(prog.workouts))),
        el('div', { class: 'card mini' }, el('span', { class: 'muted mini__cap' }, tr('תרגילים בשיפור')),
          el('span', { class: 'mini__val' }, tr('{k} מתוך {n}', { k: prog.counts.improved, n: prog.rows.length })))),
      el('h2', { class: 'lib__subtitle' }, tr('התרגילים בתבנית')),
      el('div', { class: 'card lib__card' }, prog.rows.map(rowFor)),
      missing.length ? el('p', { class: 'muted fine' }, tr('עוד לא בוצעו בתבנית: {names}', { names: missing.join(', ') })) : null);
  }
  render();
  return main;
}
