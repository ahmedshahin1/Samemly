import {test} from "node:test";
import assert from "node:assert/strict";
import snapshot from "../data/shaheen-farouk.json" with {type:"json"};
import {offers,subtotal} from "../lib/catalog.js";
import {merchantWebsite,normalizeCatalog,storePrice} from "../lib/merchant.js";
import {recommendRoom,searchConversation} from "../lib/shopping.js";

const price = (amount,precision=0,currency="EGP") => ({price:amount,currency_minor_unit:precision,currency_code:currency});
test("uses the precision and currency explicitly supplied by the merchant",()=>{
  assert.equal(storePrice(price("6305")),630_500);
  assert.equal(storePrice(price("630550",2)),630_550);
  assert.equal(storePrice(price("6305",2,"USD")),null);
  assert.equal(storePrice(price("0")),null);
  assert.equal(storePrice(price("2e4")),null);
});

test("uses valid linked variants, never a variable product's headline price",()=>{
  const parent = {
    id:8,type:"variable",name:"Coffee &amp; Side Table",permalink:merchantWebsite+"/shop/table/",
    prices:price("5100"),is_purchasable:true,is_in_stock:true,variations:[{id:10},{id:11}],
  };
  const variant = {
    parent:8,type:"variation",id:10,variation:"Finish: Sand",
    permalink:merchantWebsite+"/shop/table/?attribute_finish=sand",
    prices:price("7300"),is_purchasable:true,is_in_stock:true,is_on_backorder:true,
  };
  const withOptions = normalizeCatalog([parent],[variant,{...variant,id:11,prices:price("0")}])[0];
  assert.equal(withOptions.product.name,"Coffee & Side Table");
  assert.equal(offers(withOptions).length,1);
  assert.equal(offers(withOptions)[0].price,730_000);
  assert.equal(offers(withOptions)[0].available,"on_backorder");
  assert.match(offers(withOptions)[0].link,/attribute_finish=sand/);
  assert.deepEqual(offers(normalizeCatalog([parent],[])[0]),[]);
  assert.deepEqual(normalizeCatalog([{...parent,permalink:"https://example.com/table"}],[]),[]);
});

test("ships a populated merchant catalog with grounded priced options",()=>{
  assert.ok(snapshot.entries.length>100);
  const all = snapshot.entries.flatMap(offers);
  assert.ok(all.length>100);
  assert.ok(all.every(item=>item.currency==="EGP" && item.price>0 && new URL(item.link).origin===merchantWebsite));
  const items = recommendRoom(snapshot.entries,"Add a coffee table and a floor lamp",10_000_000,"EGP","living room");
  assert.equal(items.length,2);
  assert.ok(items.some(item=>item.tags.includes("coffee-table")));
  assert.ok(items.some(item=>item.tags.includes("stand-lamp")));
  assert.ok(subtotal(items)<=10_000_000);
  assert.deepEqual(recommendRoom(snapshot.entries,"Add a coffee table",10_000,"EGP","living room"),[]);
  assert.deepEqual(recommendRoom(snapshot.entries,"Add a coffee table",10_000_000,"USD","living room"),[]);
});

test("answers English and Arabic catalog questions and keeps category on follow-ups",()=>{
  const english = searchConversation(snapshot.entries,"coffee table under EGP 20,000","EGP",10_000_000);
  const arabic = searchConversation(snapshot.entries,"طاولة قهوة أقل من ٢٠٬٠٠٠ جنيه","EGP",10_000_000);
  assert.ok(english.results.length > 0);
  assert.deepEqual(arabic.results.map(item=>item.id),english.results.map(item=>item.id));
  assert.ok(english.results.every(item=>item.tags.includes("coffee-table") && item.price<=2_000_000));
  const follow = searchConversation(snapshot.entries,"under EGP 10,000","EGP",10_000_000,english.context);
  assert.ok(follow.results.length > 0);
  assert.ok(follow.results.every(item=>item.tags.includes("coffee-table") && item.price<=1_000_000));
  assert.equal(searchConversation(snapshot.entries,"Do you have sofas?","EGP",10_000_000).results.length,0);
});
