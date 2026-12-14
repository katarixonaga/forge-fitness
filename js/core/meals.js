// Meal plan: one template week (cook once, eat twice) that runs for a few weeks,
// plus a shopping list per week. Packs that last longer than a week (oats,
// lentils, eggs, onions ...) carry over, so later weeks only buy what runs out.
// Prices are rough German discounter levels; kcal/protein are estimates.

import { addDays, daysBetween, mondayOf, isoDate } from './util.js';

export const PLAN_NAME = 'Cook once, eat twice';
export const PLAN_WEEKS = 4;

export const CATS = [
  ['meat', 'Meat & fish'], ['dairy', 'Dairy & eggs'], ['carbs', 'Rice, pasta, potatoes'], ['cans', 'Cans & jars'],
  ['frozen', 'Frozen'], ['fresh', 'Fruit & veg'], ['pantry', 'Check at home first'],
];

// unit: what the recipe quantities count; pack: how much one pack holds; label: how a pack reads on the list.
export const ITEMS = {
  chicken: { name: 'Chicken breast', cat: 'meat', unit: 'g', pack: 1000, label: '1 kg', price: 10.0 },
  turkey: { name: 'Turkey mince', cat: 'meat', unit: 'g', pack: 400, label: '400 g', price: 3.99 },
  tuna: { name: 'Tuna in water', cat: 'meat', unit: 'can', pack: 1, label: 'can', price: 1.49 },
  eggs: { name: 'Eggs', cat: 'dairy', unit: 'pc', pack: 10, label: '10 pack', price: 2.79 },
  quark: { name: 'Magerquark', cat: 'dairy', unit: 'g', pack: 500, label: '500 g', price: 0.99 },
  skyr: { name: 'Skyr natural', cat: 'dairy', unit: 'g', pack: 500, label: '500 g', price: 1.29 },
  mozzarella: { name: 'Mozzarella', cat: 'dairy', unit: 'pc', pack: 1, label: '125 g', price: 1.09 },
  rice: { name: 'Rice', cat: 'carbs', unit: 'g', pack: 1000, label: '1 kg', price: 1.79 },
  pasta: { name: 'Pasta', cat: 'carbs', unit: 'g', pack: 500, label: '500 g', price: 0.99 },
  potatoes: { name: 'Potatoes (waxy)', cat: 'carbs', unit: 'g', pack: 2000, label: '2 kg', price: 2.29 },
  wraps: { name: 'Wraps', cat: 'carbs', unit: 'pc', pack: 6, label: '6 pack', price: 1.59 },
  oats: { name: 'Oats', cat: 'carbs', unit: 'g', pack: 500, label: '500 g', price: 0.79 },
  lentils: { name: 'Red lentils', cat: 'carbs', unit: 'g', pack: 500, label: '500 g', price: 1.79 },
  kidney: { name: 'Kidney beans', cat: 'cans', unit: 'can', pack: 1, label: 'can', price: 0.69 },
  corn: { name: 'Sweetcorn', cat: 'cans', unit: 'can', pack: 1, label: 'small can', price: 0.79 },
  tomatoes: { name: 'Chopped tomatoes', cat: 'cans', unit: 'can', pack: 1, label: 'can', price: 0.59 },
  passata: { name: 'Passata', cat: 'cans', unit: 'g', pack: 500, label: '500 g', price: 0.69 },
  pesto: { name: 'Pesto', cat: 'cans', unit: 'g', pack: 190, label: '190 g jar', price: 1.79 },
  veg: { name: 'Frozen stir-fry veg', cat: 'frozen', unit: 'g', pack: 1000, label: '1 kg', price: 1.99 },
  spinach: { name: 'Frozen spinach', cat: 'frozen', unit: 'g', pack: 450, label: '450 g', price: 1.09 },
  berries: { name: 'Frozen berries', cat: 'frozen', unit: 'g', pack: 1000, label: '1 kg', price: 3.79 },
  herbs: { name: 'Frozen herbs (8 Kräuter)', cat: 'frozen', unit: 'g', pack: 50, label: '50 g', price: 0.99 },
  onions: { name: 'Onions', cat: 'fresh', unit: 'pc', pack: 8, label: '1 kg net', price: 1.29 },
  garlic: { name: 'Garlic', cat: 'fresh', unit: 'clove', pack: 10, label: 'bulb', price: 0.59 },
  carrots: { name: 'Carrots', cat: 'fresh', unit: 'pc', pack: 8, label: '1 kg', price: 0.99 },
  cucumber: { name: 'Cucumber', cat: 'fresh', unit: 'pc', pack: 1, label: 'piece', price: 0.69 },
  pepper: { name: 'Bell pepper', cat: 'fresh', unit: 'pc', pack: 1, label: 'piece', price: 0.89 },
  fruit: { name: 'Apples or bananas', cat: 'fresh', unit: 'pc', pack: 1, label: 'piece', price: 0.35 },
  oil: { name: 'Rapeseed or olive oil', cat: 'pantry', unit: 'x', pack: 1, label: 'bottle', price: 2.49, once: true },
  soy: { name: 'Soy sauce', cat: 'pantry', unit: 'x', pack: 1, label: 'bottle', price: 1.29, once: true },
  spices: { name: 'Chili, cumin, paprika, curry powder', cat: 'pantry', unit: 'x', pack: 1, label: 'set', price: 3.56, once: true },
  salt: { name: 'Salt and pepper', cat: 'pantry', unit: 'x', pack: 1, label: '', price: 0, once: true },
};

