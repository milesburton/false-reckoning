import { GOOD_IDS, GOODS } from '../content/goods.ts';
import { PLACES } from '../content/places.ts';
import { priceIn } from '../sim/commands.ts';
import type { Known } from '../sim/known.ts';
import { HOLD, milesFor, roomLeft } from '../sim/ship.ts';
import { angleBetween, milesBetween, pointOf, turn } from '../sim/sphere.ts';
import { amountOf, isFood, isWater, servings, wholeUnits } from '../sim/stores.ts';
import type { Canvas, Command, Ration, Sailor } from '../sim/types.ts';
import { dateOf, type Wind } from '../sim/winds.ts';
import { button, escaped, type Mood, meter } from './html.ts';

export type Can = (command: Command) => boolean;
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
export const dateText = (day: number): string => {
  const date = dateOf(day);
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
};
const moodOf = (value: number, poor: number, bad: number): Mood =>
  value < bad ? 'bad' : value < poor ? 'poor' : 'good';
const round = (n: number, to: number): number => Math.round(n / to) * to;

export const windText = ({ from, strength, kind }: Wind): string =>
  kind === 'storm'
    ? `A storm from the ${pointOf(from)}`
    : kind === 'calm'
      ? 'Almost no wind'
      : `${strength < 0.35 ? 'Light' : strength < 0.65 ? 'Steady' : 'Strong'} wind from the ${pointOf(from)}`;

/** Where the pilot thinks she is, and how unsure that is. */
export const placeText = (view: Known): string => {
  if (view.ashore && view.ashore !== 'new') return PLACES[view.ashore].name;
  const { at } = view.reckoning;
  const east = view.doubt.east * 2;
  const miles = round(milesBetween(PLACES.gomera.at, at), 10);
  const side = at[1] < PLACES.gomera.at[1] ? 'from the Canaries' : 'from La Gomera';
  return `About ${Math.round(at[0])}° north, ${miles} miles ${side}${east > 25 ? `, give or take ${round(east, 10)} miles east or west` : ''}`;
};

const compass = (view: Known): string => {
  const spoke = (degrees: number, from: number, to: number) => {
    const [s, c] = [Math.sin((degrees * Math.PI) / 180), -Math.cos((degrees * Math.PI) / 180)];
    return `${(s * from).toFixed(1)} ${(c * from).toFixed(1)} ${(s * to).toFixed(1)} ${(c * to).toFixed(1)}`.split(
      ' ',
    );
  };
  const arm = (degrees: number, from: number, to: number, className: string) => {
    const [x1, y1, x2, y2] = spoke(degrees, from, to);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${className}"/>`;
  };
  const edge = (offset: number) =>
    spoke(view.wind.from + offset, 0, 44)
      .slice(2)
      .join(' ');
  const lands = (view.sight?.bearings ?? []).map((bearing) => arm(bearing, 40, 46, 'coast')).join('');
  return `<svg class="compass" viewBox="-60 -60 120 120" role="img" aria-label="Steering ${pointOf(view.course)}. ${windText(view.wind)}">
    <circle r="46"/><path class="against" d="M0 0L${edge(-50)}A44 44 0 0 1 ${edge(50)}Z"/>${lands}
    ${['N', 'E', 'S', 'W'].map((p, i) => `<text x="${[0, 53, 0, -53][i]}" y="${[-50, 4, 58, 4][i]}">${p}</text>`).join('')}
    ${arm(view.wind.from, 44, 20, 'wind')}${arm(view.course, 0, 38, 'course')}</svg>`;
};

const choice = <T extends string>(
  options: readonly (readonly [T, string])[],
  now: T,
  to: (option: T) => Command,
): string =>
  options.map(([option, label]) => button(label, to(option), { pressed: option === now })).join('');

const supplies = (view: Known): string => {
  const people = Math.max(1, view.crew.length);
  const line = (label: string, wanted: typeof isFood) => {
    const days = Math.floor(servings(view.stores, wanted) / people);
    return meter(label, days / 100, `${days} days`, moodOf(days, 40, 20));
  };
  return line('Food', isFood) + line('Water', isWater);
};
const condition = (view: Known): string =>
  meter('Hull', view.hull / 100, `${Math.round(view.hull)}%`, moodOf(view.hull, 60, 30)) +
  meter('Sails', view.sails / 100, `${Math.round(view.sails)}%`, moodOf(view.sails, 60, 30));

