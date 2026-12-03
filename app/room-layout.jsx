"use client";

import {useRef,useState} from "react";

const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
const layerKey=layer=>`${layer.id}/${layer.variantId ?? ""}`;

export function RoomLayout({layout,room,locale,onChange,disabled}) {
  const ar=locale==="ar";
  const stage=useRef(null);
  const gesture=useRef(null);
  const [selected,setSelected]=useState(null);
  const active=layout.layers.find(layer=>layerKey(layer)===selected) ?? layout.layers[0];
  function update(layer,candidate) {
    const width=clamp(candidate.width,.04,Math.min(.9,layer.width/layer.height));
    const height=width*layer.height/layer.width;
    const next={...layer,width,height,x:clamp(candidate.x,0,1-width),y:clamp(candidate.y,0,1-height)};
    onChange({...layout,layers:layout.layers.map(item=>layerKey(item)===layerKey(next)?next:item)});
  }

  function down(event,layer,resize) {
    if(disabled || event.button!==0) return;
    event.preventDefault();
    event.stopPropagation();
    setSelected(layerKey(layer));
    event.currentTarget.setPointerCapture(event.pointerId);
    const bounds=stage.current.getBoundingClientRect();
    gesture.current={layer,resize,startX:event.clientX,startY:event.clientY,width:bounds.width,height:bounds.height};
  }
  function move(event) {
    const current=gesture.current;
    if(!current || disabled) return;
    const dx=(event.clientX-current.startX)/current.width,dy=(event.clientY-current.startY)/current.height;
    const {layer}=current;
    update(layer,current.resize ? {...layer,width:layer.width+dx} : {...layer,x:layer.x+dx,y:layer.y+dy});
  }
  function finish() {gesture.current=null;}

  return <div className="layout-editor">
    <div className="layout-stage" dir="ltr" ref={stage} style={{aspectRatio:`${layout.width}/${layout.height}`}}>
      <img className="layout-room" src={room} alt={ar?"صورة الغرفة الأصلية":"Original room photo"} draggable={false}/>
      {layout.layers.map(layer=><div key={layerKey(layer)}
        className={`layout-layer${layerKey(active)===layerKey(layer)?" active":""}`}
        style={{left:`${layer.x*100}%`,top:`${layer.y*100}%`,width:`${layer.width*100}%`,height:`${layer.height*100}%`}}>
        <button type="button" className="layout-move" aria-label={layer.name} disabled={disabled}
          onFocus={()=>setSelected(layerKey(layer))} onPointerDown={event=>down(event,layer,false)}
          onPointerMove={move} onPointerUp={finish} onPointerCancel={finish}>
          <img src={layer.image} alt="" draggable={false}/>
        </button>
        {layerKey(active)===layerKey(layer) && <button type="button" className="layout-resize" disabled={disabled}
          aria-label={ar?"غيّر الحجم":"Resize product"} onPointerDown={event=>down(event,layer,true)}
          onPointerMove={move} onPointerUp={finish} onPointerCancel={finish}/>}
      </div>)}
    </div>
    <p>{ar?"اسحب المنتجات أو غيّر أبعادها، ثم أعد التوليد لتطبيق المواضع.":"Drag or resize the products, then generate again to use your placements."}</p>
    {active && <div className="layout-controls">
      <label>{ar?"المنتج":"Product"}<select disabled={disabled} value={layerKey(active)} onChange={event=>setSelected(event.target.value)}>
        {layout.layers.map(layer=><option key={layerKey(layer)} value={layerKey(layer)}>{layer.name}</option>)}
      </select></label>
      {[[ar?"أفقي":"Horizontal","x",1-active.width],[ar?"عمودي":"Vertical","y",1-active.height],
        [ar?"الحجم":"Size","width",Math.min(.9,active.width/active.height)]].map(([label,key,max])=>
        <label key={key}>{label}<input type="range" min={key==="width"?.04:0} max={max} step=".005"
          disabled={disabled} value={active[key]} onChange={event=>update(active,{...active,[key]:Number(event.target.value)})}/></label>)}
    </div>}
  </div>;
}
