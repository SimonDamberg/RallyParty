// Anna's quiz: questions for the quiz spaces. Everyone answers on their phone and the
// fastest right answer wins. Each question has the right answer first; the options are
// shuffled when it is asked. Keep them short enough to read in a few seconds.
import { TROPHY_COST, DRS_SPACES, SLIPSTREAM, MAX_PLAYERS } from '../shared/constants.js';

const RACING = [
  ['Hur många röda lampor tänds före starten i ett Grand Prix?', '5', '3', '4', '6'],
  ['Vad betyder den rutiga flaggan?', 'Loppet är slut', 'Fara längre fram', 'Släpp förbi snabbare bilar', 'Depån är öppen'],
  ['Vad säger en blå flagga till en förare?', 'Släpp förbi en snabbare bil', 'Loppet är stoppat', 'Banan är hal', 'Det är sista varvet'],
  ['Vad betyder röd flagg?', 'Loppet är stoppat', 'Omkörning är tillåten', 'Dags för depåstopp', 'Snabbaste varvet'],
  ['Vad betyder gul flagg?', 'Fara: sakta ner, kör inte om', 'Du leder loppet', 'Det kommer regn', 'Loppet är slut'],
  ['Vad är slicks?', 'Däck utan mönster', 'En hal fläck på banan', 'Mekanikernas handskar', 'Förarens underställ'],
  ['Vad står DRS för?', 'Drag Reduction System', 'Driver Rescue Signal', 'Dual Racing Speed', 'Downforce Recovery Switch'],
  ['Den som har pole position startar…', 'Först', 'Sist', 'Från depån', 'I andra ledet'],
  ['Vad är en kurvas apex?', 'Dess innersta punkt', 'Dess yttersta kant', 'Dess hastighetsrekord', 'Dess läktare'],
  ['Vad är ett formationsvarv?', 'Ett varv före starten', 'Ett ärevarv efter segern', 'En övning i depåstopp', 'Det snabbaste varvet'],
  ['En understyrd bil…', 'Svänger mindre än du styr', 'Sladdar med bakvagnen', 'Är för snabb på raksträckor', 'Drar för mycket bensin'],
  ['Vad händer med en överstyrd bil?', 'Bakvagnen släpper', 'Framvagnen lyfter', 'Bromsarna kokar', 'Motorn stannar'],
  ['Vad är en chikan?', 'En tvär S-kurva', 'En lång raksträcka', 'Ett garage i depån', 'En sorts flagga'],
  ['Var kör den som ligger i slipstream?', 'Tätt bakom en annan bil', 'Först av alla', 'I grusfållan', 'I depån'],
  ['”Box, box!” på teamradion betyder…', 'Kör in i depån', 'Öka farten', 'Kör om nu', 'Parkera bilen'],
  ['Vad sprutar man på varandra på prispallen?', 'Champagne', 'Motorolja', 'Filmjölk', 'Spolarvätska'],
  ['Vad är en hårnål?', 'En väldigt tvär kurva', 'En lång raksträcka', 'Ett däck för regn', 'Ett verktyg i depån'],
  ['Varför åker säkerhetsbilen ut på banan?', 'För att sänka farten efter en olycka', 'För att ge förarna något att dricka', 'För att hämta pokalen', 'För att visa vägen hem'],
  ['I rally kör man…', 'Mot klockan, en bil i taget', 'Sida vid sida på en oval', 'Bara på natten', 'Baklänges'],
  ['Vem läser noterna i en rallybil?', 'Kartläsaren', 'Stallchefen', 'Flaggvakten', 'Publiken'],
  ['Vad mäter en varvräknare?', 'Hur fort motorn snurrar', 'Hur många varv du har kört', 'Hur mycket bensin som är kvar', 'Hur varmt det är i bilen'],
  ['Vad får bilarna i depån?', 'Nya däck', 'En ny förare', 'En ny startplats', 'Ett varv till godo'],
];

const SWEDEN = [
  ['Vilken å rinner genom Uppsala?', 'Fyrisån', 'Svartån', 'Säveån', 'Nyköpingsån'],
  ['Vilket år grundades Uppsala universitet?', '1477', '1377', '1677', '1877'],
  ['Vem var professor i Uppsala och gav växterna deras namn?', 'Carl von Linné', 'Charles Darwin', 'Gregor Mendel', 'Isaac Newton'],
  ['Ungefär hur hög är Uppsala domkyrka?', '119 meter', '79 meter', '159 meter', '199 meter'],
  ['Vilken temperaturskala kommer från en professor i Uppsala?', 'Celsius', 'Fahrenheit', 'Kelvin', 'Réaumur'],
  ['Vilken är Upplands landskapsblomma?', 'Kungsängslilja', 'Prästkrage', 'Blåklocka', 'Tussilago'],
  ['Vad åker studenterna i Fyrisån på valborg?', 'Hemmabyggda flottar', 'Skridskor', 'Vattenskidor', 'Badkar med motor'],
  ['Vad finns det gott om i Gamla Uppsala?', 'Kungshögar', 'Pyramider', 'Vulkaner', 'Vattenfall'],
  ['När är det kanelbullens dag?', '4 oktober', '13 december', '6 juni', '1 april'],
  ['Vad saknar de små grodorna i visan?', 'Öron och svansar', 'Ben och fötter', 'Näsa och mun', 'Mössa och vantar'],
  ['Vilket år gick Sverige över till högertrafik?', '1967', '1947', '1957', '1977'],
  ['Vilken dag delas Nobelprisen ut?', '10 december', '13 december', '6 juni', '1 oktober'],
  ['Vilken dikt läses på Skansen vid tolvslaget på nyårsafton?', 'Nyårsklockan', 'Tomten', 'Den blomstertid nu kommer', 'Imse vimse spindel'],
  ['Vem uppfann dynamiten?', 'Alfred Nobel', 'John Ericsson', 'Christopher Polhem', 'Gustaf Dalén'],
  ['Vilken är Sveriges största sjö?', 'Vänern', 'Vättern', 'Mälaren', 'Hjälmaren'],
  ['Vilket är Sveriges högsta berg?', 'Kebnekaise', 'Sarektjåkkå', 'Åreskutan', 'Helagsfjället'],
];

