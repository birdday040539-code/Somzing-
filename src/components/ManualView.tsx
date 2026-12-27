import React, {useMemo, useState} from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BookOpen,
  Calculator,
  CheckCircle2,
  Circle,
  Compass,
  ExternalLink,
  FlaskConical,
  HelpCircle,
  Lightbulb,
  Play,
  Search,
  Sparkles,
} from 'lucide-react';
import type {
  LearningProgress,
  PracticeMissionsState,
} from '../types/bakery.ts';
import {ACCOUNTING_LESSONS} from '../data/accountingLessons.ts';
import type {QuizQuestion} from '../data/manualGuides.ts';
import {INTERACTIVE_TOURS, MANUAL_TOPICS} from '../data/manualGuides.ts';
import {formatNumber} from '../utils/format.ts';
import type {NavTab} from './DashboardView.tsx';
import {ManualScreenPreview} from './ManualScreenPreview.tsx';
import {PracticeModeWorkspace} from './PracticeModeWorkspace.tsx';

export type ManualSectionTab = 'manual' | 'tutorials' | 'accounting' | 'practice';

interface ManualViewProps {
  storeName?: string;
  logoUrl?: string;
  progress: LearningProgress;
  section: ManualSectionTab;
  selectedTopicId: string;
  selectedLessonId: string;
  onSectionChange: (section: ManualSectionTab) => void;
  onSelectTopic: (topicId: string) => void;
  onSelectLesson: (lessonId: string) => void;
  onToggleManualDone: (topicId: string) => void;
  onToggleLessonDone: (lessonId: string) => void;
  onSaveQuizScore: (quizId: string, score: number, total: number, passed: boolean) => void;
  onCompleteMission: (key: keyof PracticeMissionsState) => void;
  onStartTour: (tourId: string) => void;
  onNavigateApp: (tab: NavTab) => void;
}

