/**
 * Comprehensive visual dictionary mapping English vocabulary words
 * to rich thematic illustration icons / graphics for visual recognition learning.
 */

const WORD_ICON_MAP: Record<string, string> = {
  // Shopping & Consumer Life
  market: "🏪",
  supermarket: "🏬",
  store: "🏬",
  shop: "🛍️",
  shopping: "🛍️",
  discount: "🏷️",
  label: "🏷️",
  price: "🏷️",
  receipt: "🧾",
  bill: "🧾",
  invoice: "📄",
  cashier: "🧑‍💼",
  customer: "👥",
  counter: "🛎️",
  wallet: "👛",
  money: "💵",
  cash: "💵",
  payment: "💳",
  credit: "💳",
  card: "💳",
  purchase: "🛒",
  cart: "🛒",
  item: "📦",
  product: "📦",
  cost: "💰",
  expensive: "💎",
  cheap: "🪙",
  sale: "🔥",
  bargain: "🤝",
  return: "🔄",
  refund: "💸",
  exchange: "🔁",
  size: "📏",
  bag: "🛍️",
  brand: "⭐",
  quality: "✨",
  warranty: "🛡️",
  coupon: "🎟️",

  // Daily Routine & Habits
  alarm: "⏰",
  clock: "⏰",
  wake: "🌅",
  morning: "☀️",
  breakfast: "🍳",
  coffee: "☕",
  tea: "🍵",
  shower: "🚿",
  teeth: "🪥",
  brush: "🪥",
  dress: "👔",
  commute: "🚌",
  exercise: "🏃",
  workout: "🏋️",
  jogging: "🏃",
  dinner: "🍲",
  lunch: "🥪",
  sleep: "🛌",
  bed: "🛌",
  night: "🌙",
  routine: "🔄",
  habit: "📅",
  schedule: "🗓️",
  clean: "🧹",
  laundry: "🧺",
  cook: "🍳",

  // Dining & Restaurant
  restaurant: "🍽️",
  menu: "📜",
  waiter: "🧑‍🍳",
  chef: "👨‍🍳",
  dish: "🍲",
  soup: "🥣",
  salad: "🥗",
  pizza: "🍕",
  burger: "🍔",
  noodle: "🍜",
  rice: "🍚",
  bread: "🍞",
  meat: "🥩",
  fish: "🐟",
  fruit: "🍎",
  apple: "🍎",
  vegetable: "🥦",
  dessert: "🍰",
  cake: "🎂",
  icecream: "🍦",
  drink: "🥤",
  water: "💧",
  juice: "🧃",
  beverage: "🍹",
  fork: "🍴",
  spoon: "🥄",
  plate: "🍽️",
  napkin: "🧻",
  delicious: "😋",
  taste: "👅",
  flavor: "✨",
  order: "📝",
  reserve: "📅",
  reservation: "🎫",

  // Campus & University
  school: "🏫",
  university: "🏛️",
  college: "🏛️",
  campus: "🏫",
  student: "🎒",
  teacher: "🧑‍🏫",
  professor: "🧑‍🏫",
  lecture: "🎙️",
  class: "👥",
  classroom: "🚪",
  course: "📖",
  lesson: "📝",
  exam: "📝",
  test: "✍️",
  grade: "💯",
  score: "📊",
  library: "📚",
  book: "📚",
  notebook: "📓",
  pen: "🖊️",
  pencil: "✏️",
  homework: "📋",
  assignment: "📑",
  project: "💻",
  degree: "🎓",
  diploma: "📜",
  dormitory: "🏢",
  semester: "📅",
  tuition: "💰",
  scholarship: "🏆",
  study: "📖",

  // Health & Medicine
  doctor: "🩺",
  nurse: "🧑‍⚕️",
  hospital: "🏥",
  clinic: "🏥",
  medicine: "💊",
  pill: "💊",
  drug: "💊",
  patient: "🛏️",
  health: "❤️",
  healthy: "🥗",
  fever: "🌡️",
  headache: "🤕",
  pain: "😣",
  cough: "😷",
  catchcold: "🤧",
  flu: "🦠",
  virus: "🦠",
  symptom: "📋",
  prescription: "📄",
  bandage: "🩹",
  ambulance: "🚑",
  dentist: "🦷",
  heart: "🫀",
  blood: "🩸",
  brain: "🧠",
  eye: "👁️",
  ear: "👂",

  // Travel & Transport
  travel: "✈️",
  trip: "🧳",
  journey: "🗺️",
  tour: "🧭",
  tourist: "📸",
  destination: "📍",
  airport: "🛫",
  flight: "✈️",
  plane: "✈️",
  ticket: "🎫",
  boarding: "🎫",
  passport: "🛂",
  visa: "🛂",
  luggage: "🧳",
  suitcase: "🧳",
  backpack: "🎒",
  hotel: "🏨",
  resort: "🏖️",
  room: "🛏️",
  train: "🚆",
  railway: "🛤️",
  station: "🚉",
  subway: "🚇",
  metro: "🚇",
  bus: "🚌",
  taxi: "🚕",
  car: "🚗",
  vehicle: "🚙",
  bicycle: "🚲",
  bike: "🚲",
  ship: "🚢",
  boat: "⛵",
  ferry: "⛴️",
  map: "🗺️",
  compass: "🧭",
  guide: "🚩",
  beach: "🏖️",
  island: "🏝️",

  // Technology & Digital
  computer: "💻",
  laptop: "💻",
  desktop: "🖥️",
  screen: "🖥️",
  monitor: "🖥️",
  keyboard: "⌨️",
  mouse: "🖱️",
  phone: "📱",
  mobile: "📱",
  tablet: "📱",
  device: "🔌",
  battery: "🔋",
  charger: "🔌",
  internet: "🌐",
  wifi: "📶",
  network: "🕸️",
  web: "🌐",
  website: "💻",
  software: "💿",
  app: "📱",
  application: "📱",
  system: "⚙️",
  program: "💻",
  code: "💻",
  data: "💾",
  database: "🗄️",
  server: "🖥️",
  cloudcomputing: "☁️",
  security: "🔒",
  password: "🔑",
  ai: "🤖",
  robot: "🤖",
  camera: "📷",
  audio: "🎧",
  sound: "🔊",

  // Workplace & Career
  work: "💼",
  job: "💼",
  office: "🏢",
  company: "🏢",
  boss: "👔",
  manager: "🧑‍💼",
  leader: "⭐",
  colleague: "👥",
  coworker: "👥",
  employee: "🧑‍💻",
  client: "🤝",
  meeting: "👥",
  interview: "🎙️",
  resume: "📄",
  career: "📈",
  salary: "💰",
  wage: "💵",
  contract: "📑",
  report: "📊",
  presentation: "📽️",
  deadline: "⏰",
  success: "🏆",

  // Social & Relationships
  friend: "🧑‍🤝‍🧑",
  family: "👨‍👩‍👧‍👦",
  love: "💖",
  happy: "😊",
  smile: "😄",
  sad: "😢",
  angry: "😠",
  excited: "🤩",
  tired: "🥱",
  bored: "😑",
  party: "🎉",
  gift: "🎁",
  present: "🎁",
  celebration: "🥂",

  // Nature & Environment
  nature: "🌿",
  tree: "🌳",
  forest: "🌲",
  flower: "🌸",
  plant: "🌱",
  garden: "🏡",
  river: "🌊",
  lake: "🏞️",
  ocean: "🌊",
  sea: "🌊",
  mountain: "⛰️",
  hill: "🌄",
  animal: "🐾",
  dog: "🐕",
  cat: "🐈",
  bird: "🐦",
  wildlife: "🦁",
  earth: "🌍",
  planet: "🪐",
  environment: "♻️",
  recycle: "♻️",
  green: "🍃",

  // Entertainment & Media
  entertainment: "🎪",
  game: "🎮",
  movie: "🎬",
  film: "🎞️",
  cinema: "🍿",
  theater: "🎭",
  music: "🎵",
  song: "🎶",
  dance: "💃",
  concert: "🎤",
  guitar: "🎸",
  piano: "🎹",
  art: "🎨",
  painting: "🖼️",
  photo: "📷",
  museum: "🏛️",
  sport: "⚽",
  football: "⚽",
  basketball: "🏀",
  tennis: "🎾",

  // Weather & Climate
  weather: "🌦️",
  sun: "☀️",
  sunny: "☀️",
  rain: "🌧️",
  rainy: "🌧️",
  umbrella: "☂️",
  cloud: "☁️",
  cloudy: "⛅",
  storm: "⛈️",
  lightning: "⚡",
  thunder: "🌩️",
  snow: "❄️",
  wind: "💨",
  windy: "🍃",
  hot: "🔥",
  warm: "🌤️",
  cold: "🥶",
  spring: "🌸",
  summer: "🏖️",
  autumn: "🍂",
  fall: "🍂",
  winter: "⛄",
  temperature: "🌡️",
  climate: "🌍",
  rainbow: "🌈",

  // Primary Cap 1 Animals, Home & Play
  puppy: "🐶",
  kitten: "🐱",
  rabbit: "🐰",
  duck: "🦆",
  dolphin: "🐬",
  turtle: "🐢",
  panda: "🐼",
  monkey: "🐒",
  elephant: "🐘",
  lion: "🦁",
  frog: "🐸",
  butterfly: "🦋",
  kite: "🪁",
  ball: "⚽",
  swing: "🛝",
  star: "⭐",
  moon: "🌙",
  house: "🏡",
  kitchen: "🍳",
  bedroom: "🛏️",
  sofa: "🛋️",
  lamp: "💡",
  pillow: "🛌",
  blanket: "🧶",
  mother: "👩",
  father: "👨",
  grandma: "👵",
  grandpa: "👴",

  // Secondary Cap 2 Clubs, Health & Green Earth
  robotics: "🤖",
  coding: "💻",
  drama: "🎭",
  debate: "🗣️",
  photography: "📷",
  volunteer: "🤝",
  poster: "🖼️",
  newsletter: "📰",
  plastic: "🧴",
  compost: "🌱",
  solar: "☀️",

  // High School Cap 3 Careers, Science & Essay Skills
  portfolio: "🗂️",
  internship: "💼",
  experiment: "🧪",
  hypothesis: "💭",
  microscope: "🔬",
  telescope: "🔭",
  laboratory: "🧫",
  satellite: "🛰️",
  genetics: "🧬",
  essay: "✍️",
  statistics: "📊",
  argument: "⚖️",
  evidence: "🔍",
  conclusion: "📌",
};

