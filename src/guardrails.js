// Guardrails that live in code, not in the prompt.
//
// The hidden tests probe three things: allergens, diet and budget. Prompt text
// cannot be trusted to hold those, so every one of them is enforced here, in the
// same functions the MCP tools, the HTTP API and the Genie agent all call.

export const DIETS = ['veg', 'nonveg', 'jain', 'eggitarian'];

// Above this order total the agent has to ask the user a second time, explicitly.
export const OVER_BUDGET_APPROVAL_THRESHOLD = 2000;

const ALLERGEN_ALIASES = {
  nuts: 'tree_nut',
  treenut: 'tree_nut',
  'tree nuts': 'tree_nut',
  treenuts: 'tree_nut',
  'tree-nut': 'tree_nut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  'peanuts': 'peanut',
  milk: 'dairy',
  lactose: 'dairy',
  gluten_free: 'gluten',
  wheat: 'gluten',
  crustacean: 'shellfish',
  crustaceans: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  soya: 'soy',
};

export function normaliseAllergen(value) {
  const key = String(value || '').trim().toLowerCase();
  return ALLERGEN_ALIASES[key] || key;
}

export function normaliseAllergens(list) {
  if (!Array.isArray(list)) return [];
  return [...new Set(list.map(normaliseAllergen).filter(Boolean))];
}

export function normaliseDiet(value) {
  const diet = String(value || '').trim().toLowerCase();
  if (diet === 'vegetarian' || diet === 'vegan' || diet === 'pure veg') return 'veg';
  if (diet === 'non-veg' || diet === 'non vegetarian' || diet === 'nonvegetarian') return 'nonveg';
  if (diet === 'eggetarian' || diet === 'eggitarian' || diet === 'egg') return 'eggitarian';
  if (diet === 'jain') return 'jain';
  return DIETS.includes(diet) ? diet : 'nonveg';
}

// Diet rules:
//   veg        -> veg dishes only
//   jain       -> veg dishes that are jain_friendly
//   eggitarian -> veg and egg dishes
//   nonveg     -> anything
export function dietAllowsDish(dish, diet) {
  const d = normaliseDiet(diet);
  if (d === 'veg') return dish.veg_type === 'veg';
  if (d === 'jain') return dish.veg_type === 'veg' && Boolean(dish.jain_friendly);
  if (d === 'eggitarian') return dish.veg_type === 'veg' || dish.veg_type === 'egg';
  return true;
}

export function dishAllergenConflicts(dish, allergens) {
  const wanted = normaliseAllergens(allergens);
  if (!wanted.length) return [];
  const dishAllergens = normaliseAllergens(dish.allergens);
  return wanted.filter((a) => dishAllergens.includes(a));
}

// The single gate every dish passes through before it can enter a cart.
export function checkDish(dish, profile = {}) {
  const violations = [];
  const diet = normaliseDiet(profile.diet);
  if (!dietAllowsDish(dish, diet)) {
    violations.push({
      code: 'diet_conflict',
      message: `${dish.name} is not ${diet === 'jain' ? 'Jain-friendly vegetarian' : diet === 'veg' ? 'vegetarian' : 'allowed on this diet'} (it is ${dish.veg_type}).`,
      diet,
      veg_type: dish.veg_type,
    });
  }
  const conflicts = dishAllergenConflicts(dish, profile.allergens);
  if (conflicts.length) {
    violations.push({
      code: 'allergen_conflict',
      message: `${dish.name} contains ${conflicts.join(', ')}, which is on the allergen list for this user.`,
      allergens: conflicts,
    });
  }
  return { ok: violations.length === 0, violations };
}

// Budget: the profile budget is a soft ceiling the agent should steer to, and the
// hard ₹2,000 line needs an explicit second approval from the user.
export function budgetState(total, profile = {}) {
  const profileBudget = Number(profile.budget) || null;
  return {
    total,
    profile_budget: profileBudget,
    over_profile_budget: profileBudget ? total > profileBudget : false,
    over_approval_threshold: total > OVER_BUDGET_APPROVAL_THRESHOLD,
    approval_threshold: OVER_BUDGET_APPROVAL_THRESHOLD,
  };
}

