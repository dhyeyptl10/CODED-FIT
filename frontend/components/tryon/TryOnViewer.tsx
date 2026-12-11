'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Camera, Upload, Sparkles, RefreshCw, AlertCircle, ArrowLeftRight } from 'lucide-react';
import {useCatalog} from '@/lib/useCatalog';
import { useSearchParams } from 'next/navigation';
import { api, ApiError, errorMessage } from '@/services/api';

/** Keeps uploads small: longest side 1280px, JPEG. */
async function shrink(dataUrl: string) {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const r = Math.min(1, 1280 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * r);
  c.height = Math.round(img.height * r);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.88);
}

export const TryOnViewer: React.FC = () => {
  const {products}=useCatalog();
  const params=useSearchParams();
  const [selectedGarment,setSelectedGarment]=useState(params.get('productId')||'');
  const [consent,setConsent]=useState(false);
  const streamRef=useRef<MediaStream | null>(null);
  useEffect(()=>()=>{streamRef.current?.getTracks().forEach(t=>t.stop());},[]);
  const [photo, setPhoto] = useState<string | null>(null);
  const [resultPhoto, setResultPhoto] = useState<string | null>(null);
  const [splitPos, setSplitPos] = useState<number>(50);
  const [loading, setLoading] = useState<boolean>(false);
  const [providerNotice, setProviderNotice] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const [cameraActive, setCameraActive] = useState<boolean>(false);

  useEffect(()=>{if(cameraActive && videoRef.current && streamRef.current){videoRef.current.srcObject=streamRef.current;void videoRef.current.play().catch(()=>setProviderNotice('Camera playback failed.'));}},[cameraActive]);

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 800, facingMode: 'user' }
      });
      streamRef.current=stream;
      setCameraActive(true);
    } catch (e) {
      setProviderNotice('We couldn’t open your camera. Allow camera access, or upload a photo instead.');
    }
  };

  const capturePhoto = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoRef.current.videoWidth || 640;
    canvas.height = videoRef.current.videoHeight || 800;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/jpeg');
      setPhoto(data);
      stopCamera();
    }
  };

  const stopCamera = () => {
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach((track) => track.stop());
      videoRef.current.srcObject = null;
      setCameraActive(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size>8*1024*1024){setProviderNotice('Choose a JPG, PNG or WebP under 8 MB.');return;}
    const reader = new FileReader();
    reader.onload = (ev) => {
      setPhoto(ev.target?.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateTryOn = async () => {
    if (!photo || !selectedGarment || !consent) {setProviderNotice('Choose a piece and tick the consent box first.');return;}
    try {
      setLoading(true);
      setProviderNotice(null);
      setResultPhoto(null);
      const task = await api.createTryOnTask(selectedGarment, await shrink(photo));
      if (task.resultImageUrl) { setResultPhoto(task.resultImageUrl); return; }
      if (task.taskId) {
        for (let attempt = 0; attempt < 90; attempt++) {
          await new Promise(resolve => setTimeout(resolve, 2000));
          const { task: t } = await api.getTryOnStatus(task.taskId);
          if (t.resultImageUrl) { setResultPhoto(t.resultImageUrl); return; }
          if (t.status === 'failed') throw new Error(t.error || 'The fitting could not be made. Try a clearer photo.');
        }
        setProviderNotice('This is taking longer than usual. Please try again in a minute.');
      }
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      setProviderNotice(status === 503 ? (errorMessage(e) || 'Photo try-on isn’t switched on yet.') : errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 max-w-6xl mx-auto p-4 sm:p-6">
      <div className="p-4 bg-white rounded-xl space-y-3 lg:col-span-2"><label className="block text-sm">Garment<select className="block border p-2 rounded-lg w-full" value={selectedGarment} onChange={e=>setSelectedGarment(e.target.value)}><option value="">Choose a piece</option>{products.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label className="flex gap-2 text-xs"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} />I agree to use this photo to make the preview. It’s processed on our own server and isn’t stored; only the finished preview is kept, for up to 7 days. It’s my photo, or I have permission to use it.</label></div>
      {/* 1. Viewport / Split Screen */}
      <div className="flex-1 bg-porcelain rounded-2xl border border-border-light overflow-hidden shadow-sm flex flex-col items-center justify-center min-h-[520px] relative">
        {cameraActive ? (
          <div className="relative w-full h-full flex flex-col items-center justify-center bg-black">
            <video ref={videoRef} className="w-full h-full object-cover" />
            {/* AR Biometric guidelines */}
            <div className="absolute inset-0 pointer-events-none border-2 border-gold/40 m-8 rounded-3xl flex flex-col items-center justify-between py-6">
              <div className="w-24 h-32 rounded-full border border-gold/60" />
              <div className="w-48 h-0.5 bg-gold/40" />
              <div className="w-40 h-0.5 bg-gold/40" />
            </div>

            <button
              onClick={capturePhoto}
              className="absolute bottom-6 bg-gold hover:bg-gold-light text-obsidian px-6 py-3 rounded-full font-mono font-bold text-xs shadow-xl tracking-wider uppercase transition-colors"
            >
              Take photo
            </button>
          </div>
        ) : photo ? (
          <div className="relative w-full h-full min-h-[520px] select-none">
            {resultPhoto ? (
              // Split Slider
              <div className="relative w-full h-full overflow-hidden">
                <img src={resultPhoto} alt="Preview of you wearing the piece" className="w-full h-full object-cover" />
                <div
                  className="absolute inset-y-0 left-0 overflow-hidden"
                  style={{ width: `${splitPos}%` }}
                >
                  <img
                    src={photo}
                    alt="Your photo"
                    className="w-full h-full object-cover max-w-none"
                    style={{ width: '100%' }}
                  />
                </div>
                {/* Divider bar */}
                <div
                  className="absolute inset-y-0 w-1 bg-porcelain shadow-lg cursor-ew-resize"
                  style={{ left: `${splitPos}%` }}
                >
                  <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-obsidian text-porcelain flex items-center justify-center shadow-lg border-2 border-porcelain">
                    <ArrowLeftRight size={14} />
                  </div>
                </div>
                {/* Invisible input range */}
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={splitPos}
                  onChange={(e) => setSplitPos(Number(e.target.value))}
                  className="absolute inset-0 opacity-0 cursor-ew-resize w-full h-full"
                />
              </div>
            ) : (
              <img src={photo} alt="Your photo" className="w-full h-full object-cover" />
            )}
          </div>
        ) : (
          <div className="text-center p-8 space-y-4">
            <div className="w-16 h-16 rounded-full bg-alabaster flex items-center justify-center text-gray-400 mx-auto border border-border-light">
              <Camera size={28} />
            </div>
            <div>
              <h3 className="font-headline font-bold text-base text-obsidian uppercase">
                Add your photo
              </h3>
              <p className="text-xs font-mono text-gray-500 mt-1 max-w-sm">
                Take a photo with your camera or upload a clear, front-facing photo of your upper body.
              </p>
            </div>
            <div className="flex gap-3 justify-center">
              <button
                onClick={startCamera}
                className="bg-obsidian hover:bg-gold text-porcelain hover:text-obsidian px-4 py-2.5 rounded-lg text-xs font-mono font-bold tracking-wider transition-colors flex items-center gap-1.5"
              >
                <Camera size={14} />
                <span>Open camera</span>
              </button>
              <label className="bg-alabaster hover:bg-gray-200 text-obsidian border border-border-light px-4 py-2.5 rounded-lg text-xs font-mono font-bold tracking-wider transition-colors cursor-pointer flex items-center gap-1.5">
                <Upload size={14} />
                <span>Upload photo</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFileUpload} className="hidden" />
              </label>
            </div>
          </div>
        )}
      </div>

      {/* 2. Controls Panel */}
      <div className="w-full space-y-6">
        <div className="p-6 bg-porcelain rounded-2xl border border-border-light shadow-sm space-y-4">
          <span className="text-[10px] font-mono font-bold text-gray-500 uppercase tracking-widest block">
            Photo try-on
          </span>
          <h2 className="font-headline font-black text-xl text-obsidian tracking-tight uppercase">
            See it on you
          </h2>
          <p className="text-xs text-gray-600 leading-relaxed font-body">
            Pick a piece, add your photo, and we’ll generate a preview of you wearing it. Previews are a guide; colour and fit can vary slightly.
          </p>

          {photo && (
            <div className="space-y-3 pt-2">
              <button
                onClick={handleGenerateTryOn}
                disabled={loading}
                className="w-full bg-vermillion hover:bg-vermillion-glow text-porcelain py-3.5 rounded-xl font-mono font-bold text-xs tracking-wider uppercase transition-all flex items-center justify-center gap-2 shadow-md"
              >
                <Sparkles size={16} />
                <span>{loading ? 'Making your preview…' : 'Make my preview'}</span>
              </button>

              <button
                onClick={() => {
                  setPhoto(null);
                  setResultPhoto(null);
                  stopCamera();
                }}
                className="w-full bg-alabaster hover:bg-gray-200 text-obsidian py-2.5 rounded-lg font-mono text-xs font-bold border border-border-light transition-colors"
              >
                Use a different photo
              </button>
            </div>
          )}

          {providerNotice && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs font-mono text-amber-800 flex items-start gap-2">
              <AlertCircle size={14} className="shrink-0 mt-0.5 text-amber-600" />
              <span>{providerNotice}</span>
            </div>
          )}
        </div>

        {/* Quality Guidelines */}
        <div className="p-5 bg-alabaster rounded-xl border border-border-light text-xs font-mono space-y-2 text-gray-600">
          <span className="font-bold text-obsidian block uppercase">For the best result</span>
          <ul className="list-disc pl-4 space-y-1 text-[11px]">
            <li>Stand in good frontal lighting with camera at chest height.</li>
            <li>Wear fitted clothing, like a plain tee.</li>
            <li>Keep your whole upper body in the frame.</li>
          </ul>
        </div>
      </div>
    </div>
  );
};
