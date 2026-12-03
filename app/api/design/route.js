import { z } from "zod";
import { guidedPlan } from "../../../lib/planner.js";
import { offers } from "../../../lib/catalog.js";
import { merchantFeed } from "../../../lib/merchant-feed.js";
import { createRoomPreview, decodeRoom, digest, productKey } from "../../../lib/room-preview.js";
import { referenceRenderEnabled,renderReferenceRoom } from "../../../lib/reference-render.js";

const choice = z.object({id:z.string().regex(/^sfd:\d{1,12}$/),variantId:z.string().regex(/^\d{1,12}$/).nullable()});

export const runtime = "nodejs";
const entry = z.object({
  brief: z.string().trim().min(4).max(1500),
  style: z.enum(["warm minimal","modern","scandinavian"]),
  roomType: z.enum(["living room","bedroom","dining room","office"]),
  dimensions: z.string().max(120),
  locale: z.enum(["en","ar"]),
  photo: z.string().max(1_600_000).nullish(),
  products: z.array(z.string().max(450)).max(6).default([]),
  selection: z.array(choice).max(6).default([]),
  layout: z.array(choice.extend({x:z.number().min(0).max(1),y:z.number().min(0).max(1),width:z.number().min(.03).max(1)})).max(6).default([]),
});
const plan = z.object({
  title:z.string().min(3).max(120), summary:z.string().min(10).max(900),
  palette:z.array(z.string().min(2).max(60)).min(2).max(6),
  steps:z.array(z.string().min(4).max(250)).min(2).max(6),
});

async function localPlan(input) {
  const url = URL.parse(process.env.SAMEMLY_LLM_URL ?? "");
  if (!url || url.protocol !== "http:" || !["127.0.0.1","localhost","[::1]"].includes(url.hostname) || url.username || url.password) return null;
  const { photo: unused, selection: unusedSelection, layout:unusedLayout, ...brief } = input;
  const response = await fetch(new URL("/v1/chat/completions", url), {
    method:"POST", redirect:"error", headers:{"Content-Type":"application/json", ...(process.env.SAMEMLY_LLM_KEY && { Authorization:`Bearer ${process.env.SAMEMLY_LLM_KEY}` })}, signal:AbortSignal.timeout(90_000),
    body:JSON.stringify({
      model:process.env.SAMEMLY_LLM_MODEL || "local", max_tokens:420,
      messages:[{role:"system",content:"Plan a room design in the requested language. Return JSON with title, summary, palette (array of color names), steps (array of practical instructions). Never invent merchant products or prices. Respect the existing layout."},{role:"user",content:JSON.stringify(brief)}],
      response_format:{type:"json_object",schema:z.toJSONSchema(plan)},
    }),
  });
  if (!response.ok) throw new Error("Local language model unavailable");
  const data = await response.json();
  const result = plan.parse(JSON.parse(data.choices[0].message.content));
  if (input.locale === "ar" && !/\p{Script=Arabic}/u.test(result.summary)) throw new Error("Expected an Arabic response");
  return {...result, source:"local-ai"};
}
export async function POST(request) {
  const origin = URL.parse(request.headers.get("origin") ?? "");
  if (!origin || origin.host !== request.headers.get("host") || !["127.0.0.1","localhost","[::1]"].includes(origin.hostname)) {
    return Response.json({error:"Open the studio on this computer."},{status:403});
  }
  if (Number(request.headers.get("content-length")) > 1_650_000) return Response.json({error:"The request is too large."},{status:413});
  const reader = request.body?.getReader();
  if (!reader) return Response.json({error:"A design brief is required."},{status:400});
  const chunks = [];
  let size = 0;
  while (true) {
    const {value,done} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 1_650_000) {
      await reader.cancel();
      return Response.json({error:"The request is too large."},{status:413});
    }
    chunks.push(value);
  }
  let input;
  try { input = entry.parse(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
  catch { return Response.json({error:"Check the brief and photo format."},{status:400}); }
  const trace=[];
  const available = merchantFeed().entries.flatMap(offers);
  const selected = new Set();
  const unresolved=[];
  const products = input.selection.flatMap((choice,index) => {
    const item = available.find(candidate=>candidate.id===choice.id && candidate.variantId===choice.variantId);
    if (selected.has(choice.id)) return [];
    selected.add(choice.id);
    if (!item) {
      unresolved.push({key:productKey(choice),name:input.products[index] ?? choice.id,status:"missing",reason:"catalog-changed"});
      return [];
    }
    return [item];
  });
  trace.push({step:"shortlist",brief:input.brief,items:products.map(item=>({
    id:item.id,variantId:item.variantId,name:item.name,variant:item.variant,imageUrl:item.image,priceMinor:item.price,currency:item.currency,
  })),unresolved});
  if (input.selection.length) input.products = products.map(item=>[item.name,item.variant].filter(Boolean).join(" · "));
  const planPromise = localPlan(input).catch(() => null);
  let room,preview;
  try {
    if(input.photo) {
      room=decodeRoom(input.photo);
      trace.push({step:"room-input",bytes:room.length,sha256:digest(room)});
      if(products.length) preview=await createRoomPreview(room,products,{overrides:input.layout,trace});
    }
  } catch(error) {
    trace.push({step:"local-preview-error",reason:error.message});
  }
  const design=await planPromise ?? guidedPlan(input);
  const checks=[
    ...(preview?.checks ?? products.map(item=>({key:productKey(item),name:item.name,status:"missing",reason:"preview-unavailable"}))),
    ...unresolved,
  ];
  let photoreal={status:referenceRenderEnabled() ? "unavailable" : "not-configured",image:null,checks:[]};
  if (room && preview?.assets.length) {
    photoreal=await renderReferenceRoom(room,preview.assets,preview.layout,input.brief,trace).catch(error=>{
      trace.push({step:"photoreal-unavailable",reason:error.message});
      return {status:"unavailable",image:null,checks};
    });
  } else {
    trace.push({step:"image-model",provider:"Cloudflare Workers AI",status:photoreal.status,imagesSent:0});
  }
  const imageStatus=preview ? "product-preview" : input.selection.length ? "unavailable" : "no-products";
  return Response.json({
    design,image:preview?.image ?? null,imageStatus,
    preview:preview ? {placed:preview.placed,referenced:preview.referenced,requested:input.selection.length} : null,
    layout:preview?.layout ?? null,checks,
    aiImage:photoreal.image,aiStatus:photoreal.status,aiChecks:[...photoreal.checks,...unresolved],trace,
  },{headers:{"Cache-Control":"no-store"}});
}
