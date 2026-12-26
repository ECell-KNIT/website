"use client";
import { useEffect, useRef, useState } from "react";
import type { CertificateLayout } from "./certificate-layout";

type Target = "name" | "code" | "qr";
const fields = [
  ["nameX", "Name horizontal (%)"], ["nameY", "Name vertical (%)"],
  ["nameSize", "Name size (% of height, 2–8)"],
  ["codeX", "ID horizontal (%)"], ["codeY", "ID vertical (%)"],
  ["qrX", "QR horizontal (%)"], ["qrY", "QR vertical (%)"],
  ["qrSize", "QR size (% of width, 9–20)"],
] as const;
export function CertificatePlacement({ initial, background }: { initial: CertificateLayout; background?: string }) {
  const [layout, setLayout] = useState(initial);
  const [target, setTarget] = useState<Target>("name");
  const [image, setImage] = useState<File>();
  const [loaded, setLoaded] = useState<HTMLImageElement>();
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const img = new Image();
    const reader = new FileReader();
    let active = true;
    img.onload = () => { if (active) setLoaded(img); };
    img.onerror = () => { if (active) setLoaded(undefined); };
    if (image) {
      reader.onload = () => { if (active && typeof reader.result === "string") img.src = reader.result; };
      reader.readAsDataURL(image);
    } else if (background) img.src = background;
    else setLoaded(undefined);
    return () => { active = false; if (reader.readyState === FileReader.LOADING) reader.abort(); };
  }, [image, background]);
  useEffect(() => {
    const c = canvas.current;
    if (!c || !loaded) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    c.width = 840;
    c.height = Math.round(840 * loaded.naturalHeight / loaded.naturalWidth);
    ctx.drawImage(loaded, 0, 0, c.width, c.height);
    const x = (p: number) => c.width * p / 100;
    const y = (p: number) => c.height * p / 100;
    const text = (value: string, px: number, py: number, size: number) => {
      ctx.fillStyle = layout.ink === "dark" ? "#131313" : "#ffffff";
      ctx.font = size + "px sans-serif";
      ctx.textBaseline = "middle";
      ctx.textAlign = "center";
      ctx.fillText(value, x(px), y(py), Math.max(12, 2 * Math.min(x(px), c.width - x(px)) - 12));
    };
    text("Sample Participant", layout.nameX, layout.nameY, c.height * layout.nameSize / 100);
    text("Certificate ID: 00000000000000000000000000000000", layout.codeX, layout.codeY, 10);
    const size = x(layout.qrSize), qx = x(layout.qrX), qy = y(layout.qrY);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(qx - size / 2, qy - size / 2, size, size);
    ctx.strokeStyle = "#252525";
    ctx.strokeRect(qx - size / 2 + 4, qy - size / 2 + 4, size - 8, size - 8);
    ctx.fillStyle = "#222222";
    ctx.font = "15px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("QR", qx, qy);
  }, [layout, loaded]);
  return <>
    <label>Canva certificate image
      <input type="file" name="certificateImage" accept="image/png,image/jpeg,image/webp" onChange={e => setImage(e.target.files?.[0])} />
    </label>
    {loaded && <>
      <p>Choose an element, then tap its position on the certificate.</p>
      <div className="reg-tools">
        {(["name","code","qr"] as const).map(t => <button key={t} type="button" aria-pressed={target === t}
          className={"btn " + (target === t ? "" : "outline")} onClick={() => setTarget(t)}>
          {t === "name" ? "Place name" : t === "code" ? "Place ID" : "Place QR"}
        </button>)}
      </div>
      <canvas ref={canvas} className="certificate-canvas" aria-label="Certificate position preview; use the numeric controls below for keyboard placement"
        onClick={e => {
          const r = e.currentTarget.getBoundingClientRect();
          const clamp = (n:number,min:number,max:number) => Math.round(Math.min(max,Math.max(min,n)));
          const n = layout.qrSize;
          const x = clamp(100*(e.clientX-r.left)/r.width, target === "qr" ? Math.max(5,n/2) : 5,
            target === "qr" ? Math.min(95,100-n/2) : 95);
          const y = clamp(100*(e.clientY-r.top)/r.height, target === "qr" ? n : 5, target === "qr" ? 100-n : 95);
          setLayout(prev => ({...prev,[target+"X"]:x,[target+"Y"]:y}));
        }} />
      <small>Position preview only. Open the saved sample PDF for the real QR and final text rendering.</small>
    </>}
    <details>
      <summary>Adjust exact position and text size</summary>
      <div className="certificate-layout">
        {fields.map(([key,label]) => <label key={key}>{label}
          <input required type="number" name={key} value={layout[key]} min={key === "nameSize" ? 2 : key === "qrSize" ? 9 : 5}
            max={key === "nameSize" ? 8 : key === "qrSize" ? 20 : 95}
            onChange={e => setLayout(prev => ({...prev,[key]:Number(e.target.value)}))} />
        </label>)}
        <label>Text color
          <select name="ink" value={layout.ink} onChange={e => setLayout(prev => ({...prev,ink:e.target.value === "light" ? "light" : "dark"}))}>
            <option value="dark">Dark</option><option value="light">White</option>
          </select>
        </label>
      </div>
    </details>
  </>;
}
