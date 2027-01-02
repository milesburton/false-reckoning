import { GOOD_IDS, GOODS } from '../content/goods.ts';
import { SKILLS, TEMPERS, WANTS } from '../content/people.ts';
import { PLACES } from '../content/places.ts';
import { PORT_IDS, PORTS, type PortId, portOf } from '../content/ports.ts';
import { SHIPS } from '../content/ships.ts';
import { SHORES, type ShoreId } from '../content/shores.ts';
import type { Remark } from '../sim/account.ts';
import { type Charts, cameHome, type Rumour } from '../sim/atlas.ts';
import { readCard } from '../sim/cards.ts';
import { priceIn } from '../sim/commands.ts';
import type { Company } from '../sim/company.ts';
import type { Known } from '../sim/known.ts';
import { worriesOf } from '../sim/mood.ts';
import { isFog } from '../sim/murk.ts';
import { BERTHS, FEWEST, HANDS, milesFor, roomLeft } from '../sim/ship.ts';
import { angleBetween, milesBetween, pointOf, turn } from '../sim/sphere.ts';
import { amountOf, isFood, isWater, servings, wholeUnits } from '../sim/stores.ts';
import { tiedTo } from '../sim/ties.ts';
import type { Canvas, Command, Ration, Sailor, Tale } from '../sim/types.ts';
import { HEAVY } from '../sim/weather.ts';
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
export const dateText = ({ leaves, day }: Pick<Known, 'leaves' | 'day'>): string => {
  const date = dateOf(leaves + day);
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
};
const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

export const rumourText = ({ from, course, month, how }: Rumour): string => {
  const left = `left ${PLACES[from].name.split(',')[0]} in ${MONTHS[month]}, steering ${pointOf(course)}`;
  return how === 'overthrown'
    ? `A ship ${left}. Her crew took her from her captain, and nobody will say where she went`
    : how === 'given-up'
      ? `A ship ${left}. Her captain gave up`
      : `A ship ${left}, and was never seen again`;
};

