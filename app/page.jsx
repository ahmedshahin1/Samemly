"use client";
import {useEffect, useState} from "react";
import {money, offers, parsePrice, subtotal} from "../lib/catalog.js";
import {normalizeNumbers, recommendRoom} from "../lib/shopping.js";
import {merchantName} from "../lib/merchant.js";
import {CatalogBrowser, MerchantAvailability, MerchantStatus, ShoppingChat} from "./merchant.jsx";
import {storage} from "../lib/storage.js";
import release from "../package.json";
import {RoomLayout} from "./room-layout.jsx";

const en = {
  workspace:"Workspace",catalog:"Catalog",projects:"Projects",title:"Room design studio",intro:"Design around the room you have and the pieces you can actually buy.",brief:"Your brief",photo:"Upload room photo",example:"Use example room",request:"What would you change?",room:"Room type",style:"Style",dimensions:"Dimensions (optional)",budget:"Furnishing budget",currency:"Currency",generate:"Generate design",working:"Designing your room…",canvas:"Room canvas",original:"Original",concept:"Room preview",plan:"Design plan",history:"Version history",emptyPlan:"Your plan will appear here.",shortlist:"Product shortlist",empty:"No priced matches from the merchant for this brief and budget.",total:"Furnishing estimate",open:"View product",remove:"Remove",replace:"Replace or change variant",add:"Add product",save:"Save project",name:"Project name",new:"New project",saved:"Project saved",guide:"Guided plan",ai:"Local AI plan",render:"Room preview",renderNote:"Product-photo layout preview. Placement and scale are approximate.",renderOff:"Generate again with merchant products to make a room preview.",renderFailed:"The merchant photos could not be loaded for this preview. Generate again to retry.",renderNone:"No matched products to place. Try a coffee table or lamp within your EGP budget.",aiStudy:"Download optional AI study",release:"Catalog + room preview",renderEdited:"Generate again to include your updated shortlist in the concept.", downloadConcept:"Download concept image",pending:"Generate a design to see a shortlist, or ask about products below.",browse:"Browse the catalog",egp:"The merchant catalog uses EGP. Switch to EGP to include product recommendations.",check:"Confirm prices, availability and delivery on the merchant site.",rooms:["Living room","Bedroom","Dining room","Office"],styles:["Warm minimal","Modern","Scandinavian"],
};
const ar = {
  workspace:"مساحة العمل",catalog:"الكتالوج",projects:"المشاريع",title:"استوديو تصميم الغرف",intro:"صمّم مساحتك باستخدام قطع يمكنك شراؤها.",brief:"ملخص التصميم",photo:"ارفع صورة الغرفة",example:"استخدم الغرفة النموذجية",request:"ما الذي ترغب في تغييره؟",room:"نوع الغرفة",style:"النمط",dimensions:"الأبعاد (اختياري)",budget:"ميزانية الأثاث",currency:"العملة",generate:"أنشئ التصميم",working:"جارٍ تصميم غرفتك…",canvas:"معاينة الغرفة",original:"الأصلية",concept:"معاينة المنتجات",plan:"خطة التصميم",history:"سجل الإصدارات",emptyPlan:"ستظهر خطة التصميم هنا.",shortlist:"المنتجات المقترحة",empty:"لا توجد منتجات مسعّرة من التاجر تطابق الملخص والميزانية.",total:"تكلفة الأثاث المقدرة",open:"عرض المنتج",remove:"إزالة",replace:"استبدال القطعة أو تغيير الخيار",add:"أضف منتجاً",save:"احفظ المشروع",name:"اسم المشروع",new:"مشروع جديد",saved:"تم حفظ المشروع",guide:"خطة إرشادية",ai:"خطة ذكاء اصطناعي محلية",render:"معاينة الغرفة",renderNote:"معاينة باستخدام صور المنتجات. المواضع والأحجام تقريبية.",renderOff:"أعد التوليد باستخدام منتجات التاجر لمعاينة الغرفة.",renderFailed:"تعذر تحميل صور المنتجات. أعد التوليد للمحاولة مرة أخرى.",renderNone:"لا توجد منتجات مطابقة لوضعها في الغرفة. جرّب طاولة قهوة أو مصباحاً ضمن ميزانيتك.",aiStudy:"تنزيل التصور الاختياري بالذكاء الاصطناعي",release:"الكتالوج ومعاينة الغرفة",renderEdited:"أعد التوليد لتضمين قائمة المنتجات المحدّثة في التصور.",downloadConcept:"تنزيل صورة التصور",pending:"أنشئ تصميماً للحصول على قائمة مقترحة أو اسأل عن المنتجات أدناه.",browse:"تصفّح الكتالوج",egp:"أسعار الكتالوج بالجنيه المصري. اختره لإضافة توصيات المنتجات.",check:"تحقق من السعر والتوافر والشحن على موقع التاجر.",rooms:["غرفة معيشة","غرفة نوم","غرفة طعام","مكتب"],styles:["بسيط ودافئ","حديث","اسكندنافي"],
};
const roomTypes = ["living room","bedroom","dining room","office"];
const styles = ["warm minimal","modern","scandinavian"];
const blank = () => ({id:null,name:"",photo:null,brief:"",roomType:roomTypes[0],style:styles[0],dimensions:"",budget:"30000",currency:"EGP",versions:[]});
const example = "/example-room.jpg";