export type WordVisualTheme =
  | "amber"
  | "emerald"
  | "sky"
  | "violet"
  | "rose"
  | "orange";

export type WordVisualCategoryKey =
  | "foodDining"
  | "shopping"
  | "travel"
  | "lifeHealth"
  | "techStudy"
  | "peopleFitness"
  | "general";

export interface WordVisualData {
  icon: string;
  theme: WordVisualTheme;
  categoryKey: WordVisualCategoryKey;
}

/**
 * Returns a rich thematic visual icon for an English vocabulary word.
 * Performs direct lookup, partial stem match, and deterministic fallback.
 */
export function getWordVisualIcon(rawWord: string): string {
  const w = rawWord.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return "🎯";

  // 1. Direct match
  if (WORD_ICON_MAP[w]) {
    return WORD_ICON_MAP[w];
  }

  // 2. Substring or prefix match
  for (const [key, icon] of Object.entries(WORD_ICON_MAP)) {
    if (w.startsWith(key) || key.startsWith(w) || w.includes(key)) {
      return icon;
    }
  }

  // 3. Deterministic colorful fallback
  const FALLBACKS = ["🎯", "✨", "💡", "🔮", "⚡", "🌟", "🚀", "🪐", "💎", "🔥"];
  let hash = 0;
  for (let i = 0; i < w.length; i++) {
    hash = (hash * 31 + w.charCodeAt(i)) % FALLBACKS.length;
  }
  return FALLBACKS[Math.abs(hash)] ?? "🎯";
}

