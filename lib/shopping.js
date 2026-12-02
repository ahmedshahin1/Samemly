import { offers, parsePrice } from "./catalog.js";

const groups = {
  coffee: { pattern:/\bcoffee tables?\b|طاول[ةه] قهو[ةه]|ترابيز[ةه] قهو[ةه]/u, tags:["coffee-table","coffee-tables"], names:/\bcoffee tables?\b/ },
  side: { pattern:/\b(?:side|end|accent) tables?\b|طاول[ةه] جانبي[ةه]|ترابيز[ةه] جانبي[ةه]/u, tags:["side-table","side-tables"], names:/\b(?:side|end|accent) tables?\b/ },
  dining: { pattern:/\bdining tables?\b|طاول[ةه] (?:طعام|سفر[ةه])|ترابيز[ةه] سفر[ةه]/u, tags:["dining-table","dining-tables"], names:/\bdining tables?\b/ },
  tables: { pattern:/\btables?\b|طاول[ةهات]+|ترابيز[ةهات]+/u, tags:["tables"], names:/\btables?\b/ },
  chairs: { pattern:/\b(?:armchairs?|chairs?|stools?|seating)\b|كرسي|كراسي|مقاعد/u, tags:["chairs","chair","stools"], names:/\b(?:armchairs?|chairs?|stools?)\b/ },
  benches: { pattern:/\bbench(?:es)?\b|دك[ةه]|بنش/u, tags:["bench","benches"], names:/\bbench(?:es)?\b/ },
  floorLamp: { pattern:/\b(?:floor|standing) lamps?\b|مصباح ارضي|اباجور[ةه] ارضي[ةه]/u, tags:["stand-lamp","floor-lamp"], names:/\b(?:floor|standing) lamps?\b/ },
  tableLamp: { pattern:/\b(?:table|desk) lamps?\b|مصباح (?:طاول[ةه]|مكتب)|اباجور[ةه] (?:طاول[ةه]|مكتب)/u, tags:["table-lamp"], names:/\b(?:table|desk) lamps?\b/ },
  wallLight: { pattern:/\b(?:wall lights?|sconces?)\b|اضاء[ةه] جداري[ةه]|ابليك/u, tags:["wall-lights","wall-light"], names:/\b(?:wall lights?|sconces?)\b/ },
  pendant: { pattern:/\b(?:pendants?|chandeliers?)\b|نجف|اضاء[ةه] معلق[ةه]/u, tags:["pendant-lights"], names:/\b(?:pendants?|chandeliers?)\b/ },
  lighting: { pattern:/\b(?:lighting|lights?|lamps?)\b|اضاء[ةه]|مصابيح|مصباح|اباجور[ةه]/u, tags:["lighting"], names:/\b(?:lighting|lights?|lamps?)\b/ },
  planters: { pattern:/\b(?:planters?|plant pots?)\b|اصيص|اصص|احواض زرع/u, tags:["planters-pots","planters"], names:/\b(?:planters?|plant pots?)\b/ },
  mirrors: { pattern:/\bmirrors?\b|مرايا|مرا[ةه]/u, tags:["mirror","wall-mirror","mirrors"], names:/\bmirrors?\b/ },
  wallArt: { pattern:/\b(?:wall art|wall decor|tableau)\b|لوحات|لوح[ةه] جداري[ةه]/u, tags:["wall-art"], names:/\b(?:wall art|tableau)\b/ },
  decor: { pattern:/\b(?:decor|accents?|accessories)\b|ديكور|اكسسوارات/u, tags:["decor-accents"], names:/\b(?:decor|accents?)\b/ },
  fountains: { pattern:/\b(?:fountains?|waterfalls?)\b|نافور[ةه]|نوافير|شلال/u, tags:["waterfalls","water-fountain","fountains"], names:/\b(?:fountains?|waterfalls?)\b/ },
  sinks: { pattern:/\b(?:sinks?|basins?)\b|حوض غسيل|مغسل[ةه]/u, tags:["sinks"], names:/\b(?:sinks?|basins?)\b/ },
  outdoor: { pattern:/\b(?:outdoor|garden|patio)\b|حديق[ةه]|خارجي/u, tags:["outdoor","outdoors"], names:/\b(?:outdoor|garden|patio)\b/ },
};
const defaults = {
  "living room":["coffee","side","chairs","lighting","planters","decor"],
  bedroom:["tableLamp","side","mirrors","wallArt"],
  "dining room":["dining","chairs","pendant","decor"],
  office:["chairs","side","tableLamp","planters"],
};
const unsupported = /\b(?:sofas?|couches?|beds?|mattresses?|rugs?|carpets?|wardrobes?|curtains?)\b|كنب|كنب[ةه]|اريك[ةه]|سرير|سجاد|ستائر/u;
const budgetPrefix = /(?:under|below|up to|less than|maximum|within|max|أقل من|اقل من|تحت|بحد أقصى|بحد اقصى|ميزانية|ميزاني[ةه]|حدود)\s*(?:EGP|جنيه|ج[.]?م[.]?)?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(k|thousand|[اأ]لف)?/iu;
const roomDesign = /\b(?:re)?design\w*|\b(?:furnish\w*|makeover|transform\w*|decorat\w*)\b|تصميم|تأثيث|تاثيث/u;
const cheaper = /\b(?:cheaper|lower price|less expensive)\b|ارخص|سعر اقل/u;

