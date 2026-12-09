// Knowledge base for retrieval: common receipt abbreviations and what they mean.
// Grocery receipts print cryptic short names ("ORG BNNA", "GV 2% MLK GL"); this is what we look them up in.

import type { Category } from "../shared/types.ts";

export interface KbEntry {
  abbr: string[];      // tokens as printed on receipts
  name: string;        // readable expansion
  category?: Category; // set when the word implies a category
  kind: "word" | "brand" | "modifier";
}

const w = (abbr: string, name: string, category?: Category): KbEntry => ({ abbr: abbr.split("|"), name, category, kind: "word" });
const m = (abbr: string, name: string): KbEntry => ({ abbr: abbr.split("|"), name, kind: "modifier" });
const b = (abbr: string, name: string): KbEntry => ({ abbr: abbr.split("|"), name, kind: "brand" });

export const KB: KbEntry[] = [
  // produce
  w("bnna|bnn|banan|ban", "bananas", "produce"), w("appl|apl", "apples", "produce"), w("tom|tmto|tomat", "tomatoes", "produce"),
  w("pot|ptto|potat", "potatoes", "produce"), w("onin|onn|onion", "onions", "produce"), w("avcd|avo|avoc", "avocado", "produce"),
  w("strwb|strawb|strwbry", "strawberries", "produce"), w("blubry|bluebry", "blueberries", "produce"), w("grp|grps", "grapes", "produce"),
  w("lett|ltce|lttc", "lettuce", "produce"), w("spnch|spin", "spinach", "produce"), w("crrt|carr", "carrots", "produce"),
  w("cucmbr|cuc", "cucumber", "produce"), w("brcl|broc", "broccoli", "produce"), w("mshrm|mush", "mushrooms", "produce"),
  w("grlc|garl", "garlic", "produce"), w("gngr", "ginger", "produce"), w("lmn", "lemons", "produce"), w("orng", "oranges", "produce"),
  w("cori|dhania", "coriander", "produce"), w("palak", "spinach", "produce"), w("aloo", "potatoes", "produce"), w("pyaz|pyaaz", "onions", "produce"),
  w("tamatar", "tomatoes", "produce"), w("bhindi", "okra", "produce"), w("gobi|gobhi", "cauliflower", "produce"), w("mirch|mirchi", "chillies", "produce"),
  w("veg|vgtbl", "vegetables", "produce"), w("frt", "fruit", "produce"),
  // dairy
  w("mlk|mk", "milk", "dairy"), w("chs|chse|chz", "cheese", "dairy"), w("btr|buttr", "butter", "dairy"), w("yog|ygrt|yogt", "yogurt", "dairy"),
  w("crm", "cream", "dairy"), w("egg|eggs|egs", "eggs", "dairy"), w("pnr|paneer", "paneer", "dairy"), w("dahi|curd", "curd", "dairy"),
  w("ghee", "ghee", "dairy"), w("mozz", "mozzarella", "dairy"), w("chdr|ched", "cheddar", "dairy"), w("lassi", "lassi", "dairy"),
  // meat
  w("chkn|chk|chick", "chicken", "meat"), w("bf|beef", "beef", "meat"), w("grnd", "ground", undefined), w("brst", "breast", "meat"),
  w("thgh", "thighs", "meat"), w("bcn", "bacon", "meat"), w("ssg|saus", "sausage", "meat"), w("trky", "turkey", "meat"),
  w("slmn|salm", "salmon", "meat"), w("shrmp|prwn", "prawns", "meat"), w("mutton", "mutton", "meat"), w("fsh", "fish", "meat"),
  // bakery
  w("brd", "bread", "bakery"), w("bgl", "bagels", "bakery"), w("crsnt", "croissant", "bakery"), w("mfn", "muffins", "bakery"),
  w("tort", "tortillas", "bakery"), w("pav", "pav buns", "bakery"), w("roti|chapati", "roti", "bakery"), w("bun|buns", "buns", "bakery"),
  // snacks
  w("chp|chps", "chips", "snacks"), w("ckie|cook|cooki", "cookies", "snacks"), w("crkr|crckr", "crackers", "snacks"), w("choc|chocl", "chocolate", "snacks"),
  w("bisc|bsct", "biscuits", "snacks"), w("namkeen|nmkn", "namkeen", "snacks"), w("ppcrn", "popcorn", "snacks"), w("cndy", "candy", "snacks"),
  w("icrm|ic", "ice cream", "frozen"), w("nuts|nt", "nuts", "snacks"), w("almd", "almonds", "snacks"),
  // beverages
  w("wtr", "water", "beverages"), w("jce|juic", "juice", "beverages"), w("cof|coff|cofe", "coffee", "beverages"), w("soda|sda", "soda", "beverages"),
  w("tea|chai", "tea", "beverages"), w("drk|drnk", "drink", "beverages"), w("cola", "cola", "beverages"), w("spkl|sprk", "sparkling", undefined),
  w("bev", "beverage", "beverages"), w("smthie", "smoothie", "beverages"),
  // alcohol
  w("beer|br", "beer", "alcohol"), w("wine|wn", "wine", "alcohol"), w("whsky|whisky|whiskey", "whisky", "alcohol"), w("vdka", "vodka", "alcohol"),
  w("lager", "lager", "alcohol"), w("ipa", "IPA beer", "alcohol"), w("cktl", "cocktail", "alcohol"),
  // pantry
  w("rce|rice", "rice", "pantry"), w("flr|atta", "flour", "pantry"), w("sgr", "sugar", "pantry"), w("slt", "salt", "pantry"),
  w("pst|psta", "pasta", "pantry"), w("ndl|ndls|noodl", "noodles", "pantry"), w("sce|sauc", "sauce", "pantry"), w("ktchp", "ketchup", "pantry"),
  w("dal|daal", "lentils", "pantry"), w("masala|msla", "spice mix", "pantry"), w("oil|ol", "oil", "pantry"), w("crl|cereal", "cereal", "pantry"),
  w("pnt|pb", "peanut butter", "pantry"), w("jam|jm", "jam", "pantry"), w("hny", "honey", "pantry"), w("bn|bns", "beans", "pantry"),
  w("soup|sp", "soup", "pantry"), w("oats|ots", "oats", "pantry"), w("maida", "refined flour", "pantry"), w("besan", "gram flour", "pantry"),
  // frozen / prepared
  w("frz|frzn|fz", "frozen", "frozen"), w("pza|pzza|piz", "pizza", "prepared_food"), w("brgr|burg", "burger", "prepared_food"),
  w("sndw|sand|sandw", "sandwich", "prepared_food"), w("sld", "salad", "prepared_food"), w("fries|frs", "fries", "prepared_food"),
  w("biryani|bryni", "biryani", "prepared_food"), w("dosa", "dosa", "prepared_food"), w("naan", "naan", "prepared_food"),
  w("dsrt|dessert", "dessert", "prepared_food"), w("brwn", "brownie", "prepared_food"), w("ck|cake", "cake", "bakery"),
  // household / personal care
  w("tp|tlt|toil", "toilet paper", "household"), w("ppr|papr", "paper", "household"), w("twl|towl", "towels", "household"),
  w("det|dtrgnt|deterg", "detergent", "household"), w("dsh", "dish", "household"), w("bag|bgs", "bags", "household"),
  w("trsh|garb", "trash bags", "household"), w("clnr|cln", "cleaner", "household"), w("spng", "sponges", "household"), w("foil|fl", "foil", "household"),
  w("shmp|shamp", "shampoo", "personal_care"), w("cond|cndtnr", "conditioner", "personal_care"), w("sp|soap", "soap", "personal_care"),
  w("tpst|toothp", "toothpaste", "personal_care"), w("deo|deod", "deodorant", "personal_care"), w("rzr", "razors", "personal_care"),
  w("lotn", "lotion", "personal_care"), w("tiss|tssu", "tissues", "household"),
  // modifiers
  m("org|orgnc", "organic"), m("lg|lrg", "large"), m("sm|sml", "small"), m("med|md", "medium"), m("whl", "whole"), m("ww|wht", "whole wheat"),
  m("ff|nf", "fat-free"), m("lf|rf", "low-fat"), m("gl|gal", "gallon"), m("hf", "half"), m("dz|doz", "dozen"), m("pk|pck", "pack"),
  m("ct|cnt", "count"), m("lb|lbs", "lb"), m("oz", "oz"), m("kg", "kg"), m("gm|g|gms", "g"), m("ltr|lt|l", "litre"), m("ml", "ml"),
  m("bnls|bls", "boneless"), m("sknls|skls", "skinless"), m("unslt|unsltd", "unsalted"), m("sltd", "salted"), m("swt", "sweet"),
  m("frsh|fr", "fresh"), m("grn", "green"), m("rd", "red"), m("ylw", "yellow"), m("blk", "black"), m("wht", "white"), m("brn", "brown"),
  m("xl", "extra large"), m("reg", "regular"), m("dbl", "double"), m("spcy", "spicy"), m("grld", "grilled"), m("rstd", "roasted"),
  m("van", "vanilla"), m("strw", "strawberry"), m("marg|margh", "margherita"), m("pep|pepp", "pepperoni"), m("veg", "veg"), m("btl", "bottle"),
  // store brands (kept as-is, capitalised)
  b("gv", "Great Value"), b("ks|kirk", "Kirkland"), b("mm", "Member's Mark"), b("365", "365"), b("tj", "Trader Joe's"),
  b("amul", "Amul"), b("britannia|brit", "Britannia"), b("nestle|nstl", "Nestlé"), b("tata", "Tata"), b("mdh", "MDH"),
  b("haldiram|hldrm", "Haldiram's"), b("parle", "Parle"), b("maggi", "Maggi"), b("mtr", "MTR"), b("aashirvaad|ashrvd", "Aashirvaad"),
];
