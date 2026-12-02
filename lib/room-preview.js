import {join} from "node:path";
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

async function productPhoto(url) {
  const stored=imageCache.get(url);
  if (stored?.expires>Date.now()) return stored.result;
  const result = fetchMerchantImage(url).then(async source=>{
    const cutout=await cutOutProduct(source).catch(()=>null);
    return {source,cutout};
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

/** Composite verified product photos into the uploaded room, retaining unplaced photo references separately. */
export async function createRoomPreview(room,items) {
  const base=await sharp(room,resizeOptions).rotate().resize(1000,750,{fit:"inside"}).flatten({background:"#eee6d7"}).png().toBuffer({resolveWithObject:true});
  const {width,height}=base.info;
  const assets=await Promise.all(items.map(async item=>{
    try {return {...await productPhoto(item.image),item};} catch {return {item};}
  }));
  const placeable=assets.filter(asset=>asset.cutout);
  const references=assets.filter(asset=>asset.source && !asset.cutout);
  if (!placeable.length && !references.length) return null;

  const layers=[{input:base.data,top:0,left:0}];
  const seen={};
  const plan=await Promise.all(placeable.map(async ({item,cutout})=>{
    const spot=layout(item,seen,width,height);
    const output=await sharp(cutout.data).resize(spot.w,spot.h,{fit:"inside"}).png().toBuffer({resolveWithObject:true});
    return {...spot,output};
  }));
  for (const [above,under] of [["tableLamp","side"],["accent","coffee"]]) {
    const baseItem=plan.find(spot=>spot.role===under);
    for (const spot of plan.filter(item=>item.role===above)) {
      if (baseItem) {
        spot.x=baseItem.x;
        spot.bottom=baseItem.bottom-Math.round(baseItem.output.info.height*.76);
      } else {
        spot.bottom=Math.round(height*.9);
      }
    }
  }
  for (const spot of plan.sort((a,b)=>a.bottom-b.bottom)) {
    const {output}=spot;
    const left=Math.max(0,Math.min(width-output.info.width,spot.x-Math.round(output.info.width/2)));
    const top=Math.max(0,spot.bottom-output.info.height);
    if (placedOnFloor.has(spot.role)) {
      const shadowHeight=Math.max(8,Math.round(height*.036));
      layers.push({input:shadow(output.info.width,shadowHeight),left,top:Math.min(height-shadowHeight,spot.bottom-Math.round(shadowHeight/2))});
    }
    layers.push({input:output.data,left,top});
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
    .composite(layers).webp({quality:87}).toBuffer();
  return {image:`data:image/webp;base64,${output.toString("base64")}`,placed:placeable.length,referenced:references.length};
}