/** What the voyages before this one left behind. */
export const pastText = ({ voyages, returned, land, winds, rumours }: Charts): string => {
  if (voyages === 0) return '';
  const drawn = [
    land.length > 0 ? 'the land they found, where they thought it was' : '',
    winds.length > 0 ? 'the winds they met' : '',
  ].filter(Boolean);
  const chart =
    drawn.length > 0 ? `Your chart shows ${drawn.join(', and ')}.` : 'No chart has come home yet.';
  return `<p>${count(voyages, 'voyage')} before this one, and ${returned} came home. ${chart}</p>${
    rumours.length > 0
      ? `<details><summary>What is said of the others</summary><ul>${rumours.map((r) => `<li>${escaped(rumourText(r))}.</li>`).join('')}</ul></details>`
      : ''
  }`;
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

/** The rest of what the weather shows, and what it warns of. */
const skyText = ({ wind, swell, clear }: Known): string =>
  [
    isFog(clear) ? '<b>Fog.</b> Nobody can see far. ' : clear < 9 ? 'The air is thick. ' : '',
    (wind.rain ?? 0) >= 12 ? 'Heavy rain. ' : (wind.rain ?? 0) >= 3 ? 'Showers. ' : '',
    swell === undefined || swell.metres < HEAVY
      ? ''
      : `<b>A long swell from the ${pointOf(swell.from)}</b>: there is heavy weather that way. `,
  ].join('');

const SEEN: Readonly<Record<Company, (many: number) => string>> = {
  ice: (n) => (n === 1 ? 'an iceberg' : 'icebergs'),
  ship: (n) => (n === 1 ? 'another ship' : 'other ships'),
  whales: (n) => (n === 1 ? 'a whale' : 'whales'),
  dolphins: () => 'dolphins',
  birds: (n) => (n === 1 ? 'a seabird' : 'seabirds'),
  weed: () => 'floating weed',
};
/** What there is to see on the water, as the lookout would call it. */
export const companyText = ({ company, clear }: Pick<Known, 'company' | 'clear'>): string => {
  const seen = company.filter(({ miles }) => miles < clear).map(({ kind, many }) => SEEN[kind](many));
  const last = seen.at(-1);
  if (!last) return '';
  const text = seen.length === 1 ? last : `${seen.slice(0, -1).join(', ')} and ${last}`;
  return `${text.charAt(0).toUpperCase()}${text.slice(1)} in sight. `;
};

/** Where the pilot thinks she is, and how unsure that is. */
export const placeText = (view: Known): string => {
  if (view.ashore && view.ashore !== 'new') return PLACES[view.ashore].name;
  const { at } = view.reckoning;
  const { lastCall, beyond } = PORTS[portOf(view)];
  const east = view.doubt.east * 2;
  const miles = round(milesBetween(PLACES[lastCall].at, at), 10);
  const side = `from ${at[1] < PLACES[lastCall].at[1] ? beyond : (PLACES[lastCall].name.split(',')[0] as string)}`;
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
    <circle r="46"/><path class="against" d="M0 0L${edge(-SHIPS[view.ship].near)}A44 44 0 0 1 ${edge(SHIPS[view.ship].near)}Z"/>${lands}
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
    ? 'has a fever'
    : reserves === 0
      ? 'has scurvy'
      : health < 40
        ? 'very weak'
        : health < 70
          ? 'weak'
          : reserves < 12
            ? 'sore gums'
            : '';

/** How somebody feels about the captain, in a word. */
export const moodText = ({ trust, fear }: Pick<Sailor, 'trust' | 'fear'>): readonly [string, Mood] =>
  fear > trust + 15
    ? ['against you', 'bad']
    : fear > trust
      ? ['turning on you', 'bad']
      : fear > trust - 12
        ? ['uneasy', 'poor']
        : trust > 65
          ? ['loyal', 'good']
          : ['with you', 'good'];

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const character = (s: Sailor): string => `${TEMPERS[s.temper].about}; ${WANTS[s.want]}`;

const listed = (names: readonly string[]): string =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
/** Friends and enemies aboard, or on the quay where there is one. */
const tiesText = (view: Known, { id }: Sailor): string => {
  const named = (kind: 'friends' | 'grudge') =>
    listed(
      tiedTo(view, id, kind).flatMap((other) => {
        const mate = view.crew.find((s) => s.id === other);
        const ashore = view.quay.find((s) => s.id === other);
        const hired = view.crew.some((s) => s.id === id);
        return mate
          ? [hired ? mate.name : `${mate.name} (aboard)`]
          : ashore
            ? [hired ? `${ashore.name} (on the quay)` : ashore.name]
            : [];
      }),
    );
  const [friends, foes] = [named('friends'), named('grudge')];
  return [friends ? `Friend of ${friends}` : '', foes ? `At odds with ${foes}` : '']
    .filter(Boolean)
    .join('. ');
};

const people = (view: Known, can: Can): string => {
  const inTown = view.ashore && view.ashore !== 'new';
  const list = [...view.crew]
    .sort((a, b) => b.fear - b.trust - (a.fear - a.trust))
    .map((s) => {
      const [mood, tone] = moodText(s);
      const minds = view.ashore
        ? []
        : worriesOf(view, s)
            .slice(0, 2)
            .map((w) => w.why);
      const state = [
        tiesText(view, s),
        healthOf(s),
        minds.length > 0 ? `on their mind: ${minds.join(', ')}` : '',
      ]
        .filter(Boolean)
        .join('. ');
      const leave = inTown
        ? button(
            'Pay off',
            { type: 'dismiss', id: s.id },
            { disabled: !can({ type: 'dismiss', id: s.id }), name: `Pay off ${s.name}` },
          )
        : '';
      return `<li><b>${escaped(s.name)}</b> <small>${SKILLS[s.skill].name.toLowerCase()}</small> <em class="${tone}">${mood}</em>${leave}<small class="more">${escaped(character(s))}${state ? `<br>${escaped(state)}` : ''}</small></li>`;
    });
  return `<h3>${view.crew.length} people</h3>${crewMeter(view)}<details open><summary>Who they are</summary><ul class="crew">${list.join('')}</ul></details>`;
};
const UNREST = {
  quiet: '',
  muttering: 'There is muttering below decks.',
  demand: 'They have made their demand. Tread carefully.',
} as const;
const crewMeter = (view: Known): string => {
  const people = view.crew.length;
  if (people === 0) return '<p>Nobody has signed on yet.</p>';
  const loyal = view.crew.filter((s) => s.trust >= s.fear).length;
  const turn = view.promises.find((p) => p.kind === 'turn');
  const land = view.promises.find((p) => p.kind === 'land');
  const words = [
    UNREST[view.unrest],
    view.homebound && !view.found ? 'They have made you turn for home.' : '',
    turn ? `You promised to turn back by day ${turn.by}.` : '',
    land ? `You told them there would be land by day ${land.by}.` : '',
  ].filter(Boolean);
  return `${meter('Loyal', loyal / people, `${loyal} of ${people}`, moodOf(loyal / people, 0.75, 0.55))}${words.length > 0 ? `<p class="warn">${words.join(' ')}</p>` : ''}`;
};

const quay = (view: Known, can: Can): string =>
  view.quay.length === 0
    ? ''
    : `<h3>On the quay</h3><p><small>She sails best with ${HANDS} or more, and has room for ${BERTHS}. Everyone aboard must be fed.</small></p><ul class="crew">${view.quay
        .map((s) => {
          const { name, fee, use } = SKILLS[s.skill];
          const ties = tiesText(view, s);
          const hire: Command = { type: 'hire', id: s.id };
          return `<li><b>${escaped(s.name)}</b> <small>${name.toLowerCase()}, ${fee} ducats</small>${button('Hire', hire, { disabled: !can(hire), name: `Hire ${s.name}` })}<small class="more">${s.skill === 'sailor' ? '' : `${use}. `}${escaped(capital(character(s)))}${ties ? `<br>${escaped(ties)}` : ''}</small></li>`;
        })
        .join('')}</ul>`;

const mending = (can: Can): string => {
  const mend = (part: 'hull' | 'sails', label: string) =>
    button(label, { type: 'mend', part }, { disabled: !can({ type: 'mend', part }) });
  return `<p class="row">${mend('hull', 'Mend hull (timber)')}${mend('sails', 'Mend sails (canvas)')}</p>`;
};

const atSea = (view: Known, can: Can): string => {
  const miles = round(milesFor(view, view.course, view.wind), 5);
  const against = angleBetween(view.course, view.wind.from) < SHIPS[view.ship].near;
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
    <p>${windText(view.wind)}. ${skyText(view)}${companyText(view)}${view.barred ? 'Land bars this course.' : against ? 'She cannot sail into it: steer out of the red.' : `About ${miles} miles today.`}</p>
    <p><small>Click the globe or the sea to steer that way, drag to look round, and scroll or pinch to zoom.<span class="keys"> The left and right arrow keys steer too. Shift and an arrow looks round.</span></small></p>
    <h3>Sail</h3><p class="row">${choice<Canvas>(
      [
        ['easy', 'Easy'],
        ['plain', 'Plain'],
        ['press', 'All she has'],
      ],
      view.canvas,
      (canvas) => ({ type: 'setCanvas', canvas }),
    )}</p>
    <h3>What you tell them of the distance</h3><p class="row">${choice<Tale>(
      [
        ['true', 'The truth'],
        ['short', 'A quarter less'],
        ['half', 'Half'],
      ],
      view.tale,
      (tale) => ({ type: 'setTale', tale }),
    )}</p>${view.logged - view.told > 20 ? `<p><small>They believe ${round(view.told, 10)} miles. The pilot says ${round(view.logged, 10)}.</small></p>` : ''}
    ${people(view, can)}
    <h3>Ship</h3>${supplies(view)}${condition(view)}${mending(can)}
    <h3>Rations</h3><p class="row">${choice<Ration>(
      [
        ['full', 'Full'],
        ['short', 'Short'],
        ['half', 'Half'],
      ],
      view.ration,
      (ration) => ({ type: 'setRation', ration }),
    )}</p>`;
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
  const hold = `<p>${view.money} ducats. Room for ${roomLeft(view).toFixed(1)} of ${SHIPS[view.ship].hold} tonnes.</p>`;
  const leave = `<h3>Set sail</h3><div class="helm">${button('SW', { type: 'setSail', course: 225 })}${button('W', { type: 'setSail', course: 270 })}${button('NW', { type: 'setSail', course: 315 })}${button('N', { type: 'setSail', course: 0 })}${button('NE', { type: 'setSail', course: 45 })}${button('E', { type: 'setSail', course: 90 })}</div><p><small>${windText(view.wind)}. You can change course at any time, or click the globe.</small></p>`;
  if (view.ashore === 'new')
    return `<h2>An unknown shore</h2><p>${escaped(view.shore?.text ?? '')}</p>${view.wronged && !view.shore?.quiet ? '<p class="warn">Word of what you did has gone ahead of you. People keep away.</p>' : ''}
      <p>Each day ashore brings aboard water and fresh food, the sick recover, and the boats chart a little more coast.</p>
      <p class="row">${button('Stay a day', { ask: 'rest' }, { className: 'main' })}${button('Throw out old water', { type: 'discard', good: 'water', amount: amountOf(view.stores, 'water') }, { disabled: !can({ type: 'discard', good: 'water', amount: 1 }) })}</p>
      ${hold}${supplies(view)}${leave}${condition(view)}${mending(can)}${people(view, can)}`;
  const { name, kind, about } = SHIPS[view.ship];
  const fitting =
    view.called.length === 1 ? `<p><b>${name}.</b> ${kind}. ${about}.</p>${pastText(view.charts)}` : '';
  return `<h2>${escaped(PLACES[view.ashore as 'palos'].name)}</h2>${fitting}${hold}${supplies(view)}
    <p class="row">${button('Hire and buy as advised', { ask: 'stock' })}${button('Rest a day', { ask: 'rest' })}</p>${view.crew.length >= FEWEST ? leave : ''}${quay(view, can)}<h3>Stores</h3>${shop(view, can)}${condition(view)}${mending(can)}${people(view, can)}`;
};

export const panel = (view: Known, can: Can): string => (view.ashore ? ashore(view, can) : atSea(view, can));

export interface Clock {
  readonly speed: number;
  readonly running: boolean;
  readonly asking: boolean;
}
export const bar = (view: Known, name: string, { speed, running, asking }: Clock): string => {
  const controls = asking
    ? `<span>Leave this voyage?</span>${button('Start again', { ask: 'confirm-new' })}${PORT_IDS.filter(
        (id) => id !== portOf(view),
      )
        .map((id) => button(`Start from ${PLACES[id].name}`, { ask: 'sail-from', port: id }))
        .join(
          '',
        )}${view.charts.voyages > 0 ? button('Start again without charts', { ask: 'forget' }) : ''}${button('Keep sailing', { ask: 'cancel-new' })}`
    : `${view.ended || ((view.card || view.ashore) && !view.auto) ? '' : running ? button('Pause', { ask: 'pause' }) : button('Sail on', { ask: 'go' }, { className: 'main' })}${[1, 3, 10].map((to) => button(`×${to}`, { ask: 'speed', to }, { pressed: to === speed })).join('')}${button('Automatic', { type: 'setAuto', on: !view.auto }, { pressed: view.auto })}${button('New voyage', { ask: 'new' })}`;
  return `<h1>${escaped(name)}</h1><p><b>${dateText(view)}</b> · day ${view.day} · <span>${escaped(placeText(view))}</span></p><div class="row">${controls}</div>`;
};

/** Buttons for turning and zooming. The globe follows the ship until somebody moves it. */
export const lookButtons = (moved: boolean, satellite?: boolean, aboard?: boolean, still = false): string =>
  `${aboard === undefined ? '' : aboard ? `${button('The chart', { ask: 'from-above' })}${still ? button('Set the sea moving', { ask: 'moving' }, { className: 'main' }) : button('Hold still', { ask: 'still' })}` : button('See from the ship', { ask: 'from-ship' }, { className: 'main' })}${satellite === undefined ? '' : satellite ? button('Old chart', { ask: 'old-chart' }) : button('Satellite', { ask: 'satellite' })}${button('+', { ask: 'closer' }, { name: 'Closer' })}${button('−', { ask: 'further' }, { name: 'Further away' })}${moved ? button('Follow the ship', { ask: 'find-ship' }) : ''}`;

export const logList = (view: Known): string =>
  `<h2>Log</h2><ol>${view.log
    .slice(-7)
    .reverse()
    .map(
      (e) =>
        `<li><span>Day ${e.day}</span> ${escaped(e.text)}${e.why ? `<small>${escaped(e.why)}</small>` : ''}</li>`,
    )
    .join('')}</ol>`;

/** Something happened, and somebody must decide. */
export const cardText = (view: Known): string => {
  const card = readCard(view);
  if (!card) return '';
  const answers = card.answers.map(
    ({ label, gist, can }, option) =>
      `<li>${button(label, { type: 'choose', option }, { disabled: !can || view.auto })}<small>${escaped(gist)}</small></li>`,
  );
  return `<h2>${escaped(card.title)}</h2><p>${escaped(card.text)}</p><ul class="answers">${answers.join('')}</ul>`;
};
export const resultText = (news: string): string =>
  `<p class="result">${escaped(news)}.</p><p class="row">${button('Carry on', { ask: 'carry-on' }, { className: 'main' })}</p>`;

/** The notice that the licence of the weather records asks for. */
export const WEATHER_CREDIT = `<p><small>Weather: ERA5. Contains modified Copernicus Climate Change Service information 2027. Neither the European Commission nor ECMWF is responsible for any use that may be made of the Copernicus information or data it contains. <a href="docs/reference/credits/">All credits</a>.</small></p>`;

/** Where to set out from. */
const ports = (chosen: PortId): string =>
  `<h3>Set out from</h3><p class="row">${PORT_IDS.map((id) => button(PORTS[id].from, { ask: 'port', port: id }, { pressed: id === chosen })).join('')}</p><p><small>${PORTS[chosen].about}.</small></p>`;

export const welcome = (
  charts: Charts,
  fetching = false,
  port: PortId = 'palos',
): string => `<h2>It is the 1490s</h2>
  <p>Some say there is land across the western ocean. Find it, then get home to tell of it.</p>
  <ul><li>The chart shows where you <b>think</b> you are. The blue smudge is how wrong that may be.</li>
  <li>The stars tell you how far north you are. Nothing tells you how far west.</li>
  <li>The wind that takes you out may not bring you back.</li>
  <li>Bring your chart home and the next captain has it, mistakes and all. If you are lost, so is the chart.</li>
  <li>Distance frightens your crew. Each day you choose what to tell them: a small lie calms them, and a big one gets noticed.</li></ul>
  ${ports(port)}
  ${pastText(charts)}
  <p class="row">${button('I will be captain', { ask: 'captain' }, { className: 'main', disabled: fetching })}${button('Watch an automatic captain', { ask: 'watch' }, { disabled: fetching })}</p>${fetching ? '<p role="status">Fetching the weather…</p>' : ''}${WEATHER_CREDIT}`;

/** What the next captain will have because of this voyage. */
const legacy = (view: Known): string => {
  if (!cameHome({ ended: view.ended }))
    return view.barrel && view.coast.length > 0
      ? 'Your chart was lost with you, but the barrel was found. The next captain has half of the coast you drew.'
      : 'Your chart was lost with you. The next captain has only a rumour.';
  const kept = [
    view.coast.length > 0 ? 'the coast you drew, mistakes and all' : '',
    view.winds.length > 0 ? `the winds of ${count(view.winds.length, 'day')} at sea` : '',
  ].filter(Boolean);
  return `Your chart is kept: ${kept.join(', and ')}.`;
};

/** Some names need "the", and some islands belong to countries far away. */
export const countryText = (name: string): string =>
  name === 'France' || name === 'Netherlands'
    ? `an island that is now part of ${name === 'France' ? 'France' : 'the Netherlands'}`
    : `what is now ${/^(Bahamas|United States|.* Republic|.* Islands)/.test(name) ? 'the ' : ''}${name}`;

export interface Truth {
  readonly remarks: readonly Remark[];
  /** The country of today where she came ashore. */
  readonly country?: string | undefined;
  /** Every new shore she came to. */
  readonly shores: readonly ShoreId[];
  /** The real year whose weather she met. */
  readonly year?: number;
}
/** What came after ships like this one, for each shore. Always shown, however the voyage ended. */
const followed = (shores: readonly ShoreId[]): string =>
  shores
    .map((id) => {
      const { title, followed: text, more, sources } = SHORES[id];
      const links = sources.map(
        ({ name, url }) =>
          `<li><a href="${escaped(url)}" target="_blank" rel="noopener">${escaped(name)}</a></li>`,
      );
      const rest = `${more.map((p) => `<p>${escaped(p)}</p>`).join('')}${links.length > 0 ? `<h4>Sources</h4><ul>${links.join('')}</ul>` : ''}`;
      return `<section class="followed"><h3>${escaped(title)}</h3><p>${escaped(text)}</p>${rest ? `<details><summary>More, and where this comes from</summary>${rest}</details>` : ''}</section>`;
    })
    .join('');
/** The whole story, told once it can give nothing away. */
export const ending = (view: Known, { remarks, country, shores, year }: Truth): string => {
  const list = remarks.map(
    ({ tone, text, why }) =>
      `<li class="${tone}"><b>${tone === 'good' ? '✓' : '✗'}</b><span>${escaped(text)}.${why ? `<small>${escaped(why)}.</small>` : ''}</span></li>`,
  );
  return `<h2>${escaped(view.ended?.text ?? '')}</h2>
    <p>${view.found ? `You reached land on day ${view.found.day}` : 'You never found land'}, and the voyage ended on day ${view.day}.${country ? ` You had come ashore in <b>${escaped(countryText(country))}</b>.` : ''}</p>
    <p class="row">${button('Sail again', { ask: 'confirm-new' }, { className: 'main' })}${button('Watch the voyage again', { ask: 'replay' })}</p>
    ${
      list.length > 0
        ? `<ul class="key"><li><i class="real"></i>Where you really went</li><li><i class="thought"></i>Where you thought you were</li>${view.coast.length > 0 ? '<li><i class="drawn"></i>The coast as you drew it</li>' : ''}</ul>`
        : ''
    }
    ${year === undefined ? '' : `<p>The winds, storms and rain you met were real. They were measured and worked out for <b>${year}</b>, day by day, where you really were.</p>`}
    ${followed(shores)}
    ${
      list.length > 0
        ? `<h3>What went well, and what did not</h3><ul class="account">${list.join('')}</ul>`
        : ''
    }
    <p>${legacy(view)}</p>${year === undefined ? '' : WEATHER_CREDIT}`;
};
