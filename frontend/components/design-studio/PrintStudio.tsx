'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {useRouter,useSearchParams} from 'next/navigation';
import {ArrowUpRight,RotateCcw,RotateCw,Download,Save,ShoppingBag,Upload,Type,Shapes,Trash2,Copy,Plus,Check,Shirt} from 'lucide-react';
import {useCatalog} from '@/lib/useCatalog';
import {useCartStore} from '@/store/cartStore';
import {useAuthStore} from '@/store/authStore';
import {api,errorMessage,type Fabric} from '@/services/api';
import {GarmentPreview,garmentPhoto} from './GarmentPreview';
import {ART,COLORS,GARMENTS,INITIAL_DESIGN,PRINT_PRICE,firstInk,isStudioDesign,outfitToDesign,printedSides} from './types';
import type {StudioDesign,PrintLayer,PrintSide} from './types';
import type {GarmentView} from './Garment3D';
const Garment3D=dynamic(()=>import('./Garment3D'),{ssr:false,loading:()=><p role="status" className="grid aspect-square place-items-center bg-[#e3e4e8] text-sm text-[#4b5563]">Opening it in 3D…</p>});
const DRAFT_KEY='coded-fit-print-draft-v1';
const newId=()=>globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
export default function PrintStudio(){
 // Studio blanks only: a shop piece is sold as it is, never printed on or recoloured.
 const params=useSearchParams(),router=useRouter(),{products,loading,error,retry}=useCatalog({studio:'true'});
 const [design,setDesign]=useState<StudioDesign>(INITIAL_DESIGN),[side,setSide]=useState<PrintSide>('front'),[tab,setTab]=useState('product');
 // The photo comes first; 3D opens when asked for.
 const [view,setView]=useState<'photo'|'3d'>(params.get('view')==='3d'?'3d':'photo'),shown=useRef<GarmentView|null>(null);
 const in3d=view==='3d';
 const editItem=params.get('editItem');
 const [editingId,setEditingId]=useState<string|null>(null);
 const initializedEdit=useRef<string|null>(null);
 const [selected,setSelected]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[quantity,setQuantity]=useState(1);
 const [fabrics,setFabrics]=useState<Fabric[]>([]),[fabricError,setFabricError]=useState(''),[saved,setSaved]=useState<any[]>([]);
 const history=useRef<StudioDesign[]>([]),future=useRef<StudioDesign[]>([]),capture=useRef<null|(()=>string)>(null);
 const [revision,setRevision]=useState(0);const input=useRef<HTMLInputElement>(null),initialized=useRef(false);
 // Printed on a plain garment in the chosen colour: its price and sizes come from the studio blank of that kind.
 const product=products.find(p=>p.studioType===GARMENTS.find(g=>g.id===design.garmentType)?.studioType);
 // Only garments the store sells right now; all of them while the shop is loading.
 const offered=products.length?GARMENTS.filter(g=>products.some(p=>p.studioType===g.studioType)):GARMENTS;
 const fabric=fabrics.find(f=>f.fabricId===design.fabricId);
 const layer=design.layers.find(l=>l.id===selected);
 const printPrice=printedSides(design.layers)*PRINT_PRICE;
 const price=(product?.price||0)+(fabric?.priceAdd||0)+printPrice;
 const ready=!!product&&!!fabric&&product.sizes.includes(design.size);
 const maxQuantity=10; // Made to order: not limited by shelf stock.
 function commit(next:StudioDesign){history.current=[...history.current.slice(-29),design];future.current=[];setDesign(next);setRevision(v=>v+1);}
 function patch(values:Partial<StudioDesign>){commit({...design,...values});}
 function patchLayer(values:Partial<PrintLayer>){if(layer){setSide(values.side||layer.side);}patch({layers:design.layers.map(l=>l.id===selected?{...l,...values}:l)});}
 function undo(){const previous=history.current.pop();if(previous){future.current.push(design);setDesign(previous);setRevision(v=>v+1);}}
 function redo(){const next=future.current.pop();if(next){history.current.push(design);setDesign(next);setRevision(v=>v+1);}}
 async function loadFabrics(){setFabricError('');try{const data=await api.getFabrics();setFabrics(data.fabrics.filter(f=>f.inStock));}catch{setFabricError('Fabric options couldn’t load.');}}
 useEffect(()=>{void loadFabrics();},[]);
 useEffect(()=>{
  if(!editItem){setEditingId(null);initializedEdit.current=null;return;}
  if(initializedEdit.current===editItem||!fabrics.length)return;
  initializedEdit.current=editItem;
  const item=useCartStore.getState().items.find(i=>i.id===editItem);
  if(!item?.outfit||item.outfit.source!=='print-studio'){setEditingId(null);setMessage('This bag item can’t be edited here. You can start a new design.');return;}
  api.getDesigns().then(({outfits})=>{
   const restored=outfitToDesign(outfits.find(o=>o._id===item.outfit!._id),fabrics);
   if(!restored){setEditingId(null);setMessage('This design is no longer saved. You can start a new one.');return;}
   initialized.current=true;setDesign(restored);setQuantity(item.qty);setEditingId(item.id);setSelected('');history.current=[];future.current=[];setMessage('Editing your bag item. Save your changes with Update bag.');
  }).catch(e=>setMessage(errorMessage(e)));
 },[editItem,fabrics]);
 useEffect(()=>{if(!loading&&product)setQuantity(q=>Math.min(q,maxQuantity));},[loading,product,maxQuantity]);
 useEffect(()=>{if(!message)return;const timer=setTimeout(()=>setMessage(''),6000);return()=>clearTimeout(timer);},[message]);
 useEffect(()=>{
  if(editItem||initialized.current||!products.length)return;initialized.current=true;
  const requested=products.find(p=>p.id===params.get('productId'));
  if(requested){const garment=GARMENTS.find(g=>g.studioType===requested.studioType);if(garment)setDesign(d=>({...d,garmentType:garment.id,productId:requested.id,colorHex:requested.colors[0]?.hex||'#ffffff',colorName:requested.colors[0]?.name||'White',size:requested.sizes.includes('M')?'M':requested.sizes[0]}));}
 },[products,params,editItem]);
 useEffect(()=>{if(product&&!product.sizes.includes(design.size))setDesign(d=>({...d,size:product.sizes[0]||''}));},[product,design.size]);
 function addLayer(kind:PrintLayer['kind'],text='',image?:string){
  if(design.layers.length>=8){setMessage('Use up to 8 layers across front and back.');return;}
  const id=newId();patch({layers:[...design.layers,{id,kind,side,text,color:firstInk(design.colorHex),font:'sans-serif',x:50,y:45,scale:kind==='text'?34:50,rotation:0,...(image?{image}:{})}]});setSelected(id);setTab('design');
 }
 async function upload(file?:File){
  if(!file)return;setMessage('');if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5*1024*1024){setMessage('Choose a PNG, JPG or WebP image under 5 MB.');return;}
  setBusy(true);const url=URL.createObjectURL(file);
  try{const image=new Image();image.src=url;await image.decode();const ratio=Math.min(1,900/Math.max(image.width,image.height));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.width*ratio));canvas.height=Math.max(1,Math.round(image.height*ratio));canvas.getContext('2d')!.drawImage(image,0,0,canvas.width,canvas.height);const data=canvas.toDataURL('image/webp',.86);if(data.length>=750000)throw new Error('This artwork is too detailed. Please upload a smaller image.');addLayer('image',file.name.slice(0,60),data);setMessage('Artwork added. Use position, scale and rotation below.');}catch(e){setMessage(e instanceof Error?e.message:'This image could not be opened.');}finally{URL.revokeObjectURL(url);setBusy(false);if(input.current)input.current.value='';}
 }
 async function saveDraft(){
  try{localStorage.setItem(DRAFT_KEY,JSON.stringify({...design,productId:product?.id||design.productId}));setMessage('Draft saved on this device.');}catch{setMessage('Device storage is full. Download a preview before leaving.');}
 }
 function restoreDraft(){try{const draft=JSON.parse(localStorage.getItem(DRAFT_KEY)||'null');if(!isStudioDesign(draft))throw new Error();commit(draft);setSelected('');setMessage('Saved draft restored.');}catch{setMessage('No compatible saved draft on this device yet.');}}
 function signedIn(){if(useAuthStore.getState().isAuthenticated)return true;useAuthStore.getState().openLoginModal('signin');setMessage('Sign in to save designs and add them to your bag.');return false;}
 async function saveOutfit(){
  if(!product||!fabric)throw new Error('Choose a garment and fabric first.');
  const name=GARMENTS.find(g=>g.id===design.garmentType)?.name||'piece';
  const {outfit}=await api.saveDesign({source:'print-studio',productId:product.id,size:design.size,colorName:design.colorName,colorHex:design.colorHex,fit:design.fit,fabricId:fabric.fabricId,garmentType:design.garmentType,layers:design.layers,title:`Custom ${name.toLowerCase()} — ${design.colorName}`});
  return outfit;
 }
 async function wardrobe(save:boolean){
  if(!signedIn())return;setBusy(true);
  try{if(save)await saveOutfit();const data=await api.getDesigns();setSaved(data.outfits.filter((o:any)=>o.source==='print-studio'));setMessage(save?'Design saved to your account.':'Your saved designs are below.');}catch(e){setMessage(errorMessage(e));}finally{setBusy(false);}
 }
 async function addToBag(){
  if(!ready||!signedIn())return;
  setBusy(true);
  try{
   const outfit=await saveOutfit();
   const cart=useCartStore.getState();
   if(editingId&&cart.items.some(i=>i.id===editingId))await cart.removeItem(editingId);
   await cart.addCustom({productId:product!.id,size:design.size,color:design.colorName,qty:quantity,outfitId:outfit._id});
   setMessage(editingId?'Your bag item has been updated.':'Your design is in your bag.');setEditingId(null);
  }catch(e){setMessage(errorMessage(e));}finally{setBusy(false);}
 }
 // On your own body: the design goes on as its picture, first on your photo, then in 3D.
 async function tryOn(){
  if(!product||!signedIn())return;
  if(side!=='front'){setSide('front');setSelected('');setMessage('This is the front. Press Try it on me again.');return;}
  const data=capture.current?.();if(!data){setMessage('The picture is still loading. Try again in a moment.');return;}
  setBusy(true);
  try{
   const {avatar}=await api.getAvatar();
   if(!avatar){setMessage('Make your 3D body from a photo in My fit first. Then every piece can go on it.');return;}
   const blob=await (await fetch(data)).blob();
   const {key}=await api.addAvatarPiece({file:new File([blob],'print.png',{type:'image/png'}),kind:'top',title:`Custom ${GARMENTS.find(g=>g.id===design.garmentType)?.name.toLowerCase()}`});
   router.push(`/fit?piece=${key}`);
  }catch(e){setMessage(errorMessage(e));}finally{setBusy(false);}
 }
 return <div className="print-studio">
  <div className="studio-workspace">
   <section className="studio-stage" aria-label="Design preview">{in3d&&<Garment3D key={design.garmentType} design={design} side={side} sizes={product?.sizes||[design.size]} viewRef={shown} onSide={setSide} onSize={size=>patch({size})}/>}<div hidden={in3d}><GarmentPreview design={design} side={side} captureRef={capture} selectedLayerId={selected} onSelectLayer={(id)=>{setSelected(id);setTab('design');}} onMoveLayer={(id,x,y)=>{setDesign(d=>({...d,layers:d.layers.map(l=>l.id===id?{...l,x,y}:l)}));}}/></div><div className="studio-view-controls"><div role="group" aria-label="View">{([['photo','Photo'],['3d','3D']] as const).map(([id,label])=><button key={id} aria-pressed={view===id} onClick={()=>setView(id)}>{label}</button>)}</div><div>{(['front','back'] as const).map(s=><button key={s} aria-pressed={side===s} onClick={()=>{setSide(s);setSelected('');shown.current?.turnTo(s);}}>{s==='front'?'Front':'Back'}</button>)}</div><button onClick={()=>{const data=in3d?shown.current?.picture():capture.current?.();if(data){const a=document.createElement('a');a.href=data;a.download=`coded-fit-${design.garmentType}-${side}.png`;a.click();}else setMessage('The picture is still loading. Try again in a moment.');}} aria-label="Download design preview"><Download size={17}/></button></div><p className="studio-preview-hint">{in3d?'Drag sideways to turn it. To move your design, go back to Photo.':'Drag your text or art to move it on the garment.'}</p><div className="studio-save-row"><button onClick={saveDraft}><Save size={15}/> Save draft</button><button onClick={restoreDraft}>Load draft</button><button disabled={!history.current.length} onClick={undo} aria-label="Undo design change"><RotateCcw size={16}/></button><button disabled={!future.current.length} onClick={redo} aria-label="Redo design change"><RotateCw size={16}/></button></div></section>
   <section className="studio-editor" aria-label="Garment customization"><div className="studio-tabs" role="tablist" aria-label="Customization steps">{[['product','01','Garment'],['design','02','Design'],['finish','03','Size & finish']].map(([id,n,label])=><button role="tab" aria-selected={tab===id} key={id} onClick={()=>setTab(id)}><small>{n}</small>{label}</button>)}</div>
    <div className="studio-panel" role="tabpanel" aria-label={tab}>
    {tab==='product'&&<><h2>Choose a garment</h2><p className="studio-muted">You can change it later. Your design stays on it.</p><div className="studio-garments">{offered.map(g=><button key={g.id} aria-pressed={design.garmentType===g.id} onClick={()=>patch({garmentType:g.id,productId:''})}><img src={garmentPhoto(g.id)} alt=""/>{g.name}</button>)}</div>{loading?<p role="status">Loading garments…</p>:error?<p role="alert">The garments couldn’t load. <button onClick={retry}>Retry</button></p>:product?<p className="studio-muted">A plain {GARMENTS.find(g=>g.id===design.garmentType)?.name.toLowerCase()}, made for you in the colour and cloth you choose. ₹{product.price.toLocaleString('en-IN')} before your print.</p>:<p role="status">We have none of these to print on right now. Choose another garment.</p>}<div className="studio-label">Colour <strong>{design.colorName}</strong></div><div className="studio-swatches">{COLORS.map(([name,hex])=><button key={hex} aria-label={name} aria-pressed={design.colorHex===hex} style={{background:hex}} onClick={()=>patch({colorHex:hex,colorName:name})}>{design.colorHex===hex&&<Check size={16} color={['#ffffff','#d6d2ca','#eac5cb'].includes(hex)?'#111':'#fff'}/>}</button>)}<label className="studio-custom-color" title="Custom garment colour"><input type="color" aria-label="Custom garment colour" value={design.colorHex} onChange={e=>patch({colorHex:e.target.value,colorName:'Custom colour'})}/><Plus size={17}/></label></div><button className="studio-next" onClick={()=>setTab('design')}>Add your design <ArrowUpRight size={16}/></button></>}
    {tab==='design'&&<><h2>Add your design</h2><p className="studio-muted">You are on the <b>{side}</b>. ₹{PRINT_PRICE} for each printed side, up to 8 items in total.</p><div className="studio-design-actions"><button onClick={()=>addLayer('text','YOUR CODE')}><Type size={20}/>Add text</button><button onClick={()=>input.current?.click()} disabled={busy}><Upload size={20}/>Upload art</button></div><input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Upload artwork" onChange={e=>void upload(e.target.files?.[0])}/><p className="studio-muted small">PNG, JPG or WebP · up to 5 MB · use artwork you own or have permission to print.</p><div className="studio-label">Ready symbols <Shapes size={15}/></div><div className="studio-art-library">{ART.map(art=><button key={art} onClick={()=>addLayer('art',art)} aria-label={`Add ${art} artwork`}>{art}</button>)}</div>
     <div className="studio-label">On your garment <span>{design.layers.length}/8</span></div><div className="studio-layers">{!design.layers.length&&<p className="studio-muted">Add text, a symbol or your own image to begin.</p>}{design.layers.map(l=><button key={l.id} aria-pressed={selected===l.id} onClick={()=>{setSelected(l.id);setSide(l.side);}}><span>{l.kind==='image'?'▧':l.kind==='text'?'T':'✦'} {l.text||'Artwork'}</span><small>{l.side}</small></button>)}</div>
     {layer&&<div className="studio-layer-editor"><div className="studio-label">Change this one <div><button aria-label="Duplicate layer" disabled={design.layers.length>=8} onClick={()=>{const id=newId();patch({layers:[...design.layers,{...layer,id,y:Math.min(80,layer.y+10)}]});setSelected(id);}}><Copy size={15}/></button><button aria-label="Delete layer" onClick={()=>{patch({layers:design.layers.filter(l=>l.id!==selected)});setSelected('');}}><Trash2 size={15}/></button></div></div>{layer.kind==='text'&&<label className="studio-field">Your text<input maxLength={60} value={layer.text} onChange={e=>patchLayer({text:e.target.value})}/></label>}<div className="studio-two-fields"><label className="studio-field">Print side<select value={layer.side} onChange={e=>{const value=e.target.value as PrintSide;patchLayer({side:value});setSide(value);}}><option value="front">Front</option><option value="back">Back</option></select></label>{layer.kind!=='image'&&<label className="studio-field">Ink colour<input type="color" value={layer.color} onChange={e=>patchLayer({color:e.target.value})}/></label>}</div>{layer.kind==='text'&&<label className="studio-field">Font<select value={layer.font} onChange={e=>patchLayer({font:e.target.value as PrintLayer['font']})}><option value="sans-serif">Bold modern</option><option value="serif">Editorial serif</option><option value="monospace">Code mono</option></select></label>}{[{key:'x',label:'Horizontal position',min:20,max:80},{key:'y',label:'Vertical position',min:20,max:80},{key:'scale',label:'Design size',min:10,max:80},{key:'rotation',label:'Rotation',min:-180,max:180}].map(c=><label className="studio-slider" key={c.key}><span>{c.label}<b>{layer[c.key as 'x']}{c.key==='rotation'?'°':'%'}</b></span><input type="range" min={c.min} max={c.max} value={layer[c.key as 'x']} onChange={e=>patchLayer({[c.key]:Number(e.target.value)})}/></label>)}<button className="studio-inline-button" onClick={()=>patchLayer({x:50,y:45,rotation:0})}>Center design</button></div>}<button className="studio-next" onClick={()=>setTab('finish')}>Choose size and finish <ArrowUpRight size={16}/></button></>}
    {tab==='finish'&&<><h2>Size and finish</h2><div className="studio-label">Size</div><div className="studio-sizes">{product?.sizes.map(size=><button key={size} aria-pressed={design.size===size} onClick={()=>patch({size})}>{size}</button>)}</div><label className="studio-field">Fit<select value={design.fit} onChange={e=>patch({fit:e.target.value as StudioDesign['fit']})}><option value="slim">Slim</option><option value="regular">Regular</option><option value="relaxed">Relaxed</option><option value="oversized">Oversized</option></select></label><label className="studio-field">Fabric<select value={design.fabricId} onChange={e=>patch({fabricId:e.target.value})}>{fabrics.map(f=><option key={f.fabricId} value={f.fabricId}>{f.name} (+₹{f.priceAdd})</option>)}</select></label>{fabricError&&<p role="alert">{fabricError} <button onClick={loadFabrics}>Retry</button></p>}<label className="studio-field">Quantity<select value={quantity} onChange={e=>setQuantity(Number(e.target.value))}>{Array.from({length:maxQuantity},(_,i)=><option key={i+1}>{i+1}</option>)}</select></label><div className="studio-price-lines"><span>Garment <b>₹{product?.price.toLocaleString('en-IN')||'—'}</b></span><span>Fabric upgrade <b>₹{fabric?.priceAdd||0}</b></span><span>{printedSides(design.layers)} printed {(printedSides(design.layers))===1?'side':'sides'} <b>₹{printPrice}</b></span></div><p className="studio-muted">The picture is a preview. We check the print position before we make it. Want it cut to your body? <Link href="/studio?mode=tailoring">Made to measure</Link>.</p><div className="studio-account-save"><button disabled={busy} onClick={()=>wardrobe(true)}>Save to account</button><button disabled={busy} onClick={()=>wardrobe(false)}>My designs</button></div>{saved.map(item=><button className="studio-saved-design" key={item._id} onClick={()=>{const d=outfitToDesign(item,fabrics);if(!d){setMessage('This design can’t be opened any more.');return;}commit(d);setSelected('');setMessage('Saved design restored.');}}>{item.title} <ArrowUpRight size={15}/></button>)}</>}
    </div><div className="studio-purchase"><div><span>{quantity>1?`${quantity} pieces`:'Your custom piece'}</span><strong>₹{(price*quantity).toLocaleString('en-IN')}</strong></div><button disabled={!ready||busy} onClick={()=>void addToBag()}><ShoppingBag size={17}/> {editingId?'Update bag':'Add to bag'}</button><button className="studio-try" disabled={!product||busy} onClick={()=>void tryOn()}><Shirt size={17}/> Try it on me</button><small>{!product?'Choose an available garment':`${design.layers.length?'Try it on: on your photo in about a minute, then in 3D. ':''}Made for you after you order, so it can’t be returned.`}</small></div>
   </section>
  </div><p role="status" className={`studio-message ${message?'visible':''}`}>{message}</p>
 </div>;
}



