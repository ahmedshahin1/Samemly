import {join} from "node:path";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import sharp from "sharp";
import {env,InferenceSession,Tensor} from "onnxruntime-web";
import {fetchMerchantImage} from "./store-api.js";

const side = 320;
const pixels = side * side;
const means = [.485,.456,.406];
const deviations = [.229,.224,.225];
const resizeOptions = {limitInputPixels:12_000_000};
const imageCache = new Map();
let model;
env.wasm.numThreads = 1;

export function decodeRoom(photo) {
  const match = /^data:image\/(?:png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(photo ?? "");
  if (!match) throw new Error("Expected a JPEG, PNG or WebP room image.");
  return Buffer.from(match[1],"base64");
}

async function getModel() {
  model ??= readFile(join(process.cwd(),"models","u2netp.onnx"))
    .then(bytes=>InferenceSession.create(new Uint8Array(bytes),{executionProviders:["wasm"]}))
    .catch(error=>{model=undefined;throw error;});
  return model;
}

/** Retain the exact RGB pixels of the merchant photo using the bundled foreground mask. */
export async function cutOutProduct(source) {
  const original = await sharp(source,resizeOptions).rotate().resize(768,768,{fit:"inside",withoutEnlargement:true}).png().toBuffer();
  const rgba = await sharp(original).toColourspace("srgb").ensureAlpha().raw().toBuffer({resolveWithObject:true});
  let alreadyTransparent = 0;
  for (let i=3;i<rgba.data.length;i+=4) if (rgba.data[i]<32) alreadyTransparent++;
  if (alreadyTransparent > rgba.info.width*rgba.info.height*.08) {
    return cropToForeground(rgba.data,rgba.info.width,rgba.info.height);
  }

  const resized = await sharp(original).resize(side,side,{fit:"fill"}).removeAlpha().toColourspace("srgb").raw().toBuffer();
  const tensor = new Float32Array(pixels*3);
  let peak = 1;
  for (const value of resized) if (value>peak) peak=value;
  for (let c=0;c<3;c++) {
    for (let i=0;i<pixels;i++) tensor[c*pixels+i]=(resized[i*3+c]/peak-means[c])/deviations[c];
  }

  const session = await getModel();
  const output = await session.run({[session.inputNames[0]]:new Tensor("float32",tensor,[1,3,side,side])});
  const mask = output[session.outputNames[0]].data;
  let low = 1, high = 0;
  for (const value of mask) {if (value<low) low=value;if (value>high) high=value;}
  if (high-low<.15) return null;
  const alpha = Buffer.alloc(pixels);
  for (let i=0;i<pixels;i++) {
    const confidence=(mask[i]-low)/(high-low);
    alpha[i]=Math.round(255*Math.min(1,Math.max(0,(confidence-.28)/.54)));
  }
  const resizedMask = await sharp(alpha,{raw:{width:side,height:side,channels:1}})
    .resize(rgba.info.width,rgba.info.height,{fit:"fill"}).greyscale().raw().toBuffer();
  for (let i=0;i<resizedMask.length;i++) rgba.data[i*4+3]=resizedMask[i];
  return cropToForeground(rgba.data,rgba.info.width,rgba.info.height);
}

async function cropToForeground(pixels,width,height) {
  let left=width, right=-1, top=height, bottom=-1, area=0;
  for (let y=0;y<height;y++) for (let x=0;x<width;x++) {
    if (pixels[(y*width+x)*4+3]<32) continue;
    area++;
    left=Math.min(left,x); right=Math.max(right,x);
    top=Math.min(top,y); bottom=Math.max(bottom,y);
  }
  if (area<width*height*.015 || area>width*height*.91) return null;
  return sharp(pixels,{raw:{width,height,channels:4}}).extract({left,top,width:right-left+1,height:bottom-top+1}).png().toBuffer({resolveWithObject:true});
}

// Store photos with multiple subjects need a subject-specific crop or silhouette.
// Apply traced masks only to the exact source pixels they were drawn against.
const productPhotos = new Map([
  ["2026/09/Caleta-Coffee-Table-600x600.png", {
    hash:"8deba4b8832ddd37acb8036e915e4395fd099f26b0e658691621bd3761ff0549",
    contour:"M 151 340 C 128 306 202 257 290 252 C 364 244 399 259 411 293 C 439 342 402 430 349 462 C 308 488 241 499 192 476 C 151 457 129 405 128 373 Q 127 352 151 340 Z",
  }],
  ["2026/01/Modern-Side-Chair-600x600.webp", {
    hash:"3cdfb45bc13044530a210e33cf9d5bdfec9a25fc7b2bcbc55d6bb80c4e7391f7",
    contour:"M 228 420 C 228 393 259 375 294 375 C 346 373 394 394 398 426 L 389 523 C 388 553 362 576 326 583 C 284 592 236 571 230 544 Z",
  }],
  ["2026/01/ChatGPT-Image-Jan-22-2026-09_51_30-AM-600x600.png", {crop:[.475,.34,.49,.6]}],
  ["2025/10/Cleon-Coffee-Table-1-600x600.webp", {
    hash:"e4b06e547015b3b81fec471f32a0f4ab48017ad05962aa4beb9cd042ed2927a2",
    contour:"M 88 346 C 87 310 165 283 232 280 C 286 273 315 275 359 284 C 433 286 514 316 514 345 C 516 368 493 386 447 398 L 432 471 C 427 504 373 524 305 525 C 232 525 168 500 162 472 L 159 405 C 118 395 87 375 88 346 Z",
  }],
  ["2026/01/Montara-Floor-Lamp-600x600.webp", {
    fullPhoto:true,hash:"69830aa83bbe4b862d211bbff296c9880b28ef56e43e09ad12fb17eed75a0b3e",viewBox:"0 0 512 768",
    contour:"M 211 127 Q 219 122 271 118 Q 292 102 315 118 Q 358 119 377 126 L 377 183 Q 366 188 306 189 C 324 302 340 478 350 628 Q 352 641 334 646 Q 316 652 279 652 Q 245 649 235 642 C 248 478 265 305 283 189 Q 229 189 211 184 Z",
  }],
]);

export const productKey = item => `${item.id}/${item.variantId ?? ""}`;
export const imageData = (bytes,format="webp") => `data:image/${format};base64,${bytes.toString("base64")}`;
export const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const clamp = (n,min,max) => Math.min(max,Math.max(min,n));

async function productPhoto(url) {
  const stored=imageCache.get(url);
  if (stored?.expires>Date.now()) return stored.result;
  const path=URL.parse(url ?? "")?.pathname.replace(/^\/wp-content\/uploads\//,"");
  const treatment=productPhotos.get(path);
  const fullPhoto=treatment?.fullPhoto ? url.replace(/-600x600(?=\.)/,"") : url;
  const result = fetchMerchantImage(fullPhoto).then(async photo=>({...photo,photoUrl:fullPhoto})).catch(error=>{
    if (fullPhoto===url) throw error;
    return fetchMerchantImage(url).then(photo=>({...photo,photoUrl:url}));
  }).then(async ({bytes,status,contentType,photoUrl})=>{
    const meta=await sharp(bytes,resizeOptions).metadata();
    const hash=digest(bytes);
    const crop=treatment?.fullPhoto && photoUrl===url ? null : treatment?.crop;
    let source=bytes;
    if (crop) {
      const [x,y,w,h]=crop;
      const left=Math.floor(x*meta.width), top=Math.floor(y*meta.height);
      source=await sharp(bytes,resizeOptions).extract({
        left,top,width:Math.min(meta.width-left,Math.round(w*meta.width)),
        height:Math.min(meta.height-top,Math.round(h*meta.height)),
      }).png().toBuffer();
    }
    const contour=treatment?.hash===hash ? treatment.contour : null;
    if(contour) {
      const mask=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${meta.width}" height="${meta.height}" viewBox="${treatment.viewBox ?? "0 0 600 600"}"><path d="${contour}" fill="white"/></svg>`);
      source=await sharp(bytes,resizeOptions).ensureAlpha().composite([{input:mask,blend:"dest-in"}]).png().toBuffer();
    }
    const cutout=await cutOutProduct(source).catch(()=>null);
    return {source,cutout,download:{status,contentType,photoUrl,bytes:bytes.length,width:meta.width,height:meta.height,
      format:meta.format,sha256:hash,crop,silhouette:Boolean(contour)}};
  }).catch(error=>{imageCache.delete(url);throw error;});
  if (imageCache.size>=48) imageCache.delete(imageCache.keys().next().value);
  imageCache.set(url,{result,expires:Date.now()+60*60*1000});
  return result;
}

function roleFor(item) {
  const tags = item.tags ?? [];
  if (tags.includes("coffee-table")) return "coffee";
  if (tags.includes("side-table")) return "side";
  if (tags.includes("dining-table") || tags.includes("tables")) return "table";
  if (tags.includes("stand-lamp")) return "floorLamp";
  if (tags.includes("table-lamp")) return "tableLamp";
  if (tags.includes("wall-lights") || tags.includes("wall-art") || /mirror/i.test(item.name)) return "wall";
  if (tags.includes("pendant-lights")) return "ceiling";
  if (tags.includes("chairs") || tags.includes("bench") || /chair|bench/i.test(item.name)) return "seat";
  if (tags.includes("planters-pots")) return "planter";
  return "accent";
}

const anchors = {
  coffee:[.52,.95,.36,.23], side:[.23,.90,.20,.24], table:[.49,.89,.43,.33],
  floorLamp:[.15,.87,.16,.43], tableLamp:[.23,.75,.105,.21], wall:[.60,.49,.21,.22],
  ceiling:[.53,.35,.23,.23], seat:[.75,.91,.26,.33], planter:[.89,.93,.15,.24],
  accent:[.52,.82,.085,.12],
};
const placedOnFloor = new Set(["coffee","side","table","floorLamp","seat","planter"]);
function layout(item,seen,width,height) {
  const role=roleFor(item);
  let [x,bottom,w,h]=anchors[role];
  const count=seen[role] ?? 0;
  seen[role]=count+1;
  if (count) x=Math.max(.16,Math.min(.86,x+(count%2 ? -.2 : .2)*Math.ceil(count/2)));
  return {role,x:Math.round(x*width),bottom:Math.round(bottom*height),w:Math.max(1,Math.round(w*width)),h:Math.max(1,Math.round(h*height))};
}

function shadow(width,height) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs><radialGradient id="s"><stop stop-color="#1b1812" stop-opacity=".34"/><stop offset="1" stop-color="#1b1812" stop-opacity="0"/></radialGradient></defs><ellipse cx="${width/2}" cy="${height/2}" rx="${width/2}" ry="${height/2}" fill="url(#s)"/></svg>`);
}

/** Measure surviving alpha pixels after all later foreground layers cover them. */
export function layerVisibility(layers,width,height) {
  const coverage=new Uint8Array(width*height);
  const checks=new Map();
  for (const layer of [...layers].reverse()) {
    let foreground=0,visible=0;
    for (let y=0;y<layer.height;y++) for (let x=0;x<layer.width;x++) {
      const alpha=layer.alpha[y*layer.width+x];
      if (alpha<48) continue;
      foreground++;
      const row=layer.top+y, column=layer.left+x;
      if (row<0 || row>=height || column<0 || column>=width) continue;
      const i=row*width+column;
      if (coverage[i]<192) visible++;
      coverage[i]=255-Math.round(((255-coverage[i])*(255-alpha))/255);
    }
    checks.set(layer.key,{foreground,visible,visibleShare:foreground ? visible/foreground : 0});
  }
  return checks;
}
const visibleEnough = check => check?.visible >= 50 && check.visibleShare >= .28;

async function resizeLayer(asset,spot,width,height,override) {
  const maxWidth = override ? Math.max(1,Math.round(override.width*width)) : spot.w;
  const maxHeight = override ? height : spot.h;
  const output=await sharp(asset.cutout.data).resize(maxWidth,maxHeight,{fit:"inside"}).png().toBuffer({resolveWithObject:true});
  const {width:w,height:h}=output.info;
  const left=clamp(override ? Math.round(override.x*width) : spot.x-Math.round(w/2),0,width-w);
  const top=clamp(override ? Math.round(override.y*height) : spot.bottom-h,0,height-h);
  const alpha=await sharp(output.data).ensureAlpha().extractChannel("alpha").raw().toBuffer();
  return {key:productKey(asset.item),item:asset.item,role:spot.role,asset,output:output.data,alpha,left,top,width:w,height:h,overridden:Boolean(override)};
}

/** Build editable layers and export a local composite from exactly the same layout. */
export async function createRoomPreview(room,items,{overrides=[],trace=[]}={}) {
  const base=await sharp(room,resizeOptions).rotate().resize(1000,750,{fit:"inside"}).flatten({background:"#eee6d7"}).png().toBuffer({resolveWithObject:true});
  const {width,height}=base.info;
  const assets=await Promise.all(items.map(async item=>{
    try {
      const photo=await productPhoto(item.image);
      trace.push({step:"merchant-photo",productKey:productKey(item),name:item.name,url:item.image,...photo.download});
      return {...photo,item};
    } catch(error) {
      trace.push({step:"merchant-photo-unavailable",productKey:productKey(item),name:item.name,url:item.image,
        status:error.status,contentType:error.contentType,reason:error.message});
      return {item};
    }
  }));
  const placeable=assets.filter(asset=>asset.cutout);
  const references=assets.filter(asset=>asset.source && !asset.cutout);
  if (!placeable.length && !references.length) {
    const checks=items.map(item=>({key:productKey(item),name:item.name,status:"missing",reason:"photo-unavailable"}));
    trace.push({step:"local-render-check",checks});
    return null;
  }

  const seen={};
  const manual=new Map(overrides.map(override=>[`${override.id}/${override.variantId ?? ""}`,override]));
  const plan=await Promise.all(placeable.map(asset=>
    resizeLayer(asset,layout(asset.item,seen,width,height),width,height,manual.get(productKey(asset.item)))));
  for (const [above,under] of [["tableLamp","side"],["accent","coffee"]]) {
    const baseItem=plan.find(spot=>spot.role===under);
    if (!baseItem) continue;
    for (const spot of plan.filter(item=>item.role===above && !item.overridden)) {
      spot.left=clamp(baseItem.left+Math.round((baseItem.width-spot.width)/2),0,width-spot.width);
      spot.top=clamp(baseItem.top+Math.round(baseItem.height*.23)-spot.height,0,height-spot.height);
    }
  }

  plan.sort((a,b)=>a.top+a.height-(b.top+b.height));
  let checks=layerVisibility(plan,width,height);
  // One conservative recovery for a hidden automatic placement. Manual placement stays authored.
  const hidden=plan.filter(layer=>!layer.overridden && !visibleEnough(checks.get(layer.key)));
  if (hidden.length) {
    const moved=[];
    for (const spot of hidden) {
      const others=plan.filter(layer=>layer!==spot);
      const xSteps=[.08,.32,.53,.75,.92];
      let best, score=-Infinity;
      for (const x of xSteps) {
        const left=clamp(Math.round(x*width-spot.width/2),0,width-spot.width);
        const top=clamp(spot.top,0,height-spot.height);
        const trial={...spot,left,top};
        const result=layerVisibility([...others,trial].sort((a,b)=>a.top+a.height-(b.top+b.height)),width,height);
        const visible=result.get(spot.key)?.visibleShare ?? 0;
        const loss=others.reduce((count,layer)=>count+Number(visibleEnough(checks.get(layer.key))&&!visibleEnough(result.get(layer.key))),0);
        const quality=visible-loss*2-Math.abs(left-spot.left)/width*.1;
        if (quality>score) {score=quality;best=trial;}
      }
      if(best && score>.28){spot.left=best.left;spot.top=best.top;moved.push(spot.key);}
    }
    plan.sort((a,b)=>a.top+a.height-(b.top+b.height));
    checks=layerVisibility(plan,width,height);
    trace.push({step:"local-placement-retry",products:hidden.map(layer=>layer.key),moved});
  }

  const layers=[{input:base.data,top:0,left:0}];
  for (const spot of plan) {
    const bottom=spot.top+spot.height;
    if (placedOnFloor.has(spot.role)) {
      const shadowHeight=Math.max(8,Math.round(height*.036));
      layers.push({input:shadow(spot.width,shadowHeight),left:spot.left,top:Math.min(height-shadowHeight,bottom-Math.round(shadowHeight/2))});
    }
    layers.push({input:spot.output,left:spot.left,top:spot.top});
  }

  const strip=references.length ? Math.max(46,Math.min(125,Math.floor(width/references.length)-12)) : 0;
  const gap=8;
  for (const [index,{source}] of references.entries()) {
    const size=Math.min(strip,Math.floor((width-gap*(references.length+1))/references.length));
    if (size<12) break;
    const tile=await sharp(source,resizeOptions).rotate().resize(size,size,{fit:"contain",background:"#f5f1e7"}).png().toBuffer();
    layers.push({input:tile,top:height+gap,left:gap+index*(size+gap)});
  }
  const output=await sharp({create:{width,height:height+(strip ? strip+gap*2 : 0),channels:3,background:"#eae5da"}})
    .composite(layers).webp({quality:89}).toBuffer();

  const results=assets.map(asset=>{
    const key=productKey(asset.item);
    const check=checks.get(key);
    return {key,name:asset.item.name,status:visibleEnough(check) ? "visible" : "missing",
      reason:!asset.source ? "photo-unavailable" : !asset.cutout ? "unplaced-reference" : visibleEnough(check) ? null : "obscured",
      ...check};
  });
  trace.push({step:"local-render-check",dimensions:{width,height},stack:plan.map(spot=>{
    const {key,left,top,width,height}=spot;
    return {key,left,top,width,height};
  }),checks:results});
  const editable=await Promise.all(plan.map(async spot=>({
    id:spot.item.id, variantId:spot.item.variantId, name:spot.item.name,
    image:imageData(await sharp(spot.asset.cutout.data).webp({quality:85}).toBuffer()),
    x:spot.left/width, y:spot.top/height, width:spot.width/width, height:spot.height/height,
  })));
  return {image:imageData(output),placed:results.filter(item=>item.status==="visible").length,referenced:references.length,
    checks:results,layout:{width,height,layers:editable},assets};
}
