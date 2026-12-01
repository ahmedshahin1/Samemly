import {test} from "node:test";
import assert from "node:assert/strict";
import {importCatalog,offers,parsePrice,recommend,subtotal,template} from "../lib/catalog.js";
import {guidedPlan} from "../lib/planner.js";
const chair = "Fixture,chair,Oak Chair,chairs,EGP,700,in_stock,https://example.com/chair,";
const lamp = "Fixture,lamp,Paper Lamp,lamps,EGP,200.50,in_stock,https://example.com/lamp,,,,,";
test("keeps exact costs and accepts only explicitly priced variants",()=>{
  const list=importCatalog(template+chair+",natural,Natural,650.05,in_stock\r\n"+chair+",black,Black,,in_stock\r\n"+lamp);
  assert.equal(parsePrice("0.05"),5);
  assert.equal(parsePrice("5.005"),null);
  assert.equal(offers(list[0]).length,1);
  assert.equal(subtotal(recommend(list,"Oak Chair",90_000,"EGP")),85055);
  assert.deepEqual(recommend(list,"Oak Chair",90_000,"USD"),[]);
});
test("rejects an invalid link and duplicate variants",()=>{
  assert.throws(()=>importCatalog(template+lamp.replace("https://example.com/lamp","http://localhost/item")),/HTTPS/);
  assert.throws(()=>importCatalog(template+chair+",natural,Natural,650,in_stock\r\n"+chair+",natural,Natural,650,in_stock"),/Duplicate/);
});
test("labels Arabic guided output",()=>{
  const plan=guidedPlan({brief:"غرفة هادئة",style:"modern",locale:"ar"});
  assert.equal(plan.source,"guided");
  assert.match(plan.summary,/غرفة هادئة/);
});