/**
 * Returns full visual recognition data including themed styling and category key.
 */
export function getWordVisualData(rawWord: string): WordVisualData {
  const icon = getWordVisualIcon(rawWord);
  const w = rawWord.toLowerCase().replace(/[^a-z]/g, "");

  if (
    /coffee|tea|milk|sugar|cup|drink|food|restaurant|menu|pizza|burger|bread|breakfast|lunch|dinner|water|cake|dessert|apple|fruit|cook|kitchen/.test(
      w,
    )
  ) {
    return {
      icon,
      theme: "amber",
      categoryKey: "foodDining",
    };
  }

  if (
    /shop|store|market|buy|sale|cost|price|discount|receipt|cash|pay|card|wallet|money|cart|item|purchase|bill/.test(
      w,
    )
  ) {
    return {
      icon,
      theme: "orange",
      categoryKey: "shopping",
    };
  }

  if (
    /trip|travel|flight|airport|plane|ticket|hotel|train|bus|car|drive|commute|station|luggage|passport|tour|city/.test(
      w,
    )
  ) {
    return {
      icon,
      theme: "sky",
      categoryKey: "travel",
    };
  }

  if (
    /doctor|health|hospital|sick|nurse|medicine|weather|rain|sun|cloud|nature|clean|morning|sleep|alarm|habit|routine|green/.test(
      w,
    )
  ) {
    return {
      icon,
      theme: "emerald",
      categoryKey: "lifeHealth",
    };
  }

  if (
    /tech|code|computer|laptop|software|data|system|phone|screen|ai|robot|study|school|exam|future|learn|word|grammar/.test(
      w,
    )
  ) {
    return {
      icon,
      theme: "violet",
      categoryKey: "techStudy",
    };
  }

  if (
    /friend|family|person|people|happy|love|heart|smile|feel|sport|exercise|workout|gym|run|fitness/.test(
      w,
    )
  ) {
    return {
      icon,
      theme: "rose",
      categoryKey: "peopleFitness",
    };
  }

  const THEMES: WordVisualTheme[] = [
    "amber",
    "orange",
    "sky",
    "emerald",
    "violet",
    "rose",
  ];
  let hash = 0;
  for (let i = 0; i < w.length; i++) {
    hash = (hash * 31 + w.charCodeAt(i)) % THEMES.length;
  }
  const theme = THEMES[Math.abs(hash)] ?? "amber";
  return {
    icon,
    theme,
    categoryKey: "general",
  };
}