const healthOf = ({ health, fever, reserves }: Sailor): string =>
  fever > 0
    ? 'fever'
    : reserves === 0
      ? 'scurvy'
      : health < 40
        ? 'very weak'
        : health < 70
          ? 'weak'
          : reserves < 12
            ? 'sore gums'
            : 'well';
const people = (view: Known): string =>
  `<details><summary>${view.crew.length} people, ${view.crew.filter((s) => healthOf(s) !== 'well').length} unwell</summary><ul>${view.crew
    .map((s) => `<li>${escaped(s.name)} <small>${healthOf(s)}</small></li>`)
    .join('')}</ul></details>`;

const mending = (can: Can): string => {
  const mend = (part: 'hull' | 'sails', label: string) =>
    button(label, { type: 'mend', part }, { disabled: !can({ type: 'mend', part }) });
  return `<p class="row">${mend('hull', 'Mend hull (timber)')}${mend('sails', 'Mend sails (canvas)')}</p>`;
};

const atSea = (view: Known, can: Can): string => {
  const miles = round(milesFor(view, view.course, view.wind), 5);
  const against = angleBetween(view.course, view.wind.from) < 50;
  const { sight } = view;
  const land = sight
    ? `<div class="news"><p>${sight.town ? `${escaped(PLACES[sight.town].name)} is close by.` : { home: 'This is the coast of home.', old: 'A coast we know. No harbour here.', new: 'Land, on no chart aboard.' }[sight.shore]}</p>${
        can({ type: 'land' })
          ? button(
              sight.shore === 'home'
                ? view.found
                  ? 'Go home with the news'
                  : 'End the voyage here'
                : 'Go ashore',
              { type: 'land' },
              { className: 'main' },
            )
          : ''
      }</div>`
    : '';
  return `${land}<h2>Course: ${pointOf(view.course)}</h2>
    <div class="helm">${button('◀', { type: 'steer', course: turn(view.course - 22.5) }, { name: 'Turn left' })}${compass(view)}${button('▶', { type: 'steer', course: turn(view.course + 22.5) }, { name: 'Turn right' })}</div>
    <p>${windText(view.wind)}. ${view.barred ? 'Land bars this course.' : against ? 'She cannot sail into it: steer out of the red.' : `About ${miles} miles today.`}</p>
    <p><small>Click the chart to steer for a place, or use the left and right arrow keys.</small></p>
    <h3>Sail</h3><p class="row">${choice<Canvas>(
      [
        ['easy', 'Easy'],
        ['plain', 'Plain'],
        ['press', 'All she has'],
      ],
      view.canvas,
      (canvas) => ({ type: 'setCanvas', canvas }),
    )}</p>
    <h3>Rations</h3><p class="row">${choice<Ration>(
      [
        ['full', 'Full'],
        ['short', 'Short'],
        ['half', 'Half'],
      ],
      view.ration,
      (ration) => ({ type: 'setRation', ration }),
    )}</p>
    <h3>Ship</h3>${supplies(view)}${condition(view)}${mending(can)}${people(view)}`;
};

const shop = (view: Known, can: Can): string =>
  `<table><tbody>${GOOD_IDS.map((good) => {
    const { name, unit, use } = GOODS[good];
    const buy = (amount: number) =>
      button(
        `+${amount}`,
        { type: 'buy', good, amount },
        { disabled: !can({ type: 'buy', good, amount }), name: `Buy ${amount} ${name.toLowerCase()}` },
      );
    return `<tr><th scope="row">${name} <small>${use}</small></th><td>${wholeUnits(view.stores, good)}<small> ${unit}s</small></td><td>${priceIn(view, good)}<small> ducats</small></td><td class="row">${buy(1)}${buy(5)}</td></tr>`;
  }).join('')}</tbody></table>`;

