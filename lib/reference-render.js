import sharp from "sharp";
import {EnvHttpProxyAgent} from "undici";
import {digest,imageData,productKey} from "./room-preview.js";

const editor="@cf/black-forest-labs/flux-2-klein-4b";
const verifier="@cf/google/gemma-4-26b-a4b-it";
const dispatcher=new EnvHttpProxyAgent();
const productLimit=3; // Four image slots. The first always holds the room or the prior pass.

export function referenceRenderEnabled() {
  return process.env.SAMEMLY_CF_FREE_PLAN==="confirmed" &&
    /^[a-f0-9]{32}$/i.test(process.env.SAMEMLY_CF_ACCOUNT_ID ?? "") &&
    Boolean(process.env.SAMEMLY_CF_TOKEN?.trim());
}

export async function editedReference(bytes) {
  return sharp(bytes,{limitInputPixels:12_000_000}).rotate().resize(496,496,{fit:"inside"})
    .flatten({background:"#f4f0e7"}).jpeg({quality:90}).toBuffer();
}
const displayName = item => [item.name,item.variant].filter(Boolean).join(" · ");
const chunks = items => Array.from({length:Math.ceil(items.length/productLimit)},(_,i)=>items.slice(i*productLimit,(i+1)*productLimit));

export function referencePrompt(brief,items,{clean=false,retry=false}={}) {
  const order=items.map(({item,layer},i)=>{
    const location=layer
      ? `center ${Math.round((layer.x+layer.width/2)*100)}% across and ${Math.round((layer.y+layer.height/2)*100)}% down from the upper-left corner, with roughly ${Math.round(layer.width*100)}% of the image width`
      : "a suitable visible position at real-world scale";
    return `Place ${displayName(item)} from input_image_${i+1} (image index ${i+1}, reference ${i+2} in order) at ${location}. Match its exact visible silhouette, proportions, color, finish, and material. Give it realistic contact shadows and keep it visible.`;
  });
  return [
    "The first reference (input_image_0, image index 0) is the room to edit. Keep its walls, windows, doors, floor, lighting direction, perspective, framing, and camera angle.",
    clean ? "Remove existing furniture and movable decor. Preserve the architectural surfaces and fixtures." :
      "Preserve the earlier reference furnishings already in image 1. Change only what is needed for these new references.",
    ...order,
    retry ? "The products above were missing or altered in the previous image. Add these exact objects once each without replacing the verified objects." : "",
    "Render a photoreal interior without captions, labels, or pasted borders. Do not invent substitute furniture.",
    `Design brief: ${brief}`,
  ].filter(Boolean).join("\n");
}

export async function referenceEditForm(room,items,prompt) {
  const form=new FormData();
  form.set("prompt",prompt);
  const {width,height}=await sharp(room).metadata();
  form.set("width",String(Math.max(256,Math.round(width/16)*16)));
  form.set("height",String(Math.max(256,Math.round(height/16)*16)));
  const inputs=[{name:"room",bytes:room},...items.map(({item,bytes})=>({name:displayName(item),key:productKey(item),bytes}))];
  const images=[];
  for (const [i,{name,key,bytes}] of inputs.entries()) {
    const field=`input_image_${i}`;
    const metadata=await sharp(bytes).metadata();
    form.set(field,new Blob([new Uint8Array(bytes)],{type:"image/jpeg"}),`reference-${i+1}.jpg`);
    images.push({order:i+1,field,name,key,bytes:bytes.length,width:metadata.width,height:metadata.height,sha256:digest(bytes)});
  }
  return {form,images,width:Number(form.get("width")),height:Number(form.get("height"))};
}

async function workerCall(model,body) {
  const account=process.env.SAMEMLY_CF_ACCOUNT_ID;
  const headers={authorization:`Bearer ${process.env.SAMEMLY_CF_TOKEN}`};
  if (!(body instanceof FormData)) headers["content-type"]="application/json";
  const endpoint=`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`;
  const response=await fetch(endpoint,{
    method:"POST",headers,body:body instanceof FormData ? body : JSON.stringify(body),
    dispatcher,redirect:"error",signal:AbortSignal.timeout(70_000),cache:"no-store",
  });
  if (!response.ok) throw new Error(`Workers AI returned HTTP ${response.status}.`);
  const payload=await response.json();
  if (payload?.success===false || !payload?.result) throw new Error("Workers AI returned no result.");
  return payload.result;
}

