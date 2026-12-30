"use client";
// DashboardClient: the whole dashboard UI (tabs, Konzept-Lernen desk and library, upload, Uni-Portal, settings).
// A very large file: grep for a symbol and read windows, never the whole file.
// SECTIONS (grep "^// §"):
//   §1 Props · §2 State hooks · §3 Bootstrap · §4 Hooks after the bootstrap · §5 View composition

import { useState, useEffect, useRef } from "react";
// UniPortalPanel stays above framer-motion, as at baseline: import order decides Turbopack's
// client chunk split here (below framer-motion, the page's client JS changes by about −5 %).
import UniPortalPanel from "@/components/uni/UniPortalPanel";
import { motion, AnimatePresence, MotionConfig } from "framer-motion";
import { pageVariants, overlayMotion } from "@/lib/ui/motion";
import { type DailyReadingCardData } from "@/components/reading/DailyReadingCard";

// Hooks in call order (§2, §4) — call order is effect order: src/hooks/AGENTS.md
import { useToasts, ToastStack } from "@/components/ui/Toast";
import { useAppShell } from "@/hooks/useAppShell";
import { useBackgroundTasks } from "@/hooks/useBackgroundTasks";
import { useNotebookLm } from "@/hooks/useNotebookLm";
import { useCredits } from "@/hooks/useCredits";
import { useUploadPipeline } from "@/hooks/useUploadPipeline";
import { useModelPrefs } from "@/hooks/useModelPrefs";
import { useAppearancePrefs } from "@/hooks/useAppearancePrefs";
import { useCalendarFeed } from "@/hooks/useCalendarFeed";
import { useSemesterSettings } from "@/hooks/useSemesterSettings";
import { useUniHandover } from "@/hooks/useUniHandover";
import { useAnswerTools } from "@/hooks/useAnswerTools";
import { useConceptDesk, type UseConceptDeskParams } from "@/hooks/useConceptDesk";
import { useConceptProjects } from "@/hooks/useConceptProjects";
import { usePushNotifications } from "@/hooks/usePushNotifications";
import { useAboQuota } from "@/hooks/useAboQuota";
import { useEscapeCascade } from "@/hooks/useEscapeCascade";

// Views in render order (§5; UniPortalPanel sits above)
import { MobileTopBar, BottomTabBar } from "@/components/shell/MobileBars";
import { AppSidebar } from "@/components/shell/AppSidebar";
import UniMaterialPicker from "@/components/uni/UniMaterialPicker";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { ConceptsOffNotice } from "@/components/concepts/ConceptsOffNotice";
import { UploadTab } from "@/components/upload/UploadTab";
import { ConceptLibrary } from "@/components/concepts/ConceptLibrary";
import { ConceptProjects } from "@/components/concepts/ConceptProjects";
import { ConceptDesk } from "@/components/concepts/ConceptDesk";
import type { AboSelectableModel } from "@/lib/llm/gemini-cli-exact";
import StatsPanel from "@/components/reviews/StatsPanel";
import { CalendarSyncModal } from "@/components/reviews/CalendarSyncModal";
import { SettingsModal } from "@/components/settings/SettingsModal";
import { AppearanceSettings } from "@/components/settings/AppearanceSettings";
import { StudySettings, DangerZone } from "@/components/settings/StudySettings";
import { SyncSettings } from "@/components/settings/SyncSettings";
import { AdvancedSettings } from "@/components/settings/AdvancedSettings";
import { StepCustomizeModal } from "@/components/settings/StepCustomizeModal";
import { CreditsShopModal } from "@/components/billing/CreditsShopModal";
import { GradingLiveRegion } from "@/components/grading/GradingLiveRegion";
import { BgTaskTray } from "@/components/jobs/BgTaskTray";
import { TaskQueuePanel } from "@/components/jobs/TaskQueuePanel";

