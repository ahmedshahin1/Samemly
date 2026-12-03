import {test} from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import {cutOutProduct,decodeRoom,createRoomPreview} from "../lib/room-preview.js";

test("preserves native transparency and crops a product instead of inventing pixels",async()=>{
  const width=100,height=80,data=Buffer.alloc(width*height*4);
  for (let y=20;y<70;y++) for (let x=25;x<75;x++) {
    const i=(y*width+x)*4;
    data[i]=145; data[i+1]=105; data[i+2]=70; data[i+3]=255;
  }
  const png=await sharp(data,{raw:{width,height,channels:4}}).png().toBuffer();
  const result=await cutOutProduct(png);
  assert.equal(result.info.width,50);
  assert.equal(result.info.height,50);
  assert.deepEqual(await decodeRoom(`data:image/png;base64,${png.toString("base64")}`),png);
});
test("does not claim a generated preview when there are no usable merchant photos",async()=>{
  const room=await sharp({create:{width:384,height:256,channels:3,background:"#e5dccc"}}).png().toBuffer();
  assert.equal(await createRoomPreview(room,[]),null);
  assert.equal(await createRoomPreview(room,[{image:"https://example.com/room.jpg"}]),null);
  assert.throws(()=>decodeRoom("data:image/svg+xml;base64,AAAA"),/room image/);
});

test("checks final occlusion instead of counting layers that were only created",async()=>{
  const {layerVisibility}=await import("../lib/room-preview.js");
  const layer=(key,left)=>({key,left,top:0,width:4,height:4,alpha:Buffer.alloc(16,255)});
  const composite=layerVisibility([layer("covered",0),layer("front",0),layer("off-canvas",8)],8,8);
  assert.equal(composite.get("covered").visible,0);
  assert.equal(composite.get("front").visible,16);
  assert.equal(composite.get("off-canvas").visible,0);
});
