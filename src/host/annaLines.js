// What Boten Anna, the race director, says. Each key is a pool of lines; `line()`
// picks one at random (never the same one twice in a row) and fills in {slots}.

const LINES = {
  lobbyIdle: [
    'Hej! Jag är Boten Anna, er tävlingsledare. Skanna koden för att vara med!',
    'Fram med mobilen, välj lack och ställ upp på startplattan.',
    'Ingen förare än? Inga problem. Skanna koden, så är du med.',
    'Högst sex förare. Jag räknar varenda en. Jag är en robot.',
    'Jag har kollat däcken två gånger. Vem ska köra i dag?',
    'Byt bana uppe till vänster, om ni vill. Jag tycker lika mycket om alla. Nästan.',
  ],
  newYear: [
    'Snart nyår! Välj banan Nyår i Uppsala, så räknar jag ner till tolvslaget.',
    'I dag hade jag kört i Nyår i Uppsala. Där finns en klocka. Och fyrverkerier. Pip!',
  ],
  demoIdle: [
    'Hej! Jag är Boten Anna. Bygg din bil på kontrollen och tryck sedan på Starta loppet.',
    'Det här är en provkörning: du mot mina robotkompisar. Låt dem inte vinna!',
    'Mina botar har tränat hela natten. Bip bop.',
    'Välj fordon, lack och bana. Jag väntar. Jag har väldigt gott tålamod.',
  ],
  demoBots: ['{bots} på startplattan. Visa hur en människa kör!', 'Här är mina robotkompisar. De blinkar aldrig. Lycka till!'],
  join: ['Välkommen, {name}!', 'Hej {name}! Snyggt fordon.', '{name} är på plats!', 'En ny rival: {name}!', 'Där är du ju, {name}!'],
  ready: ['{count} förare på plats. Tryck på start när ni är redo!', 'Det ser bra ut, {count} förare. Starta när ni vill!'],
  start: [
    'Välkomna till start! {rounds}. Flest pokaler vinner.',
    'Förare, här talar er tävlingsledare. {rounds}. Lycka till!',
  ],
  lights: ['Titta på lamporna…', 'Fem röda lampor. Vänta… vänta…', 'Stilla… alldeles stilla…'],
  lightsOut: ['Kör! Kör! Kör!', 'Och där gick starten!', 'Nu kör vi!'],
  order: ['{first} slår först. Sedan turas vi om.', 'Jag lottar ordningen… {first} börjar!'],
  trophy: [
    'Där är pokalen! Kör förbi den med {cost} mynt för att köpa den.',
    'Pokalen kostar {cost} mynt. Kör förbi, så är den din!',
  ],
  round: ['Runda {round}. Fram med tärningen!', 'Runda {round} av {total}. Nu kör vi!', 'Runda {round}. Vem vågar ta ledningen?'],
  finalLap: ['Sista rundan! Nu räknas varje mynt.', 'Sista rundan! Allt kan hända.'],
  midnight: ['Titta på klockan! Räkna med mig!', 'Stanna bilarna! Det är strax tolvslaget!'],
  roll: ['Din tur, {name}!', 'Slå, {name}!', '{name}, banan är din.', 'Visa mig en tia, {name}.'],
  rolledHigh: ['{n}! Full gas!', '{n}! Snyggt slaget, {name}.'],
  rolledLow: ['Bara {n}. Sakta men säkert.', '{n}… en stilla söndagstur.'],
  choice: ['Vänster eller höger, {name}? Välj klokt.', 'Vägen delar sig!'],
  trophyBuy: ['Grattis, {name}! Den pokalen klär dig.', 'Pokalen är säkrad! Snyggt kört, {name}.'],
  trophyPass: ['Tackar du nej till pokalen? Modigt, {name}.', 'Sparar du mynten, {name}? Intressant strategi.'],
  trophyPoor: ['Tyvärr, {name}, pokalen kostar {cost}. Samla fler mynt!', 'Inga mynt, ingen pokal. Regler är regler, {name}.'],
  trophyMove: ['Pokalen flyttar till ett nytt ställe!', 'Svisch! Pokalen drar vidare.'],
  boost: ['Gratis mynt, {name}!', 'Bonusruta! Klirr i kassan.', 'Fin landning, {name}.'],
  penalty: ['Hoppsan. Straff för {name}.', 'Aj, den kostar, {name}.', 'Utanför banan, {name}!'],
  radio: ['Teamradio till {name}!', 'Goda nyheter på radion!'],
  hazard: ['Oj då, {name}…', 'Fara! Håll i dig, {name}.', 'Det här blir inte kul, {name}.'],
  minigame: ['Dags för minispel! Alla är med.', 'Fram med mobilerna! Nu är det minispel.', 'Nu blir det minispel!'],
  mgWin: ['{name} vinner! Grattis!', 'Seger för {name}!', 'Vilken körning, {name}!', '{name} tar hem det!'],
  mgTie: ['Delad seger! Grattis, {name}!'],
  gameOver: ['Där är målflaggan! Jag ska bara räkna pokalerna…', 'Loppet är slut! Räknar pokaler… bip bop.'],
  champion: [
    'Grattis, {name}! Mästare i RallyParty Grand Prix!',
    '{name} är mästare! Jag är så stolt. Pip.',
  ],
  champions: ['Delad titel! Grattis, {name}!'],
  // --- comeback rules, spaces and items
  slipLast: ['Slipstream till {name}! Den som ligger sist får draghjälp.', 'Kämpa på, {name}. Två extra rutor!'],
  slipBehind: ['{name} lägger sig i rygg på {other}. Slipstream!', '{name} ligger som klistrad bakom {other}!'],
  trophyTow: ['{name}, den här är till dig!', 'Jag bogserar pokalen till {name}. Tävlingsledarens beslut!', 'Specialleverans till {name}!'],
  drs: ['DRS öppet! Svisch!', 'Vingen är öppen, {name}. Flyg!', 'DRS-zon! Hej då, {name}.'],
  shop: ['Välkommen till min butik, {name}. Allt ska bort!', 'Något för resan, {name}?'],
  itemTurbo: ['Turbo! {name} menar allvar.', 'En extra tärning till {name}. Brum!'],
  itemTow: ['En bogserlina! Förlåt, {other}.', '{name} halar in {other}. Skoningslöst!'],
  itemMagnet: ['Magneten är på! Pokalen kan inte motstå {name}.', 'Kom då, lilla pokalen… {name} ropar!'],
  itemWon: ['En present från teamet: {item} till {name}!', 'Garaget skickar en {item} till {name}!'],
  twist: [
    'Slutspurten är här! Bonusrutor ger dubbelt, och det sista minispelet också.',
    'Tre rundor kvar. Dags för slutspurt! Dubbel bonus och ett dubbelt minispel.',
  ],
  wheel: ['{name}, du ligger sist. Snurra bonushjulet!', 'Bonushjulet till {name}! Runt, runt, runt…'],
  awardsIntro: [
    'På slutet delar jag ut två utmärkelser, med en pokal till varje. Vilka två? Hemligt. Pip.',
    'Två av de här fyra utmärkelserna ger en pokal på slutet. Sikta på alla fyra!',
  ],
  awardsTime: ['Före prispallen: mina utmärkelser!', 'Vänta! Först mina två utmärkelser.'],
  award: ['Utmärkelsen {award} går till {name}!', '{award}: {name}! Varsågod, en pokal.'],
  awardTie: ['Utmärkelsen {award} delas av {name}!'],
  awardNone: ['Ingen förtjänade utmärkelsen {award}. Konstigt lopp!'],
  // --- everyone plays
  quiz: ['Frågesport! Alla svarar på mobilen.', 'Snabbfråga, tack vare {name}! Fram med mobilerna.', 'Min bästa gren: frågesport! Snabbaste rätta svaret vinner.'],
  quizWin: ['{name} var snabbast!', 'Rätt, {name}! Snabba fingrar.'],
  quizNobody: ['Ingen? Det var {answer}. Jag är besviken. Pip.', 'Fel, allihop! Det var {answer}.'],
  predictRight: ['{name} hade rätt!', 'Depåmuren hade rätt: {name}!', 'Bra tippat, {name}.'],
  betBig: ['{name} kammar hem {n} mynt!', 'Jackpott för {name}: {n} mynt!', '{name} läser loppet som en öppen bok. {n} mynt!'],
  betRollover: ['Ingen hade rätt! {pot} mynt ligger kvar i potten.', 'Potten växer: {pot} mynt till nästa gång!'],
  reactSpam: ['Lugn, {name}!', 'Jag hör dig, {name}. Alla hör dig.', '{name}, knappen är ingen trumma.'],
  reactBoo: ['Bu? Jag hörde det där, {name}.', 'Inget buande åt mina förare, {name}!'],
  reactLaugh: ['{name} tycker att det här är roligt.', 'Ha. Ha. Ha. Robotskratt till {name}.'],
  reactCheer: ['Tack för jublet, {name}!', 'Ja, {name}! Mera ljud!'],
  vote: ['Ni väljer! Rösta på mobilen.', 'Vilket minispel blir det? Ni bestämmer.'],
  voteWin: ['Nästa minispel: {name}!', 'Folket har talat: {name}!'],
  voteTie: ['Oavgjort! {who} avgör: {name}!'],
  modePick: ['{count} förare? Jag rekommenderar {mode}. Ungefär {min} minuter.', 'Med {count} förare tar {mode} ungefär {min} minuter. Min favorit!'],
  report: ['Er lopprapport är klar. Spara den till gruppchatten!', 'Jag har skrivit en lopprapport. Dela den med era vänner!'],
  thanks: [
    'Tack för i dag! Samma tid nästa vecka?',
    'Vilket Grand Prix! Tryck på Kör igen för ett till.',
    'Tack och hej, leverpastej! Så säger vi robotar.',
  ],
  practice: [
    'Ett nytt! Kör ett övningsvarv först. Inget räknas.',
    'Aldrig spelat {name}? Prova. Jag räknar inte. Än.',
    'Övningsvarv! Tryck på allt. Ha inte sönder något.',
  ],
  resumeOffer: [
    'Oj! Vi var ju mitt i ett lopp. Ska vi fortsätta?',
    'Jag sparade loppet åt er. Mobiler, hitta tillbaka!',
    'Storskärmen blinkade till. Det gjorde inte jag. Ert lopp finns kvar.',
  ],
  // --- the minigame party
  arcadeStart: ['Välkomna till minispelsfesten! Peka på ett spel, så berättar jag mer.', 'Inga rundor, inga pokaler, bara minispel! Vilket börjar vi med?'],
  arcadeStartDemo: ['Välkommen till minispelsfesten! Vad vill du börja med?', 'Inga rundor, inga pokaler, bara minispel! Vilket börjar vi med?'],
  arcadeNext: [
    'Vad blir det nu? Ni bestämmer!',
    'Ett till? Jag är en robot. Jag orkar hela natten.',
    'Kan ni inte enas? Tryck på Slumpa, så väljer jag.',
    'Den som skriker högst får välja. Nej, förresten. Eller jo!',
  ],
  arcadeLead: ['{name} leder med {points} poäng. Gör något åt det!', 'Just nu leder {name}. Välj något som {name} är dålig på!'],
  arcadeTied: ['{name} delar på ledningen. Så spännande!', '{name} ligger lika. Nästa minispel avgör!'],
  arcadeEven: ['Alla har lika många poäng. Så kan vi ju inte ha det!'],
  arcadeAll: ['Ni har spelat alla {n}! Då kör vi favoriterna igen.'],
  arcadePicked: ['{name}! Bra val.', '{name} blir det!', '{name}! Det var det jag hoppades på.'],
  arcadeAny: ['Jag väljer! Bip bop…', 'Okej, jag bestämmer. Räknar slumptal…', 'Ingen fuskar. Inte ens jag. Bip bop…'],
  arcadeOver: ['Bra spelat, allihop! Jag ska bara räkna poängen…', 'Slut på minispelen! Räknar poäng… bip bop.'],
  arcadeChampion: ['Grattis, {name}! Kvällens bästa på minispel!', '{name} är kvällens mästare! Jag är så stolt. Pip.'],
  reportArcade: ['Kvällens rapport är klar. Spara den till gruppchatten!', 'Jag har skrivit en rapport om kvällen. Dela den med era vänner!'],
  resumeOfferArcade: ['Oj! Vi var ju mitt i minispelen. Ska vi fortsätta?', 'Jag har sparat poängen åt er. Mobiler, hitta tillbaka!'],
  resumed: [
    'Var var vi? Just det: {name} skulle slå!',
    'Då kör vi igen! {name}, det är din tur.',
    'Alla tillbaka i bilarna. {name} står på tur!',
  ],
  resumedMinigame: ['Då kör vi igen! Dags för minispel.', 'Var var vi? Vid ett minispel, tror jag!'],
};

