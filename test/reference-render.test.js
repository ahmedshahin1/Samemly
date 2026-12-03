import {test} from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import {renderReferenceRoom,referenceEditForm,referencePrompt} from "../lib/reference-render.js";

const asset=async background=>sharp({create:{width:100,height:75,channels:3,background}}).jpeg().toBuffer();
const product=(number,name)=>({id:`sfd:${number}`,variantId:"1",name,variant:"Stone"});

test("puts the room first and preserves separately addressable product bytes",async ()=>{
  const room=await asset("white");
  const bytes=await asset("blue");
  const items=[{item:product(1,"Blue table"),bytes,layer:{x:.25,y:.52,width:.3,height:.2}}];
  const prompt=referencePrompt("modern living room",items,{clean:true});
  assert.match(prompt,/Blue table · Stone from input_image_1 \(image index 1, reference 2 in order\) at center 40% across and 62% down/);
  assert.match(prompt,/Remove existing furniture/);
  const request=await referenceEditForm(room,items,prompt);
  assert.deepEqual([...request.form.keys()],["prompt","width","height","input_image_0","input_image_1"]);
  assert.deepEqual(Buffer.from(await request.form.get("input_image_0").arrayBuffer()),room);
  assert.deepEqual(Buffer.from(await request.form.get("input_image_1").arrayBuffer()),bytes);
  assert.equal(request.images[1].key,"sfd:1/1");
});

test("splits four products across reference passes and retries only the missing item once",async t=>{
  const saved={plan:process.env.SAMEMLY_CF_FREE_PLAN,account:process.env.SAMEMLY_CF_ACCOUNT_ID,token:process.env.SAMEMLY_CF_TOKEN,fetch:globalThis.fetch};
  process.env.SAMEMLY_CF_FREE_PLAN="confirmed";
  process.env.SAMEMLY_CF_ACCOUNT_ID="a".repeat(32);
  process.env.SAMEMLY_CF_TOKEN="fixture-token";
  t.after(()=>{
    for(const [name,value] of [["SAMEMLY_CF_FREE_PLAN",saved.plan],["SAMEMLY_CF_ACCOUNT_ID",saved.account],["SAMEMLY_CF_TOKEN",saved.token]]) {
      if(value===undefined)delete process.env[name];else process.env[name]=value;
    }
    globalThis.fetch=saved.fetch;
  });
  const room=await asset("white");
  const names=["Blue table","Red lamp","Green chair","Yellow vase"];
  const assets=await Promise.all(names.map(async (name,i)=>({item:product(i+1,name),source:await asset(name.split(" ")[0].toLowerCase())})));
  const trace=[];
  let edits=0;
  globalThis.fetch=async (url,options)=>{
    const editor=String(url).endsWith("/flux-2-klein-4b");
    if(editor) {
      edits++;
      assert.ok(options.body instanceof FormData);
      return Response.json({success:true,result:{image:room.toString("base64")}});
    }
    const request=JSON.parse(options.body);
    const question=request.messages[0].content.find(part=>part.type==="text").text;
    return Response.json({success:true,result:{response:question.includes("Yellow vase") ? "NO" : "YES"}});
  };
  const result=await renderReferenceRoom(room,assets,{layers:[]},"modern living room",trace);
  assert.equal(edits,4);
  const requests=trace.filter(entry=>entry.step==="image-model-request");
  assert.deepEqual(requests.map(entry=>[entry.pass,entry.inputCount]),[["clean-room",1],["place-1",4],["place-2",2],["retry-1",2]]);
  assert.deepEqual(requests[3].images.slice(1).map(image=>image.key),["sfd:4/1"]);
  assert.equal(result.status,"warnings");
  assert.deepEqual(result.checks.filter(item=>item.status!=="visible").map(item=>item.name),["Yellow vase"]);
  assert.equal(trace.filter(entry=>entry.step==="vision-check").length,8);
});
