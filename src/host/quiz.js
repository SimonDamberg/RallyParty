// Anna's quiz: questions for the quiz spaces. Everyone answers on their phone and the
// fastest right answer wins. Each question has the right answer first; the options are
// shuffled when it is asked. Keep them short enough to read in a few seconds.
import { TROPHY_COST, DRS_SPACES, SLIPSTREAM, MAX_PLAYERS } from '../shared/constants.js';

const RACING = [
  ['How many red lights come on before a Grand Prix start?', '5', '3', '4', '6'],
  ['What does the chequered flag mean?', 'The race is over', 'Danger ahead', 'Let faster cars pass', 'The pit lane is open'],
  ['What does a blue flag tell a driver?', 'Let a faster car pass', 'The race is stopped', 'The track is slippery', 'It is the last lap'],
  ['What does a red flag mean?', 'The session is stopped', 'Overtaking is allowed', 'Pit stop now', 'Fastest lap'],
  ['What does a yellow flag mean?', 'Danger: slow down, no overtaking', 'You are in the lead', 'Rain is coming', 'The race is over'],
  ['Which tyres are made for a soaking-wet track?', 'Full wets', 'Softs', 'Hards', 'Slicks'],
  ['What does DRS stand for?', 'Drag Reduction System', 'Driver Rescue Signal', 'Dual Racing Speed', 'Downforce Recovery Switch'],
  ['Pole position means you start…', 'First on the grid', 'Last on the grid', 'From the pit lane', 'On the second row'],
  ['What is the apex of a corner?', 'Its innermost point', 'The finish line', 'The fastest pit stop', 'The top of the podium'],
  ['What is a formation lap?', 'One lap before the start', 'A lap of honour after winning', 'A pit stop practice', 'The fastest lap'],
  ['Understeer means the car…', 'Turns less than you steer', 'Spins its rear around', 'Is too fast on straights', 'Uses too much fuel'],
  ['Oversteer means the car’s…', 'Rear slides out', 'Front lifts off', 'Brakes overheat', 'Engine stalls'],
  ['What is a chicane?', 'A quick left-right bend', 'A long straight', 'A pit garage', 'A kind of flag'],
  ['What is slipstreaming?', 'Riding in the air pocket behind a car', 'Sliding on a wet track', 'A very fast pit stop', 'Overtaking in the pits'],
  ['“Box, box!” on the team radio means…', 'Come into the pits', 'Speed up', 'Overtake now', 'Park the car'],
  ['Where do the top three stand after a race?', 'On the podium', 'On the pit wall', 'In the gravel trap', 'On the grid'],
  ['What is a hairpin?', 'A very tight turn', 'A long straight', 'A wet tyre', 'A pit crew tool'],
  ['Why does a safety car come out?', 'To slow the field after an incident', 'To bring the drivers drinks', 'To carry the trophy', 'To start the race'],
  ['Rally drivers race…', 'Against the clock, one at a time', 'Wheel to wheel on an oval', 'Only at night', 'In the pit lane'],
  ['Who reads the pace notes in a rally car?', 'The co-driver', 'The team boss', 'The marshal', 'The fans'],
  ['Who waves the flags around a race track?', 'The marshals', 'The mechanics', 'The fans', 'The drivers'],
  ['What is the paddock?', 'The team area behind the garages', 'The first corner', 'A rain tyre', 'The trophy room'],
];

const SWEDEN = [
  ['Which river runs through Uppsala?', 'Fyrisån', 'Göta älv', 'Dalälven', 'Klarälven'],
  ['When was Uppsala University founded?', '1477', '1677', '1877', '1377'],
  ['Which famous botanist worked in Uppsala?', 'Carl Linnaeus', 'Charles Darwin', 'Gregor Mendel', 'Isaac Newton'],
  ['Uppsala Cathedral is the tallest church in…', 'Scandinavia', 'The world', 'Europe', 'Uppsala only'],
  ['What do Swedes call a coffee-and-cake break?', 'Fika', 'Hygge', 'Smörgås', 'Lagom'],
  ['What is the capital of Sweden?', 'Stockholm', 'Uppsala', 'Gothenburg', 'Malmö'],
  ['Which colours are on the Swedish flag?', 'Blue and yellow', 'Red and white', 'Blue and white', 'Green and yellow'],
  ['“Tack” in Swedish means…', 'Thank you', 'Hello', 'Goodbye', 'Faster'],
  ['“Grattis” in Swedish means…', 'Congratulations', 'Good morning', 'Sorry', 'Watch out'],
  ['Anna shouts “Kör! Kör! Kör!” at the start. “Kör” means…', 'Drive', 'Stop', 'Turn', 'Brake'],
  ['What do Uppsala students race down the Fyrisån at Valborg?', 'Home-made rafts', 'Ice skates', 'Bicycles', 'Bathtubs with engines'],
  ['What do Swedes dance around at Midsummer?', 'A maypole', 'A bonfire', 'A Christmas tree', 'A snowman'],
  ['Swedish meatballs usually come with…', 'Lingonberry jam', 'Maple syrup', 'Mango chutney', 'Chocolate sauce'],
  ['In which month are the Nobel Prizes presented?', 'December', 'June', 'March', 'September'],
];