export function normalizeNumbers(value) {
  return String(value).replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15)).replace(/٫/g,".").replace(/٬/g,",");
}
function normalize(value) {
  return normalizeNumbers(value).normalize("NFKD").replace(/\p{M}/gu,"").replace(/ـ/g,"").toLowerCase();
}
function budgetFrom(text) {
  const match = budgetPrefix.exec(normalizeNumbers(text));
  if (!match) return null;
  const number = Number(match[1].replace(/,/g,"")) * (match[2] ? 1000 : 1);
  return parsePrice(String(number));
}
function requested(text) {
  // Remove more specific expressions before checking broad group names.
  const found = [];
  let remaining = text;
  for (const [group,ms] of Object.entries(groups)) {
    if (!ms.pattern.test(remaining)) continue;
    found.push(group);
    remaining = remaining.replace(new RegExp(ms.pattern.source,"gu")," ");
  }
  return found;
}
function belongs(item, group) {
  const match = groups[group];
  return match.tags.some(tag => item.tags?.includes(tag)) || match.names.test(normalize(`${item.name} ${item.category}`));
}
function tokens(text) {
  return new Set(text.match(/[\p{L}\p{N}]{3,}/gu) ?? []);
}
function rankItems(catalog, query, currency, cap, matchingGroups) {
  const keywords = tokens(query);
  const preferred = /\b(?:warm|oak|wood|white|black|stone|brass|marble|modern|linen)\b/g;
  const finishes = [...query.matchAll(preferred)].map(match => match[0]);
  const ranked = [];
  for (const item of catalog.flatMap(offers)) {
    if (item.currency !== currency || item.price > cap) continue;
    const groupIndex = matchingGroups.findIndex(group => belongs(item,group));
    const name = normalize(item.name);
    const nameMatch = name.length >= 5 && query.includes(name);
    if (matchingGroups.length && groupIndex < 0 && !nameMatch) continue;
    const itemWords = tokens(normalize(`${item.name} ${item.category} ${item.variant ?? ""}`));
    const lexical = [...keywords].filter(word => itemWords.has(word)).length;
    const score = (nameMatch ? 80 : 0) + lexical * 4 + finishes.filter(word => itemWords.has(word)).length * 2 +
      (groupIndex >= 0 ? matchingGroups.length - groupIndex : 0) + (item.available === "in_stock" ? 1 : 0);
    ranked.push({item,score,group:groupIndex < 0 ? item.category : matchingGroups[groupIndex]});
  }
  return ranked.sort((a,b) => b.score-a.score || a.item.price-b.item.price || a.item.name.localeCompare(b.item.name));
}

/** Selects an actual, budgeted offer per relevant product group for the room plan. */
export function recommendRoom(catalog, message, budget, currency, roomType) {
  const query = normalize(message);
  const specific = requested(query);
  const limit = Math.min(budget, budgetFrom(message) ?? budget);
  if (!specific.length && unsupported.test(query) && !roomDesign.test(query)) return [];
  const roomGroups = defaults[roomType] ?? defaults["living room"];
  const matchingGroups = specific.length && !roomDesign.test(query) ? specific : [...new Set([...specific,...roomGroups])];
  const ranked = rankItems(catalog,query,currency,limit,matchingGroups);
  const items = [], picked = new Set();
  let remaining = limit;
  for (const {item,group} of ranked) {
    if (item.price > remaining || picked.has(group) || items.some(selected=>selected.id===item.id)) continue;
    picked.add(group);
    items.push(item);
    remaining -= item.price;
    if (items.length >= 6) break;
  }
  return items;
}

/** Answers shopping questions with catalog matches and retains category and price context between turns. */
export function searchConversation(catalog, message, currency, budget, previous = {}) {
  const query = normalize(message);
  const groupMatches = requested(query);
  const followsUp = cheaper.test(query) || budgetFrom(message) !== null || /\b(?:more|same|other|instead|ones)\b|بديل|غيره|خيارات اخرى/u.test(query);
  const missing = !groupMatches.length && unsupported.test(query);
  const activeGroups = groupMatches.length ? groupMatches : followsUp ? previous.groups ?? [] : [];
  const previousCap = followsUp ? previous.cap ?? budget : budget;
  const cheaperCap = cheaper.test(query) && Number.isSafeInteger(previous.cheapest) ? previous.cheapest - 1 : budget;
  const cap = Math.min(budget, cheaperCap, budgetFrom(message) ?? previousCap);
  const search = activeGroups.length || !followsUp ? query : normalize(previous.search ?? message);
  const matches = missing ? [] : rankItems(catalog,search,currency,cap,activeGroups);
  const results = [];
  const seen = new Set();
  for (const {item,score} of matches) {
    if ((!activeGroups.length && score <= 1 && !followsUp) || seen.has(item.id)) continue;
    seen.add(item.id);
    results.push(item);
    if (results.length >= 6) break;
  }
  return { results, missing, context:{groups:activeGroups,cap,search,cheapest:results.length ? Math.min(...results.map(item=>item.price)) : null} };
}