/** Everything you eat outside the two meals, every day (Isoclear, creatine and powder come from your own stock). */
export const DAILY = [['skyr', 250], ['berries', 100], ['oats', 30], ['fruit', 1]];

export const RHYTHM = [
  { time: '16:00', slot: 'm1', label: 'Meal 1', note: 'Omega-3, vitamin D and zinc with it' },
  { time: '18:30', slot: 'shake', label: 'Isoclear + creatine', note: 'Plus an apple or banana', kcal: 170, p: 22 },
  { time: '20:00', slot: 'm2', label: 'Meal 2, cook tonight', note: 'Cook both portions: one now, one for tomorrow at 16:00' },
  { time: '20:45', slot: 'bowl', label: 'Skyr bowl', note: '250 g Skyr, 100 g frozen berries, 30 g oats. Magnesium with it.', kcal: 315, p: 32 },
];

// Quantities are for the whole batch. kcal/p are per eaten portion.
export const RECIPES = {
  starter: {
    name: 'Pantry pasta + whey shake', mins: 15, portions: 1, kcal: 635, p: 41, first: true,
    ingredients: [['pasta', 100], ['veg', 250], ['pesto', 15]],
    steps: ['Boil 100 g pasta. Add 250 g frozen veg to the same pot for the last 4 minutes.', 'Drain, stir in 1 tablespoon pesto.', 'Drink a whey shake with it: the pasta alone is low on protein.'],
  },
  chicken_pan: {
    name: 'Chicken rice pan', mins: 20, portions: 2, kcal: 625, p: 55,
    ingredients: [['chicken', 400], ['rice', 150], ['veg', 500], ['garlic', 2], ['soy', 0], ['oil', 0]],
    steps: ['Start 150 g rice.', 'Cut 400 g chicken into strips, fry in 1 teaspoon oil for 6 to 8 minutes.', 'Add 500 g frozen veg and 2 chopped garlic cloves, fry 5 minutes.', 'Season with soy sauce, mix with the rice, split into 2 boxes.'],
  },
  chili: {
    name: 'Chili con carne', mins: 25, portions: 2, kcal: 695, p: 57,
    ingredients: [['turkey', 400], ['kidney', 1], ['corn', 1], ['tomatoes', 1], ['onions', 1], ['garlic', 2], ['rice', 100], ['spices', 0]],
    steps: ['Start 100 g rice.', 'Fry 1 chopped onion and 2 garlic cloves, add 400 g turkey mince and brown it.', 'Add chili, cumin and paprika, then the tomatoes, drained beans and corn. Simmer 15 minutes.', 'Salt to taste, split into 2 boxes.'],
    tip: 'Got time? Double it and freeze two portions for a bad day.',
  },
  quark_potatoes: {
    name: 'Potatoes with herb quark and eggs', mins: 25, portions: 1, kcal: 645, p: 51,
    ingredients: [['potatoes', 1600], ['quark', 500], ['herbs', 25], ['eggs', 2], ['cucumber', 1], ['garlic', 1]],
    steps: ['Boil 1.6 kg potatoes in their skins (20 minutes). Half is for tomorrow.', 'Stir 500 g quark with the herbs, 1 grated garlic clove, salt and a splash of water. Half is for tomorrow.', 'Boil 2 eggs for 8 minutes. Serve with cucumber.'],
  },
  bratkartoffeln: {
    name: 'Fried potatoes with eggs and quark', mins: 15, portions: 1, kcal: 675, p: 51, leftover: 'quark_potatoes',
    ingredients: [['eggs', 2], ['oil', 0]],
    steps: ['Slice yesterday\'s potatoes, fry in 1 teaspoon oil until golden.', 'Fry 2 eggs alongside.', 'Eat with the rest of the herb quark.'],
  },
  tuna_pasta: {
    name: 'Tuna pesto pasta', mins: 15, portions: 2, kcal: 575, p: 48,
    ingredients: [['pasta', 180], ['tuna', 2], ['pesto', 30], ['spinach', 100], ['pepper', 0.5]],
    steps: ['Boil 180 g pasta.', 'Warm 100 g frozen spinach and half a chopped pepper in the pan.', 'Mix pasta, drained tuna, veg and 2 tablespoons pesto. Tomorrow\'s half works cold as pasta salad.'],
  },
  pizza: {
    name: 'Wrap pizzas', mins: 15, portions: 2, kcal: 740, p: 58,
    ingredients: [['wraps', 4], ['chicken', 300], ['mozzarella', 1], ['passata', 200], ['onions', 0.5], ['pepper', 0.5], ['oil', 0]],
    steps: ['Oven to 220 °C. Slice 300 g chicken thin and fry 5 minutes.', 'Spread passata on 4 wraps, add chicken, onion, pepper and torn mozzarella.', 'Bake 8 minutes. Two now, two for tomorrow (reheat in a pan or the oven).'],
  },
  curry: {
    name: 'Chicken lentil curry', mins: 25, portions: 2, kcal: 645, p: 59,
    ingredients: [['chicken', 300], ['lentils', 100], ['spinach', 450], ['passata', 200], ['onions', 1], ['garlic', 2], ['rice', 120], ['skyr', 30], ['spices', 0]],
    steps: ['Start 120 g rice.', 'Fry 1 onion and 2 garlic cloves, add 300 g chicken pieces and 2 teaspoons curry powder.', 'Add 100 g lentils, 200 g passata, 300 ml water and the frozen spinach. Simmer 15 minutes.', 'Off the heat, stir in 2 tablespoons Skyr. Split into 2 boxes.'],
  },
  bolognese: {
    name: 'Lentil bolognese', mins: 25, portions: 2, kcal: 695, p: 61,
    ingredients: [['turkey', 400], ['lentils', 60], ['passata', 500], ['onions', 1], ['carrots', 1], ['garlic', 2], ['pasta', 120]],
    steps: ['Fry 1 onion, 1 grated carrot and 2 garlic cloves, add 400 g turkey mince and brown it.', 'Add 60 g lentils, 500 g passata and 150 ml water. Simmer 20 minutes, season.', 'Boil 120 g pasta. Split into 2 boxes: tonight and tomorrow at 16:00.'],
    tip: 'Got time? Double it and freeze two portions for a bad day.',
  },
};

