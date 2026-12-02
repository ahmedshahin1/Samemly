"use client";

import {useState} from "react";
import {catalogUrl, merchantName} from "../lib/merchant.js";
import {money, offers} from "../lib/catalog.js";
import {searchConversation} from "../lib/shopping.js";

const words = {
  en:{
    search:"Search by product or category", all:"All categories",
    more:"Show more products", store:"Visit the merchant’s website", view:"View at Shaheen Farouk Designs",
    noMatch:"No products match this search.", loading:"Loading the catalog…", unavailable:"Catalog is temporarily unavailable.",
    live:"Synced with the merchant", saved:"Saved catalog", syncing:"Checking for new prices…",
    check:"Confirm price and availability with the merchant. Delivery and installation are separate.",
    from:"From", backorder:"On backorder · confirm lead time",
    chat:"Shop the catalog", intro:"Ask for a product, a price limit, or a cheaper alternative.",
    placeholder:"Find a coffee table under EGP 20,000", send:"Ask", add:"Add to shortlist",
    results:"Matching products from Shaheen Farouk Designs", noResults:"No matching priced products in this budget.",
    missing:"I couldn’t match that item in the merchant’s catalog.",
    useEgp:"The merchant catalog is priced in EGP. Select EGP on the design brief to compare prices.",
    added:"Already shortlisted", count:"products", noEstimate:"Check price and availability on the merchant site",
  },
  ar:{
    search:"ابحث باسم المنتج أو الفئة", all:"كل الفئات",
    more:"اعرض المزيد من المنتجات", store:"زر موقع التاجر", view:"اعرض لدى شاهين فاروق ديزاينز",
    noMatch:"لا توجد منتجات تطابق البحث.", loading:"جارٍ تحميل الكتالوج…", unavailable:"الكتالوج غير متاح مؤقتاً.",
    live:"تمت المزامنة مع التاجر", saved:"نسخة محفوظة من الكتالوج", syncing:"جارٍ التحقق من الأسعار…",
    check:"تأكد من السعر والتوافر مع التاجر. الشحن والتركيب منفصلان.",
    from:"ابتداءً من", backorder:"متاح بالطلب المؤجل · تحقق من مدة التوريد",
    chat:"اسأل عن منتجات الكتالوج", intro:"اطلب منتجاً أو حدد سعراً أو اسأل عن خيار أرخص.",
    placeholder:"اعرض طاولة قهوة أقل من ٢٠٬٠٠٠ جنيه", send:"اسأل", add:"أضف إلى القائمة",
    results:"منتجات مطابقة من شاهين فاروق ديزاينز", noResults:"لا توجد منتجات مسعّرة تطابق الطلب ضمن هذه الميزانية.",
    missing:"لم أجد هذا النوع من المنتجات في كتالوج التاجر.",
    useEgp:"أسعار الكتالوج بالجنيه المصري. اختر الجنيه في ملخص التصميم لمقارنة الأسعار.",
    added:"موجود في القائمة", count:"منتج", noEstimate:"تحقق من السعر والتوافر على موقع التاجر",
  },
};

export function MerchantStatus({locale,feed}) {
  const copy = words[locale];
  if (!feed) return <p className="merchant-status" role="status">{copy.loading}</p>;
  if (feed.error) return <p className="merchant-status" role="status">{copy.unavailable}</p>;
  const day = new Date(feed.updatedAt).toLocaleDateString(locale === "ar" ? "ar-EG" : "en-EG",{dateStyle:"medium"});
  return <p className="merchant-status">{feed.source === "live" ? copy.live : copy.saved} · <time dateTime={feed.updatedAt}>{day}</time>{feed.refreshing && <> · {copy.syncing}</>}</p>;
}

