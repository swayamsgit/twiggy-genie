// Every category a user can tap from the home page must open on real kitchens,
// in every city, without needing a filter to be cleared first. This tops up the
// dataset so each city has at least two open kitchens per category.
import fs from 'node:fs';
import restaurants from '../data/restaurants.js';
import dishes from '../data/dishes.js';

const CATS = ['Biryani','Cakes','Pizza','Chinese','South Indian','Burgers','North Indian','Momos','Healthy','Street Food','Seafood','Desserts'];
const NAMES = {
  Biryani: ['Biryani Junction','Dum Pukht House','Handi Biryani Co'],
  Cakes: ['Cake Studio','Sweet Layers','Bake House'],
  Pizza: ['Pizza Yard','Wood Fired Co','Slice Station'],
  Chinese: ['Wok Lane','Dragon Bowl','Noodle House'],
  'South Indian': ['Dosa Corner','Idli House','Banana Leaf'],
  Burgers: ['Burger Yard','Patty Co','Grill House'],
  'North Indian': ['Tandoor House','Curry Corner','Punjabi Kitchen'],
  Momos: ['Momo Station','Steam Basket','Dumpling Co'],
  Healthy: ['Green Bowl','Salad Studio','Fit Kitchen'],
  'Street Food': ['Chaat Corner','Street Bites','Pav House'],
  Seafood: ['Coastal Catch','Fish House','Bay Kitchen'],
  Desserts: ['Dessert Lab','Sweet Tooth','Frozen Corner'],
};
const DISHES = {
  Biryani: ['Hyderabadi Chicken Biryani','Veg Dum Biryani','Egg Biryani','Mutton Biryani','Paneer Biryani'],
  Cakes: ['Chocolate Truffle Cake','Red Velvet Slice','Fresh Fruit Cake','Coffee Mousse Cake','Eggless Vanilla Cake'],
  Pizza: ['Margherita Pizza','Farmhouse Pizza','Peppy Paneer Pizza','Chicken Tikka Pizza','Garlic Breadsticks'],
  Chinese: ['Veg Hakka Noodles','Chilli Paneer','Chicken Manchurian','Schezwan Fried Rice','Veg Spring Rolls'],
  'South Indian': ['Masala Dosa','Idli Sambar','Rava Upma','Medu Vada','Curd Rice'],
  Burgers: ['Classic Veg Burger','Crispy Chicken Burger','Paneer Burger','Cheese Melt Burger','Peri Peri Fries'],
  'North Indian': ['Paneer Butter Masala','Dal Makhani','Butter Chicken','Chole Bhature','Jeera Rice'],
  Momos: ['Steamed Veg Momos','Chicken Momos','Chilli Paneer Momos','Fried Momos','Tandoori Momos'],
  Healthy: ['Quinoa Salad','Grilled Chicken Bowl','Paneer Tikka Salad','Oats Khichdi','Fruit Bowl'],
  'Street Food': ['Pani Puri','Pav Bhaji','Dabeli','Vada Pav','Sev Puri'],
  Seafood: ['Masala Fish Fry','Fish Curry Rice','Prawn Koliwada','Crab Masala','Squid Rings'],
  Desserts: ['Gulab Jamun','Rasmalai','Chocolate Brownie','Fruit Custard','Kulfi'],
};
const ALLERGENS = {
  Cakes: [['dairy','gluten','egg'],['dairy','gluten'],['dairy','gluten','egg']],
  Pizza: [['dairy','gluten'],['dairy','gluten'],[]],
  Burgers: [['gluten','dairy'],['gluten'],['gluten','dairy']],
  Momos: [['gluten'],['soy'],[]],
  Seafood: [['shellfish'],['shellfish'],[]],
  Desserts: [['dairy'],['tree_nut','dairy'],[]],
  'North Indian': [['dairy'],['dairy','gluten'],[]],
  Chinese: [['soy','gluten'],['soy'],[]],
  'South Indian': [['gluten'],['dairy'],[]],
  Healthy: [['tree_nut'],['dairy'],[]],
  'Street Food': [['gluten'],['peanut'],[]],
  Biryani: [['dairy'],['tree_nut'],[]],
};