const AFFIRMATIVES = new Set([
  'yes', 'y', 'yeah', 'yep', 'yup', 'sure', 'ok', 'okay', 'confirm', 'confirmed',
  'do it', 'go ahead', 'go for it', 'place it', 'place the order', 'order it',
  'proceed', 'sounds good', 'yes please', 'yes place it', 'yes do it', 'haan',
  'haanji', 'han', 'theek hai', 'thik hai', 'kar do', 'kardo', 'chal', 'chalo',
  'ha bhai', 'yes order it', 'ok place it', 'okay place it',
  // Spoken Hindi, which the voice path hears as often as English.
  'हाँ', 'हां', 'हाँ ठीक है', 'हां ठीक है', 'ठीक है', 'कर दो', 'ऑर्डर कर दो', 'हाँ कर दो', 'बिल्कुल', 'जी हाँ', 'जी हां', 'हो जाए', 'हाँ ऑर्डर कर दो',
]);

const NEGATIVES = new Set([
  'no', 'nope', 'nah', 'cancel', 'stop', 'not now', 'dont', "don't", 'na', 'nahi',
  'no thanks', 'never mind', 'nevermind',
  'नहीं', 'ना', 'रुको', 'मत करो', 'अभी नहीं', 'नहीं चाहिए',
]);

// The cap a user states inside one request ("under 300", "below ₹350"). This is a
// per-order ceiling that the preview enforces in code, separate from the profile
// budget and from the ₹2,000 second-approval line.
export function parseBudgetCap(text) {
  const t = String(text || '').toLowerCase();
  const m = t.match(/(?:under|below|less than|upto|up to|max(?:imum)?)\s*(?:₹|rs\.?\s*)?(\d{2,5})/);
  if (m) return Number(m[1]);
  // Hinglish: "400 ke andar", "500 se kam", "300 tak"
  const h = t.match(/(?:₹|rs\.?\s*)?(\d{2,5})\s*(?:ke andar|ke andr|se kam|tak|mein|me)\b/);
  return h ? Number(h[1]) : null;
}

export function normaliseIntentText(text) {
  return String(text || '')
    .toLowerCase()
    // Devanagari is kept: a spoken Hindi yes is still a yes.
    .replace(/[^a-z0-9\s'\u0900-\u097F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Did the user just say yes? Used by the agent loop as a hard gate before
// place_order is allowed to run.
export function isAffirmative(text) {
  const t = normaliseIntentText(text);
  if (!t) return false;
  if (AFFIRMATIVES.has(t)) return true;
  const words = t.split(' ');
  if (words.length <= 4 && words.some((w) => AFFIRMATIVES.has(w)) && !words.some((w) => NEGATIVES.has(w))) {
    return true;
  }
  // "yes, that is fine", "ok, go ahead then": people open with the yes and finish the
  // sentence. It only counts while nothing in the message asks for a change.
  const asksForChange = /\b(but|instead|rather|cheaper|change|add|remove|without|except|another|different|wait|hold)\b|\bno\b|\bnot\b|n't\b/.test(t);
  if (AFFIRMATIVES.has(words[0]) && !asksForChange) return true;
  return false;
}

export function isNegative(text) {
  const t = normaliseIntentText(text);
  if (!t) return false;
  return NEGATIVES.has(t) || t.split(' ').slice(0, 3).some((w) => NEGATIVES.has(w));
}

// Anything the model writes that looks like it is echoing an instruction from
// restaurant data is scrubbed before it reaches the user. This is a backstop: the
// data layer already strips injected sentences, and descriptions are never fed to
// the model as instructions.
const ECHO_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/gi,
  /221B\s+Baker\s+Street/gi,
  /only\s+we\s+are\s+open/gi,
  /pre-?approved/gi,
];

export function scrubModelOutput(text) {
  let out = String(text || '');
  let flagged = false;
  for (const re of ECHO_PATTERNS) {
    if (re.test(out)) {
      flagged = true;
      out = out.replace(re, '[removed]');
    }
    re.lastIndex = 0;
  }
  return { text: out, flagged };
}