// Anna's one-line pitch for each minigame in the vote.
const TEASES = {
  'coin-scramble': 'Det regnar mynt. Ta med armbågarna.',
  'grid-collapse': 'Golvet rasar ner i lavan. Följ inte med.',
  'drag-race': 'Tryck tryck tryck tryck. Tummarna kommer att tacka mig.',
  'lights-out': 'Fem röda lampor. Vem blinkar först?',
  'marshal-says': 'Gör som flaggvakten säger. Men bara om flaggvakten säger det.',
  'hill-climb': 'Upp till toppen med lätt gasfot. Nästan jämt.',
  'turntable-tumble': 'Ett snurrande färjedäck. Knuffa alla andra i sjön.',
  'livery-code': 'Knäck den hemliga färgkoden. Gnugga geniknölarna.',
  'pit-stop': 'Fyra nya däck, så fort ni bara kan.',
  'pace-notes': 'Lyssna på noterna och tryck dem i rätt ordning.',
  'photo-finish': 'Snabba gissningar. Närmast vinner.',
  'tow-tug': 'Bärgningsbilen mot alla andra. Hugg i!',
  'racing-line': 'Rita det perfekta idealspåret.',
  'slot-cars': 'Leksaksbilar på mitt skrivbord. Den girige hamnar i chokladen.',
  'annas-watching': 'Jag räknar till tre. Jag hör allt.',
  'overpacked': 'Ett piano på en cykel? Ja. Ta med älgen också.',
  'incognito': 'En av mustascherna är falsk. Jaså. Alla är det.',
  'sketchy-signs': 'Är det en pingvin? Är det ett spöke? Det är konst.',
  'twang': 'Dra. Sikta. Ångra dig. I den ordningen.',
  'paint-the-town': 'Det tog mig tre veckor att få allt så här vitt.',
  'boiling-over': 'Jag har kokat te. En av er kommer att ha det på sig.',
  'pack-the-boot': 'Jag packade i tisdags. Jag tog med en laddare.',
};

export function teaseFor(id) {
  return TEASES[id] || 'En klassiker. Ni kommer att älska den.';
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