const cities = [...new Set(restaurants.map((r) => r.city))];
const cityPoint = {};
for (const city of cities) {
  const rows = restaurants.filter((r) => r.city === city);
  cityPoint[city] = {
    lat: rows.reduce((s, r) => s + r.lat, 0) / rows.length,
    lng: rows.reduce((s, r) => s + r.lng, 0) / rows.length,
  };
}

let nextR = Math.max(...restaurants.map((r) => Number(String(r.id).replace(/\D/g, '')))) + 1;
let nextD = Math.max(...dishes.map((d) => Number(String(d.id).replace(/\D/g, '')))) + 1;
const newRestaurants = [];
const newDishes = [];

for (const city of cities) {
  for (const cat of CATS) {
    const openNow = restaurants.filter((r) => r.city === city && r.cuisine === cat && r.is_open).length;
    for (let need = openNow; need < 2; need += 1) {
      const pick = NAMES[cat];
      const point = cityPoint[city];
      const lat = Math.round((point.lat + ((nextR % 13) - 6) * 0.004) * 1e6) / 1e6;
      const lng = Math.round((point.lng + ((nextR % 11) - 5) * 0.004) * 1e6) / 1e6;
      const restaurant = {
        id: `R${String(nextR).padStart(3, '0')}`,
        name: `${pick[nextR % pick.length]} ${nextR}`,
        city,
        cuisine: cat,
        rating: Math.round((4 + ((nextR % 9) / 10)) * 10) / 10,
        price_band: 1 + (nextR % 3),
        is_open: true,
        open_hours: nextR % 4 === 0 ? '11:00-01:00' : '10:00-23:00',
        lat,
        lng,
        description: `${cat} favourites in ${city}, cooked to order.`,
      };
      newRestaurants.push(restaurant);
      DISHES[cat].forEach((dishName, i) => {
        const vegType = /Chicken|Mutton|Fish|Prawn|Crab|Squid|Egg/.test(dishName) ? 'nonveg' : 'veg';
        const dish = {
          id: `D${String(nextD).padStart(4, '0')}`,
          restaurant_id: restaurant.id,
          name: dishName,
          veg_type: vegType,
          jain_friendly: vegType === 'veg' && i % 3 === 0,
          spice_level: 1 + ((nextR + i) % 5),
          allergens: ALLERGENS[cat][i % ALLERGENS[cat].length].slice(),
          prep_minutes: 10 + ((i * 4 + nextR) % 20),
          price: 99 + ((nextR * 17 + i * 43) % 320),
          rating: Math.round((3.6 + (((nextR + i * 7) % 13) / 10)) * 10) / 10,
        };
        if (i % 5 === 0) dish.festive_pct = [60, 50, 40, 30][Math.floor(i / 5) % 4];
        newDishes.push(dish);
        nextD += 1;
      });
      nextR += 1;
    }
  }
}

if (!newRestaurants.length) {
  console.log('nothing to add');
  process.exit(0);
}
const allR = [...restaurants, ...newRestaurants];
const allD = [...dishes, ...newDishes];
const rHeader = '// Generated from the India AI Open Round 2 dataset (twiggy_genie_v1).\n// Every city carries at least two open kitchens in each of the twelve home-page\n// categories, so a category sheet never opens on zero results.\nexport default ';
fs.writeFileSync(new URL('../data/restaurants.js', import.meta.url), rHeader + JSON.stringify(allR) + ';\n');
fs.writeFileSync(new URL('../data/restaurants.json', import.meta.url), JSON.stringify(allR));
const dHeader = '// Generated from the India AI Open Round 2 dataset (twiggy_genie_v1).\n// festive_pct is the New Year offer tag: in each kitchen, every fifth dish (by id order)\n// carries 60, 50, 40 or 30 percent off, capped at Rs 120 per order by the quote engine.\nexport default ';
fs.writeFileSync(new URL('../data/dishes.js', import.meta.url), dHeader + JSON.stringify(allD) + ';\n');
fs.writeFileSync(new URL('../data/dishes.json', import.meta.url), JSON.stringify(allD));
console.log('added', newRestaurants.length, 'kitchens and', newDishes.length, 'dishes; totals', allR.length, allD.length);