// Monday first. m1 = 16:00 (usually yesterday's second portion), m2 = 20:00 (cook).
export const WEEK = [
  { m1: 'bolognese', m1First: 'starter', m2: 'chicken_pan' },
  { m1: 'chicken_pan', m2: 'chili' },
  { m1: 'chili', m2: 'quark_potatoes' },
  { m1: 'bratkartoffeln', m2: 'tuna_pasta' },
  { m1: 'tuna_pasta', m2: 'pizza' },
  { m1: 'pizza', m2: 'curry' },
  { m1: 'curry', m2: 'bolognese' },
];
export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** Where the plan stands on a given day. mp = settings.mealPlan = { start, weeks }. */
export function planStatus(mp, today = isoDate()) {
  if (!mp?.start) return { state: 'none' };
  const start = mondayOf(mp.start), weeks = mp.weeks || PLAN_WEEKS;
  const end = addDays(start, weeks * 7 - 1);
  const d = daysBetween(start, today);
  if (d < 0) return { state: 'upcoming', start, end, weeks, daysTo: -d, week: 0 };
  if (today > end) return { state: 'done', start, end, weeks, week: weeks - 1 };
  return { state: 'active', start, end, weeks, day: d, week: Math.floor(d / 7) };
}

/** The two meals (and the day's estimated totals) for plan week w, weekday i (0 = Monday). */
export function planDay(w, i) {
  const row = WEEK[i];
  const m1Id = w === 0 && row.m1First ? row.m1First : row.m1;
  const m1 = RECIPES[m1Id], m2 = RECIPES[row.m2];
  const extra = RHYTHM.reduce((a, r) => ({ kcal: a.kcal + (r.kcal || 0), p: a.p + (r.p || 0) }), { kcal: 0, p: 0 });
  return { i, m1Id, m2Id: row.m2, m1, m2, kcal: m1.kcal + m2.kcal + extra.kcal, p: m1.p + m2.p + extra.p };
}

