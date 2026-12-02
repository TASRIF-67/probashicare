import {
  Apple,
  Banana,
  Bandage,
  Bath,
  Battery,
  Bean,
  Bed,
  Bubbles,
  Bug,
  Candy,
  Carrot,
  Citrus,
  Coffee,
  Cookie,
  CookingPot,
  Croissant,
  CupSoda,
  Droplet,
  Drumstick,
  Egg,
  Fish,
  Flame,
  GlassWater,
  Leaf,
  Lightbulb,
  Milk,
  Package,
  Pill,
  PillBottle,
  Salad,
  Scissors,
  ScrollText,
  ShoppingBasket,
  Smile,
  SoapDispenserDroplet,
  Sparkles,
  SprayCan,
  Sprout,
  Syringe,
  Tablets,
  TestTube,
  Thermometer,
  Trash2,
  Wheat,
} from "lucide-react";

/*
 * The essentials catalogue: everyday things an older person's home in
 * Bangladesh runs out of, so a caregiver taps instead of typing. Anything else
 * is added by name ("Add something not listed"), prescribed medicine included.
 *
 * `section` groups the catalogue on screen; `category` is what the API stores
 * (backend ALLOWED_ITEM_CATEGORIES: grocery, household, personal-care,
 * pharmacy, other). `often` puts an item in "Often asked for", the list the
 * catalogue opens on. Keep the ids and names of the first sixteen items as they
 * are: earlier requests are matched back to the catalogue by name and unit
 * ("Ask again").
 */

export const CATALOG_SECTIONS = [
  { value: "staples", label: "Rice, dal and oil" },
  { value: "fresh", label: "Fresh food" },
  { value: "breakfast", label: "Milk, tea and snacks" },
  { value: "health", label: "Medicine and health" },
  { value: "personal", label: "Personal care" },
  { value: "household", label: "Household" },
];

