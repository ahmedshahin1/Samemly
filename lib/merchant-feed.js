import snapshot from "../data/shaheen-farouk.json" with {type:"json"};
import { fetchMerchantCatalog } from "./store-api.js";

const refreshEvery = 6 * 60 * 60 * 1000;
const retryAfter = 5 * 60 * 1000;
let current = {...snapshot, source:"snapshot"};
let refresh;
let nextCheck = 0;

export function merchantFeed() {
  if (!refresh && Date.now() >= nextCheck) {
    refresh = fetchMerchantCatalog().then(data => {
      current = {...data, source:"live"};
      nextCheck = Date.now() + refreshEvery;
    }).catch(() => {
      nextCheck = Date.now() + retryAfter;
    }).finally(() => { refresh = undefined; });
  }
  return {...current, refreshing:Boolean(refresh)};
}
