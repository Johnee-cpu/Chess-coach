import { useEffect, useState } from 'react';
import { Sword } from 'lucide-react';

interface SplashScreenProps {
  onFinish: () => void;
}

export function SplashScreen({ onFinish }: SplashScreenProps) {
  const [progress, setProgress] = useState(0);
  const [isExiting, setIsExiting] = useState(false);

  useEffect(() => {
    const duration = 5000; // 5 seconds
    const interval = 50;
    const increment = (interval / duration) * 100;

    const timer = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 100) {
          clearInterval(timer);
          handleFinish();
          return 100;
        }
        return prev + increment;
      });
    }, interval);

    return () => clearInterval(timer);
  }, []);

  const handleFinish = () => {
    setIsExiting(true);
    setTimeout(onFinish, 600); // Allow time for exit animation
  };

  return (
    <div
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-slate-950 transition-all duration-700 ease-in-out ${
        isExiting ? 'opacity-0 scale-110 pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      <div className="relative flex flex-col items-center">
        {/* Glowing Emblem */}
        <div className="relative mb-8">
          <div className="absolute inset-0 blur-2xl bg-amber-500/20 rounded-full animate-pulse" />
          <div className="relative bg-slate-900 p-6 rounded-3xl border border-slate-800 shadow-2xl">
            <Sword className="h-16 w-16 text-amber-500 animate-bounce" style={{ animationDuration: '3s' }} />
          </div>
        </div>

        <h1 className="text-3xl font-black tracking-tighter text-white mb-2">
          KNIGHTLINE <span className="text-amber-500">AI</span>
        </h1>
        <p className="text-slate-400 text-sm font-medium tracking-widest uppercase">Chess Coach</p>

        {/* Progress Bar */}
        <div className="mt-12 w-64 h-1.5 bg-slate-800 rounded-full overflow-hidden">
          <div
            className="h-full bg-amber-500 transition-all duration-100 ease-linear shadow-[0_0_12px_rgba(245,158,11,0.5)]"
            style={{ width: `${progress}%` }}
          />
        </div>

        <button
          onClick={handleFinish}
          className="mt-10 text-xs font-bold text-slate-500 hover:text-slate-300 uppercase tracking-widest transition-colors"
        >
          Tap to Skip
        </button>
      </div>

      <div className="absolute bottom-8 text-[10px] font-mono text-slate-600 uppercase tracking-widest">
        v2.0.0 · Powered by Stockfish & Gemini
      </div>
    </div>
  );
}
