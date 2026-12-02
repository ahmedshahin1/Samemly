import { writeFile } from "node:fs/promises";
import { fetchMerchantCatalog } from "../lib/store-api.js";

const snapshot = await fetchMerchantCatalog();
await writeFile(new URL("../data/shaheen-farouk.json",import.meta.url), JSON.stringify(snapshot) + "\n");
console.log(`Saved ${snapshot.entries.length} merchant products and ${snapshot.entries.reduce((sum,entry) => sum + entry.variants.length, 0)} variants.`);