async function roomPhoto(source) {
  const image = new Image();
  image.src = source;
  await image.decode();
  if (image.naturalWidth * image.naturalHeight > 24_000_000) throw new Error("Use an image under 24 megapixels.");
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const scale = Math.min(1, 1200 / Math.max(image.naturalWidth,image.naturalHeight));
  const width = Math.max(1,Math.round(image.naturalWidth * scale));
  const height = Math.max(1,Math.round(image.naturalHeight * scale));
  canvas.width = width;
  canvas.height = height;
  ctx.fillStyle = "#e9e1d3";
  ctx.fillRect(0,0,width,height);
  ctx.drawImage(image,0,0,width,height);
  return canvas.toDataURL("image/jpeg",.88);
}

function downloadTrace(trace) {
  const url=URL.createObjectURL(new Blob([JSON.stringify(trace,null,2)],{type:"application/json"}));
  const link=document.createElement("a");
  link.href=url;
  link.download="samemly-generation-trace.json";
  link.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export default function Studio() {
  const [locale,setLocale] = useState("en");
  const [view,setView] = useState("workspace");
  const [project,setProject] = useState(blank);
  const [projects,setProjects] = useState([]);
  const [feed,setFeed] = useState(null);
  const [index,setIndex] = useState(0);
  const [roomMode,setRoomMode] = useState("original");
  const [draftLayout,setDraftLayout] = useState(null);
  const [busy,setBusy] = useState(true);
  const [notice,setNotice] = useState("");
  const [error,setError] = useState("");
  const copy = locale === "ar" ? ar : en;
  const catalog = feed?.entries ?? [];
  const version = project.versions[index];
  const editableLayout=draftLayout ?? version?.layout;
  const renderedImage=roomMode==="ai" ? version?.aiImage : roomMode==="preview" ? version?.image : null;
  const failedChecks=(roomMode==="ai" ? version?.aiChecks : version?.checks)?.filter(check=>check.status!=="visible") ?? [];
  const arMode=locale==="ar";
  const update = (key,value) => setProject(current => ({...current,[key]:value}));
  const format = (value,currency = version?.currency ?? project.currency) => money(value,currency,locale);
  useEffect(() => {
    storage("projects").then(saved => setProjects(saved ?? []))
      .catch(error => setError(error?.message || "Browser storage is unavailable.")).finally(() => setBusy(false));
  },[]);
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    let attempts = 0;
    async function load() {
      try {
        const response = await fetch("/api/catalog",{signal:controller.signal});
        if (!response.ok) throw new Error("Catalog unavailable");
        const data = await response.json();
        if (controller.signal.aborted) return;
        setFeed(data);
        if (data.refreshing && attempts++ < 15) timer = window.setTimeout(load,3500);
      } catch {
        if (!controller.signal.aborted) setFeed(previous => previous?.entries ? previous : {error:true});
      }
    }
    void load();
    return () => {controller.abort(); clearTimeout(timer);};
  },[]);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
  },[locale]);

  async function operation(fn) {
    setBusy(true);
    setError("");
    setNotice("");
    try { await fn(); }
    catch (error) { setError(error?.message || "Something went wrong."); }
    finally { setBusy(false); }
  }
  async function persist(value) {
    const saved = {...value,id:value.id ?? crypto.randomUUID(),name:value.name.trim() || (locale === "ar" ? "تصميم جديد" : "Untitled room")};
    const next = [saved,...projects.filter(item => item.id !== saved.id)];
    await storage("projects",next);
    setProjects(next);
    setProject(saved);
  }
  function fresh() {
    setProject(blank());
    setIndex(0);
    setRoomMode("original");
    setDraftLayout(null);
    setView("workspace");
    setNotice("");
    setError("");
  }
  function bestView(value) { return value?.aiImage ? "ai" : value?.image ? "preview" : "original"; }
  function selectVersion(nextIndex) {
    const savedBrief = project.versions[nextIndex]?.briefSnapshot;
    if (savedBrief) setProject(current => ({ ...current, ...savedBrief }));
    setIndex(nextIndex);
    setRoomMode(bestView(project.versions[nextIndex]));
    setDraftLayout(null);
  }
  async function generate(event) {
    event.preventDefault();
    await operation(async () => {
      const budget = parsePrice(normalizeNumbers(project.budget).replace(/,/g,""));
      if (budget === null || project.brief.trim().length < 4) throw new Error(locale === "ar" ? "تحقق من وصف التصميم والميزانية." : "Enter a short brief and a valid budget.");
      const {brief, style, roomType, dimensions, currency} = project;
      const briefSnapshot = {brief, style, roomType, dimensions, currency, budget:project.budget};
      const sameBrief = Object.entries(briefSnapshot).every(([key, value]) => version?.briefSnapshot?.[key] === value);
      const customSelection = Boolean(version?.customSelection && sameBrief);
      const items = customSelection ? version.items : recommendRoom(catalog,brief,budget,currency,roomType);
      const keepPlacement=draftLayout ?? (version?.layoutAdjusted && sameBrief ? version.layout : null);
      const placements=keepPlacement?.layers.map(({id,variantId,x,y,width})=>({id,variantId,x,y,width})) ?? [];
      const response = await fetch("/api/design",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({
          brief:project.brief,style:project.style,roomType:project.roomType,dimensions:project.dimensions,
          locale,photo:project.photo ?? await roomPhoto(example),products:items.map(item => [item.name,item.variant].filter(Boolean).join(" · ")),
          selection:items.filter(item=>item.id.startsWith("sfd:")).map(({id,variantId})=>({id,variantId})),
          layout:placements,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      await persist({...project, versions:[{...result,items,budget,currency,briefSnapshot,customSelection,layoutAdjusted:Boolean(placements.length),createdAt:new Date().toISOString()},...project.versions]});
      setIndex(0);
      setRoomMode(bestView(result));
      setDraftLayout(null);
    });
  }
  async function edit(slot,value) {
    await operation(async () => {
      const items = [...version.items];
      if (slot === -1 && value) {
        if (items.length >= 6 || items.some(item=>item.id===value.id) || value.currency !== version.currency) return;
        items.push(value);
      }
      else if (!value) items.splice(slot,1);
      else items[slot] = value;
      if (subtotal(items)>version.budget) throw new Error("The selection exceeds the saved budget.");
      const currentLayout=draftLayout ?? version.layout;
      const layout=currentLayout ? {...currentLayout,layers:currentLayout.layers.filter(layer=>
        items.some(item=>item.id===layer.id && item.variantId===layer.variantId))} : null;
      const next = {...version,items,layout,layoutAdjusted:Boolean(draftLayout || version.layoutAdjusted),
        customSelection:true,image:null,aiImage:null,preview:null,checks:[],aiChecks:[],aiStatus:null,trace:null,imageStatus:"edited",createdAt:new Date().toISOString()};
      await persist({...project,versions:[next,...project.versions]});
      setIndex(0);
      setRoomMode("original");
    setDraftLayout(null);
    });
  }
  const optionsFor = slot => {
    if (!version) return [];
    const others = version.items.filter((_,i) => i !== slot);
    const replacing = version.items[slot];
    const remaining = version.budget - subtotal(others);
    const matches = catalog.flatMap(offers).filter(item => item.currency === version.currency && item.price <= remaining &&
      !others.some(other => other.id === item.id));
    return matches.sort((a,b) => Number(b.id===replacing?.id)-Number(a.id===replacing?.id) ||
      Number(b.category===replacing?.category)-Number(a.category===replacing?.category) || a.price-b.price).slice(0,40);
  };
  const picker = (slot,label) => {
    const options = optionsFor(slot);
    return <select aria-label={label} disabled={busy || !options.length} value="" onChange={event => event.target.value && edit(slot,options[Number(event.target.value)])}>
      <option value="">{label}</option>{options.map((item,i) => <option key={JSON.stringify([item.id,item.variantId])} value={i}>{item.name} {item.variant ?? ""} · {format(item.price)}</option>)}
    </select>;
  };

  return <>
    <header><div className="bar"><button className="brand" disabled={busy} onClick={()=>setView("workspace")}><span aria-hidden="true">◇</span> Samemly</button>
      <nav aria-label="Main navigation">{["workspace","catalog","projects"].map(name=><button disabled={busy} aria-current={view===name ? "page":undefined} key={name} onClick={()=>setView(name)}>{copy[name]}</button>)}</nav>
      <button className="language" disabled={busy} onClick={()=>setLocale(locale==="en" ? "ar":"en")}>{locale==="en" ? "العربية":"English"}</button>
    </div></header>
    <main>
      <div className="heading"><div><h1>{view==="workspace" ? copy.title : copy[view]}</h1>{view==="workspace" && <><p>{copy.intro}</p><p className="release-label">{copy.release} · v{release.version}</p></>}</div>
      {view==="workspace" && <button disabled={busy} onClick={()=>operation(async()=>{await persist(project);setNotice(copy.saved);})}>{copy.save}</button>}
      {view==="projects" && <button onClick={fresh} disabled={busy}>{copy.new}</button>}</div>
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="notice" role="status">{notice}</p>}
      {view==="workspace" && <div className="workspace">
        <section className="panel"><h2>{copy.brief}</h2>
          <form onSubmit={generate}>
            <label>{copy.name}<input value={project.name} maxLength={100} onChange={e=>update("name",e.target.value)} disabled={busy}/></label>
            <label className="upload">{copy.photo}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>{
              const file=e.target.files?.[0];
              if (!file) return;
              e.target.value="";
              operation(async()=>{
                if (file.size>8_000_000 || !["image/jpeg","image/png","image/webp"].includes(file.type)) throw new Error("Choose a JPEG, PNG or WebP image up to 8 MB.");
                const url=URL.createObjectURL(file);
                try {setProject({...blank(),...project,id:null,photo:await roomPhoto(url),versions:[]});setIndex(0);setRoomMode("original");setDraftLayout(null);}
                finally {URL.revokeObjectURL(url);}
              });
            }}/></label>
            {project.photo && <button type="button" disabled={busy} onClick={()=>{setProject({...project,id:null,photo:null,versions:[]});setIndex(0);setRoomMode("original");setDraftLayout(null);}}>{copy.example}</button>}
            <label>{copy.request}<textarea rows={4} required minLength={4} maxLength={1500} disabled={busy} dir="auto" value={project.brief} onChange={e=>update("brief",e.target.value)}/></label>
            <div className="fields"><label>{copy.room}<select value={project.roomType} disabled={busy} onChange={e=>update("roomType",e.target.value)}>{roomTypes.map((v,i)=><option key={v} value={v}>{copy.rooms[i]}</option>)}</select></label>
              <label>{copy.style}<select value={project.style} disabled={busy} onChange={e=>update("style",e.target.value)}>{styles.map((v,i)=><option key={v} value={v}>{copy.styles[i]}</option>)}</select></label></div>
            <div className="fields"><label>{copy.budget}<input required inputMode="decimal" disabled={busy} value={project.budget} onChange={e=>update("budget",e.target.value)}/></label>
              <label>{copy.currency}<select value={project.currency} disabled={busy} onChange={e=>update("currency",e.target.value)}>{["EGP","USD","EUR"].map(v=><option key={v}>{v}</option>)}</select></label></div>
            <label>{copy.dimensions}<input value={project.dimensions} maxLength={120} disabled={busy} onChange={e=>update("dimensions",e.target.value)}/></label>
            <button className="primary" type="submit" disabled={busy || !feed}>{busy ? copy.working : copy.generate}</button>
          </form>
        </section>
        <div className="center">
          <section className="panel canvas">
            <div className="sectionHead"><h2>{copy.canvas}</h2><div className="room-modes">
              <button aria-pressed={roomMode==="original"} onClick={()=>setRoomMode("original")}>{copy.original}</button>
              <button aria-pressed={roomMode==="preview"} disabled={!version?.image} onClick={()=>setRoomMode("preview")}>{copy.concept}</button>
              <button aria-pressed={roomMode==="layout"} disabled={!editableLayout?.layers.length} onClick={()=>setRoomMode("layout")}>{arMode?"تعديل المواضع":"Edit layout"}</button>
              <button aria-pressed={roomMode==="ai"} disabled={!version?.aiImage} onClick={()=>setRoomMode("ai")}>{arMode?"التصور الواقعي":"Photoreal render"}</button>
            </div></div>
            {roomMode==="layout" && editableLayout?.layers.length
              ? <RoomLayout layout={editableLayout} room={project.photo||example} locale={locale} disabled={busy} onChange={setDraftLayout}/>
              : <img className="room-image" src={renderedImage||project.photo||example} alt={renderedImage ? copy.render : copy.original}/>}
            {roomMode==="preview" && version?.preview && <>
              <p>{copy.renderNote}</p>
              <p className="preview-status">{arMode
                ? `صور ${version.preview.placed} من أصل ${version.preview.requested} منتجات ظاهرة في الغرفة.`
                : `${version.preview.placed} of ${version.preview.requested} products are visible in the room layout.`}</p>
            </>}
            {roomMode==="ai" && <p>{version.aiStatus==="checked" && !failedChecks.length
              ? (arMode?"أكد الفحص البصري وجود المنتجات المختارة.":"The automated visual check found every shortlisted product.")
              : (arMode?"راجع المنتجات غير المؤكدة أدناه.":"Review the products the visual check could not confirm below.")}</p>}
            {renderedImage && <a download={roomMode==="ai" ? "samemly-photoreal.webp" : "samemly-room-preview.webp"} href={renderedImage}>{copy.downloadConcept}</a>}
            {failedChecks.length>0 && <div className="render-warnings" role="status">
              <strong>{arMode?"منتجات لم تُؤكد في الصورة":"Products not confirmed in this image"}</strong>
              <ul>{failedChecks.map(check=><li key={check.key}>{check.name}{!arMode && ` · ${check.reason?.replaceAll("-"," ") ?? check.status}`}</li>)}</ul>
            </div>}
            {version?.aiStatus==="unavailable" && <p role="status">{arMode?"تعذر إنشاء التصور الواقعي. المعاينة المحلية متاحة.":"Photoreal editing failed. The verified product layout is still available."}</p>}
            {version?.aiStatus==="not-configured" && <p className="preview-status">{arMode?"التصور الواقعي يحتاج إلى تهيئة حساب Workers AI المجاني.":"Photoreal editing needs a configured Workers Free account. The product layout runs locally."}</p>}
            {version?.trace && <button type="button" className="trace-button" onClick={()=>downloadTrace(version.trace)}>{arMode?"تنزيل سجل التوليد":"Download generation trace"}</button>}
          </section>
          <ShoppingChat locale={locale} feed={feed} budget={version?.budget ?? parsePrice(normalizeNumbers(project.budget).replace(/,/g,"")) ?? 0}
            currency={version?.currency ?? project.currency} busy={busy} canAdd={Boolean(version && version.items.length<6)}
            items={version?.items ?? []} onAdd={item=>edit(-1,item)}/>
          <section className="panel"><h2>{copy.plan}</h2>
            {version ? <><p className="provenance">{version.design.source==="local-ai" ? copy.ai : copy.guide}</p><h3 dir="auto">{version.design.title}</h3><p dir="auto">{version.design.summary}</p><ul className="palette">{version.design.palette.map((name,i)=><li key={i}>{name}</li>)}</ul><ol>{version.design.steps.map((step,i)=><li key={i} dir="auto">{step}</li>)}</ol>
              {!version.image && <p className="muted">{version.imageStatus==="unavailable" ? copy.renderFailed : version.imageStatus==="edited" ? copy.renderEdited : version.imageStatus==="no-products" ? copy.renderNone : copy.renderOff}</p>}
              <label>{copy.history}<select disabled={busy} value={index} onChange={e=>selectVersion(Number(e.target.value))}>{project.versions.map((item,i)=><option key={i} value={i}>#{project.versions.length-i} · {new Date(item.createdAt).toLocaleString(locale)}</option>)}</select></label></> : <p>{copy.emptyPlan}</p>}
          </section>
        </div>
        <aside className="panel"><h2>{copy.shortlist}</h2>
          <p className="merchant-byline">{merchantName}</p>
          <MerchantStatus locale={locale} feed={feed}/>
          {version?.currency && version.currency !== "EGP" && <p>{copy.egp}</p>}
          {!version?.items.length && <p>{version ? copy.empty : copy.pending}</p>}
          {version?.items.map((item,i)=><article className="item" key={item.id}>
            <strong dir="auto">{item.name}{item.variant && ` · ${item.variant}`}</strong><small>{item.merchant}</small>
            {item.image && <img src={item.image} alt="" loading="lazy" referrerPolicy="no-referrer"/>}
            <p>{format(item.price)}</p><MerchantAvailability locale={locale} item={item}/>
            <a href={item.link} target="_blank" rel="noreferrer">{copy.open}</a>
            {picker(i,copy.replace)}<button disabled={busy} onClick={()=>edit(i,null)}>{copy.remove}</button>
          </article>)}
          {Boolean(version?.items.length) && <p className="total">{copy.total}<strong>{format(subtotal(version.items))}</strong><small>{copy.budget} {format(version.budget)}</small><small>{copy.check}</small></p>}
          {version && version.items.length<6 && picker(-1,copy.add)}
          <button className="browse-button" type="button" onClick={()=>setView("catalog")} disabled={busy}>{copy.browse}</button>
        </aside>
      </div>}
      {view==="catalog" && <CatalogBrowser locale={locale} feed={feed}/>}
      {view==="projects" && <section className="panel projects">{projects.map(saved=><button key={saved.id} disabled={busy} onClick={()=>{setProject(saved);setIndex(0);setRoomMode(bestView(saved.versions[0]));setDraftLayout(null);setView("workspace");}}><strong>{saved.name}</strong><small>{copy.history} · {saved.versions.length}</small></button>)}</section>}
    </main>
  </>;
}
