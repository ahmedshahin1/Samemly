export const merchantName = "Shaheen Farouk Designs";
export const merchantWebsite = "https://shaheenfaroukdesigns.com";
export const catalogUrl = `${merchantWebsite}/shop/`;

const entities = { amp:"&", quot:'"', apos:"'", lt:"<", gt:">", nbsp:" ", ndash:"–", mdash:"—" };
function plain(value, max = 180) {
  return typeof value === "string" ? value.replace(/<[^>]*>/g, "").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, code) => {
    if (!code.startsWith("#")) return entities[code.toLowerCase()] ?? entity;
    const number = code[1].toLowerCase() === "x" ? Number.parseInt(code.slice(2), 16) : Number(code.slice(1));
    return number > 31 && number <= 0x10ffff ? String.fromCodePoint(number) : "";
  }).replace(/\s+/g, " ").trim().slice(0,max) : "";
}
function merchantLink(value) {
  const url = typeof value === "string" && URL.parse(value);
  return url?.origin === merchantWebsite && !url.username && !url.password ? url.href : null;
}
function imageOf(row) {
  const image = row.images?.[0];
  return merchantLink(image?.thumbnail) ?? merchantLink(image?.src);
}
function stock(row) {
  if (row.is_purchasable !== true) return "unknown";
  if (row.is_on_backorder === true) return "on_backorder";
  return row.is_in_stock === true ? "in_stock" : row.is_in_stock === false ? "out_of_stock" : "unknown";
}

/** Converts the store's reported minor precision to the app's two-decimal EGP amounts. */
export function storePrice(prices) {
  const precision = prices?.currency_minor_unit;
  const raw = prices?.price;
  if (prices?.currency_code !== "EGP" || ![0,1,2].includes(precision) ||
      typeof raw !== "string" || !/^\d{1,12}$/.test(raw)) return null;
  const price = Number(raw) * 10 ** (2 - precision);
  return Number.isSafeInteger(price) && price > 0 ? price : null;
}

/** Retain public product facts and original links. A variable parent's price is never a selectable offer. */
export function normalizeCatalog(parents, variants) {
  const byParent = new Map();
  for (const row of variants) {
    if (row.type !== "variation" || row.is_password_protected ||
        !Number.isSafeInteger(row.id) || !Number.isSafeInteger(row.parent)) continue;
    const group = byParent.get(row.parent) ?? new Map();
    group.set(row.id, {
      id:String(row.id), name:plain(row.variation) || plain(row.name),
      price:storePrice(row.prices), available:stock(row), link:merchantLink(row.permalink), image:imageOf(row),
    });
    byParent.set(row.parent, group);
  }
  const products = new Map();
  for (const row of parents) {
    if (!Number.isSafeInteger(row.id) || row.is_password_protected || !["simple","variable","grouped","external"].includes(row.type)) continue;
    const name = plain(row.name);
    const link = merchantLink(row.permalink);
    if (!name || !link) continue;
    const categories = (row.categories ?? []).filter(category => /^[a-z0-9-]+$/.test(category.slug ?? "")).map(category => ({
      slug:category.slug, name:plain(category.name,80),
    }));
    const deepest = row.categories?.reduce((best, category) =>
      (merchantLink(category.link)?.split("/").length ?? 0) >= (merchantLink(best?.link)?.split("/").length ?? 0) ? category : best, null);
    const variable = row.type === "variable";
    const matches = byParent.get(row.id);
    const options = variable ? [...new Set((row.variations ?? []).map(variation => variation.id))]
      .map(id => matches?.get(id)).filter(Boolean) : [];
    products.set(row.id, {
      product:{
        id:`sfd:${row.id}`, merchant:merchantName, name, category:plain(deepest?.name,80) || "Décor",
        tags:categories.map(category => category.slug), currency:"EGP", type:row.type,
        price:row.type === "simple" ? storePrice(row.prices) : null,
        available:stock(row), link, image:imageOf(row),
      },
      variants:options,
    });
  }
  return [...products.values()];
}