/** Total of each ingredient eaten or cooked in plan week w. */
export function weekNeeds(w) {
  const need = {};
  const add = (id, q) => { need[id] = (need[id] || 0) + q; };
  for (let i = 0; i < 7; i++) {
    const d = planDay(w, i);
    for (const [id, q] of RECIPES[d.m2Id].ingredients) add(id, q);
    // Meal 1 only costs ingredients when it is cooked fresh (not yesterday's second portion).
    if (RECIPES[d.m1Id].first || RECIPES[d.m1Id].leftover) for (const [id, q] of RECIPES[d.m1Id].ingredients) add(id, q);
    for (const [id, q] of DAILY) add(id, q);
  }
  return need;
}

/** Packs to buy at the start of plan week w, so stock never runs out. */
export function shoppingList(w) {
  const cum = (upTo) => { const t = {}; for (let k = 0; k <= upTo; k++) for (const [id, q] of Object.entries(weekNeeds(k))) t[id] = (t[id] || 0) + q; return t; };
  const now = cum(w), before = w > 0 ? cum(w - 1) : {};
  const rows = [];
  for (const [id, it] of Object.entries(ITEMS)) {
    if (!(id in now)) continue;
    let packs;
    if (it.once) packs = w === 0 ? 1 : 0;
    else packs = Math.ceil(now[id] / it.pack - 1e-9) - Math.ceil((before[id] || 0) / it.pack - 1e-9);
    if (packs <= 0) continue;
    rows.push({ id, ...it, packs, cost: Math.round(packs * it.price * 100) / 100, text: buyText(it, packs) });
  }
  return rows;
}

function buyText(it, n) {
  if (it.cat === 'pantry') return it.label ? `if missing` : '';
  if (it.pack === 1 && (it.label === 'piece' || it.label === 'can' || it.label === 'small can')) return `${n} ${it.label === 'piece' ? (n === 1 ? 'piece' : 'pieces') : n === 1 ? it.label : it.label + 's'}`;
  return n === 1 ? (/^\d/.test(it.label) ? it.label : `1 ${it.label}`) : `${n} × ${it.label}`;
}

export const listCost = (rows, withPantry = false) => Math.round(rows.filter(r => withPantry || r.cat !== 'pantry').reduce((a, r) => a + r.cost, 0) * 100) / 100;