const GAME = [
  ['Hur många mynt kostar pokalen?', String(TROPHY_COST), String(TROPHY_COST - 10), String(TROPHY_COST - 5), String(TROPHY_COST + 5)],
  ['Hur många mynt ger en grön bonusruta?', '3', '1', '5', '10'],
  ['Vilken färg har olycksrutorna?', 'Gul', 'Grön', 'Blå', 'Röd'],
  ['Vilken färg har straffrutorna?', 'Röd', 'Grön', 'Gul', 'Blå'],
  ['Hur långt susar du vidare i en DRS-zon?', `${DRS_SPACES} rutor`, '1 ruta', '5 rutor', '10 rutor'],
  ['Vad gör bogserlinan?', 'Drar bilen framför 3 rutor bakåt', 'Ger dig 3 mynt', 'Flyttar pokalen', 'Byter plats på dig och ledaren'],
  ['Vad gör turbokortet?', 'Slår en extra tärning', 'Dubblar dina mynt', 'Hoppar över din tur', 'Köper pokalen'],
  ['Vad gör pokalmagneten?', 'Drar pokalen 4 rutor närmare', 'Stjäl en pokal', 'Dubblar en vinst', 'Flyttar dig till pokalen'],
  [`Vem får slipstream och ${SLIPSTREAM} rutor extra?`, 'Den som ligger sist eller strax bakom en annan', 'Ledaren', 'Alla i depån', 'Den som slår en tia'],
  ['Vad får den som rullar för tidigt i Tjuvstart?', 'Inga poäng', '5 mynt', 'En extra chans', 'En pokal'],
  ['Hur mycket är ett vinrött mynt värt i Myntregn?', '3', '1', '5', '10'],
  ['Vem vinner ett Grand Prix?', 'Den med flest pokaler', 'Den med flest mynt', 'Den som har kört längst', 'Den som är hungrigast'],
  ['Vad är Boten Anna?', 'En robot', 'En racerförare', 'En pokal', 'En campingbuss'],
  ['Hur många förare kan tävla samtidigt?', String(MAX_PLAYERS), '4', '8', '10'],
  ['Var ligger butiken?', 'På genvägen genom depån', 'På startlinjen', 'På prispallen', 'Det finns ingen butik'],
];

const GENERAL = [
  ['Vilket är världens snabbaste landdjur?', 'Geparden', 'Lejonet', 'Hästen', 'Vinthunden'],
  ['Hur många minuter är en och en halv timme?', '90', '60', '120', '150'],
  ['Vilken planet kallas den röda planeten?', 'Mars', 'Venus', 'Jupiter', 'Merkurius'],
  ['Vad är 7 × 8?', '56', '54', '64', '48'],
  ['Hur många tangenter har ett vanligt piano?', '88', '66', '77', '100'],
  ['Vilket är världens största hav?', 'Stilla havet', 'Atlanten', 'Indiska oceanen', 'Norra ishavet'],
  ['Vilken pedal sitter längst till höger i en bil?', 'Gasen', 'Bromsen', 'Kopplingen', 'Tutan'],
  ['Vad tillverkar bin?', 'Honung', 'Silke', 'Mjölk', 'Vaxkritor'],
  ['Vid vilken temperatur fryser vatten?', '0 °C', '10 °C', '−10 °C', '32 °C'],
  ['Hur många ben har en spindel?', '8', '6', '10', '12'],
  ['Vilken gas tar växter upp ur luften?', 'Koldioxid', 'Syre', 'Helium', 'Neon'],
  ['I vilket av länderna blir det nyår först?', 'Kiribati', 'Japan', 'Island', 'Brasilien'],
  ['Vad kallas nyårsafton i Skottland?', 'Hogmanay', 'Halloween', 'Haggis', 'Highland Games'],
];

const QUESTIONS = [
  ...RACING.map((q) => ({ cat: 'racing', q })),
  ...SWEDEN.map((q) => ({ cat: 'Sverige', q })),
  ...GAME.map((q) => ({ cat: 'spelet', q })),
  ...GENERAL.map((q) => ({ cat: 'lite av varje', q })),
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