const QuizCard: React.FC<{
  quizId: string;
  questions: QuizQuestion[];
  savedScore?: {score: number; total: number; passed: boolean};
  onSubmitQuiz: (score: number, total: number, passed: boolean) => void;
}> = ({quizId, questions, savedScore, onSubmitQuiz}) => {
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitted, setSubmitted] = useState(false);

  const allAnswered = questions.every((q) => typeof answers[q.id] === 'number');

  const handleCheck = () => {
    let correct = 0;
    for (const q of questions) {
      if (answers[q.id] === q.correctIndex) correct += 1;
    }
    setSubmitted(true);
    onSubmitQuiz(correct, questions.length, correct === questions.length);
  };

  return (
    <div className="bg-[#FFF7ED] border border-[#FED7AA] rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-[#9A3412] flex items-center gap-2">
          <Award className="w-4 h-4 text-[#EA580C]" />
          <span>แบบทดสอบสั้นหลังจบบทเรียน ({questions.length} ข้อ)</span>
        </h3>
        {savedScore && (
          <span
            className={`text-xs font-bold font-mono-num px-2.5 py-1 rounded-lg ${
              savedScore.passed
                ? 'bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0]'
                : 'bg-white text-[#9A3412] border border-[#FED7AA]'
            }`}
          >
            คะแนนล่าสุด {savedScore.score} / {savedScore.total}
          </span>
        )}
      </div>

      <div className="space-y-4">
        {questions.map((q, qIdx) => {
          const chosen = answers[q.id];
          return (
            <div key={`${quizId}_${q.id}`} className="bg-white border border-[#E7DFD3] rounded-xl p-4 space-y-2.5">
              <p className="text-sm font-semibold text-[#2C1E16]">
                {qIdx + 1}. {q.question}
              </p>
              <div className="space-y-2">
                {q.options.map((opt, oIdx) => {
                  const isSelected = chosen === oIdx;
                  const isCorrectOpt = q.correctIndex === oIdx;
                  let style =
                    'bg-[#FAF7F2] border-[#E0D5C5] text-[#2C1E16] hover:border-[#EA580C]';
                  if (submitted) {
                    if (isCorrectOpt) {
                      style = 'bg-[#F0FDF4] border-[#15803D] text-[#15803D] font-semibold';
                    } else if (isSelected && !isCorrectOpt) {
                      style = 'bg-[#FEF2F2] border-[#B91C1C] text-[#B91C1C]';
                    }
                  } else if (isSelected) {
                    style = 'bg-[#FFF7ED] border-[#EA580C] text-[#9A3412] font-semibold';
                  }

                  return (
                    <button
                      key={oIdx}
                      type="button"
                      onClick={() => {
                        setSubmitted(false);
                        setAnswers((prev) => ({...prev, [q.id]: oIdx}));
                      }}
                      className={`w-full text-left px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm transition-colors cursor-pointer ${style}`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
              {submitted && (
                <p
                  className={`text-xs p-2.5 rounded-lg ${
                    chosen === q.correctIndex
                      ? 'bg-[#F0FDF4] text-[#15803D]'
                      : 'bg-[#FFFBEB] text-[#92400E]'
                  }`}
                >
                  {chosen === q.correctIndex ? 'ถูกต้อง! ' : 'คำอธิบาย: '}
                  {q.explanation}
                </p>
              )}
            </div>
          );
        })}
      </div>

      <button
        type="button"
        disabled={!allAnswered}
        onClick={handleCheck}
        className="px-4 py-2.5 bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-50 text-white text-xs font-bold rounded-xl cursor-pointer"
      >
        ตรวจคำตอบและบันทึกผล
      </button>
    </div>
  );
};

export const ManualView: React.FC<ManualViewProps> = ({
  storeName,
  logoUrl,
  progress,
  section,
  selectedTopicId,
  selectedLessonId,
  onSectionChange,
  onSelectTopic,
  onSelectLesson,
  onToggleManualDone,
  onToggleLessonDone,
  onSaveQuizScore,
  onCompleteMission,
  onStartTour,
  onNavigateApp,
}) => {
  const [searchText, setSearchText] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'done' | 'todo'>('all');

  const totalItems = MANUAL_TOPICS.length + ACCOUNTING_LESSONS.length;
  const completedCount =
    progress.completedManualIds.length + progress.completedLessonIds.length;
  const remainingCount = Math.max(0, totalItems - completedCount);
  const progressPct = Math.round((completedCount / Math.max(1, totalItems)) * 100);

  const filteredTopics = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return MANUAL_TOPICS.filter((t) => {
      const done = progress.completedManualIds.includes(t.id);
      if (statusFilter === 'done' && !done) return false;
      if (statusFilter === 'todo' && done) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.summary.toLowerCase().includes(q)
      );
    });
  }, [searchText, statusFilter, progress.completedManualIds]);

  const activeTopic = useMemo(
    () =>
      MANUAL_TOPICS.find((t) => t.id === selectedTopicId) ?? MANUAL_TOPICS[0],
    [selectedTopicId]
  );

  const activeTopicIdx = MANUAL_TOPICS.findIndex((t) => t.id === activeTopic.id);
  const nextTopic =
    activeTopicIdx >= 0 && activeTopicIdx < MANUAL_TOPICS.length - 1
      ? MANUAL_TOPICS[activeTopicIdx + 1]
      : null;

  const filteredLessons = useMemo(() => {
    return ACCOUNTING_LESSONS.filter((l) => {
      const done = progress.completedLessonIds.includes(l.id);
      if (statusFilter === 'done' && !done) return false;
      if (statusFilter === 'todo' && done) return false;
      return true;
    });
  }, [statusFilter, progress.completedLessonIds]);

  const activeLesson = useMemo(
    () =>
      ACCOUNTING_LESSONS.find((l) => l.id === selectedLessonId) ??
      ACCOUNTING_LESSONS[0],
    [selectedLessonId]
  );

  const activeLessonIdx = ACCOUNTING_LESSONS.findIndex(
    (l) => l.id === activeLesson.id
  );
  const nextLesson =
    activeLessonIdx >= 0 && activeLessonIdx < ACCOUNTING_LESSONS.length - 1
      ? ACCOUNTING_LESSONS[activeLessonIdx + 1]
      : null;

  const firstUnfinishedTopic = useMemo(
    () =>
      MANUAL_TOPICS.find((t) => !progress.completedManualIds.includes(t.id)) ?? null,
    [progress.completedManualIds]
  );

  const firstUnfinishedLesson = useMemo(
    () =>
      ACCOUNTING_LESSONS.find((l) => !progress.completedLessonIds.includes(l.id)) ??
      null,
    [progress.completedLessonIds]
  );

  const handleResumeLearning = () => {
    if (firstUnfinishedTopic) {
      onSectionChange('manual');
      onSelectTopic(firstUnfinishedTopic.id);
    } else if (firstUnfinishedLesson) {
      onSectionChange('accounting');
      onSelectLesson(firstUnfinishedLesson.id);
    } else {
      onSectionChange(progress.lastSection || 'manual');
    }
  };

  return (
    <div className="space-y-6">
      {/* Hero Header + Learning Progress Bar */}
      <div className="bg-white border border-[#E7DFD3] rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#2C1E16]">
              คู่มือการใช้งานและศูนย์เรียนรู้ {storeName || 'ส้มซิ่ง เบเกอรี่'}
            </h1>
            <p className="text-sm text-[#6E5849] mt-1">
              เรียนรู้ด้วยตนเองตั้งแต่เปิดร้านวันแรก จนถึงการดูรายงานกำไรสิ้นเดือน พร้อมระบบสอนทีละขั้นตอนและโหมดทดลองใช้งานจริง
            </p>
          </div>

          <button
            type="button"
            onClick={handleResumeLearning}
            className="px-4 py-2.5 bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-bold rounded-xl inline-flex items-center gap-2 cursor-pointer self-start shrink-0"
          >
            <Play className="w-4 h-4" />
            <span>
              {remainingCount > 0 ? 'เรียนต่อจากบทที่ค้างไว้' : 'ทบทวนบทเรียนอีกครั้ง'}
            </span>
          </button>
        </div>

        {/* Progress Overview */}
        <div className="bg-[#FAF7F2] border border-[#EFE8DC] rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <div className="flex flex-wrap items-center gap-4">
              <span className="font-bold text-[#2C1E16]">
                ความคืบหน้าการเรียนรู้ทั้งหมด
              </span>
              <span className="text-xs text-[#15803D] font-semibold font-mono-num">
                เรียนแล้ว {formatNumber(completedCount)} บท
              </span>
              <span className="text-xs text-[#6E5849] font-mono-num">
                ยังไม่ได้เรียน {formatNumber(remainingCount)} บท
              </span>
            </div>
            <span className="text-lg font-extrabold font-mono-num text-[#EA580C]">
              {formatNumber(progressPct)}%
            </span>
          </div>

          <div className="w-full h-3 bg-[#EFE8DC] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#EA580C] rounded-full transition-all duration-300"
              style={{width: `${progressPct}%`}}
            />
          </div>
        </div>

        {/* Main 4 Section Tabs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          {(
            [
              {
                id: 'manual',
                label: 'คู่มือการใช้งาน (14 บท)',
                icon: BookOpen,
                badge: `${progress.completedManualIds.length}/${MANUAL_TOPICS.length}`,
              },
              {
                id: 'tutorials',
                label: 'สอนใช้งานทีละขั้นตอน',
                icon: Compass,
                badge: `${progress.completedTourIds.length}/${INTERACTIVE_TOURS.length}`,
              },
              {
                id: 'accounting',
                label: 'บัญชีร้านเบเกอรี่ (9 บท)',
                icon: Calculator,
                badge: `${progress.completedLessonIds.length}/${ACCOUNTING_LESSONS.length}`,
              },
              {
                id: 'practice',
                label: 'โหมดทดลองใช้งาน',
                icon: FlaskConical,
                badge: 'จำลอง',
              },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = section === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onSectionChange(t.id)}
                className={`px-3.5 py-3 rounded-xl border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                  active
                    ? 'bg-[#2C1E16] text-white border-[#2C1E16]'
                    : 'bg-[#FAF7F2] text-[#2C1E16] border-[#E0D5C5] hover:border-[#EA580C]'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-[#FDBA74]' : 'text-[#EA580C]'
                    }`}
                  />
                  <span className="text-xs sm:text-sm font-bold truncate">
                    {t.label}
                  </span>
                </span>
                <span
                  className={`text-[11px] font-mono-num font-bold shrink-0 ${
                    active ? 'text-[#FDBA74]' : 'text-[#6E5849]'
                  }`}
                >
                  {t.badge}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* SECTION 1: 14 Manual Topics */}
      {section === 'manual' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Topic Index */}
          <div className="lg:col-span-4 bg-white border border-[#E7DFD3] rounded-2xl p-4 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[#9A8473] absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="ค้นหาหัวข้อคู่มือ..."
                className="w-full pl-9 pr-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-xl text-sm"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#FAF7F2] rounded-xl border border-[#EFE8DC] text-xs">
              {(
                [
                  {id: 'all', label: 'ทั้งหมด (14)'},
                  {id: 'todo', label: 'ยังไม่เรียน'},
                  {id: 'done', label: 'เรียนแล้ว'},
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`flex-1 py-1.5 rounded-lg font-medium cursor-pointer ${
                    statusFilter === f.id
                      ? 'bg-[#2C1E16] text-white'
                      : 'text-[#6E5849] hover:text-[#2C1E16]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="space-y-1 max-h-[540px] overflow-y-auto pr-1">
              {filteredTopics.map((topic) => {
                const isDone = progress.completedManualIds.includes(topic.id);
                const isSelected = activeTopic.id === topic.id;
                return (
                  <button
                    key={topic.id}
                    type="button"
                    onClick={() => onSelectTopic(topic.id)}
                    className={`w-full text-left px-3 py-2.5 rounded-xl text-xs sm:text-sm flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#FFF7ED] border border-[#EA580C] text-[#9A3412] font-bold'
                        : 'hover:bg-[#FAF7F2] text-[#2C1E16] border border-transparent'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="font-mono-num text-xs text-[#6E5849] w-5 shrink-0">
                        {topic.number}.
                      </span>
                      <span className="truncate">{topic.title}</span>
                    </span>
                    {isDone ? (
                      <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-[#D6C7B8] shrink-0" />
                    )}
                  </button>
                );
              })}
              {filteredTopics.length === 0 && (
                <p className="text-center text-xs text-[#6E5849] py-6">
                  ไม่พบหัวข้อตามเงื่อนไขที่เลือก
                </p>
              )}
            </div>
          </div>

          {/* Right Detailed Reader */}
          <div className="lg:col-span-8 bg-white border border-[#E7DFD3] rounded-2xl p-5 sm:p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 border-b border-[#EFE8DC] pb-4">
              <div>
                <p className="text-xs font-bold text-[#EA580C] font-mono-num">
                  หัวข้อที่ {activeTopic.number} จาก {MANUAL_TOPICS.length}
                </p>
                <h2 className="text-xl sm:text-2xl font-bold text-[#2C1E16] mt-0.5">
                  {activeTopic.title}
                </h2>
                <p className="text-sm text-[#6E5849] mt-1 leading-relaxed">
                  {activeTopic.summary}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {activeTopic.tourId && (
                  <button
                    type="button"
                    onClick={() => onStartTour(activeTopic.tourId!)}
                    className="px-3.5 py-2 bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Compass className="w-3.5 h-3.5" />
                    <span>เริ่มสอนใช้งาน</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigateApp(activeTopic.targetTab)}
                  className="px-3.5 py-2 bg-[#FAF7F2] hover:bg-[#EFE8DC] border border-[#E0D5C5] text-[#2C1E16] text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>เปิดหน้าใช้งานจริง</span>
                </button>
              </div>
            </div>

            {/* Real UI Screen Illustration */}
            <div className="space-y-2">
              <h3 className="text-sm font-bold text-[#2C1E16]">
                ภาพประกอบหน้าจอจริงและตำแหน่งปุ่มใช้งาน
              </h3>
              <ManualScreenPreview
                topicId={activeTopic.id}
                storeName={storeName}
                logoUrl={logoUrl}
              />
            </div>

            {/* Step-by-Step Instructions */}
            <div className="space-y-2.5">
              <h3 className="text-sm font-bold text-[#2C1E16]">
                ขั้นตอนการกดใช้งานทีละขั้น
              </h3>
              <ol className="space-y-2">
                {activeTopic.steps.map((st, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-3 p-3 bg-[#FAF7F2] border border-[#EFE8DC] rounded-xl text-sm text-[#2C1E16]"
                  >
                    <span className="w-6 h-6 rounded-full bg-[#EA580C] text-white text-xs font-extrabold font-mono-num flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <span className="leading-relaxed">{st}</span>
                  </li>
                ))}
              </ol>
            </div>

            {/* Real Example Table */}
            <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-2xl p-4 sm:p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#15803D] flex items-center gap-2">
                <Sparkles className="w-4 h-4" />
                <span>{activeTopic.exampleTitle}</span>
              </h3>
              <div className="divide-y divide-[#BBF7D0]/60 bg-white rounded-xl border border-[#BBF7D0]">
                {activeTopic.exampleRows.map((r, i) => (
                  <div
                    key={i}
                    className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs sm:text-sm"
                  >
                    <span className="text-[#6E5849]">{r.label}</span>
                    <span className="font-semibold font-mono-num text-[#2C1E16]">
                      {r.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Cautions & Troubleshooting */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-2xl p-4 space-y-2">
                <h3 className="text-sm font-bold text-[#92400E] flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" />
                  <span>ข้อควรระวัง</span>
                </h3>
                <ul className="space-y-1.5 text-xs sm:text-sm text-[#78350F]">
                  {activeTopic.cautions.map((c, idx) => (
                    <li key={idx} className="leading-relaxed">
                      • {c}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="bg-[#FAF7F2] border border-[#E7DFD3] rounded-2xl p-4 space-y-2">
                <h3 className="text-sm font-bold text-[#2C1E16] flex items-center gap-1.5">
                  <HelpCircle className="w-4 h-4 text-[#EA580C]" />
                  <span>ปัญหาที่พบบ่อยและวิธีแก้ไข</span>
                </h3>
                <div className="space-y-2.5 text-xs sm:text-sm">
                  {activeTopic.troubleshooting.map((tr, idx) => (
                    <div key={idx} className="space-y-0.5">
                      <p className="font-bold text-[#2C1E16]">ปัญหา: {tr.problem}</p>
                      <p className="text-[#4B382C]">วิธีแก้: {tr.solution}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Short Post-Lesson Quiz */}
            {activeTopic.quiz.length > 0 && (
              <QuizCard
                quizId={activeTopic.id}
                questions={activeTopic.quiz}
                savedScore={progress.quizScores[activeTopic.id]}
                onSubmitQuiz={(score, total, passed) => {
                  onSaveQuizScore(activeTopic.id, score, total, passed);
                  if (passed && !progress.completedManualIds.includes(activeTopic.id)) {
                    onToggleManualDone(activeTopic.id);
                  }
                }}
              />
            )}

            {/* Footer Mark Complete & Next */}
            <div className="pt-4 border-t border-[#EFE8DC] flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => onToggleManualDone(activeTopic.id)}
                className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer ${
                  progress.completedManualIds.includes(activeTopic.id)
                    ? 'bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0]'
                    : 'bg-[#2C1E16] hover:bg-[#3E2B20] text-white'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {progress.completedManualIds.includes(activeTopic.id)
                    ? 'เรียนจบหัวข้อนี้แล้ว (กดเพื่อเปลี่ยนสถานะ)'
                    : 'ทำเครื่องหมายว่าเรียนจบหัวข้อนี้'}
                </span>
              </button>

              {nextTopic && (
                <button
                  type="button"
                  onClick={() => onSelectTopic(nextTopic.id)}
                  className="px-4 py-2.5 bg-[#FAF7F2] hover:bg-[#EFE8DC] border border-[#E0D5C5] text-[#2C1E16] text-xs sm:text-sm font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>ถัดไป: {nextTopic.number}. {nextTopic.title}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: Interactive Tutorials */}
      {section === 'tutorials' && (
        <div className="space-y-4">
          <div className="bg-[#FFF7ED] border border-[#FED7AA] rounded-2xl p-4 text-sm text-[#9A3412]">
            กดปุ่ม <strong>&ldquo;เริ่มสอนใช้งาน&rdquo;</strong> ระบบจะพาไปยังหน้าจริงของเว็บแอปและไฮไลต์กรอบสีส้มทีละปุ่ม พร้อมคำอธิบายทุกขั้นตอนและปุ่มควบคุม <strong>ก่อนหน้า / ถัดไป / ข้าม / จบบทเรียน</strong>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {INTERACTIVE_TOURS.map((tour, idx) => {
              const isDone = progress.completedTourIds.includes(tour.id);
              return (
                <div
                  key={tour.id}
                  className="bg-white border border-[#E7DFD3] rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#EA580C] font-mono-num">
                        บทฝึกสอนที่ {idx + 1} · {tour.steps.length} ขั้นตอน ({tour.estimatedMinutes})
                      </span>
                      {isDone && (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-[#15803D]">
                          <CheckCircle2 className="w-4 h-4" />
                          เรียนจบแล้ว
                        </span>
                      )}
                    </div>
                    <h3 className="text-lg font-bold text-[#2C1E16]">{tour.title}</h3>
                    <p className="text-sm text-[#6E5849]">{tour.subtitle}</p>
                    <div className="bg-[#FAF7F2] border border-[#EFE8DC] rounded-xl p-3 space-y-1 text-xs text-[#4B382C]">
                      {tour.steps.map((s) => (
                        <p key={s.id}>• {s.title}</p>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onStartTour(tour.id)}
                    className="w-full py-3 bg-[#EA580C] hover:bg-[#C2410C] text-white font-bold text-sm rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Compass className="w-4 h-4" />
                    <span>เริ่มสอนใช้งานทีละขั้นตอน</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SECTION 3: 9 Bakery Accounting Lessons */}
      {section === 'accounting' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Lesson List */}
          <div className="lg:col-span-4 bg-white border border-[#E7DFD3] rounded-2xl p-4 space-y-3">
            <h2 className="text-sm font-bold text-[#2C1E16]">
              บทเรียนบัญชีเบื้องต้นสำหรับร้านเบเกอรี่
            </h2>
            <div className="space-y-1">
              {filteredLessons.map((lesson) => {
                const isDone = progress.completedLessonIds.includes(lesson.id);
                const isSelected = activeLesson.id === lesson.id;
                return (
                  <button
                    key={lesson.id}
                    type="button"
                    onClick={() => onSelectLesson(lesson.id)}
                    className={`w-full text-left px-3 py-2.5 rounded-xl text-xs sm:text-sm flex items-center justify-between gap-2 cursor-pointer ${
                      isSelected
                        ? 'bg-[#FFF7ED] border border-[#EA580C] text-[#9A3412] font-bold'
                        : 'hover:bg-[#FAF7F2] text-[#2C1E16] border border-transparent'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="font-mono-num text-xs text-[#6E5849] w-5 shrink-0">
                        {lesson.number}.
                      </span>
                      <span className="truncate">{lesson.title}</span>
                    </span>
                    {isDone ? (
                      <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-[#D6C7B8] shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Lesson Content */}
          <div className="lg:col-span-8 bg-white border border-[#E7DFD3] rounded-2xl p-5 sm:p-6 space-y-6">
            <div className="border-b border-[#EFE8DC] pb-4">
              <p className="text-xs font-bold text-[#EA580C] font-mono-num">
                บทเรียนบัญชีที่ {activeLesson.number} / {ACCOUNTING_LESSONS.length}
              </p>
              <h2 className="text-xl sm:text-2xl font-bold text-[#2C1E16] mt-0.5">
                {activeLesson.title}
              </h2>
              <p className="text-sm text-[#6E5849] mt-1">{activeLesson.subtitle}</p>
            </div>

            <div className="space-y-3 text-sm text-[#2C1E16] leading-relaxed">
              {activeLesson.plainExplanation.map((para, idx) => (
                <p key={idx} className="bg-[#FAF7F2] border border-[#EFE8DC] rounded-xl p-4">
                  {para}
                </p>
              ))}
            </div>

            {/* Real Step-by-Step Numerical Calculation */}
            <div className="bg-white border-2 border-[#E7DFD3] rounded-2xl overflow-hidden">
              <div className="bg-[#2C1E16] text-white px-4 py-3 text-sm font-bold flex items-center gap-2">
                <Calculator className="w-4 h-4 text-[#FDBA74]" />
                <span>{activeLesson.exampleTitle}</span>
              </div>
              <div className="divide-y divide-[#EFE8DC]">
                {activeLesson.calculationSteps.map((st, idx) => (
                  <div
                    key={idx}
                    className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                  >
                    <div>
                      <p className="text-sm font-bold text-[#2C1E16]">{st.label}</p>
                      <p className="text-xs text-[#6E5849] mt-0.5">{st.formula}</p>
                    </div>
                    <span className="text-base font-extrabold font-mono-num text-[#EA580C] shrink-0">
                      {st.result}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-2xl p-4 flex items-start gap-3">
              <Lightbulb className="w-5 h-5 text-[#15803D] shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-bold text-[#15803D]">สรุปจำง่ายใช้ได้จริง</p>
                <p className="text-sm text-[#166534] mt-0.5 leading-relaxed">
                  {activeLesson.finalTakeaway}
                </p>
              </div>
            </div>

            {/* Quiz */}
            <QuizCard
              quizId={activeLesson.id}
              questions={[activeLesson.quiz]}
              savedScore={progress.quizScores[activeLesson.id]}
              onSubmitQuiz={(score, total, passed) => {
                onSaveQuizScore(activeLesson.id, score, total, passed);
                if (passed && !progress.completedLessonIds.includes(activeLesson.id)) {
                  onToggleLessonDone(activeLesson.id);
                }
              }}
            />

            <div className="pt-4 border-t border-[#EFE8DC] flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => onToggleLessonDone(activeLesson.id)}
                className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer ${
                  progress.completedLessonIds.includes(activeLesson.id)
                    ? 'bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0]'
                    : 'bg-[#2C1E16] hover:bg-[#3E2B20] text-white'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {progress.completedLessonIds.includes(activeLesson.id)
                    ? 'เรียนจบบทเรียนนี้แล้ว (กดเพื่อเปลี่ยนสถานะ)'
                    : 'ทำเครื่องหมายว่าเรียนจบบทเรียนนี้'}
                </span>
              </button>

              {nextLesson && (
                <button
                  type="button"
                  onClick={() => onSelectLesson(nextLesson.id)}
                  className="px-4 py-2.5 bg-[#FAF7F2] hover:bg-[#EFE8DC] border border-[#E0D5C5] text-[#2C1E16] text-xs sm:text-sm font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>บทถัดไป: {nextLesson.number}. {nextLesson.title}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 4: Isolated Practice Mode */}
      {section === 'practice' && (
        <PracticeModeWorkspace
          missions={progress.practiceMissions}
          onMissionComplete={onCompleteMission}
          onExitPractice={() => onSectionChange('manual')}
        />
      )}
    </div>
  );
};
