// Vendors free-licensed food photos from Wikimedia Commons so every kitchen card
// and every dish row has a real picture of the food it sells. Commons only: CC0,
// public domain, CC BY and CC BY-SA, with the attribution kept in credits.json.
import fs from 'node:fs';
import path from 'node:path';

const UA = 'TwiggyGenieDemo/1.0 (educational demo; contact swayams@example.com)';
const OUT = '/workspace/twiggy/public-new/assets/food';
const TARGET = Number(process.env.TARGET || 20);
const SRC = '/tmp/food-src';
const CREDITS = '/workspace/twiggy/public-new/assets/food/credits.json';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CATEGORY_QUERIES = {
  Biryani: ['hyderabadi biryani', 'chicken biryani', 'mutton biryani', 'vegetable biryani', 'biryani rice', 'dum biryani', 'biryani plate', 'lucknowi biryani', 'prawn biryani', 'egg biryani', 'biryani handi', 'rice biryani indian'],
  Cakes: ['chocolate cake slice', 'red velvet cake', 'fruit cake', 'cheesecake', 'cupcake', 'black forest cake', 'birthday cake', 'truffle cake', 'vanilla cake', 'muffin', 'pastry dessert', 'layer cake'],
  Pizza: ['margherita pizza', 'pizza slice', 'pepperoni pizza', 'wood fired pizza', 'pizza margherita italian'],
  Chinese: ['hakka noodles', 'chilli paneer', 'fried rice', 'manchurian', 'spring roll', 'chow mein', 'schezwan noodles', 'chinese noodles', 'kung pao chicken', 'sweet and sour chicken', 'dumplings chinese', 'chinese food plate', 'wok noodles', 'egg fried rice', 'noodles bowl', 'chinese restaurant food', 'chilli chicken', 'manchow soup', 'hakka noodle plate', 'veg noodles', 'american chopsuey', 'chinese rice bowl', 'wok fried noodles'],
  'South Indian': ['masala dosa', 'idli sambar', 'medu vada', 'uttapam', 'curd rice', 'rava dosa', 'ghee roast dosa', 'pongal', 'appam stew', 'filter coffee', 'banana leaf meal', 'sambar rice'],
  Burgers: ['cheeseburger', 'veggie burger', 'chicken burger', 'french fries', 'hamburger', 'burger sandwich', 'double cheeseburger', 'grilled burger', 'burger meal', 'potato wedges'],
  'North Indian': ['paneer butter masala', 'dal makhani', 'butter chicken', 'chole bhature', 'naan bread', 'tandoori chicken', 'aloo paratha', 'shahi paneer', 'rajma chawal', 'chicken curry', 'roti sabzi', 'indian thali', 'shahi paneer plate', 'chicken tikka', 'malai kofta', 'indian curry bowl'],
  Momos: ['momos', 'steamed dumplings', 'fried momos', 'momo chutney', 'dumpling plate'],
  Healthy: ['salad bowl', 'quinoa salad', 'grilled chicken salad', 'fruit bowl', 'sprouts salad', 'green salad', 'buddha bowl', 'oats porridge', 'smoothie bowl', 'steamed vegetables'],
  'Street Food': ['pani puri', 'pav bhaji', 'vada pav', 'bhel puri', 'chaat', 'dabeli', 'sev puri', 'aloo tikki', 'egg roll', 'frankie roll', 'samosa', 'kebab roll'],
  Seafood: ['fish fry', 'fish curry', 'prawn fry', 'grilled fish', 'crab masala', 'seafood platter', 'fish thali', 'prawn curry', 'squid dish', 'fried prawns'],
  Desserts: ['gulab jamun', 'rasmalai', 'brownie ice cream', 'kulfi', 'fruit custard', 'jalebi'],
};
const DISH_BASES = [
  'Mysore Masala Dosa', 'Chettinad Chicken', 'Rava Upma', 'Idli Sambar', 'Medu Vada', 'Masala Dosa', 'Lemon Rice',
  'Veg Manchurian', 'Kung Pao Chicken', 'Chilli Paneer', 'Schezwan Fried Rice', 'Egg Fried Rice', 'Veg Hakka Noodles',
  'Paneer Biryani', 'Egg Biryani', 'Veg Dum Biryani', 'Mutton Biryani', 'Hyderabadi Chicken Biryani', 'Pav Bhaji', 'Vada Pav',
  'Pani Puri', 'Dabeli', 'Bhel Puri', 'Chicken Kathi Roll', 'Sprouts Chaat', 'Paneer Tikka Salad', 'Millet Khichdi',
  'Grilled Chicken Bowl', 'Quinoa Salad', 'Rasmalai', 'Fruit Custard', 'Peanut Chikki', 'Gulab Jamun', 'Chocolate Brownie',
  'Jeera Rice', 'Chole Bhature', 'Dal Makhani', 'Aloo Paratha', 'Rogan Josh', 'Butter Chicken', 'Chicken Momos',
  'Veg Momos', 'Tandoori Momos', 'Chilli Paneer Momos', 'Margherita Pizza', 'Farmhouse Pizza', 'Peppy Paneer Pizza',
  'Chicken Tikka Pizza', 'Garlic Breadsticks', 'Chocolate Truffle Cake', 'Red Velvet Slice', 'Fresh Fruit Cake',
  'Coffee Mousse Cake', 'Eggless Vanilla Cake', 'Classic Veg Burger', 'Crispy Chicken Burger', 'Paneer Burger',
  'Cheese Melt Burger', 'Peri Peri Fries', 'Quinoa Salad Bowl', 'Grilled Chicken Bowl', 'Oats Khichdi', 'Fruit Bowl',
  'Masala Fish Fry', 'Fish Curry Rice', 'Prawn Koliwada', 'Crab Masala', 'Squid Rings', 'Chicken Biryani', 'Egg Curry',
  'Paneer Butter Masala', 'Veg Spring Rolls', 'Chicken Manchurian', 'Veg Fried Rice', 'Dal Fry with Rice', 'Paneer Tikka',
  'Sprout Salad Bowl', 'Fruit Custard Cup', 'Kulfi', 'Jalebi', 'Kadhai Chicken', 'Nihari',
];

