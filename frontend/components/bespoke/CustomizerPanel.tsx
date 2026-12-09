'use client';

import React from 'react';
import {useCatalog} from '@/lib/useCatalog';
import { ShoppingBag } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { api, errorMessage } from '@/services/api';
import { GarmentType } from '@coded-fit/shared';
import { useCustomizerStore } from '@/store/customizerStore';
import { useCartStore } from '@/store/cartStore';
import { useFitStore } from '@/store/fitStore';
import { FabricSelector } from './FabricSelector';
import { CollarSelector } from './CollarSelector';
import { CuffSelector } from './CuffSelector';
import { ButtonSelector } from './ButtonSelector';
import { MonogramEditor } from './MonogramEditor';

const GARMENT_TYPES: { id: GarmentType; label: string }[] = [
  { id: 'shirt', label: 'Bespoke Shirt' },
  { id: 'tshirt', label: 'Fitted Tee' },
  { id: 'oversized-tee', label: 'Boxy Tee' },
  { id: 'hoodie', label: 'Atelier Hoodie' },
  { id: 'pants', label: 'Pleated Trouser' }
];

const COLOR_PALETTE = [
  { name: 'Obsidian Black', hex: '#0B0C0F' },
  { name: 'Pure Porcelain', hex: '#FFFFFF' },
  { name: 'Alabaster Cream', hex: '#FAF8F5' },
  { name: 'Deep Navy', hex: '#1E3A8A' },
  { name: 'Atelier Red', hex: '#7F1D1D' },
  { name: 'Ahmedabad Gold', hex: '#C9A84C' },
  { name: 'Charcoal Slate', hex: '#282B30' },
  { name: 'Forest Olive', hex: '#0F766E' }
];

const FIT_OPTIONS = ['slim', 'regular', 'relaxed', 'oversized'] as const;

