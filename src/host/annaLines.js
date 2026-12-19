// What Boten Anna, the race director, says. Each key is a pool of lines; `line()`
// picks one at random (never the same one twice in a row) and fills in {slots}.

const LINES = {
  lobbyIdle: [
    'Hej! I am Boten Anna, your race director. Scan the code to join!',
    'Grab your phone, pick a paint job, and line up on the grid.',
    'No driver? No problem. Scan the code and you are in.',
    'Up to six drivers. I count every one of them. I am a robot.',
    'I have checked the tyres twice. Who is racing today?',
    'Pick a world on the left. I like them all equally. Mostly.',
  ],
  demoIdle: [
    'Hej! I am Boten Anna. Build your car on the controller, then press Start race.',
    'This is the demo: you against my robot friends. Do not let them win!',
    'My bots practised all night. Beep boop.',
    'Pick a vehicle, a paint job and a world. I will wait. I am very patient.',
  ],
  demoBots: ['{count} bots on the grid. Show them how a human drives!', 'Meet my robot friends. They never blink. Good luck!'],
  join: ['Welcome, {name}!', 'Hej {name}! Nice car.', '{name} is on the grid!', 'A new rival: {name}!', 'Välkommen, {name}!'],
  ready: ['{count} drivers on the grid. Press start when you are ready!', 'Looking good, {count} drivers. Start when ready!'],
  start: [
    'Welcome to the Grand Prix! {rounds} rounds. Most trophies wins.',
    'Drivers, this is your race director speaking. {rounds} rounds. Good luck!',
  ],
  lights: ['Eyes on the lights…', 'Five red lights. Wait for it…', 'Steady… steady…'],
  lightsOut: ['Kör! Kör! Kör!', 'And away we go!', 'Lights out!'],
  order: ['{first} rolls first. Then we take turns.', 'Drawing the order… {first} goes first!'],
  trophy: [
    'There is the trophy! Drive past it with {cost} coins to buy it.',
    'The trophy costs {cost} coins. Pass it and it is yours!',
  ],
  round: ['Round {round}. Roll those dice!', 'Round {round} of {total}. Let us go!', 'Round {round}. Who will make a move?'],
  finalLap: ['Final lap! Every coin counts now.', 'Last round! Anything can happen.'],
  roll: ['Your turn, {name}!', 'Roll it, {name}!', '{name}, the track is yours.', 'Show me a six, {name}.'],
  rolledHigh: ['{n}! Full throttle!', 'A {n}! Nice roll, {name}.'],
  rolledLow: ['Only {n}. Steady does it.', '{n}… a gentle Sunday drive.'],
  choice: ['Left or right, {name}? Choose wisely.', 'A fork in the road!'],
  trophyBuy: ['Grattis, {name}! That trophy looks good on you.', 'Trophy secured! Well driven, {name}.'],
  trophyPass: ['Passing on the trophy? Bold choice, {name}.', 'Saving coins, {name}? Interesting strategy.'],
  trophyPoor: ['Sorry {name}, the trophy costs {cost}. Collect more coins!', 'No coins, no trophy. Rules are rules, {name}.'],
  trophyMove: ['The trophy is off to a new spot!', 'Whoosh! The trophy moves on.'],
  boost: ['Free coins, {name}!', 'Boost space! Ka-ching.', 'Nice landing, {name}.'],
  penalty: ['Oops. Penalty for {name}.', 'Ouch, that will cost you, {name}.', 'Track limits, {name}!'],
  radio: ['Team radio for {name}!', 'Good news over the radio!'],
  hazard: ['Uh oh, {name}…', 'Hazard! Hold on, {name}.', 'This will not be fun, {name}.'],
  minigame: ['Minigame time! Everyone plays.', 'Phones out, drivers! Minigame time.', 'Time for a minigame!'],
  mgWin: ['{name} wins! Grattis!', 'Victory for {name}!', 'What a drive, {name}!', '{name} takes the win!'],
  mgTie: ['A tie at the top! Grattis {name}!'],
  gameOver: ['That is the chequered flag! Let me count the trophies…', 'Race over! Counting trophies… beep boop.'],
  champion: [
    'Grattis {name}! Champion of the RallyParty Grand Prix!',
    '{name} is the champion! I am so proud. Beep.',
  ],
  champions: ['A shared title! Grattis {name}!'],
  thanks: [
    'Thanks for racing! Same time next week?',
    'What a Grand Prix. Press Race again for another one!',
    'Tack för idag! That means thanks for today.',
  ],
};

const last = {};

/** A random line from `key`'s pool with {slots} filled in. */
export function line(key, vars = {}) {
  const pool = LINES[key] || [key];
  let i = Math.floor(Math.random() * pool.length);
  if (pool.length > 1 && i === last[key]) i = (i + 1) % pool.length;
  last[key] = i;
  return pool[i].replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
}