const ashore = (view: Known, can: Can): string => {
  const hold = `<p>${view.money} ducats. Room for ${roomLeft(view).toFixed(1)} of ${HOLD} tonnes.</p>`;
  const leave = `<h3>Set sail</h3><div class="helm">${button('SW', { type: 'setSail', course: 225 })}${button('W', { type: 'setSail', course: 270 })}${button('NW', { type: 'setSail', course: 315 })}${button('N', { type: 'setSail', course: 0 })}${button('NE', { type: 'setSail', course: 45 })}${button('E', { type: 'setSail', course: 90 })}</div><p><small>${windText(view.wind)}. You can change course at any time, or click the chart.</small></p>`;
  if (view.ashore === 'new')
    return `<h2>An unknown shore</h2><p>People live here. What passes between you is still to be written, from checked sources.</p>
      <p>Each day ashore brings aboard water and fresh food, and the sick recover.</p>
      <p class="row">${button('Stay a day', { ask: 'rest' }, { className: 'main' })}${button('Throw out old water', { type: 'discard', good: 'water', amount: amountOf(view.stores, 'water') }, { disabled: !can({ type: 'discard', good: 'water', amount: 1 }) })}</p>
      ${hold}${supplies(view)}${condition(view)}${mending(can)}${people(view)}${leave}`;
  return `<h2>${escaped(PLACES[view.ashore as 'palos'].name)}</h2>${hold}${supplies(view)}
    <p class="row">${button('Buy what the pilot advises', { ask: 'stock' })}${button('Rest a day', { ask: 'rest' })}</p>${shop(view, can)}${condition(view)}${mending(can)}${people(view)}${leave}`;
};

export const panel = (view: Known, can: Can): string =>
  view.ended
    ? `<h2>The voyage is over</h2>${people(view)}`
    : view.ashore
      ? ashore(view, can)
      : atSea(view, can);

export interface Clock {
  readonly speed: number;
  readonly running: boolean;
  readonly asking: boolean;
}
export const bar = (view: Known, name: string, { speed, running, asking }: Clock): string => {
  const controls = asking
    ? `<span>Leave this voyage?</span>${button('Start again', { ask: 'confirm-new' })}${button('Keep sailing', { ask: 'cancel-new' })}`
    : `${view.ended || (view.ashore && !view.auto) ? '' : running ? button('Pause', { ask: 'pause' }) : button('Sail on', { ask: 'go' }, { className: 'main' })}${[1, 3, 10].map((to) => button(`×${to}`, { ask: 'speed', to }, { pressed: to === speed })).join('')}${button('Automatic', { type: 'setAuto', on: !view.auto }, { pressed: view.auto })}${button('New voyage', { ask: 'new' })}`;
  return `<h1>${escaped(name)}</h1><p><b>${dateText(view.day)}</b> · day ${view.day} · <span>${escaped(placeText(view))}</span></p><div class="row">${controls}</div>`;
};

export const logList = (view: Known): string =>
  `<h2>Log</h2><ol>${view.log
    .slice(-7)
    .reverse()
    .map(
      (e) =>
        `<li><span>Day ${e.day}</span> ${escaped(e.text)}${e.why ? `<small>${escaped(e.why)}</small>` : ''}</li>`,
    )
    .join('')}</ol>`;

export const welcome = (): string => `<h2>It is August 1491</h2>
  <p>Some say there is land across the western ocean. Find it, then get home to tell of it.</p>
  <ul><li>The chart shows where you <b>think</b> you are. The blue smudge is how wrong that may be.</li>
  <li>The stars tell you how far north you are. Nothing tells you how far west.</li>
  <li>The wind that takes you out may not bring you back.</li></ul>
  <p class="row">${button('I will be captain', { ask: 'captain' }, { className: 'main' })}${button('Watch an automatic captain', { ask: 'watch' })}</p>`;

export const ending = (view: Known, wrong: number | undefined): string => {
  const lost = Object.entries(view.deaths).map(
    ([cause, n]) => `${n} ${cause === 'overboard' ? 'lost overboard' : `from ${cause}`}`,
  );
  return `<h2>${escaped(view.ended?.text ?? '')}</h2>
    <p>Day ${view.day}. ${view.found ? `You reached land on day ${view.found.day}.` : 'You never found land.'} ${view.crew.length} people left.${lost.length > 0 ? ` Deaths: ${lost.join(', ')}.` : ''}</p>
    ${wrong === undefined ? '' : `<p>The red line is where you really went. The dotted line is where you thought you were. At worst you were ${round(wrong, 10)} miles out.</p>`}
    <p class="row">${button('Sail again', { ask: 'confirm-new' }, { className: 'main' })}</p>`;
};
