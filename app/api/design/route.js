import { execFile } from "node:child_process";
import { randomInt } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import { guidedPlan } from "../../../lib/planner.js";
import { offers } from "../../../lib/catalog.js";
import { merchantFeed } from "../../../lib/merchant-feed.js";
import { createRoomPreview, decodeRoom } from "../../../lib/room-preview.js";
import sharp from "sharp";

export const runtime = "nodejs";
const entry = z.object({
  brief: z.string().trim().min(4).max(1500),
  style: z.enum(["warm minimal","modern","scandinavian"]),
  roomType: z.enum(["living room","bedroom","dining room","office"]),
  dimensions: z.string().max(120),
  locale: z.enum(["en","ar"]),
  photo: z.string().max(1_600_000).nullish(),
  products: z.array(z.string().max(450)).max(6).default([]),
  selection: z.array(z.object({id:z.string().regex(/^sfd:\d{1,12}$/),variantId:z.string().regex(/^\d{1,12}$/).nullable()})).max(6).default([]),
});
const plan = z.object({
  title:z.string().min(3).max(120), summary:z.string().min(10).max(900),
  palette:z.array(z.string().min(2).max(60)).min(2).max(6),
  steps:z.array(z.string().min(4).max(250)).min(2).max(6),
});
const run = promisify(execFile);

async function localPlan(input) {
  const url = URL.parse(process.env.SAMEMLY_LLM_URL ?? "");
  if (!url || url.protocol !== "http:" || !["127.0.0.1","localhost","[::1]"].includes(url.hostname) || url.username || url.password) return null;
  const { photo: unused, selection: unusedSelection, ...brief } = input;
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
async function render(input, palette) {
  const { SAMEMLY_SD_BIN: binary, SAMEMLY_SD_MODEL: model } = process.env;
  if (!binary || !model || !input.photo) return null;
  if (!isAbsolute(binary) || !isAbsolute(model)) throw new Error("Use absolute model and executable paths.");
  const bytes = await sharp(decodeRoom(input.photo),{limitInputPixels:12_000_000})
    .rotate().resize(384,256,{fit:"contain",background:"#e9e1d3"}).png().toBuffer();
  const folder = await mkdtemp(join(tmpdir(), "samemly-"));
  try {
    const source = join(folder, "room.png");
    const output = join(folder, "concept.png");
    await writeFile(source, bytes);
    await run(binary, [
      "-m",model,"-i",source,"-o",output,"--backend","cpu","-W","384","-H","256","-t","2","--steps","8",
      "--strength","0.35","--cfg-scale","7","--sampling-method","euler","--seed",String(randomInt(1,2**31)),
      "-p",`Interior photograph of the same room. ${input.brief} ${input.style}. ${palette.join(", ")}. ${input.products.join(", ")}`.slice(0,1600),
    ], { cwd:folder, timeout:210_000, maxBuffer:1_000_000, windowsHide:true });
    return `data:image/png;base64,${(await readFile(output)).toString("base64")}`;
  } finally {
    await rm(folder, {recursive:true,force:true});
  }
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
  const available = merchantFeed().entries.flatMap(offers);
  const selected = new Set();
  const products = input.selection.flatMap(choice => {
    const item = available.find(candidate=>candidate.id===choice.id && candidate.variantId===choice.variantId);
    if (!item || selected.has(item.id)) return [];
    selected.add(item.id);
    return [item];
  });
  if (input.selection.length) input.products = products.map(item=>[item.name,item.variant].filter(Boolean).join(" · "));
  const planPromise = localPlan(input).catch(() => null);
  const preview = input.photo && products.length
    ? await Promise.resolve().then(()=>createRoomPreview(decodeRoom(input.photo),products)).catch(()=>null)
    : null;
  const design = await planPromise ?? guidedPlan(input);
  const aiImage = await render({...input,photo:preview?.image ?? input.photo},design.palette).catch(()=>null);
  const image = preview?.image ?? aiImage;
  const imageStatus = preview ? "product-preview" : aiImage ? "generated" : input.selection.length ? "unavailable" : "no-products";
  return Response.json({
    design,image,imageStatus,
    preview:preview ? {placed:preview.placed,referenced:preview.referenced,requested:input.selection.length} : null,
    aiImage:preview ? aiImage : null,
  }, {headers:{"Cache-Control":"no-store"}});
}
