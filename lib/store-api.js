import {EnvHttpProxyAgent} from "undici";
import { merchantWebsite, normalizeCatalog } from "./merchant.js";

const fields = "id,parent,name,type,variation,permalink,prices,images,categories,variations,is_purchasable,is_in_stock,is_on_backorder,is_password_protected";
const pageSize = 100;
const maxPages = 20;
// Use configured system proxy variables only for merchant requests.
const dispatcher = new EnvHttpProxyAgent();

async function fetchPage(filters, page) {
  const url = new URL("/wp-json/wc/store/v1/products", merchantWebsite);
  url.search = new URLSearchParams({
    per_page:String(pageSize), page:String(page), orderby:"id", order:"asc", currency:"EGP", _fields:fields, ...filters,
  });
  const response = await fetch(url, {
    dispatcher, headers:{accept:"application/json"}, cache:"no-store", redirect:"error", signal:AbortSignal.timeout(22_000),
  });
  if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) {
    throw new Error(`Merchant Store API returned HTTP ${response.status}.`);
  }
  const rows = await response.json();
  if (!Array.isArray(rows) || rows.length > pageSize) throw new Error("Unexpected merchant catalog response.");
  const pages = Number(response.headers.get("x-wp-totalpages"));
  if (!Number.isInteger(pages) || pages < 1 || pages > maxPages) throw new Error("Unexpected merchant catalog pagination.");
  return {rows,pages};
}

async function collection(filters) {
  const first = await fetchPage(filters,1);
  const all = [...first.rows];
  // Fetch in pairs to limit concurrent requests and avoid per-product lookups.
  for (let page = 2; page <= first.pages; page += 2) {
    const numbers = page < first.pages ? [page,page+1] : [page];
    const results = await Promise.all(numbers.map(number => fetchPage(filters,number)));
    for (const result of results) all.push(...result.rows);
  }
  return all;
}

export async function fetchMerchantCatalog() {
  const [products, variations] = await Promise.all([
    collection({catalog_visibility:"catalog"}),
    collection({type:"variation"}),
  ]);
  if (![...products,...variations].some(entry => entry.prices?.currency_code === "EGP")) {
    throw new Error("The merchant did not return EGP prices.");
  }
  const entries = normalizeCatalog(products, variations);
  const hasPrices = entries.some(({product,variants}) => product.price !== null || variants.some(variant => variant.price !== null));
  if (!entries.length || !hasPrices) throw new Error("No priced merchant products were returned.");
  return {updatedAt:new Date().toISOString(), entries};
}

/** Retrieve a public merchant image using only a verified catalog URL. */
export async function fetchMerchantImage(value) {
  const url = URL.parse(value ?? "");
  if (!url || url.origin !== merchantWebsite || url.username || url.password || !url.pathname.startsWith("/wp-content/uploads/")) {
    throw new Error("Unsupported merchant image URL.");
  }
  const response = await fetch(url, {
    dispatcher, redirect:"error", signal:AbortSignal.timeout(10_000), cache:"no-store",
  });
  const details={status:response.status,contentType:response.headers.get("content-type")};
  const photoError=message=>Object.assign(new Error(message),details);
  if (!response.ok || !/^image\/(jpeg|png|webp|avif)(?:;|$)/i.test(details.contentType ?? "")) {
    throw photoError("Merchant photo unavailable.");
  }
  const reader = response.body?.getReader();
  if (!reader) throw photoError("Merchant photo was empty.");
  const parts = [];
  let size = 0;
  while (true) {
    const {value,done} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 3_000_000) {
      await reader.cancel();
      throw photoError("Merchant photo is too large.");
    }
    parts.push(value);
  }
  return {bytes:Buffer.concat(parts),...details};
}