async function checkPresence(room,{item,bytes},trace,attempt) {
  const reference=await sharp(bytes).resize(316,420,{fit:"contain",background:"#fff"}).png().toBuffer();
  const target=await sharp(room).resize(612,420,{fit:"contain",background:"#fff"}).png().toBuffer();
  const sheet=await sharp({create:{width:944,height:420,channels:3,background:"#aaa"}})
    .composite([{input:reference,left:0,top:0},{input:target,left:332,top:0}]).jpeg({quality:86}).toBuffer();
  const prompt=`The LEFT panel shows the exact merchant reference for ${displayName(item)}. The RIGHT panel shows the generated room. Is the same object clearly visible in the RIGHT panel with its distinctive silhouette, color, and material? Similar items are insufficient. Answer only YES, NO, or UNKNOWN (if obscured or uncertain).`;
  let status="unknown";
  let detail;
  try {
    const result=await workerCall(verifier,{messages:[{role:"user",content:[
      {type:"text",text:prompt},
      {type:"image_url",image_url:{url:imageData(sheet,"jpeg")}},
    ]}],max_completion_tokens:64,temperature:0});
    const answer=result.response ?? result.choices?.[0]?.message?.content;
    const verdict=typeof answer==="string" && /^\s*(yes|no|unknown)\b/i.exec(answer.trim())?.[1]?.toLowerCase();
    if(verdict==="yes") status="visible";
    if(verdict==="no") status="missing";
    if (!verdict) detail="Unrecognized vision response.";
  } catch(error) {
    detail=error.message;
  }
  const check={key:productKey(item),name:item.name,status,reason:status==="unknown" ? "vision-unconfirmed" : status==="missing" ? "vision-missing" : null};
  trace.push({step:"vision-check",model:verifier,attempt,productKey:check.key,comparisonImageSha256:digest(sheet),fullPrompt:prompt,status,detail});
  return check;
}

export async function renderReferenceRoom(room,assets,layout,brief,trace) {
  if (!referenceRenderEnabled()) {
    trace.push({step:"image-model",status:"not-configured",imagesSent:0,provider:"Cloudflare Workers AI"});
    return {status:"not-configured",image:null,checks:[]};
  }
  const refs=await Promise.all(assets.map(async asset=>({
    item:asset.item,
    layer:layout?.layers.find(layer=>productKey(layer)===productKey(asset.item)),
    bytes:asset.source ? await editedReference(asset.cutout?.data ?? asset.source).catch(()=>null) : null,
  })));
  const ready=refs.filter(ref=>ref.bytes);
  const unavailable=refs.filter(ref=>!ref.bytes).map(({item})=>({
    key:productKey(item),name:item.name,status:"missing",reason:"photo-unavailable",
  }));
  if (!ready.length) return {status:"unavailable",image:null,checks:unavailable};

  async function edit(room,items,{clean,retry,pass}) {
    const fullPrompt=referencePrompt(brief,items,{clean,retry});
    const input=await referenceEditForm(room,items,fullPrompt);
    trace.push({step:"image-model-request",provider:"Cloudflare Workers AI",model:editor,pass,retry,
      fullPrompt,inputCount:input.images.length,images:input.images,width:input.width,height:input.height});
    try {
      const result=await workerCall(editor,input.form);
      if (typeof result.image!=="string" || !/^[A-Za-z0-9+/=]+$/.test(result.image) || result.image.length>12_000_000) {
        throw new Error("Workers AI returned an invalid edited image.");
      }
      const output=Buffer.from(result.image,"base64");
      const metadata=await sharp(output,{limitInputPixels:12_000_000}).metadata();
      trace.push({step:"image-model-response",pass,sha256:digest(output),width:metadata.width,height:metadata.height});
      return output;
    } catch(error) {
      trace.push({step:"image-model-error",pass,reason:error.message});
      throw error;
    }
  }

  try {
    const batches=chunks(ready);
    let output=null;
    if (batches.length>1) output=await edit(await editedReference(room),[],{clean:true,retry:false,pass:"clean-room"});
    for (const [i,batch] of batches.entries()) {
      output=await edit(await editedReference(output ?? room),batch,{clean:batches.length===1,retry:false,pass:`place-${i+1}`});
    }
    let checks=await Promise.all(ready.map(ref=>checkPresence(output,ref,trace,1)));
    const rejected=ready.filter(ref=>checks.some(check=>check.key===productKey(ref.item)&&check.status!=="visible"));
    if (rejected.length) {
      try {
        for (const [i,batch] of chunks(rejected).entries()) {
          output=await edit(await editedReference(output),batch,{clean:false,retry:true,pass:`retry-${i+1}`});
        }
      } catch {
        // Preserve the last available image, then verify the entire result again.
      }
      checks=await Promise.all(ready.map(ref=>checkPresence(output,ref,trace,2)));
    }
    const image=await sharp(output,{limitInputPixels:12_000_000}).webp({quality:90}).toBuffer();
    checks.push(...unavailable);
    return {status:checks.every(check=>check.status==="visible") ? "checked" : "warnings",image:imageData(image),checks};
  } catch(error) {
    trace.push({step:"photoreal-unavailable",reason:error.message});
    const checks=[...unavailable,...ready.map(({item})=>({key:productKey(item),name:item.name,status:"unknown",reason:"image-edit-failed"}))];
    return {status:"unavailable",image:null,checks};
  }
}