const GAME = [
  [`How many coins does the trophy cost?`, String(TROPHY_COST), String(TROPHY_COST - 10), String(TROPHY_COST - 5), String(TROPHY_COST + 5)],
  ['How many coins does a green boost space give?', '3', '1', '5', '10'],
  ['What colour are the hazard spaces?', 'Yellow', 'Green', 'Blue', 'Red'],
  ['What colour are the penalty spaces?', 'Red', 'Green', 'Yellow', 'Blue'],
  [`How far does a DRS zone zoom you on?`, `${DRS_SPACES} spaces`, '1 space', '5 spaces', '10 spaces'],
  ['What does the Tow rope do?', 'Pulls the car ahead back 3', 'Gives you 3 coins', 'Moves the trophy', 'Swaps you with last place'],
  ['What does the Turbo card do?', 'Rolls an extra die', 'Doubles your coins', 'Skips your turn', 'Buys the trophy'],
  ['What does the Trophy magnet do?', 'Pulls the trophy 4 spaces closer', 'Steals a trophy', 'Doubles a prize', 'Moves you to the trophy'],
  [`Who gets Slipstream +${SLIPSTREAM}?`, 'Last place, or a car close behind another', 'The leader', 'Everyone in the pits', 'Whoever rolls a 10'],
  ['In Lights Out, what does a jump start cost?', '1 second', 'Nothing', '5 coins', 'Your trophy'],
  ['In Coin Scramble, burgundy coins are worth…', '3', '1', '5', '10'],
  ['What wins the Grand Prix?', 'The most trophies', 'The most coins', 'The most spaces driven', 'The fastest lap'],
  ['What is Boten Anna?', 'A robot', 'A racing driver', 'A trophy', 'A camper van'],
  [`How many drivers can race at once?`, String(MAX_PLAYERS), '4', '8', '10'],
  ['Where is the pit-lane shop?', 'In the pit lane shortcut', 'On the start line', 'On the podium', 'There is no shop'],
];

const GENERAL = [
  ['What is the fastest land animal?', 'Cheetah', 'Lion', 'Horse', 'Greyhound'],
  ['How many minutes are in an hour and a half?', '90', '60', '120', '150'],
  ['Which planet is called the Red Planet?', 'Mars', 'Venus', 'Jupiter', 'Mercury'],
  ['What is 7 × 8?', '56', '54', '64', '48'],
  ['How many wheels does a tricycle have?', '3', '2', '4', '1'],
  ['What is the largest ocean?', 'The Pacific', 'The Atlantic', 'The Indian', 'The Arctic'],
  ['Which pedal slows a car down?', 'The brake', 'The throttle', 'The clutch', 'The horn'],
  ['What does a speedometer show?', 'Speed', 'Fuel', 'Engine temperature', 'Tyre pressure'],
  ['What do bees make?', 'Honey', 'Silk', 'Milk', 'Wax crayons'],
  ['At what temperature does water freeze?', '0 °C', '10 °C', '−10 °C', '32 °C'],
  ['How many sides does a hexagon have?', '6', '5', '7', '8'],
  ['Which gas do plants take in from the air?', 'Carbon dioxide', 'Oxygen', 'Helium', 'Neon'],
];

const QUESTIONS = [
  ...RACING.map((q) => ({ cat: 'racing', q })),
  ...SWEDEN.map((q) => ({ cat: 'sweden', q })),
  ...GAME.map((q) => ({ cat: 'game', q })),
  ...GENERAL.map((q) => ({ cat: 'general', q })),
];

export const QUIZ_COUNT = QUESTIONS.length;

let deck = [];

/** The next question, never repeating until all have been asked: { cat, text, options, answer }. */
export function nextQuestion(rand = Math.random) {
  if (!deck.length) deck = shuffled(QUESTIONS, rand);
  const { cat, q } = deck.pop();
  const [text, right, ...wrong] = q;
  const options = shuffled([right, ...wrong], rand);
  return { cat, text, options, answer: options.indexOf(right) };
}

function shuffled(list, rand) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