// §1 Props
export default function DashboardClient({
  userName,
  userImage,
  userEmail,
  initialTokenBalance = 0,
  initialLanguage = "german",
  initialSemester = 1,
  initialModulePresets = [],
  initialPassRate30 = null,
  initialShowName = true,
  vapidPublicKey,
  notebookLmEnabled = false,
  notebookLmGranted = false,
  scribbleEnabled = false,
  canManageModels = false,
  subscriptionModels = false,
  aboModels,
  chemEnabled: chemGranted = false,
  adminSettings = false,
  isFree = false,
  dailyReading = null,
  dailyReadingGranted = false,
  uniPortalGranted = false,
  conceptsGranted = false,
  initialConceptDeck = null,
  laterConceptDeck = null,
  conceptEngine,
  initialTab,
}: {
  userName?: string | null;
  userImage?: string | null;
  userEmail?: string | null;
  /** Server-read credit balance — first paint must not flash "0 / KI pausiert". */
  initialTokenBalance?: number;
  /** Server-read UI language — first paint must not flash German at English users. */
  initialLanguage?: string;
  /** Server-read semester — the sidebar's "Semester N" eyebrow must not flash "Semester 1". */
  initialSemester?: number;
  /** Server-read module presets — the upload tab's module select must not flash empty. */
  initialModulePresets?: string[];
  /** Server-computed 30-day pass rate — the right-rail card must not pop in late. */
  initialPassRate30?: { passed: number; total: number } | null;
  /** Server-read AppConfig.showName — the sidebar must not flash the name before /api/settings answers. */
  initialShowName?: boolean;
  vapidPublicKey?: string | null;
  notebookLmEnabled?: boolean;
  /** Whether NotebookLM is granted at all. The toggle only turns it OFF, so
   *  showing it without a grant would promise something the server ignores. */
  notebookLmGranted?: boolean;
  scribbleEnabled?: boolean;
  /** May pick models in Settings — mirrors access.selfModels (server re-checks). */
  canManageModels?: boolean;
  /** Account is on GEMINI_SUBSCRIPTION_EMAILS — may pick gemini-cli-* models. */
  subscriptionModels?: boolean;
  /** The Abo's catalogue picks (/admin › „Modelle“), for the model pickers. */
  aboModels?: AboSelectableModel[];
  /** VIP flag — chemistry rendering (KaTeX/mhchem/SMILES) and the symbol bar's chemistry row. */
  chemEnabled?: boolean;
  adminSettings?: boolean;
  /** Usage is metered but never charged (plan `personal`) — `!access.billed`.
   *  Defaults to false so a missing prop bills rather than gifts. */
  isFree?: boolean;
  /** Abendkapitel card data (owner-only grant) — null hides the card entirely. */
  dailyReading?: DailyReadingCardData | null;
  /** The grant itself — the reading-library panel shows even on days the card
   *  has nothing (no run yet, skipped evening). */
  dailyReadingGranted?: boolean;
  /** Uni-Portal tab (TraiNex campus-system mirror) — access.uniPortal. */
  uniPortalGranted?: boolean;
  /** Konzept-Lernen grant — access.concepts. Off: the desk, the library and the upload tab
   *  show ConceptsOffNotice (v1 is removed, docs/decisions.md 2026-11-29). */
  conceptsGranted?: boolean;
  /** A deck already in hand at the first render (suites; the page sends `laterConceptDeck`). */
  initialConceptDeck?: UseConceptDeskParams["initialConceptDeck"];
  /** [2026-12-01] The server-read deck on its way (src/app/page.tsx, only when granted): the page no longer waits for
   *  it, the desk says „Einen Moment…“ until it lands. */
  laterConceptDeck?: UseConceptDeskParams["laterConceptDeck"];
  /** The account's engine as the server resolved it (access.conceptEngine): the desk's frame until the deck names it. */
  conceptEngine?: UseConceptDeskParams["conceptEngine"];
  /** Server-read ?tab= — the way back from the Hörsaal, no tab flash. */
  initialTab?: string;
}) {
  // §2 State hooks
  // Toasts (non-blocking replacement for alert())
  const { toasts, addToast, dismissToast } = useToasts();

  const [language, setLanguage] = useState<string>(initialLanguage);

  // Mirror of `language` for one-shot effects whose closures would go stale.
  const languageRef = useRef(language);
  useEffect(() => { languageRef.current = language; });

  const {
    avatarFailed, setAvatarFailed, activeTab, setActiveTab, activeTabRef, keyboardOpen, splitScreen,
    showMobileMenu, setShowMobileMenu, mainRef, shellModes,
  } = useAppShell({ initialTab });
  const {
    bgTasks, newBgTask, patchBgTask, dismissBgTask, trayOpen, setTrayOpen,
    scheduleTrayCollapse, trayHoverChange, uploadFocusRef, showDebugPanel, setShowDebugPanel, llmCalls, llmCallsLoading,
    llmCallsError, fetchLlmCalls, requestJobStop,
  } = useBackgroundTasks({ addToast, language, activeTabRef });
  const { nlmEnabled, nlmBusy, toggleNotebookLmMode } = useNotebookLm({ notebookLmEnabled, addToast, language });
  const {
    tokenBalance, setTokenBalance, showCreditsModal, setShowCreditsModal, isRedirectingCheckout, currencySymbol,
    selectedTier, setSelectedTier, pendingWork, setPendingWork, closeCreditsModal, refreshBalance, handleBuyCredits,
  } = useCredits({ initialTokenBalance, languageRef, addToast, language });
  const {
    uploadFocusTaskId, setUploadFocusTaskId, uploadError, showUploadFailure, subjectInput, setSubjectInput, textInput,
    setTextInput, uploadedFiles, setUploadedFiles, uniPicked, setUniPicked, showUniPicker, setShowUniPicker, isDragging,
    setIsDragging, focusedUploadTask, isGenerating, generationDone, progressStep, progressMsg, addUploadFiles, handleGenerate,
  } = useUploadPipeline({
    initialModulePresets, bgTasks, newBgTask, patchBgTask, dismissBgTask, activeTabRef, uploadFocusRef,
    setActiveTab, setPendingWork, setShowCreditsModal, refreshBalance, addToast, language, conceptEngine,
  });

  const {
    aiModel, setAiModel, stepModels, setStepModels, showStepCustomize, setShowStepCustomize, updateStepModel, updateAiModel,
  } = useModelPrefs({ addToast, language });
  const {
    logo, setLogo, appearance, resolvedTheme, updateAppearance, secretDesigns, onAccentHeadingTap, updateLogo,
    showName, updateShowName,
  } = useAppearancePrefs({ addToast, language, initialShowName });
  const {
    setApiToken, setCalendarToken, showCalendarModal, setShowCalendarModal,
    calendarUrlCopied, setCalendarUrlCopied, calendarLinkToken, calTokenAnd, calTokenOnly,
  } = useCalendarFeed({ addToast, language });
  const {
    currentSemester, setCurrentSemester, modulePresets, setModulePresets, showSettingsModal, setShowSettingsModal,
    settingsTab, setSettingsTab, settingsBodyRef, newPresetInput, setNewPresetInput, confirmingNewSemester,
    setConfirmingNewSemester, confirmingResetSemester, setConfirmingResetSemester, isSemesterActionBusy,
    closeSettingsModal, savePresets, runSemesterAction, renamePreset,
  } = useSemesterSettings({ initialSemester, initialModulePresets, setSubjectInput, addToast, language });

  // §3 Bootstrap
  // Revalidation only — first paint is already seeded from the server props.
  useEffect(() => {
    fetch('/api/settings')
      .then(res => res.json())
      .then(data => {
        if (!data.error) {
          setCurrentSemester(data.currentSemester);
          if (data.modulePresets) setModulePresets(data.modulePresets);
          if (data.language) setLanguage(data.language);
          if (data.aiModel) setAiModel(data.aiModel);
          if (data.stepModels && typeof data.stepModels === "object") setStepModels(data.stepModels);
          if (data.logo) setLogo(data.logo);
          if (data.apiToken) setApiToken(data.apiToken);
          if (data.calendarToken) setCalendarToken(data.calendarToken);
          if (data.tokenBalance !== undefined) setTokenBalance(data.tokenBalance);
          if (data.modulePresets && data.modulePresets.length > 0) {
            // Fill only if still empty — never stomp the SSR seed or a user edit.
            setSubjectInput(prev => prev || data.modulePresets[0]);
          }
        }
      })
      .catch(console.error);
  }, []);

  // §4 Hooks after the bootstrap
  const { handleUniCreateQuiz } = useUniHandover({
    uploadedFiles, uniPicked, setUniPicked, setSubjectInput, modulePresets, setActiveTab, setShowMobileMenu, addToast, language,
  });

  const {
    chemRecents, chemEnabled, chemBusy, symbolCategory, symbolBarOpenByTask, symbolBarDefaultOpen, symbolCategories,
    chooseSymbolCategory, setSymbolOpenForTask, lastChemFixRef, revertGuardRef, rememberFormula, toggleChemMode,
    blockAnswerPaste,
  } = useAnswerTools({ chemGranted, addToast, language });
  // Konzept-Lernen (docs/concepts.md): library + desk; the answer-widget values reach the desk as its `sheet`. Off ⇒ all null.
  const { conceptLibrary, conceptDesk, conceptEscape, openConceptBatch } = useConceptDesk({
    conceptsGranted, activeTab, bgTasks, addToast, language, initialConceptDeck, laterConceptDeck, conceptEngine, activeTabRef, setActiveTab, newBgTask, patchBgTask,
    dismissBgTask, setPendingWork, setShowCreditsModal, refreshBalance, scribbleEnabled,
    symbolCategories, symbolCategory, chooseSymbolCategory, symbolBarDefaultOpen, symbolBarOpenByTask,
    setSymbolOpenForTask, chemRecents, chemEnabled, blockAnswerPaste, revertGuardRef, lastChemFixRef, rememberFormula,
    // the Bibliothek's NotebookLM controls are his presses: the grant alone (his switch rules only what runs by itself)
    nlmEnabled: notebookLmGranted, renamePreset,
  });

  // [owner, 2026-11-30] the Referat section (docs/concepts-project.md): inert until its tab opens; its Runden open in the desk's Runde view
  const { projects } = useConceptProjects({
    active: !!conceptsGranted && conceptDesk?.engine === "team", activeTab, addToast, language, refreshBalance, openCredits: () => setShowCreditsModal({ isOpen: true, mode: "out" }),
  });

  const { pushPermission, pushSubscribed, pushBusy, togglePush } = usePushNotifications({ vapidPublicKey, addToast, language });
  const { aboQuota, quotaEscape } = useAboQuota({ adminSettings });
  useEscapeCascade({
    showCreditsModal, closeCreditsModal, showStepCustomize, setShowStepCustomize, showCalendarModal, setShowCalendarModal,
    showSettingsModal, closeSettingsModal, conceptEscape, quotaEscape,
  });

  // §5 View composition
  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-[100dvh] bg-transparent flex font-sans">

      {/* Main App (Hidden in Print) */}
      <div className="flex flex-col md:flex-row w-full print:hidden">

        {/* AX-18 — skip link: the first tab stop on every tab switch, so keyboard
            and screen-reader users jump past the sidebar chrome straight to the
            page content instead of paging through ~9 identical nav stops. Hidden
            until focused; the global :focus-visible outline styles it on arrival. */}
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:px-4 focus:py-2.5 focus:rounded-xl focus:bg-(--paper-0) focus:text-ink-900 focus:text-sm focus:font-semibold focus:border focus:border-(--line-soft)"
        >
          {language === "german" ? "Zum Inhalt springen" : "Skip to content"}
        </a>

        <MobileTopBar setShowMobileMenu={setShowMobileMenu} showMobileMenu={showMobileMenu} language={language} />

        <AppSidebar
          activeTab={activeTab} setActiveTab={setActiveTab} setShowMobileMenu={setShowMobileMenu}
          currentSemester={currentSemester} language={language} uniPortalGranted={uniPortalGranted}
          setShowSettingsModal={setShowSettingsModal} isFree={isFree} tokenBalance={tokenBalance} setPendingWork={setPendingWork}
          setShowCreditsModal={setShowCreditsModal} avatarFailed={avatarFailed} userImage={userImage} userName={userName}
          setAvatarFailed={setAvatarFailed} userEmail={userEmail} showMobileMenu={showMobileMenu}
          shellModes={shellModes} keyboardOpen={keyboardOpen} splitScreen={splitScreen} showName={showName} aboQuota={aboQuota}
        />

        {/* Uni-Portal material picker — an overlay so the upload form keeps its
            scroll position and half-typed module name while browsing. */}
        <AnimatePresence>
          {showUniPicker && (
            <UniMaterialPicker
              key="uni-picker"
              language={language}
              picked={uniPicked}
              onChange={setUniPicked}
              onClose={() => setShowUniPicker(false)}
              max={Math.max(0, 10 - uploadedFiles.length)}
            />
          )}
        </AnimatePresence>

        <BottomTabBar keyboardOpen={keyboardOpen} splitScreen={splitScreen} language={language} uniPortalGranted={uniPortalGranted} setActiveTab={setActiveTab} setShowMobileMenu={setShowMobileMenu} activeTab={activeTab} />

        {/* Main Content */}
        {/* Mobile: page scrolls naturally (URL bar can collapse, native momentum).
            md+: fixed app-shell — sidebar stays put, main scrolls internally. */}
        {/* md:overscroll-y-contain — <main> is the md+ scroller; without it iOS
            chains its end-of-scroll into a BODY rubber-band (the split-view "weird scrolling"). */}
        <main id="main" tabIndex={-1} ref={mainRef} className="app-shell-main block flex-1 relative px-4 md:px-8 lg:px-12 pt-6 md:pt-11.5 pb-[calc(4.5rem_+_env(safe-area-inset-bottom))] md:pb-[max(3rem,env(safe-area-inset-bottom))] md:h-[100dvh] md:overflow-y-auto md:overscroll-y-contain focus:outline-none">
          {/* LIVE-1/PP-2 — every tab change lands at the top, reset once the
              old tab has faded out: resetting on the click jumped the fading
              tab to its own top first. On md+ the scroller is <main>, on
              phones the window. Instant (html sets scroll-behavior: smooth),
              so the new tab's entrance is what the user sees. */}
          <AnimatePresence
            mode="wait"
            onExitComplete={() => {
              mainRef.current?.scrollTo({ top: 0, behavior: "instant" });
              window.scrollTo({ top: 0, behavior: "instant" });
            }}
          >
            {activeTab === "dashboard" && (
              <motion.div
                key="dash"
                variants={pageVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="max-w-5xl mx-auto"
              >
                {conceptDesk ? (
                  <ConceptDesk
                    conceptDesk={conceptDesk} language={language} setActiveTab={setActiveTab} dailyReading={dailyReading}
                    passRate30={initialPassRate30}
                  />
                ) : (
                  <ConceptsOffNotice language={language} />
                )}
              </motion.div>
            )}

            {activeTab === "upload" && (
              <motion.div
                key="upload"
                variants={pageVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="max-w-3xl mx-auto"
              >
                {conceptsGranted ? (
                  <UploadTab
                    language={language} generationDone={generationDone} isGenerating={isGenerating} focusedUploadTask={focusedUploadTask}
                    progressMsg={progressMsg} progressStep={progressStep} setUploadFocusTaskId={setUploadFocusTaskId}
                    dismissBgTask={dismissBgTask} uploadFocusTaskId={uploadFocusTaskId} setTextInput={setTextInput} setUploadedFiles={setUploadedFiles}
                    modulePresets={modulePresets} setSubjectInput={setSubjectInput} setActiveTab={setActiveTab} uploadError={uploadError}
                    currentSemester={currentSemester} setShowSettingsModal={setShowSettingsModal} subjectInput={subjectInput} isDragging={isDragging}
                    setIsDragging={setIsDragging} addUploadFiles={addUploadFiles} uniPortalGranted={uniPortalGranted}
                    setShowUniPicker={setShowUniPicker} uniPicked={uniPicked} setUniPicked={setUniPicked} uploadedFiles={uploadedFiles}
                    textInput={textInput} handleGenerate={handleGenerate} refreshBalance={refreshBalance}
                  />
                ) : (
                  <ConceptsOffNotice language={language} />
                )}
              </motion.div>
            )}

            {activeTab === "library" && (
              <motion.div
                key="library"
                variants={pageVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="max-w-5xl mx-auto"
              >
                {conceptLibrary ? (
                  <ConceptLibrary conceptLibrary={conceptLibrary} language={language} dailyReadingGranted={dailyReadingGranted} currentSemester={currentSemester} />
                ) : (
                  <ConceptsOffNotice language={language} />
                )}
              </motion.div>
            )}

            {activeTab === "referat" && (
              <motion.div
                key="referat"
                variants={pageVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="max-w-3xl mx-auto"
              >
                {projects && conceptDesk ? (
                  <ConceptProjects
                    projects={projects} language={language}
                    onStartRunde={(key) => { setActiveTab("dashboard"); void conceptDesk.runde.controls.start(key); }}
                    onResumeRunde={(rundeId) => { setActiveTab("dashboard"); void conceptDesk.runde.controls.resume(rundeId); }}
                  />
                ) : (
                  <ConceptsOffNotice language={language} />
                )}
              </motion.div>
            )}

            {activeTab === "stats" && (
              <motion.div
                key="stats"
                variants={pageVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="max-w-5xl mx-auto"
              >
                <header className="mb-6 sm:mb-8 md:mb-10">
                  <h1 className="font-display text-[34px] sm:text-[40px] tracking-[-0.02em] leading-[1.05] text-ink-900" style={{ fontWeight: 470 }}>
                    {language === "german" ? "Dein Fortschritt" : "Your progress"}
                  </h1>
                </header>
                <StatsPanel language={language} />
              </motion.div>
            )}

            {activeTab === "uni" && uniPortalGranted && (
              <motion.div
                key="uni"
                variants={pageVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="max-w-5xl mx-auto"
              >
                <UniPortalPanel
                  language={language}
                  onCreateQuiz={handleUniCreateQuiz}
                  addToast={addToast}
                  nlmEnabled={notebookLmGranted}
                  hall={conceptsGranted && CONCEPT_POLICY.hall.on}
                />
              </motion.div>
            )}
          </AnimatePresence>

        </main>

        {/* Calendar Subscription Modal */}
        <AnimatePresence>
          {showCalendarModal && (
            <motion.div
              {...overlayMotion}
              className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-(--overlay) backdrop-blur-[3px]"
              onClick={() => setShowCalendarModal(false)}
            >
              <CalendarSyncModal
                language={language} setShowCalendarModal={setShowCalendarModal} calendarLinkToken={calendarLinkToken}
                calTokenAnd={calTokenAnd} addToast={addToast} setCalendarUrlCopied={setCalendarUrlCopied}
                calendarUrlCopied={calendarUrlCopied} calTokenOnly={calTokenOnly}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Settings / Semester Modal */}
      <AnimatePresence>
        {showSettingsModal && (
          <motion.div
            key="settings-overlay"
            {...overlayMotion}
            className="fixed inset-0 z-[80] bg-(--overlay) backdrop-blur-[3px] flex items-stretch justify-center sm:items-center sm:p-4"
            onClick={closeSettingsModal}
          >
            <SettingsModal
              language={language} closeSettingsModal={closeSettingsModal}
              settingsTab={settingsTab} setSettingsTab={setSettingsTab} settingsBodyRef={settingsBodyRef}
            >
              <AppearanceSettings
                settingsTab={settingsTab} language={language} appearance={appearance} updateAppearance={updateAppearance}
                onAccentHeadingTap={onAccentHeadingTap} resolvedTheme={resolvedTheme} secretDesigns={secretDesigns} logo={logo}
                updateLogo={updateLogo} showName={showName} updateShowName={updateShowName}
              />

              <StudySettings
                settingsTab={settingsTab} language={language} currentSemester={currentSemester} modulePresets={modulePresets}
                subjectInput={subjectInput} savePresets={savePresets} setSubjectInput={setSubjectInput}
                newPresetInput={newPresetInput} setNewPresetInput={setNewPresetInput} setLanguage={setLanguage} addToast={addToast}
              />

              <SyncSettings
                settingsTab={settingsTab} language={language} pushPermission={pushPermission} pushSubscribed={pushSubscribed}
                pushBusy={pushBusy} togglePush={togglePush} closeSettingsModal={closeSettingsModal}
                setShowCalendarModal={setShowCalendarModal}
              />

              <AdvancedSettings
                settingsTab={settingsTab} language={language} chemEnabled={chemEnabled}
                toggleChemMode={toggleChemMode} chemBusy={chemBusy} notebookLmGranted={notebookLmGranted} nlmEnabled={nlmEnabled}
                toggleNotebookLmMode={toggleNotebookLmMode} nlmBusy={nlmBusy} adminSettings={adminSettings}
                canManageModels={canManageModels} subscriptionModels={subscriptionModels} aboModels={aboModels} updateAiModel={updateAiModel}
                aiModel={aiModel} setShowStepCustomize={setShowStepCustomize}
              />

              <DangerZone
                settingsTab={settingsTab} language={language} confirmingNewSemester={confirmingNewSemester}
                setConfirmingNewSemester={setConfirmingNewSemester} setConfirmingResetSemester={setConfirmingResetSemester}
                runSemesterAction={runSemesterAction} isSemesterActionBusy={isSemesterActionBusy} currentSemester={currentSemester}
                confirmingResetSemester={confirmingResetSemester}
              />
            </SettingsModal>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Per-step Customise popup: model per pipeline step */}
      <AnimatePresence>
        {showStepCustomize && canManageModels && (
          <motion.div
            key="step-customize-overlay"
            {...overlayMotion}
            // A second layer over the settings sheet: a lighter scrim and no
            // second blur (stacked full scrims went near-black and muddy).
            className="fixed inset-0 z-[85] bg-(--overlay)/40 flex items-stretch justify-center sm:items-center sm:p-4"
            onClick={() => setShowStepCustomize(false)}
          >
            <StepCustomizeModal
              language={language} setShowStepCustomize={setShowStepCustomize} bgTasks={bgTasks} stepModels={stepModels}
              updateStepModel={updateStepModel} subscriptionModels={subscriptionModels} teamRoles={conceptsGranted} aiModel={aiModel} aboModels={aboModels}
            />
          </motion.div>
        )}
      </AnimatePresence>

      <CreditsShopModal
        showCreditsModal={showCreditsModal} language={language} tokenBalance={tokenBalance} selectedTier={selectedTier}
        closeCreditsModal={closeCreditsModal} pendingWork={pendingWork} setSelectedTier={setSelectedTier}
        currencySymbol={currencySymbol} handleBuyCredits={handleBuyCredits}
        isRedirectingCheckout={isRedirectingCheckout}
      />

      <GradingLiveRegion isGenerating={isGenerating} progressMsg={progressMsg} />

      {/* Background-task tray — parallel uploads/gradings; collapses to a
          quiet pill, rows jump to where the task lives. */}
      <BgTaskTray
        tasks={bgTasks}
        open={trayOpen}
        language={language}
        onToggle={() => { setTrayOpen((o) => !o); scheduleTrayCollapse(); }}
        onHoverChange={trayHoverChange}
        onQueue={() => { setShowDebugPanel(true); if (adminSettings) void fetchLlmCalls(); }}
        onDismiss={(id) => {
          // Dismissing the focused upload's row is an acknowledgement — return
          // the upload tab to the form instead of leaving a headless screen.
          if (id === uploadFocusTaskId) setUploadFocusTaskId(null);
          dismissBgTask(id);
        }}
        onStop={requestJobStop}
        onEntryClick={(task) => {
          setTrayOpen(false);
          if (task.batchId) return openConceptBatch(task.batchId);
          // A row restored after a reload has no live screen: a grading's lands on the desk, the rest in the library.
          if (task.server) {
            setActiveTab(task.kind === "grade" ? "dashboard" : "library");
            setShowMobileMenu(false);
            return;
          }
          if (task.kind === "upload") {
            // Jump to the upload tab: running/done tasks re-take the big
            // progress screen; errors land on the form with the failure record.
            if (task.status === "error") {
              showUploadFailure(task);
              setUploadFocusTaskId(null);
            } else {
              setUploadFocusTaskId(task.id);
            }
            setActiveTab("upload");
            setShowMobileMenu(false);
          }
        }}
      />

      {/* The task queue — every account, via the tray's list icon (admins
          also get the metering log inside). No AnimatePresence: bgTasks
          re-renders every progress patch, which strands exit animations
          mid-flight (ghost overlay). Instant close. */}
      {showDebugPanel && (
        <TaskQueuePanel
          tasks={bgTasks}
          calls={llmCalls}
          callsLoading={llmCallsLoading}
          callsError={llmCallsError}
          language={language}
          isAdmin={adminSettings}
          onClose={() => setShowDebugPanel(false)}
          onRefresh={() => void fetchLlmCalls()}
          onStop={requestJobStop}
        />
      )}

      {/* Toast notifications (non-blocking alert replacement) */}
      <ToastStack toasts={toasts} onDismiss={dismissToast} language={language} />

    </div>
    </MotionConfig>
  );
}