export const CustomizerPanel: React.FC = () => {
  const {
    garmentType,
    colorHex,
    colorName,
    fit,
    activeTab,
    setGarmentType,
    setColor,
    setFit,
    setActiveTab,
    getCustomizationSnapshot
  } = useCustomizerStore();

  const {products}=useCatalog();
  const categories:Record<string,string>={shirt:'Shirts',tshirt:'T-Shirts','oversized-tee':'T-Shirts',hoodie:'Hoodies',pants:'Bottoms',jacket:'Jackets'};
  // Only pieces the store offers made to measure can be tailored.
  const product=products.find(p=>p.customizable&&p.category===categories[garmentType]);
  React.useEffect(()=>{if(product)useCustomizerStore.setState({basePrice:product.price});},[product?.id,product?.price]);
  const { recommendedSize, verifiedByUser } = useFitStore();
  const [size,setSize]=React.useState('');
  React.useEffect(()=>{if(product&&!product.sizes.includes(size))setSize(verifiedByUser&&product.sizes.includes(recommendedSize)?recommendedSize:product.sizes.includes('M')?'M':product.sizes[0]||'');},[product?.id,size,verifiedByUser,recommendedSize]);
  const [busy, setBusy] = React.useState(false);
  const [note, setNote] = React.useState<{text:string;error:boolean}|null>(null);

  const snapshot = getCustomizationSnapshot();

  const handleAddCustomToBag = async () => {
    if(!product||busy) return;
    const auth=useAuthStore.getState();
    if(!auth.isAuthenticated){auth.openLoginModal('signin');setNote({text:'Sign in to save your design and add it to your bag.',error:true});return;}
    const s = useCustomizerStore.getState();
    setBusy(true);setNote(null);
    try{
      const {outfit}=await api.saveDesign({source:'tailoring',productId:product.id,size,colorName,colorHex,fit,fabricId:s.fabricId,garmentType,collar:s.collar,cuff:s.cuff,button:s.button,pocket:s.pocket,monogram:s.monogramEnabled?s.monogramText:'',title:`Tailored ${product.name}`});
      await useCartStore.getState().addCustom({productId:product.id,size,color:colorName,qty:1,outfitId:outfit._id});
      setNote({text:`Added to your bag at ₹${Math.round(outfit.estimatedPrice).toLocaleString('en-IN')}.`,error:false});
    }catch(e){setNote({text:errorMessage(e),error:true});}finally{setBusy(false);}
  };

  return (
    <div className="flex flex-col h-full bg-porcelain rounded-2xl border border-border-light shadow-sm overflow-hidden">
      {/* 1. Header with Garment Type Pills */}
      <div className="p-4 bg-alabaster border-b border-border-light">
        <span className="text-[10px] font-mono font-bold text-gray-500 uppercase tracking-widest block mb-2">
          SELECT GARMENT ARCHETYPE
        </span>
        <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
          {GARMENT_TYPES.map((g) => (
            <button
              key={g.id}
              onClick={() => setGarmentType(g.id)}
              className={`px-3 py-1.5 rounded-full font-mono text-xs font-bold whitespace-nowrap transition-colors border ${
                garmentType === g.id
                  ? 'bg-obsidian text-porcelain border-obsidian'
                  : 'bg-porcelain text-obsidian border-border-light hover:border-obsidian'
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>
      </div>

      {/* 2. Customization Tabs */}
      <div className="flex border-b border-border-light text-xs font-mono bg-porcelain">
        {(['garment', 'fabric', 'color', 'details'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`flex-1 py-2.5 font-bold uppercase transition-colors text-center ${
              activeTab === tab
                ? 'text-obsidian border-b-2 border-gold bg-alabaster/40'
                : 'text-gray-400 hover:text-obsidian'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* 3. Tab Body */}
      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        {/* Garment Fit Tab */}
        {(activeTab === 'garment' || activeTab === 'details') && (
          <div className="space-y-3">
            <label className="text-xs font-mono font-bold text-gray-700 uppercase block">
              DRAPE &amp; SILHOUETTE FIT
            </label>
            <div className="grid grid-cols-4 gap-2">
              {FIT_OPTIONS.map((f) => (
                <button
                  key={f}
                  onClick={() => setFit(f)}
                  className={`py-2 rounded-lg font-mono text-xs font-bold uppercase border transition-colors ${
                    fit === f
                      ? 'bg-gold text-obsidian border-gold'
                      : 'bg-alabaster text-obsidian border-border-light hover:border-obsidian'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Color Palette */}
        {(activeTab === 'color' || activeTab === 'garment') && (
          <div className="space-y-2.5">
            <div className="flex justify-between items-center text-xs font-mono">
              <span className="text-gray-500 font-bold uppercase">ATELIER COLORWAY:</span>
              <strong className="text-obsidian">{colorName}</strong>
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
              {COLOR_PALETTE.map((c) => (
                <button
                  key={c.hex}
                  onClick={() => setColor(c.hex, c.name)}
                  className={`w-9 h-9 rounded-full p-0.5 border-2 transition-all mx-auto ${
                    colorHex === c.hex ? 'border-obsidian scale-110 shadow-sm' : 'border-transparent hover:scale-105'
                  }`}
                  title={c.name}
                >
                  <div
                    className="w-full h-full rounded-full border border-gray-300"
                    style={{ backgroundColor: c.hex }}
                  />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Fabric Selector */}
        {(activeTab === 'fabric' || activeTab === 'garment') && <FabricSelector />}

        {/* Tailoring Details */}
        {(activeTab === 'details' || activeTab === 'garment') && (
          <div className="space-y-5 pt-2">
            <CollarSelector />
            <CuffSelector />
            <ButtonSelector />
            <MonogramEditor />
          </div>
        )}
      </div>

      {/* 4. Bottom Order Drawer Summary */}
      <div className="p-5 bg-alabaster border-t border-border-light space-y-3">
        <div className="flex justify-between items-baseline font-mono text-xs">
          <span className="text-gray-500">Estimated price</span>
          <span className="font-headline font-black text-xl text-obsidian">
            ₹{snapshot.totalCustomPrice.toLocaleString('en-IN')}
          </span>
        </div>

        {product && (
          <label className="flex items-center justify-between gap-3 text-sm">
            <span className="text-gray-600">Base size{verifiedByUser ? ' (from your measurements)' : ''}</span>
            <select className="cf-input !w-auto !py-1.5" value={size} onChange={e=>setSize(e.target.value)}>{product.sizes.map(s=><option key={s}>{s}</option>)}</select>
          </label>
        )}
        <button disabled={!product||busy||!size} onClick={()=>void handleAddCustomToBag()} className="cf-btn cf-btn-primary w-full !py-4">
          <ShoppingBag size={16} /> {busy ? 'Adding…' : 'Add to bag'}
        </button>
        {note && <p role="status" className={`text-xs text-center ${note.error?'text-vermillion':'text-emerald-700'}`}>{note.text}</p>}
        <p className="text-[11px] text-gray-500 text-center">
          {product ? `Based on ${product.name}. Made to order; the final price is confirmed in your bag.` : 'This garment isn’t offered made to measure yet. Choose another garment.'}
        </p>
      </div>
    </div>
  );
};
