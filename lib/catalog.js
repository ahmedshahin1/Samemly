import Papa from "papaparse";

const currencies = new Set(["EGP", "USD", "EUR"]);
export const template = "merchant,external_id,name,category,currency,price,availability,product_url,image_url,variant_id,variant_name,variant_price,variant_availability\r\n";
export function parsePrice(raw) {
  const match = /^(\d{1,8})(?:\.(\d{1,2}))?$/.exec(String(raw ?? "").trim());
  return match ? Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0")) : null;
}
export function money(amount, currency, locale) {
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(amount / 100);
}
function url(value) {
  const parsed = URL.parse(value);
  if (!parsed || parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port ||
      !parsed.hostname.includes(".") || /^[\d.]+$/.test(parsed.hostname) || /\.(local|localhost|internal)$/i.test(parsed.hostname)) {
    throw new Error("Product and image links require public HTTPS URLs.");
  }
  return parsed.href;
}
export function importCatalog(csv) {
  if (csv.length > 500_000) throw new Error("CSV files can be up to 500 KB.");
  const report = Papa.parse(csv, { header: true, skipEmptyLines: "greedy", transform: value => value.trim() });
  if (report.errors.length) throw new Error(report.errors[0].message);
  if (!report.data.length || report.data.length > 500) throw new Error("Include 1–500 rows.");
  const products = new Map();
  for (const [index, row] of report.data.entries()) {
    try {
      const { merchant, external_id, name, category, currency } = row;
      if (![merchant, external_id, name, category].every(value => value && value.length <= 200) || !currencies.has(currency)) {
        throw new Error("Include merchant, external_id, name, category, and EGP, USD or EUR.");
      }
      const price = parsePrice(row.price);
      if (row.price && price === null) throw new Error("Use a decimal price with up to two decimal places.");
      const id = JSON.stringify([merchant.toLowerCase(), external_id.toLowerCase()]);
      const product = {
        id, merchant, name, category, currency, price,
        available: stock(row.availability), link: url(row.product_url),
        image: row.image_url ? url(row.image_url) : null,
      };
      const existing = products.get(id);
      if (existing && JSON.stringify(existing.product) !== JSON.stringify(product)) throw new Error("Repeat the same product details on each variant row.");
      const entry = existing ?? { product, variants: [] };
      if (row.variant_id) {
        const variantPrice = parsePrice(row.variant_price);
        if (row.variant_price && variantPrice === null) throw new Error("Invalid variant price.");
        if (entry.variants.some(v => v.id === row.variant_id)) throw new Error("Duplicate variant ID.");
        entry.variants.push({ id:row.variant_id, name:row.variant_name || row.variant_id, price:variantPrice, available:stock(row.variant_availability) });
      } else if (existing || row.variant_name || row.variant_price || row.variant_availability) {
        throw new Error("Use a unique variant ID on variant rows.");
      }
      products.set(id, entry);
    } catch (error) {
      throw new Error(`Row ${index + 2}: ${error.message}`);
    }
  }
  return [...products.values()];
}
function stock(value) {
  if (value && !["unknown", "in_stock", "out_of_stock"].includes(value)) throw new Error("Availability must be in_stock, out_of_stock or unknown.");
  return value || "unknown";
}
export function offers({product, variants}) {
  if (product.available === "out_of_stock") return [];
  const choices = variants.length || product.type === "variable" ? variants
    : [{ id:null, name:null, price:product.price, available:product.available }];
  return choices.filter(v => ["in_stock","on_backorder"].includes(v.available) && Number.isSafeInteger(v.price) && v.price >= 0)
    .map(v => ({...product, price:v.price, available:v.available, variant:v.name, variantId:v.id,
      link:v.link ?? product.link, image:v.image ?? product.image}));
}
export const subtotal = items => items.reduce((sum, item) => sum + item.price, 0);
export function recommend(catalog, request, budget, currency) {
  const candidates = catalog.flatMap(offers).filter(p => p.currency === currency);
  const relevant = item => [item.category, item.name, item.variant].filter(Boolean).some(value => request.toLowerCase().includes(value.toLowerCase()));
  candidates.sort((a, b) => Number(relevant(b)) - Number(relevant(a)) || a.price - b.price);
  const selected = [];
  const categories = new Set();
  let remaining = budget;
  for (const option of candidates) {
    const category = option.category.toLowerCase();
    if (option.price > remaining || categories.has(category)) continue;
    selected.push(option);
    categories.add(category);
    remaining -= option.price;
    if (selected.length === 6) break;
  }
  return selected;
}