function ProductImage({item}) {
  return item.image ? <img className="merchant-image" src={item.image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"/> : null;
}

export function MerchantAvailability({locale,item}) {
  return item.available === "on_backorder" ? <small className="backorder">{words[locale].backorder}</small> : null;
}

export function CatalogBrowser({locale,feed}) {
  const [query,setQuery] = useState("");
  const [category,setCategory] = useState("");
  const [limit,setLimit] = useState(24);
  const copy = words[locale];
  const entries = feed?.entries ?? [];
  const categories = [...new Set(entries.map(({product})=>product.category))].sort((a,b)=>a.localeCompare(b));
  const term = query.trim().toLowerCase();
  const filtered = entries.filter(({product}) =>
    (!category || product.category === category) &&
    (!term || `${product.name} ${product.category} ${product.tags.join(" ")}`.toLowerCase().includes(term))
  );
  return <section className="panel merchant-catalog">
    <div className="sectionHead"><h2>{merchantName}</h2><a href={catalogUrl} target="_blank" rel="noreferrer">{copy.store}</a></div>
    <MerchantStatus locale={locale} feed={feed}/>
    <div className="catalog-controls">
      <label>{copy.search}<input type="search" value={query} onChange={event=>{setQuery(event.target.value);setLimit(24);}}/></label>
      <label>{copy.all}<select value={category} onChange={event=>{setCategory(event.target.value);setLimit(24);}}><option value="">{copy.all}</option>{categories.map(name=><option key={name}>{name}</option>)}</select></label>
    </div>
    {feed?.entries && <p>{filtered.length} {copy.count} · {copy.check}</p>}
    {feed?.entries && !filtered.length && <p>{copy.noMatch}</p>}
    <ul className="catalog">{filtered.slice(0,limit).map(entry=>{
      const item = entry.product;
      const priced = offers(entry).sort((a,b)=>a.price-b.price);
      return <li key={item.id}>
        <a href={item.link} target="_blank" rel="noreferrer"><ProductImage item={item}/><strong dir="auto">{item.name}</strong></a>
        <p>{item.category}</p>
        <p>{priced.length ? `${item.type === "variable" ? `${copy.from} ` : ""}${money(priced[0].price,item.currency,locale)}` : copy.noEstimate}</p>
        <MerchantAvailability locale={locale} item={priced[0] ?? item}/>
      </li>;
    })}</ul>
    {filtered.length > limit && <button onClick={()=>setLimit(limit+24)}>{copy.more}</button>}
  </section>;
}

export function ShoppingChat({locale,feed,budget,currency,busy,canAdd,items,onAdd}) {
  const copy = words[locale];
  const [query,setQuery] = useState("");
  const [turns,setTurns] = useState([]);
  const [context,setContext] = useState({});

  function ask(event) {
    event.preventDefault();
    const message = query.trim();
    if (!message || !feed?.entries?.length) return;
    const answer = searchConversation(feed.entries,message,currency,budget,context);
    setContext(answer.context);
    setTurns(previous=>[...previous,{message,...answer}].slice(-12));
    setQuery("");
  }

  return <section className="panel shop-chat" aria-labelledby="store-chat-heading">
    <h2 id="store-chat-heading">{copy.chat}</h2><p>{copy.intro}</p>
    {turns.length > 0 && <div className="shop-turns" aria-live="polite">{turns.map((turn,i)=><article className="shop-turn" key={i}>
      <p className="shop-question" dir="auto">{turn.message}</p>
      <p>{turn.results.length ? copy.results : turn.missing ? copy.missing : copy.noResults}</p>
      {turn.results.length > 0 && <ul className="shop-results">{turn.results.map(item=>{
        const added = items.some(selected=>selected.id===item.id);
        const fits = item.price + items.reduce((sum,entry)=>sum+entry.price,0) <= budget;
        return <li key={item.id}>
          <ProductImage item={item}/>
          <div><a href={item.link} target="_blank" rel="noreferrer" dir="auto">{item.name}{item.variant && ` · ${item.variant}`}</a>
            <strong>{money(item.price,item.currency,locale)}</strong>
            <MerchantAvailability locale={locale} item={item}/>
            {canAdd && <button type="button" disabled={busy || added || !fits} onClick={()=>onAdd(item)}>{added ? copy.added : copy.add}</button>}
          </div>
        </li>;
      })}</ul>}
    </article>)}</div>}
    {currency !== "EGP" && <p>{copy.useEgp}</p>}
    <form onSubmit={ask} className="shop-form">
      <input aria-label={copy.chat} placeholder={copy.placeholder} dir="auto" value={query} maxLength={300} required disabled={!feed?.entries?.length || currency !== "EGP"} onChange={event=>setQuery(event.target.value)}/>
      <button type="submit" className="primary" disabled={!query.trim() || !feed?.entries?.length || currency !== "EGP"}>{copy.send}</button>
    </form>
    <MerchantStatus locale={locale} feed={feed}/>
  </section>;
}
