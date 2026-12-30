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
  newYear: [
    'Almost New Year! Pick the world Uppsala NYE, and I will count down to midnight.',
    'Today I would race in Uppsala NYE. It has a clock. And fireworks. Beep!',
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
  midnight: ['Look at the clock! Count with me!', 'Stop the cars! It is almost midnight!'],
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
  // --- comeback rules, spaces and items
  slipLast: ['Slipstream for {name}! Last place gets a tow from the air.', 'Hang in there, {name}. Two extra spaces!'],
  slipBehind: ['{name} tucks in behind {other}. Slipstream!', 'Right on the gearbox of {other}, {name}!'],
  trophyTow: ['{name}, this one is for you!', 'I am towing the trophy to {name}. Race director’s decision!', 'Special delivery for {name}!'],
  drs: ['DRS open! Whoosh!', 'Wing open, {name}. Fly!', 'DRS zone! See you later, {name}.'],
  shop: ['Welcome to my shop, {name}. Everything must go!', 'Something for the road, {name}?'],
  itemTurbo: ['Turbo! {name} means business.', 'Extra die for {name}. Vroom!'],
  itemTow: ['A tow rope! Sorry, {other}.', '{name} reels in {other}. Ruthless!'],
  itemMagnet: ['Magnet on! The trophy cannot resist {name}.', 'Here, trophy trophy… {name} is calling!'],
  itemWon: ['A present from the team: {item} for {name}!', 'The garage sends {name} a {item}!'],
  twist: [
    'Final-lap twist! Boosts pay double, and so does the last minigame.',
    'Three rounds to go. Time for a twist! Double boosts and a double minigame.',
  ],
  wheel: ['{name}, you are last. Spin the bonus wheel!', 'Bonus wheel for {name}! Round and round…'],
  awardsIntro: [
    'At the end I hand out two awards, a trophy each. Which two? A secret. Beep.',
    'Two of these four awards come with a trophy at the end. Chase them all!',
  ],
  awardsTime: ['Before the podium: my awards!', 'Wait! First, my two awards.'],
  award: ['The {award} goes to {name}!', '{award}: {name}! Have a trophy.'],
  awardTie: ['The {award} is shared: {name}!'],
  awardNone: ['Nobody earned the {award}. Strange race!'],
  // --- everyone plays
  quiz: ['Quiz time! Everyone answers on their phone.', 'Pop quiz, courtesy of {name}! Phones out.', 'Anna’s quiz! Fastest right answer wins.'],
  quizWin: ['{name} was fastest!', 'Correct, {name}! Quick fingers.'],
  quizNobody: ['Nobody? It was {answer}. I am disappointed. Beep.', 'Wrong, all of you! It was {answer}.'],
  predictRight: ['{name} called it!', 'The pit wall was right: {name}!', 'Good call, {name}.'],
  betBig: ['{name} cashes in {n} coins!', 'Jackpot for {name}: {n} coins!', '{name} reads this race like a book. {n} coins!'],
  betRollover: ['Nobody called it! {pot} coins roll over.', 'The pot grows: {pot} coins on the next bet!'],
  reactSpam: ['Calm down, {name}!', 'I hear you, {name}. Everybody hears you.', '{name}, the button is not a drum.'],
  reactBoo: ['Boo? I heard that, {name}.', 'No booing my drivers, {name}!'],
  reactLaugh: ['{name} thinks this is funny.', 'Ha. Ha. Ha. Robot laughter for {name}.'],
  reactCheer: ['Thank you for the cheer, {name}!', 'Yes, {name}! Make some noise!'],
  vote: ['Your choice! Vote on your phone.', 'Which minigame next? You decide.'],
  voteWin: ['{name} it is!', 'The people have spoken: {name}!'],
  voteTie: ['A tie! {who} breaks it: {name}!'],
  modePick: ['{count} drivers? I recommend a {mode}. About {min} minutes.', 'With {count} drivers, a {mode} takes about {min} minutes. My favourite!'],
  report: ['Your race report is ready. Save it for the group chat!', 'I wrote a race report. Share it with your friends!'],
  thanks: [
    'Thanks for racing! Same time next week?',
    'What a Grand Prix. Press Race again for another one!',
    'Tack för idag! That means thanks for today.',
  ],
  practice: [
    'New one! Have a practice lap first. Nothing counts.',
    'Never played {name}? Try it out. I am not counting. Yet.',
    'Practice lap! Press everything. Break nothing.',
  ],
  resumeOffer: [
    'Oh! We were in the middle of a race. Shall we carry on?',
    'I saved the race for you. Phones, find your way back!',
    'The big screen blinked. I did not. Your race is right here.',
  ],
  resumed: [
    'Where were we? Ah yes: {name} was about to roll!',
    'Back on track! {name}, it is your turn.',
    'Everyone back in the cars. {name} rolls next!',
  ],
  resumedMinigame: ['Back on track! Minigame time.', 'Where were we? A minigame, I believe!'],
};

// Anna's one-line pitch for each minigame in the vote.
const TEASES = {
  'coin-scramble': 'Coins rain from the sky. Bring elbows.',
  'grid-collapse': 'The grid falls into lava. Do not fall with it.',
  'drag-race': 'Tap tap tap tap. Your thumbs will thank me.',
  'lights-out': 'Five red lights. Who blinks first?',
  'marshal-says': 'Do what the marshal says. Not what he does.',
  'hill-climb': 'Up the hill, light on the throttle. Mostly.',
  'turntable-tumble': 'A spinning ferry deck. Shove everyone into the sea.',
  'livery-code': 'Crack the secret livery code. Big brain time.',
  'pit-stop': 'Four new tyres, as fast as you can.',
  'pace-notes': 'Listen to the notes, then tap them back in order.',
  'photo-finish': 'Quick-fire guessing. Closest guess wins.',
  'tow-tug': 'Tow truck against the crew. Heave!',
  'racing-line': 'Draw the perfect racing line.',
  'slot-cars': 'Toy cars on my desk. Greed ends in the cocoa.',
  'annas-watching': 'I count to three. I hear everything.',
  'overpacked': 'A piano on a bicycle? Yes. Bring the moose too.',
  'incognito': 'One of these moustaches is false. Oh. All of them.',
  'sketchy-signs': 'Is it a penguin? Is it a ghost? It is art.',
  'twang': 'Pull. Aim. Regret. In that order.',
  'paint-the-town': 'It took me three weeks to make it this white.',
  'boiling-over': 'I have made tea. One of you is wearing it.',
  'pack-the-boot': 'I packed on Tuesday. I brought a charger.',
};

export function teaseFor(id) {
  return TEASES[id] || 'A classic. You will love it.';
}

const last = {};

/** A random line from `key`'s pool with {slots} filled in. */
export function line(key, vars = {}) {
  const pool = LINES[key] || [key];
  let i = Math.floor(Math.random() * pool.length);
  if (pool.length > 1 && i === last[key]) i = (i + 1) % pool.length;
  last[key] = i;
  return pool[i].replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
}