async function commonsTitles(term, limit = 6) {
  const url = `https://commons.wikimedia.org/w/api.php?action=query&format=json&list=search&srnamespace=6&srlimit=${limit}&srsearch=${encodeURIComponent(term)}`;
  const res = await fetch(url, { headers: { 'user-agent': UA } });
  if (!res.ok) return [];
  const body = await res.json().catch(() => ({}));
  return ((body.query && body.query.search) || []).map((s) => s.title);
}
async function imageInfo(titles) {
  if (!titles.length) return [];
  const url = `https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata|mime&iiurlwidth=900&titles=${encodeURIComponent(titles.join('|'))}`;
  const res = await fetch(url, { headers: { 'user-agent': UA } });
  if (!res.ok) return [];
  const body = await res.json().catch(() => ({}));
  const pages = (body.query && body.query.pages) || {};
  return Object.values(pages).map((p) => {
    const info = (p.imageinfo || [])[0];
    if (!info) return null;
    const meta = info.extmetadata || {};
    const lic = (meta.LicenseShortName && meta.LicenseShortName.value) || '';
    return {
      title: p.title,
      mime: info.mime,
      url: info.thumburl || info.url,
      license: lic,
      artist: ((meta.Artist && meta.Artist.value) || '').replace(/<[^>]*>/g, '').slice(0, 120),
      credit: ((meta.Credit && meta.Credit.value) || '').replace(/<[^>]*>/g, '').slice(0, 120),
      page: info.descriptionurl,
    };
  }).filter(Boolean);
}
const okLicense = (lic) => /^(CC0|Public domain|CC BY|CC BY-SA)/i.test(String(lic));

async function download(url, dest) {
  const res = await fetch(url, { headers: { 'user-agent': UA } });
  if (!res.ok) return false;
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 8000) return false;
  fs.writeFileSync(dest, buf);
  return true;
}

const credits = fs.existsSync(CREDITS) ? JSON.parse(fs.readFileSync(CREDITS, 'utf8')) : { categories: {}, dishes: {} };
credits.categories = credits.categories || {}; credits.dishes = credits.dishes || {};
fs.mkdirSync(SRC, { recursive: true });
const seen = new Set(Object.values(credits.categories).flat().map((c) => c.title).concat(Object.values(credits.dishes).flat().map((c) => c.title)));

async function collect(term, want) {
  const titles = await commonsTitles(term, 8);
  const infos = await imageInfo(titles);
  const out = [];
  for (const info of infos) {
    if (out.length >= want) break;
    if (!okLicense(info.license)) continue;
    if (!/jpeg|png|webp/i.test(info.mime || '')) continue;
    if (seen.has(info.title)) continue;
    seen.add(info.title);
    out.push(info);
  }
  return out;
}

const save = () => fs.writeFileSync(CREDITS, JSON.stringify(credits, null, 1));
const MODE = process.env.MODE || 'all';
for (const [cat, queries] of Object.entries(CATEGORY_QUERIES)) {
  if (MODE === 'dishes') break;
  const dir = path.join(OUT, 'k', cat.toLowerCase().replace(/[^a-z]+/g, '-'));
  fs.mkdirSync(dir, { recursive: true });
  const list = (credits.categories[cat] || []).slice();
  if (list.length >= TARGET) continue;
  for (const q of queries) {
    if (list.length >= TARGET) break;
    const got = await collect(q, 5);
    for (const g of got) {
      const name = `k-${cat.toLowerCase().replace(/[^a-z]+/g, '-')}-${list.length + 1}.jpg`;
      const dest = path.join(SRC, name);
      if (!(await download(g.url, dest))) continue;
      list.push({ file: name, ...g });
    }
    await sleep(120);
  }
  credits.categories[cat] = list;
  save();
  console.log(cat, list.length);
}
if (MODE === 'categories') { save(); process.exit(0); }
for (const base of DISH_BASES) {
  if ((credits.dishes[base] || []).length) continue;
  const got = await collect(`${base} indian`, 2);
  if (!got.length) { credits.dishes[base] = []; continue; }
  const list = [];
  for (const g of got) {
    const name = `d-${base.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${list.length + 1}.jpg`;
    if (await download(g.url, path.join(SRC, name))) list.push({ file: name, ...g });
  }
  credits.dishes[base] = list;
  save();
  await sleep(80);
}
fs.writeFileSync(CREDITS, JSON.stringify(credits, null, 1));
const kc = Object.values(credits.categories).reduce((n, l) => n + l.length, 0);
const dc = Object.values(credits.dishes).reduce((n, l) => n + l.length, 0);
console.log('downloaded kitchen photos', kc, 'dish photos', dc);
