import { referencePortion, forServings } from "../services/portions";
import { getFavoriteMeals } from "../services/storageService";
import type { ModalMacros, ScanMetadata } from "../types";
import { useEffect, useRef, useState } from "react";
import { X, Zap, RotateCw, Barcode, Search, AlertCircle, Loader2 } from "lucide-react";
import {
  DEMO_BARCODES,
  DemoBarcode,
  lookupBarcode,
  ScannedProduct,
  scanVideoFrameWithBarcodeDetector,
} from "../services/barcodeService";
import { MealPeriod } from "../services/storageService";
import { Haptics, ImpactStyle } from "@capacitor/haptics";

interface BarcodeScannerModalProps {
  onClose: () => void;
  onLogProduct: (entry: ModalMacros, scanMeta: ScanMetadata) => void;
}

export default function BarcodeScannerModal({ onClose, onLogProduct }: BarcodeScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [manualCode, setManualCode] = useState("");
  const [loading, setLoading] = useState(false);

  // Start camera stream
  useEffect(() => {
    let active = true;
    let owned: MediaStream | undefined;

    async function startCamera() {
      setCameraError(null);
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraError("Camera access is not supported in this environment. You can use demo barcodes or manual entry.");
          return;
        }

        const mediaStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });

        owned = mediaStream;
        if (active) {
          setStream(mediaStream);
          if (videoRef.current) {
            videoRef.current.srcObject = mediaStream;
          }
        } else {
          mediaStream.getTracks().forEach((t) => t.stop());
        }
      } catch (err) {
        console.warn("Camera stream error:", err);
        setCameraError("Camera permission denied or camera not found. Use Demo Barcodes or manual input below.");
      }
    }

    startCamera();

    return () => {
      active = false;
      if (owned) {
        owned.getTracks().forEach((t) => t.stop());
      }
    };
  }, [facingMode]);

  // Video frame scanning loop with BarcodeDetector API
  useEffect(() => {
    if (!stream || loading) return;

    let active = true;
    let detecting = false;
    const runScan = async () => {
      if (detecting) return;
      if (videoRef.current && videoRef.current.readyState === 4) {
        detecting = true;
        const detected = await scanVideoFrameWithBarcodeDetector(videoRef.current);
        detecting = false;
        if (active && detected) {
          handleBarcodeDetected(detected);
        }
      }
    };

    const scanInterval = setInterval(runScan, 400);

    return () => {
      active = false;
      clearInterval(scanInterval);
    };
  }, [stream, loading]);

  const triggerHaptic = async () => {
    try {
      await Haptics.impact({ style: ImpactStyle.Heavy });
    } catch {
      // ignore
    }
  };

  const lookupRequest = useRef(0);
  useEffect(() => () => { lookupRequest.current++; }, []);

  const handleBarcodeDetected = async (raw: string) => {
    const barcode = raw.trim();
    if (!/^\d{8,14}$/.test(barcode)) {
      setLookupError("Enter the 8–14 digits printed below the barcode.");
      return;
    }
    const request = ++lookupRequest.current;
    setLookupError(null);
    setLoading(true);
    triggerHaptic();
    try {
      const saved = getFavoriteMeals().find(
        (f) => f.barcode?.replace(/^0+(?=.)/, "") === barcode.replace(/^0+(?=.)/, "")
      );
      const p: ScannedProduct = saved
        ? {
            ...saved,
            barcode,
            servingSize: saved.servingSize || "1 serving",
            servingWeightGrams: saved.grams,
            source: "local_database",
            confidence: "high",
          }
        : await lookupBarcode(barcode);
      if (request !== lookupRequest.current) return;

      const base = referencePortion({ ...p, grams: p.servingWeightGrams });
      const h = new Date().getHours();
      const period: MealPeriod = h < 12 ? "morning" : h < 17 ? "afternoon" : "evening";

      onLogProduct(
        {
          ...forServings(base, 1),
          perServing: base,
          servings: 1,
          name: p.name,
          time: period,
          servingSize: p.servingSize,
          barcode: p.barcode,
        },
        {
          barcode: p.barcode,
          brand: p.brand,
          imageUrl: p.imageUrl,
          confidence: p.confidence,
        }
      );
      onClose();
    } catch (err) {
      console.error("Barcode lookup failed", err);
      if (request === lookupRequest.current) {
        setLookupError("Could not look up that barcode. Try again or enter it manually.");
      }
    } finally {
      if (request === lookupRequest.current) setLoading(false);
    }
  };

  const toggleTorch = async () => {
    if (!stream) return;
    const track = stream.getVideoTracks()[0];
    try {
      const capabilities = (track as any).getCapabilities?.() || {};
      if ("torch" in capabilities) {
        const next = !torchOn;
        await (track as any).applyConstraints({ advanced: [{ torch: next }] });
        setTorchOn(next);
      } else {
        setTorchOn(!torchOn);
      }
    } catch {
      setTorchOn(!torchOn);
    }
  };

  const toggleCamera = () => {
    setFacingMode((prev) => (prev === "environment" ? "user" : "environment"));
  };

  const handleSelectDemo = (demo: DemoBarcode) => {
    if (!loading) handleBarcodeDetected(demo.barcode);
  };

  const handleManualSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (manualCode.trim() && !loading) {
      handleBarcodeDetected(manualCode.trim());
    }
  };

  return (
    <div className="absolute inset-0 z-50 bg-[#0A0A0C] flex flex-col justify-between overflow-hidden">
      {/* Header bar */}
      <div className="flex items-center justify-between px-4 pt-12 pb-3 z-10 bg-gradient-to-b from-[#0A0A0C] to-transparent">
        <div className="flex items-center gap-2">
          <Barcode size={18} className="text-[#00D98A]" />
          <span className="text-[15px] font-medium text-foreground" style={{ fontFamily: "Inter, sans-serif" }}>
            Scan Food Barcode
          </span>
        </div>
        <button
          onClick={onClose}
          aria-label="Close scanner"
          className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white active:scale-90 transition-transform"
        >
          <X size={18} />
        </button>
      </div>

      {/* Main viewport area */}
      <div className="relative flex-1 flex flex-col items-center justify-center overflow-hidden px-4">
        {/* Video feed or camera fallback */}
        {!cameraError ? (
          <div className="absolute inset-0 overflow-hidden">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover opacity-80"
            />
            <div className="absolute inset-0 bg-black/40" />
          </div>
        ) : (
          <div className="z-10 px-6 py-4 rounded-xl bg-white/5 border border-white/10 max-w-sm text-center mb-4">
            <AlertCircle size={28} className="mx-auto text-amber-400 mb-2" />
            <p className="text-[12px] text-muted-foreground leading-relaxed mb-3">{cameraError}</p>
          </div>
        )}

        {lookupError && (
          <div className="relative z-10 px-4 py-2.5 rounded-xl bg-[#FF6B6B]/15 border border-[#FF6B6B]/30 text-[#FF6B6B] text-[12px] max-w-sm text-center mb-4">
            {lookupError}
          </div>
        )}

        {/* Viewfinder Reticle */}
        <div className="relative z-10 w-64 h-48 rounded-2xl border-2 border-[#00D98A]/70 flex flex-col items-center justify-center p-4 backdrop-blur-[1px] shadow-[0_0_30px_rgba(0,217,138,0.2)]">
          {/* Corner brackets */}
          <div className="absolute -top-1 -left-1 w-5 h-5 border-t-4 border-l-4 border-[#00D98A] rounded-tl-lg" />
          <div className="absolute -top-1 -right-1 w-5 h-5 border-t-4 border-r-4 border-[#00D98A] rounded-tr-lg" />
          <div className="absolute -bottom-1 -left-1 w-5 h-5 border-b-4 border-l-4 border-[#00D98A] rounded-bl-lg" />
          <div className="absolute -bottom-1 -right-1 w-5 h-5 border-b-4 border-r-4 border-[#00D98A] rounded-br-lg" />

          {/* Animated laser scanning line */}
          <div className="absolute left-3 right-3 h-[2px] bg-[#00D98A] animate-pulse shadow-[0_0_10px_#00D98A]" />

          {loading ? (
            <div className="flex flex-col items-center gap-2">
              <Loader2 size={24} className="animate-spin text-[#00D98A]" />
              <span className="text-[11px] font-mono text-[#00D98A]">Fetching Open Food Facts...</span>
            </div>
          ) : (
            <span className="text-[11px] text-white/80 font-mono tracking-wider uppercase text-center">
              Align barcode in box
            </span>
          )}
        </div>

        {/* Camera control buttons */}
        {!cameraError && (
          <div className="relative z-10 flex gap-4 mt-6">
            <button
              onClick={toggleTorch}
              className={`p-3 rounded-full backdrop-blur-md transition-all ${
                torchOn ? "bg-[#00D98A] text-black" : "bg-white/15 text-white"
              }`}
              title="Toggle Flash"
            >
              <Zap size={18} />
            </button>
            <button
              onClick={toggleCamera}
              className="p-3 rounded-full bg-white/15 text-white backdrop-blur-md active:scale-95 transition-transform"
              title="Switch Camera"
            >
              <RotateCw size={18} />
            </button>
          </div>
        )}
      </div>

      {/* Bottom Tray: Demo Barcodes & Manual UPC Input */}
      <div className="z-10 bg-[#141418] border-t border-white/10 p-4 rounded-t-3xl shadow-2xl">
        {/* Quick Demo Barcodes */}
        <div className="mb-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] tracking-widest uppercase text-muted-foreground font-semibold">
              Quick Test Products
            </span>
            <span className="text-[9px] text-muted-foreground font-mono">1-tap demo scan</span>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: "none" }}>
            {DEMO_BARCODES.map((item) => (
              <button
                key={item.barcode}
                disabled={loading}
                onClick={() => handleSelectDemo(item)}
                className="shrink-0 flex items-center gap-2 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-left transition-all active:scale-95 disabled:opacity-50"
              >
                <div className="w-2 h-2 rounded-full bg-[#00D98A]" />
                <div>
                  <div className="text-[11px] font-medium text-white max-w-[130px] truncate">{item.name}</div>
                  <div className="text-[9px] font-mono text-muted-foreground">{item.calories} kcal · {item.protein}g P</div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Manual Barcode Input */}
        <form onSubmit={handleManualSearch} className="flex gap-2">
          <div className="flex-1 flex items-center bg-[#1A1A22] rounded-xl px-3 border border-white/10">
            <Search size={14} className="text-muted-foreground mr-2 shrink-0" />
            <input
              type="text"
              placeholder="Or enter barcode (e.g. 0888849000043)"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              className="w-full bg-transparent text-white text-[12px] py-2.5 outline-none font-mono placeholder:text-muted-foreground"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !manualCode.trim()}
            className="px-4 py-2.5 rounded-xl bg-[#00D98A] text-black text-[12px] font-semibold flex items-center gap-1 disabled:opacity-50 active:scale-95"
          >
            Lookup
          </button>
        </form>
      </div>
    </div>
  );
}