export const ESSENTIALS_CATALOG = [
  // The original sixteen (ids and names kept).
  { id: "rice", name: "Rice", section: "staples", category: "grocery", unit: "kg", often: true, icon: Wheat },
  { id: "lentils", name: "Red lentils", section: "staples", category: "grocery", unit: "kg", often: true, icon: Bean },
  { id: "oil", name: "Cooking oil", section: "staples", category: "grocery", unit: "litre", often: true, icon: Droplet },
  { id: "eggs", name: "Eggs", section: "fresh", category: "grocery", unit: "dozen", often: true, icon: Egg },
  { id: "milk", name: "Milk", section: "breakfast", category: "grocery", unit: "litre", often: true, icon: Milk },
  { id: "bread", name: "Bread", section: "breakfast", category: "grocery", unit: "loaf", icon: Croissant },
  { id: "bananas", name: "Bananas", section: "fresh", category: "grocery", unit: "dozen", often: true, icon: Banana },
  { id: "apples", name: "Apples", section: "fresh", category: "grocery", unit: "kg", icon: Apple },
  { id: "soap", name: "Bath soap", section: "personal", category: "personal-care", unit: "item", icon: SoapDispenserDroplet },
  { id: "toothpaste", name: "Toothpaste", section: "personal", category: "personal-care", unit: "tube", icon: Smile },
  { id: "tissue", name: "Tissue roll", section: "household", category: "household", unit: "roll", icon: ScrollText },
  { id: "adult-diapers", name: "Adult diapers", section: "personal", category: "personal-care", unit: "packet", often: true, icon: Package },
  { id: "ors", name: "Oral saline", section: "health", category: "pharmacy", unit: "sachet", often: true, icon: CupSoda },
  { id: "bandages", name: "Adhesive bandages", section: "health", category: "pharmacy", unit: "packet", icon: Bandage },
  { id: "sanitizer", name: "Hand sanitizer", section: "personal", category: "personal-care", unit: "bottle", icon: SprayCan },
  { id: "water", name: "Drinking water", section: "household", category: "grocery", unit: "bottle", icon: GlassWater },

  // Rice, dal and oil
  { id: "atta", name: "Atta (whole-wheat flour)", section: "staples", category: "grocery", unit: "kg", icon: Wheat },
  { id: "mung-dal", name: "Mung dal", section: "staples", category: "grocery", unit: "kg", icon: Bean },
  { id: "chickpeas", name: "Chickpeas (chola)", section: "staples", category: "grocery", unit: "kg", icon: Bean },
  { id: "mustard-oil", name: "Mustard oil", section: "staples", category: "grocery", unit: "litre", icon: Droplet },
  { id: "sugar", name: "Sugar", section: "staples", category: "grocery", unit: "kg", icon: Candy },
  { id: "salt", name: "Salt", section: "staples", category: "grocery", unit: "packet", icon: Package },
  { id: "suji", name: "Semolina (suji)", section: "staples", category: "grocery", unit: "packet", icon: Wheat },
  { id: "chira", name: "Flattened rice (chira)", section: "staples", category: "grocery", unit: "kg", icon: Wheat },
  { id: "muri", name: "Puffed rice (muri)", section: "staples", category: "grocery", unit: "packet", icon: Wheat },
  { id: "spices", name: "Turmeric and chilli powder", section: "staples", category: "grocery", unit: "packet", icon: CookingPot },

  // Fresh food
  { id: "potatoes", name: "Potatoes", section: "fresh", category: "grocery", unit: "kg", often: true, icon: Carrot },
  { id: "onions", name: "Onions", section: "fresh", category: "grocery", unit: "kg", often: true, icon: Carrot },
  { id: "garlic-ginger", name: "Garlic and ginger", section: "fresh", category: "grocery", unit: "kg", icon: Sprout },
  { id: "vegetables", name: "Seasonal vegetables", section: "fresh", category: "grocery", unit: "kg", icon: Salad },
  { id: "greens", name: "Leafy greens (shak)", section: "fresh", category: "grocery", unit: "bunch", icon: Leaf },
  { id: "green-chillies", name: "Green chillies", section: "fresh", category: "grocery", unit: "packet", icon: Sprout },
  { id: "fish", name: "Fish (rui or pangas)", section: "fresh", category: "grocery", unit: "kg", icon: Fish },
  { id: "chicken", name: "Chicken", section: "fresh", category: "grocery", unit: "kg", icon: Drumstick },
  { id: "lemons", name: "Lemons", section: "fresh", category: "grocery", unit: "item", icon: Citrus },
  { id: "papaya", name: "Papaya", section: "fresh", category: "grocery", unit: "item", icon: Apple },
  { id: "guava", name: "Guava", section: "fresh", category: "grocery", unit: "kg", icon: Apple },

  // Milk, tea and snacks
  { id: "powdered-milk", name: "Powdered milk", section: "breakfast", category: "grocery", unit: "packet", icon: Milk },
  { id: "yoghurt", name: "Yoghurt (doi)", section: "breakfast", category: "grocery", unit: "item", icon: Milk },
  { id: "tea", name: "Tea leaves", section: "breakfast", category: "grocery", unit: "packet", icon: Coffee },
  { id: "oats", name: "Oats", section: "breakfast", category: "grocery", unit: "packet", icon: Wheat },
  { id: "biscuits", name: "Biscuits", section: "breakfast", category: "grocery", unit: "packet", icon: Cookie },
  { id: "sugar-free-biscuits", name: "Sugar-free biscuits", section: "breakfast", category: "grocery", unit: "packet", icon: Cookie },
  { id: "sweetener", name: "Sugar-free sweetener", section: "breakfast", category: "grocery", unit: "packet", icon: Candy },
  { id: "honey", name: "Honey", section: "breakfast", category: "grocery", unit: "bottle", icon: Droplet },

  // Medicine and health
  { id: "paracetamol", name: "Paracetamol 500 mg", section: "health", category: "pharmacy", unit: "strip", often: true, icon: Tablets },
  { id: "antacid", name: "Antacid tablets", section: "health", category: "pharmacy", unit: "strip", icon: Tablets },
  { id: "test-strips", name: "Glucometer test strips", section: "health", category: "pharmacy", unit: "box", often: true, icon: TestTube },
  { id: "lancets", name: "Lancets", section: "health", category: "pharmacy", unit: "box", icon: Syringe },
  { id: "cotton", name: "Cotton wool", section: "health", category: "pharmacy", unit: "packet", icon: Sparkles },
  { id: "antiseptic", name: "Antiseptic liquid", section: "health", category: "pharmacy", unit: "bottle", icon: PillBottle },
  { id: "thermometer", name: "Thermometer", section: "health", category: "pharmacy", unit: "item", icon: Thermometer },
  { id: "pill-organiser", name: "Weekly pill organiser", section: "health", category: "pharmacy", unit: "item", icon: Pill },
  { id: "masks", name: "Face masks", section: "health", category: "pharmacy", unit: "box", icon: Package },

  // Personal care
  { id: "toothbrush", name: "Soft toothbrush", section: "personal", category: "personal-care", unit: "item", icon: Smile },
  { id: "denture-tablets", name: "Denture cleaning tablets", section: "personal", category: "personal-care", unit: "box", icon: Tablets },
  { id: "underpads", name: "Bed underpads", section: "personal", category: "personal-care", unit: "packet", icon: Bed },
  { id: "wet-wipes", name: "Wet wipes", section: "personal", category: "personal-care", unit: "packet", icon: Package },
  { id: "lotion", name: "Body lotion", section: "personal", category: "personal-care", unit: "bottle", icon: SoapDispenserDroplet },
  { id: "petroleum-jelly", name: "Petroleum jelly", section: "personal", category: "personal-care", unit: "item", icon: SoapDispenserDroplet },
  { id: "shampoo", name: "Shampoo", section: "personal", category: "personal-care", unit: "bottle", icon: Bath },
  { id: "hair-oil", name: "Coconut hair oil", section: "personal", category: "personal-care", unit: "bottle", icon: Droplet },
  { id: "razors", name: "Shaving razors", section: "personal", category: "personal-care", unit: "packet", icon: Scissors },
  { id: "nail-clipper", name: "Nail clipper", section: "personal", category: "personal-care", unit: "item", icon: Scissors },

  // Household
  { id: "dish-soap", name: "Dishwashing liquid", section: "household", category: "household", unit: "bottle", icon: Bubbles },
  { id: "detergent", name: "Washing powder", section: "household", category: "household", unit: "kg", icon: Bubbles },
  { id: "floor-cleaner", name: "Floor cleaner", section: "household", category: "household", unit: "bottle", icon: SprayCan },
  { id: "toilet-cleaner", name: "Toilet cleaner", section: "household", category: "household", unit: "bottle", icon: SprayCan },
  { id: "mosquito-coils", name: "Mosquito coils", section: "household", category: "household", unit: "box", icon: Bug },
  { id: "garbage-bags", name: "Garbage bags", section: "household", category: "household", unit: "packet", icon: Trash2 },
  { id: "batteries", name: "AA batteries", section: "household", category: "household", unit: "packet", icon: Battery },
  { id: "bulb", name: "LED light bulb", section: "household", category: "household", unit: "item", icon: Lightbulb },
  { id: "matches", name: "Matches", section: "household", category: "household", unit: "box", icon: Flame },
];

/** A fallback icon per section, for anything without its own. */
export const SECTION_ICONS = {
  staples: Wheat,
  fresh: Salad,
  breakfast: Coffee,
  health: Pill,
  personal: SoapDispenserDroplet,
  household: Package,
};

export const DEFAULT_ITEM_ICON = ShoppingBasket;
