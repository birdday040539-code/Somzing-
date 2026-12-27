import React, {useCallback, useEffect, useState} from 'react';
import {ArrowLeft, ArrowRight, CheckCircle2, Compass, X} from 'lucide-react';
import type {NavTab} from './DashboardView.tsx';
import type {InteractiveTour} from '../data/manualGuides.ts';

interface TutorialOverlayProps {
  tour: InteractiveTour | null;
  stepIndex: number;
  activeTab: NavTab;
  onNavigate: (tab: NavTab) => void;
  onStepChange: (nextIndex: number) => void;
  onClose: (completed: boolean) => void;
}

interface HighlightBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

export const TutorialOverlay: React.FC<TutorialOverlayProps> = ({
  tour,
  stepIndex,
  activeTab,
  onNavigate,
  onStepChange,
  onClose,
}) => {
  const [box, setBox] = useState<HighlightBox | null>(null);

  const currentStep = tour?.steps[stepIndex] ?? null;

  const measureTarget = useCallback(() => {
    if (!currentStep) {
      setBox(null);
      return;
    }
    const el = document.querySelector(currentStep.selector) as HTMLElement | null;
    if (!el) {
      setBox(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      setBox(null);
      return;
    }
    setBox({
      top: rect.top - 6,
      left: rect.left - 6,
      width: rect.width + 12,
      height: rect.height + 12,
    });
  }, [currentStep]);

  useEffect(() => {
    if (!currentStep) return;

    if (activeTab !== currentStep.targetTab) {
      onNavigate(currentStep.targetTab);
    }

    if (currentStep.actionEvent) {
      window.dispatchEvent(
        new CustomEvent('somxing:tour-action', {detail: currentStep.actionEvent})
      );
    }

    const timer1 = window.setTimeout(() => {
      const el = document.querySelector(currentStep.selector) as HTMLElement | null;
      if (el) {
        el.scrollIntoView({behavior: 'smooth', block: 'center', inline: 'nearest'});
      }
      measureTarget();
    }, 180);

    const timer2 = window.setTimeout(() => {
      measureTarget();
    }, 450);

    const handleViewportChange = () => measureTarget();
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);

    return () => {
      window.clearTimeout(timer1);
      window.clearTimeout(timer2);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [currentStep, activeTab, onNavigate, measureTarget]);

  const handleCloseClean = (completed: boolean) => {
    window.dispatchEvent(
      new CustomEvent('somxing:tour-action', {detail: 'close-product-modal'})
    );
    onClose(completed);
  };

  if (!tour || !currentStep) return null;

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === tour.steps.length - 1;

  // Position floating coachmark card cleanly so it never covers target box
  const placeCardTop = box !== null && box.top > window.innerHeight * 0.52;

  return (
    <div className="fixed inset-0 z-[70] pointer-events-none no-print">
      {/* Semi-transparent dim backdrop when target is not found cleanly */}
      <div className="fixed inset-0 bg-[#2C1E16]/35 pointer-events-auto" />

      {/* Highlight Spotlight Ring around Real DOM Target */}
      {box && (
        <div
          className="fixed rounded-2xl border-4 border-[#EA580C] bg-white/5 shadow-[0_0_0_9999px_rgba(44,30,22,0.45)] transition-all duration-300 pointer-events-none"
          style={{
            top: Math.max(4, box.top),
            left: Math.max(4, box.left),
            width: box.width,
            height: box.height,
          }}
        />
      )}

      {/* Interactive Coachmark Card */}
      <div
        className={`fixed left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-lg z-[75] pointer-events-auto transition-all duration-300 ${
          placeCardTop ? 'top-4 sm:top-6' : 'bottom-4 sm:bottom-6'
        }`}
      >
        <div className="bg-white border-2 border-[#EA580C] rounded-2xl shadow-2xl overflow-hidden">
          <div className="bg-[#2C1E16] text-white px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Compass className="w-4 h-4 text-[#FDBA74] shrink-0" />
              <span className="text-xs font-bold truncate">{tour.title}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs font-mono-num font-bold text-[#FDBA74]">
                ขั้นตอน {stepIndex + 1} / {tour.steps.length}
              </span>
              <button
                type="button"
                onClick={() => handleCloseClean(false)}
                className="p-1 text-[#C4B2A0] hover:text-white cursor-pointer"
                aria-label="ปิดบทฝึกสอน"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="p-4 sm:p-5 space-y-3">
            <h3 className="text-base font-bold text-[#2C1E16]">{currentStep.title}</h3>
            <p className="text-sm text-[#4B382C] leading-relaxed">{currentStep.instruction}</p>

            {!box && currentStep.mobileHint && (
              <p className="text-xs bg-[#FFF7ED] border border-[#FED7AA] text-[#9A3412] rounded-xl px-3 py-2">
                คำแนะนำบนมือถือ: {currentStep.mobileHint}
              </p>
            )}

            {/* Progress Dots Bar */}
            <div className="flex items-center gap-1.5 pt-1">
              {tour.steps.map((st, idx) => (
                <div
                  key={st.id}
                  className={`h-1.5 flex-1 rounded-full transition-colors ${
                    idx <= stepIndex ? 'bg-[#EA580C]' : 'bg-[#EFE8DC]'
                  }`}
                />
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EFE8DC]">
              <button
                type="button"
                onClick={() => handleCloseClean(false)}
                className="px-3 py-2 text-xs font-medium text-[#6E5849] hover:text-[#2C1E16] cursor-pointer"
              >
                ข้ามบทเรียน
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isFirst}
                  onClick={() => onStepChange(Math.max(0, stepIndex - 1))}
                  className="px-3.5 py-2 text-xs font-semibold border border-[#E0D5C5] rounded-xl text-[#2C1E16] hover:bg-[#FAF7F2] disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>ก่อนหน้า</span>
                </button>

                {!isLast ? (
                  <button
                    type="button"
                    onClick={() => onStepChange(stepIndex + 1)}
                    className="px-4 py-2 text-xs font-bold bg-[#EA580C] hover:bg-[#C2410C] text-white rounded-xl inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>ถัดไป</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleCloseClean(true)}
                    className="px-4 py-2 text-xs font-bold bg-[#15803D] hover:bg-[#166534] text-white rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>จบบทเรียน</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
