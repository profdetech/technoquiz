import {
  getFirestore, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where, onSnapshot, writeBatch, serverTimestamp, increment
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { app } from "./firebase-config.js";
import { watchAuth, logout, getAuthErrorMessage } from "./auth.js";
import { loadManifest, loadBanks, buildSessionSnapshot } from "./bank-loader.js";
import { computeScoreUpdate, applyPoolDistribution, applyTieBreak, computeLeaderboard, isSurvivalMode, computeTeamStandings, evaluateQuestion } from "./scoring.js";

const db = getFirestore(app);

const state = {
  user: null, banks: [], loadedBanks: [], selectedQuestions: [], pin: null, session: null, players: [],
  currentAnswers: new Map(), answersQuestionIndex: -1, creditedLateJoiners: new Set(), unsubSession: null, unsubPlayers: null, unsubAnswers: null,
  timerInterval: null, autoNextInterval: null, autoNextRemainingSec: 0, autoNextPaused: false, batchAppliedForIndex: -1
};

const el = {
  pinBadge: document.getElementById("pin-badge"),
  statusBadge: document.getElementById("status-badge"),
  error: document.getElementById("prof-error"),
  warning: document.getElementById("prof-warning"),
  setupPanel: document.getElementById("setup-panel"),
  lobbyPanel: document.getElementById("lobby-panel"),
  livePanel: document.getElementById("live-panel"),
  finishPanel: document.getElementById("finish-panel"),
  banksList: document.getElementById("banks-list"),
  banksSearch: document.getElementById("banks-search"),
  banksSelectedSummary: document.getElementById("banks-selected-summary"),
  banksLevelFilters: document.getElementById("banks-level-filters"),
  btnBanksAll: document.getElementById("btn-banks-all"),
  btnBanksNone: document.getElementById("btn-banks-none"),
  strategySelect: document.getElementById("strategy-select"),
  poolCountField: document.getElementById("pool-count-field"),
  poolCountInput: document.getElementById("pool-count-input"),
  manualPickerField: document.getElementById("manual-picker-field"),
  manualQuestionsList: document.getElementById("manual-questions-list"),
  manualSelectedCount: document.getElementById("manual-selected-count"),
  btnManualLoad: document.getElementById("btn-manual-load"),
  btnManualAll: document.getElementById("btn-manual-all"),
  btnManualNone: document.getElementById("btn-manual-none"),
  modeSelect: document.getElementById("mode-select"),
  modeButtons: document.getElementById("mode-buttons"),
  paramLivesWrap: document.getElementById("param-lives-wrap"),
  paramLives: document.getElementById("param-lives"),
  paramLivesVal: document.getElementById("param-lives-val"),
  paramStartingScoreWrap: document.getElementById("param-starting-score-wrap"),
  paramStartingScore: document.getElementById("param-starting-score"),
  paramGlobalPoolWrap: document.getElementById("param-global-pool-wrap"),
  paramGlobalPool: document.getElementById("param-global-pool"),
  paramTimerReductionWrap: document.getElementById("param-timer-reduction-wrap"),
  paramTimerReduction: document.getElementById("param-timer-reduction"),
  paramTimerReductionVal: document.getElementById("param-timer-reduction-val"),
  paramSpeedSplitWrap: document.getElementById("param-speed-split-wrap"),
  paramSpeedSplit: document.getElementById("param-speed-split"),
  paramSpeedSplitVal: document.getElementById("param-speed-split-val"),
  paramStreakCapWrap: document.getElementById("param-streak-cap-wrap"),
  paramStreakCap: document.getElementById("param-streak-cap"),
  paramStreakCapVal: document.getElementById("param-streak-cap-val"),
  paramBossMultWrap: document.getElementById("param-boss-mult-wrap"),
  paramBossMult: document.getElementById("param-boss-mult"),
  paramBossMultVal: document.getElementById("param-boss-mult-val"),
  modeFixedInfo: document.getElementById("mode-fixed-info"),
  themeSelect: document.getElementById("theme-select"),
  teamsField: document.getElementById("teams-field"),
  teamsCountInput: document.getElementById("teams-count-input"),
  optShuffleOrder: document.getElementById("opt-shuffle-order"),
  optLateJoin: document.getElementById("opt-late-join"),
  optPracticeOut: document.getElementById("opt-practice-out"),
  optAutoReveal: document.getElementById("opt-auto-reveal"),
  optAutoNext: document.getElementById("opt-auto-next"),
  autoNextDelayField: document.getElementById("auto-next-delay-field"),
  autoNextDelayInput: document.getElementById("auto-next-delay-input"),
  btnCreate: document.getElementById("btn-create-session"),
  btnTestBanks: document.getElementById("btn-test-banks"),
  testPanel: document.getElementById("test-panel"),
  testQIndex: document.getElementById("test-q-index"),
  testQTimer: document.getElementById("test-q-timer"),
  testQTimerFill: document.getElementById("test-q-timer-fill"),
  testModeBadge: document.getElementById("test-mode-badge"),
  testScore: document.getElementById("test-score"),
  testLives: document.getElementById("test-lives"),
  testStreak: document.getElementById("test-streak"),
  testPool: document.getElementById("test-pool"),
  testCorrectCount: document.getElementById("test-correct-count"),
  testBetWrap: document.getElementById("test-bet-wrap"),
  testBetMax: document.getElementById("test-bet-max"),
  testBetInput: document.getElementById("test-bet-input"),
  btnExitTest: document.getElementById("btn-exit-test"),
  testQPrompt: document.getElementById("test-q-prompt"),
  testQMediaWrap: document.getElementById("test-q-media-wrap"),
  testQMedia: document.getElementById("test-q-media"),
  testAnswerForm: document.getElementById("test-answer-form"),
  testQControls: document.getElementById("test-q-controls"),
  btnTestSubmit: document.getElementById("btn-test-submit"),
  testRevealPanel: document.getElementById("test-reveal-panel"),
  testRevealVerdict: document.getElementById("test-reveal-verdict"),
  testRevealTime: document.getElementById("test-reveal-time"),
  testRevealAnswer: document.getElementById("test-reveal-answer"),
  testRevealExplanation: document.getElementById("test-reveal-explanation"),
  btnTestNext: document.getElementById("btn-test-next"),
  lobbyPin: document.getElementById("lobby-pin"),
  lobbyMeta: document.getElementById("lobby-meta"),
  playersCount: document.getElementById("players-count"),
  lobbyPlayers: document.getElementById("lobby-players"),
  btnStart: document.getElementById("btn-start-quiz"),
  qCounter: document.getElementById("q-counter"),
  qBankTag: document.getElementById("q-bank-tag"),
  qTimer: document.getElementById("q-timer"),
  qTimerFill: document.getElementById("q-timer-fill"),
  qAnswersCount: document.getElementById("q-answers-count"),
  qPrompt: document.getElementById("q-prompt"),
  qMediaWrap: document.getElementById("q-media-wrap"),
  qMedia: document.getElementById("q-media"),
  revealBox: document.getElementById("reveal-box"),
  qCorrection: document.getElementById("q-correction"),
  qExplanation: document.getElementById("q-explanation"),
  btnForceReveal: document.getElementById("btn-force-reveal"),
  btnPauseAuto: document.getElementById("btn-pause-auto"),
  btnNextQuestion: document.getElementById("btn-next-question"),
  btnFinishQuiz: document.getElementById("btn-finish-quiz"),
  liveLeaderboard: document.getElementById("live-leaderboard"),
  questionLeaderboard: document.getElementById("question-leaderboard"),
  liveTeamsPodium: document.getElementById("live-teams-podium"),
  teamsPodium: document.getElementById("teams-podium"),
  finalPodium: document.getElementById("final-podium"),
  finalRestTitle: document.getElementById("final-rest-title"),
  finalLeaderboard: document.getElementById("final-leaderboard"),
  btnNewSession: document.getElementById("btn-new-session"),
  btnEndPodium: document.getElementById("btn-end-podium"),
  btnStopQuiz: document.getElementById("btn-stop-quiz"),
  btnHistory: document.getElementById("btn-history"),
  historyPanel: document.getElementById("history-panel"),
  historyList: document.getElementById("history-list"),
  btnHistoryRefresh: document.getElementById("btn-history-refresh"),
  btnHistoryClose: document.getElementById("btn-history-close"),
  statsPanel: document.getElementById("stats-panel"),
  statsTitle: document.getElementById("stats-title"),
  statsList: document.getElementById("stats-list"),
  btnStatsBack: document.getElementById("btn-stats-back"),
  btnContrast: document.getElementById("btn-contrast"),
  btnSound: document.getElementById("btn-sound"),
  btnImporter: document.getElementById("btn-importer"),
  importerPanel: document.getElementById("importer-panel"),
  btnImporterClose: document.getElementById("btn-importer-close"),
  importFile: document.getElementById("import-file"),
  importTextarea: document.getElementById("import-textarea"),
  btnImportValidate: document.getElementById("btn-import-validate"),
  btnImportUse: document.getElementById("btn-import-use"),
  btnImportDownload: document.getElementById("btn-import-download"),
  importFeedback: document.getElementById("import-feedback"),
  importPreview: document.getElementById("import-preview"),
  btnFullscreen: document.getElementById("btn-fullscreen"),
  btnLogout: document.getElementById("btn-logout")
};

function showError(msg) { el.error.textContent = msg; el.error.classList.remove("hidden"); }
function clearError() { el.error.textContent = ""; el.error.classList.add("hidden"); }
function showWarning(msg) {
  if (!msg) { el.warning.classList.add("hidden"); return; }
  el.warning.textContent = msg;
  el.warning.classList.remove("hidden");
}
function generatePin() { return String(Math.floor(100000 + Math.random() * 900000)); }

function cleanupListeners() {
  state.unsubSession?.(); state.unsubPlayers?.(); state.unsubAnswers?.();
  state.unsubSession = state.unsubPlayers = state.unsubAnswers = null;
  state.answersQuestionIndex = -1;
  state.creditedLateJoiners.clear();
  clearInterval(state.timerInterval); state.timerInterval = null;
  stopAutoNextTimer();
}

function stopAutoNextTimer() {
  clearInterval(state.autoNextInterval);
  state.autoNextInterval = null;
  state.autoNextPaused = false;
  if (el.btnPauseAuto) {
    el.btnPauseAuto.classList.add("hidden");
    el.btnPauseAuto.textContent = "Pause";
  }
  if (el.btnNextQuestion) el.btnNextQuestion.textContent = "Question suivante (Espace / →)";
  if (el.btnFinishQuiz) el.btnFinishQuiz.textContent = "Terminer et afficher le podium";
}

function startAutoNextTimer(delaySec, isLast) {
  stopAutoNextTimer();
  state.autoNextRemainingSec = Math.max(3, Number(delaySec) || 10);
  state.autoNextPaused = false;
  if (el.btnPauseAuto) {
    el.btnPauseAuto.classList.remove("hidden");
    el.btnPauseAuto.textContent = "Pause";
  }
  const updateLabel = () => {
    const suffix = state.autoNextPaused ? "en pause" : `${state.autoNextRemainingSec}s`;
    if (isLast) {
      el.btnFinishQuiz.textContent = `Terminer et afficher le podium (${suffix})`;
    } else {
      el.btnNextQuestion.textContent = `Question suivante (${suffix})`;
    }
  };
  updateLabel();
  state.autoNextInterval = setInterval(() => {
    if (state.autoNextPaused || !state.session || state.session.status !== "reveal") return;
    state.autoNextRemainingSec -= 1;
    if (state.autoNextRemainingSec <= 0) {
      stopAutoNextTimer();
      if (isLast) finishQuiz();
      else startQuestion((state.session?.currentIndex ?? 0) + 1);
      return;
    }
    updateLabel();
  }, 1000);
}

let activeLevelFilter = "all";

function updateBanksSummary() {
  const checked = [...document.querySelectorAll(".bank-check:checked")];
  const totalQ = checked.reduce((sum, cb) => {
    const bank = state.banks.find((b) => b.id === cb.dataset.bankId);
    return sum + (Number(bank?.count) || 0);
  }, 0);
  if (el.banksSelectedSummary) {
    el.banksSelectedSummary.textContent = `${checked.length} banque(s) · ${totalQ} q.`;
  }
}

function applyBankFilters() {
  const term = (el.banksSearch?.value || "").trim().toLowerCase();
  el.banksList.querySelectorAll(".bank-group").forEach((group) => {
    const level = group.dataset.level || "";
    const levelOk = activeLevelFilter === "all" || level === activeLevelFilter;
    let visibleCount = 0;
    group.querySelectorAll(".bank-row").forEach((row) => {
      const text = row.dataset.search || "";
      const match = levelOk && (!term || text.includes(term));
      row.classList.toggle("hidden", !match);
      if (match) visibleCount += 1;
    });
    group.classList.toggle("hidden", visibleCount === 0);
  });
}

async function initCatalog() {
  try {
    state.banks = await loadManifest("data/manifest.json");
    const groups = new Map();
    for (const bank of state.banks) {
      const lvl = bank.level || "Autres";
      if (!groups.has(lvl)) groups.set(lvl, []);
      groups.get(lvl).push(bank);
    }

    if (el.banksLevelFilters) {
      const levels = ["all", ...groups.keys()];
      el.banksLevelFilters.innerHTML = levels.map((lvl) => {
        const label = lvl === "all" ? "Tous" : lvl;
        return `<button type="button" class="level-filter-btn ${lvl === activeLevelFilter ? "active" : ""}" data-level="${escapeHtml(lvl)}">${escapeHtml(label)}</button>`;
      }).join("");
      el.banksLevelFilters.querySelectorAll(".level-filter-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          activeLevelFilter = btn.dataset.level;
          el.banksLevelFilters.querySelectorAll(".level-filter-btn").forEach((b) => b.classList.toggle("active", b === btn));
          applyBankFilters();
        });
      });
    }

    el.banksList.innerHTML = "";
    for (const [level, banks] of groups.entries()) {
      const levelQ = banks.reduce((s, b) => s + (Number(b.count) || 0), 0);
      const details = document.createElement("details");
      details.className = "bank-group";
      details.dataset.level = level;
      details.open = true;

      const summary = document.createElement("summary");
      summary.className = "bank-group-header";
      summary.innerHTML = `
        <span><strong>${escapeHtml(level)}</strong> <span class="muted">(${banks.length} banque(s) · ${levelQ} q.)</span></span>
        <span class="group-actions">
          <button type="button" class="secondary btn-xs group-check-all" data-level="${escapeHtml(level)}">+ Tout</button>
          <button type="button" class="secondary btn-xs group-check-none" data-level="${escapeHtml(level)}">Aucun</button>
        </span>
      `;
      details.appendChild(summary);

      const listWrap = document.createElement("div");
      listWrap.className = "stack bank-group-list";
      for (const bank of banks) {
        const safeBankId = String(bank.id).replace(/[^a-zA-Z0-9_-]/g, "_");
        const quotaId = `quota-${safeBankId}`;
        const safeTitle = escapeHtml(bank.title);
        const row = document.createElement("div");
        row.className = "bank-row";
        row.dataset.search = `${bank.title} ${bank.level || ""} ${bank.id}`.toLowerCase();
        row.innerHTML = `
          <label for="${quotaId}"><input type="checkbox" class="bank-check" data-bank-id="${escapeHtml(bank.id)}" data-level="${escapeHtml(level)}" /> <strong>${safeTitle}</strong> <span class="muted">(${Number(bank.count) || 0} q.)</span></label>
          <input id="${quotaId}" name="${quotaId}" type="number" class="bank-quota hidden" data-bank-id="${escapeHtml(bank.id)}" min="0" max="50" value="5" aria-label="Quota pour ${safeTitle}" />
        `;
        row.querySelector(".bank-check").addEventListener("change", updateBanksSummary);
        listWrap.appendChild(row);
      }
      details.appendChild(listWrap);

      details.querySelector(".group-check-all").addEventListener("click", (e) => {
        e.preventDefault();
        details.querySelectorAll(".bank-check").forEach((cb) => { cb.checked = true; });
        updateBanksSummary();
      });
      details.querySelector(".group-check-none").addEventListener("click", (e) => {
        e.preventDefault();
        details.querySelectorAll(".bank-check").forEach((cb) => { cb.checked = false; });
        updateBanksSummary();
      });

      el.banksList.appendChild(details);
    }

    el.banksSearch?.addEventListener("input", applyBankFilters);
    el.btnBanksAll?.addEventListener("click", () => {
      el.banksList.querySelectorAll(".bank-row:not(.hidden) .bank-check").forEach((cb) => { cb.checked = true; });
      updateBanksSummary();
    });
    el.btnBanksNone?.addEventListener("click", () => {
      el.banksList.querySelectorAll(".bank-row:not(.hidden) .bank-check").forEach((cb) => { cb.checked = false; });
      updateBanksSummary();
    });

    updateBanksSummary();
    syncStrategyUI();
  } catch (err) { showError(`Catalogue indisponible : ${err.message}`); }
}

function syncStrategyUI() {
  const strat = el.strategySelect.value;
  const isQuota = strat === "quota";
  const isManual = strat === "manual";
  const isFull = strat === "full";
  el.poolCountField.classList.toggle("hidden", isQuota || isManual || isFull);
  el.manualPickerField?.classList.toggle("hidden", !isManual);
  document.querySelectorAll(".bank-quota").forEach((inp) => inp.classList.toggle("hidden", !isQuota));
  if (isManual) loadManualQuestions();
}

function getFullBankQuestions(loaded) {
  let list = [];
  for (const bank of loaded) {
    for (const q of bank.questions || []) {
      list.push({ ...q, sourceBankId: bank.id, sourceBankTitle: bank.title || bank.id });
    }
  }
  if (el.optShuffleOrder.checked) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
  }
  return list;
}

let manualQuestionsCache = [];

function updateManualCount() {
  const count = el.manualQuestionsList?.querySelectorAll(".manual-q-check:checked").length || 0;
  if (el.manualSelectedCount) el.manualSelectedCount.textContent = String(count);
}

async function loadManualQuestions() {
  const checkedIds = [...document.querySelectorAll(".bank-check:checked")].map((c) => c.dataset.bankId);
  const selectedEntries = state.banks.filter((b) => checkedIds.includes(b.id));
  if (selectedEntries.length === 0) {
    manualQuestionsCache = [];
    if (el.manualQuestionsList) el.manualQuestionsList.innerHTML = `<span class="muted">Sélectionne au moins une banque.</span>`;
    updateManualCount();
    return;
  }
  if (el.manualQuestionsList) el.manualQuestionsList.innerHTML = `<span class="muted">Chargement…</span>`;
  try {
    const { loaded } = await loadBanksIncludingImported(selectedEntries);
    manualQuestionsCache = [];
    for (const bank of loaded) {
      (bank.questions || []).forEach((q, idx) => {
        manualQuestionsCache.push({
          ...q,
          sourceBankId: bank.id,
          sourceBankTitle: bank.title || bank.id,
          _manualKey: `${bank.id}:${idx}`
        });
      });
    }
    if (el.manualQuestionsList) {
      el.manualQuestionsList.innerHTML = manualQuestionsCache.map((q, i) => `
        <label style="display:flex; align-items:flex-start; gap:8px; cursor:pointer; font-size:0.88rem;">
          <input type="checkbox" class="manual-q-check" data-idx="${i}" checked />
          <span><strong>[${escapeHtml(q.type)}]</strong> ${escapeHtml(q.prompt)} <span class="muted">(${escapeHtml(q.sourceBankTitle)})</span></span>
        </label>
      `).join("");
      el.manualQuestionsList.querySelectorAll(".manual-q-check").forEach((cb) => {
        cb.addEventListener("change", updateManualCount);
      });
    }
    updateManualCount();
  } catch (err) {
    if (el.manualQuestionsList) el.manualQuestionsList.innerHTML = `<span class="muted">Erreur : ${escapeHtml(err.message)}</span>`;
  }
}

async function loadBanksIncludingImported(selectedEntries) {
  const remoteEntries = selectedEntries.filter((b) => !b.isImported);
  const localLoaded = selectedEntries
    .filter((b) => b.isImported && importedBanksData.has(b.id))
    .map((b) => importedBanksData.get(b.id));
  const res = remoteEntries.length > 0 ? await loadBanks(remoteEntries) : { loaded: [], errors: [] };
  return { loaded: [...localLoaded, ...res.loaded], errors: res.errors };
}

function getSelectedManualQuestions() {
  const checks = [...(el.manualQuestionsList?.querySelectorAll(".manual-q-check:checked") || [])];
  let list = checks.map((cb) => manualQuestionsCache[Number(cb.dataset.idx)]).filter(Boolean);
  if (el.optShuffleOrder.checked) {
    list = [...list];
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
  }
  return list;
}
const MODE_DEFAULTS = {
  normal: { basePct: 50, showSpeedSplit: true, fixed: ["Mauvaise réponse : 0 pt", "Pas d'élimination"] },
  speed: { basePct: 0, showSpeedSplit: false, fixed: ["Répartition fixe : 0% Base / 100% Vitesse", "Mauvaise réponse : 0 pt"] },
  sudden_death: { lives: 1, basePct: 70, showLives: true, showSpeedSplit: true, fixed: ["Élimination immédiate dès 0 vie", "Mauvaise réponse ou non-réponse : fin de partie pour l'élève"] },
  three_lives: { lives: 3, basePct: 70, showLives: true, showSpeedSplit: true, fixed: ["-1 vie par erreur ou non-réponse", "Éliminé à 0 vie (reste classé derrière les survivants)"] },
  survival: { lives: 3, basePct: 70, showLives: true, showSpeedSplit: true, fixed: ["-1 vie par erreur ou non-réponse", "Éliminé à 0 vie : ne gagne plus de points (entraînement possible selon option ci-dessous)"] },
  bet: { startingScore: 1000, showStartingScore: true, fixed: ["Bonne réponse : +mise", "Mauvaise réponse : -mise (plancher à 0 pt)", "Retardataires crédités automatiquement"] },
  combo: { streakCap: 6, showStreakCap: true, fixed: ["Bonus série : +15% par bonne réponse consécutive", "Mauvaise réponse : série remise à 0", "Aucun bonus vitesse"] },
  precision: { fixed: ["Zéro bonus vitesse", "Points partiels autorisés (ex. QCM multi)", "Pas d'élimination"] },
  boss: { basePct: 50, bossMult: 2, showSpeedSplit: true, showBossMult: true, fixed: ["Question Boss : dernière question du quiz", "Mauvaise réponse : 0 pt"] },
  comeback: { basePct: 50, showSpeedSplit: true, fixed: ["Bonus ×1,25 si score = 0 avant la question", "Mauvaise réponse : 0 pt"] },
  team: { basePct: 50, showSpeedSplit: true, fixed: ["Classement équipes calculé à la moyenne", "Affiché à chaque question et sur le podium final"] },
  hybrid_streak_speed: { basePct: 60, streakCap: 6, showSpeedSplit: true, showStreakCap: true, fixed: ["Combine vitesse + série (+15% par bonne réponse consécutive)", "Mauvaise réponse : série remise à 0"] },
  sprint_blitz: { basePct: 20, timerReductionPct: 40, showSpeedSplit: true, showTimerReduction: true, fixed: ["Timer réduit selon le pourcentage réglé (min 5s)", "Bonus vitesse fort"] },
  double_or_nothing: { basePct: 50, showSpeedSplit: true, fixed: ["2 dernières questions : bonne = 2 × points, mauvaise = score ÷ 2", "Questions précédentes : score normal"] },
  question_pool: { fixed: ["Chaque question met en jeu question.points", "Partagé entre les k bonnes réponses : round(pool / k)"] },
  session_pool: { globalPool: 20000, showGlobalPool: true, fixed: ["Cagnotte globale répartie par difficulté (facile=1, moyen=1.5, difficile=2)", "Part de la manche divisée entre les bonnes réponses"] }
};

function updateParamLabels() {
  if (el.paramLivesVal && el.paramLives) el.paramLivesVal.textContent = el.paramLives.value;
  if (el.paramTimerReductionVal && el.paramTimerReduction) el.paramTimerReductionVal.textContent = `${el.paramTimerReduction.value}%`;
  if (el.paramSpeedSplitVal && el.paramSpeedSplit) {
    const basePct = Number(el.paramSpeedSplit.value);
    el.paramSpeedSplitVal.textContent = `${basePct}% / ${100 - basePct}%`;
  }
  if (el.paramStreakCapVal && el.paramStreakCap) el.paramStreakCapVal.textContent = el.paramStreakCap.value;
  if (el.paramBossMultVal && el.paramBossMult) el.paramBossMultVal.textContent = `x${el.paramBossMult.value}`;
}

function syncModeUI() {
  const mode = el.modeSelect.value;
  const def = MODE_DEFAULTS[mode] || {};
  el.teamsField.classList.toggle("hidden", mode !== "team");
  el.modeButtons?.querySelectorAll(".mode-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.mode === mode);
  });
  el.paramLivesWrap?.classList.toggle("hidden", !def.showLives);
  el.paramStartingScoreWrap?.classList.toggle("hidden", !def.showStartingScore);
  el.paramGlobalPoolWrap?.classList.toggle("hidden", !def.showGlobalPool);
  el.paramTimerReductionWrap?.classList.toggle("hidden", !def.showTimerReduction);
  el.paramSpeedSplitWrap?.classList.toggle("hidden", !def.showSpeedSplit);
  el.paramStreakCapWrap?.classList.toggle("hidden", !def.showStreakCap);
  el.paramBossMultWrap?.classList.toggle("hidden", !def.showBossMult);
  if (def.lives !== undefined && el.paramLives) el.paramLives.value = String(def.lives);
  if (def.startingScore !== undefined && el.paramStartingScore) el.paramStartingScore.value = String(def.startingScore);
  if (def.globalPool !== undefined && el.paramGlobalPool) el.paramGlobalPool.value = String(def.globalPool);
  if (def.timerReductionPct !== undefined && el.paramTimerReduction) el.paramTimerReduction.value = String(def.timerReductionPct);
  if (def.basePct !== undefined && el.paramSpeedSplit) el.paramSpeedSplit.value = String(def.basePct);
  if (def.streakCap !== undefined && el.paramStreakCap) el.paramStreakCap.value = String(def.streakCap);
  if (def.bossMult !== undefined && el.paramBossMult) el.paramBossMult.value = String(def.bossMult);
  if (el.modeFixedInfo) {
    const items = def.fixed || [];
    el.modeFixedInfo.innerHTML = items.length
      ? items.map((txt) => `<span class="fixed-pill">🔒 ${escapeHtml(txt)}</span>`).join("")
      : "";
  }
  updateParamLabels();
}
function syncAutoNextUI() { el.autoNextDelayField?.classList.toggle("hidden", !el.optAutoNext?.checked); }

async function createSession() {
  clearError(); showWarning("");
  const checkedIds = [...document.querySelectorAll(".bank-check:checked")].map((c) => c.dataset.bankId);
  const selectedEntries = state.banks.filter((b) => checkedIds.includes(b.id));
  if (selectedEntries.length === 0) { showError("Sélectionne au moins une banque de questions."); return; }

  el.btnCreate.disabled = true;
  try {
    const { loaded, errors } = await loadBanksIncludingImported(selectedEntries);
    if (errors.length > 0) showWarning("Banques en erreur : " + errors.map((e) => `${e.bankId} (${e.message})`).join(", "));
    if (loaded.length === 0) { showError("Aucune banque valide chargée."); return; }

    state.loadedBanks = loaded;
    const quotasByBank = {};
    document.querySelectorAll(".bank-quota").forEach((inp) => { quotasByBank[inp.dataset.bankId] = Number(inp.value) || 0; });

    let questions = [];
    let warnings = [];
    if (el.strategySelect.value === "manual") {
      questions = getSelectedManualQuestions();
    } else if (el.strategySelect.value === "full") {
      questions = getFullBankQuestions(loaded);
    } else {
      const snap = buildSessionSnapshot(loaded, {
        strategy: el.strategySelect.value,
        quotasByBank,
        poolCount: Number(el.poolCountInput.value) || 10,
        shuffleFinalOrder: el.optShuffleOrder.checked,
        shuffleOptions: false
      });
      questions = snap.questions;
      warnings = snap.warnings;
    }
    if (warnings.length > 0) showWarning(warnings.join(" | "));
    if (questions.length === 0) { showError("Aucune question sélectionnée."); return; }

    const pin = generatePin();
    const gameMode = el.modeSelect.value;
    const def = MODE_DEFAULTS[gameMode] || {};
    const livesVal = def.showLives ? Math.max(1, Number(el.paramLives?.value) || def.lives || 3) : 0;
    const basePct = def.showSpeedSplit ? Number(el.paramSpeedSplit?.value ?? def.basePct ?? 50) : null;
    const modeConfig = {
      allowLateJoin: el.optLateJoin.checked,
      allowPracticeAfterOut: el.optPracticeOut.checked,
      autoReveal: el.optAutoReveal.checked,
      autoNext: Boolean(el.optAutoNext?.checked),
      autoNextDelaySec: Math.max(3, Number(el.autoNextDelayInput?.value) || 10),
      startingLives: livesVal,
      lives: livesVal,
      startingScore: def.showStartingScore ? Math.max(0, Number(el.paramStartingScore?.value) || 0) : 0,
      globalPool: def.showGlobalPool ? Math.max(0, Number(el.paramGlobalPool?.value) || 20000) : 0,
      timerReductionPct: def.showTimerReduction ? Math.max(0, Math.min(80, Number(el.paramTimerReduction?.value) || 40)) : 0,
      baseWeight: basePct !== null ? basePct / 100 : undefined,
      speedWeight: basePct !== null ? (100 - basePct) / 100 : undefined,
      streakCap: def.showStreakCap ? Math.max(1, Number(el.paramStreakCap?.value) || 6) : 6,
      eliminateOnZeroLives: isSurvivalMode(gameMode),
      teamsCount: gameMode === "team" ? Number(el.teamsCountInput.value) || 2 : 0,
      bossMultiplier: def.showBossMult ? Math.max(1, Number(el.paramBossMult?.value) || 2) : 2,
      graceMs: 250
    };

    function sanitizeFirestoreValue(value, path = "root", issues = []) {
  if (value === undefined) {
    issues.push(`${path} (undefined)`);
    return null;
  }
  if (value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item, idx) => {
      const nextPath = `${path}[${idx}]`;
      if (Array.isArray(item)) {
        issues.push(`${nextPath} (nested array)`);
        return { nestedItems: item.map((sub, subIdx) => sanitizeFirestoreValue(sub, `${nextPath}[${subIdx}]`, issues)) };
      }
      return sanitizeFirestoreValue(item, nextPath, issues);
    });
  }
  if (typeof value === "object") {
    // Préserve les sentinelles Firestore (ex. serverTimestamp()) et les objets natifs
    if (value._methodName || value.constructor?.name !== "Object") {
      return value;
    }
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined) {
        issues.push(`${path}.${k} (undefined)`);
        continue;
      }
      out[k] = sanitizeFirestoreValue(v, `${path}.${k}`, issues);
    }
    return out;
  }
  return String(value);
}

const issues = [];
const sessionPayload = sanitizeFirestoreValue({
  ownerUid: state.user.uid,
  status: "lobby",
  gameMode,
  theme: el.themeSelect?.value || "default",
  modeConfig,
  currentIndex: 0,
  questionsCount: questions.length,
  timerSec: questions[0]?.timerSec || 20,
  questionStartedAt: null,
  createdAt: serverTimestamp()
}, "session", issues);

const quizPayload = sanitizeFirestoreValue({
  selectedQuestions: questions
}, "meta.quiz", issues);

if (issues.length) {
  console.warn("[Firestore sanitize]", issues);
}

const initBatch = writeBatch(db);
initBatch.set(doc(db, "sessions", pin), sessionPayload);
initBatch.set(doc(db, "sessions", pin, "meta", "quiz"), quizPayload);
initBatch.set(doc(db, "sessions", pin, "meta", "board"), { updatedAtIndex: -1, players: [] });
await initBatch.commit();

    state.pin = pin;
    state.selectedQuestions = questions;
    state.batchAppliedForIndex = -1;
    attachSessionListeners(pin);
  } catch (err) {
    showError(getAuthErrorMessage(err) || err.message);
  } finally {
    el.btnCreate.disabled = false;
  }
}

function attachSessionListeners(pin) {
  cleanupListeners();
  state.unsubSession = onSnapshot(doc(db, "sessions", pin), (snap) => {
    if (!snap.exists()) return;
    state.session = snap.data();
    renderSessionState(pin, state.session);
  });
  state.unsubPlayers = onSnapshot(collection(db, "sessions", pin, "players"), (snap) => {
    const prevByUid = new Map(state.players.map((p) => [p.uid, p]));
    const startingScore = Number(state.session?.modeConfig?.startingScore ?? 0);
    let boardDirty = false;
    state.players = snap.docs.map((d) => {
      const existing = prevByUid.get(d.id);
      if (existing) return { ...existing, pseudo: d.data().pseudo, email: d.data().email, team: d.data().team ?? null };
      const joined = { uid: d.id, ...d.data() };
      if (startingScore > 0 && state.session?.status !== "lobby" && state.session?.status !== "finished" && !state.creditedLateJoiners.has(d.id)) {
        state.creditedLateJoiners.add(d.id);
        joined.score = startingScore;
        boardDirty = true;
      }
      return joined;
    });
    if (boardDirty && state.pin) {
      writeBoardDoc(state.pin, state.session?.currentIndex ?? 0).catch((err) => {
        console.error("[Bet/LateJoin]", err?.code || "unknown", err);
      });
    }
    renderLobbyPlayers();
    renderLeaderboards();
  });
}

function attachAnswersListenerForQuestion(pin, questionIndex) {
  if (state.answersQuestionIndex === questionIndex && state.unsubAnswers) return;
  state.unsubAnswers?.();
  state.answersQuestionIndex = questionIndex;
  state.currentAnswers = new Map();
  el.qAnswersCount.textContent = "0 réponse";
  const q = query(collection(db, "sessions", pin, "answers"), where("questionIndex", "==", questionIndex));
  state.unsubAnswers = onSnapshot(q, (snap) => {
    state.currentAnswers.clear();
    snap.forEach((d) => { const data = d.data(); state.currentAnswers.set(data.uid, data); });
    el.qAnswersCount.textContent = `${state.currentAnswers.size} réponse(s)`;
    renderLeaderboards();
  });
}

function applyTheme(themeKey) {
  if (!themeKey || themeKey === "default") document.body.removeAttribute("data-theme");
  else document.body.dataset.theme = themeKey;
}

function getSessionQuestions() {
  return state.selectedQuestions.length > 0 ? state.selectedQuestions : (state.session?.selectedQuestions || []);
}

function buildPublicBoardPlayers() {
  const ranked = computeLeaderboard(state.players);
  // Jamais d'adresse e-mail dans meta/board (lisible par les élèves)
  return ranked.map((p) => ({
    uid: p.uid,
    pseudo: p.pseudo || "",
    team: p.team ?? null,
    score: Number(p.score ?? 0),
    classement: Number(p.rank ?? p.classement ?? 0),
    lives: Number(p.lives ?? 0),
    streak: Number(p.streak ?? 0),
    eliminated: Boolean(p.eliminated),
    lastAnsweredIndex: p.lastAnsweredIndex ?? -1,
    lastAnswerCorrect: Boolean(p.lastAnswerCorrect),
    answersCount: Number(p.answersCount ?? 0)
  }));
}

async function writeBoardDoc(pin, questionIndex) {
  await setDoc(doc(db, "sessions", pin, "meta", "board"), {
    updatedAtIndex: Number(questionIndex),
    players: buildPublicBoardPlayers()
  });
}

function renderSessionState(pin, session) {
  applyTheme(session.theme || "default");
  el.pinBadge.textContent = `PIN : ${pin}`;
  el.pinBadge.classList.remove("hidden");
  el.statusBadge.textContent = session.status;
  [el.setupPanel, el.lobbyPanel, el.livePanel, el.finishPanel, el.historyPanel].forEach((p) => p?.classList.add("hidden"));

  const qs = getSessionQuestions();
  const total = qs.length || Number(session.questionsCount || 0);

  if (session.status === "lobby") {
    el.btnStopQuiz?.classList.remove("hidden");
    el.btnEndPodium?.classList.add("hidden");
    el.lobbyPanel.classList.remove("hidden");
    el.lobbyPin.textContent = pin;
    el.lobbyMeta.textContent = `Mode : ${session.gameMode} • ${total} questions`;
    return;
  }
  if (session.status === "question" || session.status === "reveal") {
    el.btnStopQuiz?.classList.remove("hidden");
    el.btnEndPodium?.classList.remove("hidden");
    el.livePanel.classList.remove("hidden");
    const idx = session.currentIndex;
    const question = qs[idx];
    if (!question) return;
    attachAnswersListenerForQuestion(pin, idx);
    el.qCounter.textContent = `Question ${idx + 1} / ${total}`;
    el.qBankTag.textContent = question.sourceBankTitle || question.sourceBankId || "";
    el.qPrompt.textContent = question.prompt;
    if (question.media) { el.qMedia.src = question.media; el.qMediaWrap.classList.remove("hidden"); }
    else { el.qMediaWrap.classList.add("hidden"); }
    const isReveal = session.status === "reveal";
    const isLast = idx >= total - 1;
    el.revealBox.classList.toggle("hidden", !isReveal);
    el.btnForceReveal.classList.toggle("hidden", isReveal);
    el.btnNextQuestion.classList.toggle("hidden", !isReveal || isLast);
    el.btnFinishQuiz.classList.toggle("hidden", !isReveal || !isLast);
    if (isReveal) {
      clearInterval(state.timerInterval);
      el.qCorrection.textContent = formatCorrection(question);
      el.qExplanation.textContent = question.explanation || "";
      if (isSurvivalMode(session.gameMode)) {
        const survivorsCount = state.players.filter((p) => !p.eliminated).length;
        if (survivorsCount === 0 && state.players.length > 0) {
          showWarning("Aucun survivant restant ! Vous pouvez terminer la partie.");
        } else {
          showWarning(`Survivants restants : ${survivorsCount} / ${state.players.length}`);
        }
      }
      if (session.modeConfig?.autoNext && !state.autoNextInterval) {
        startAutoNextTimer(session.modeConfig.autoNextDelaySec ?? 10, isLast);
      }
    } else {
      stopAutoNextTimer();
      startLocalTimer(session.questionStartedAt, session.timerSec, session.modeConfig?.autoReveal);
    }
    return;
  }
  if (session.status === "finished") {
    clearInterval(state.timerInterval);
    stopAutoNextTimer();
    el.btnEndPodium?.classList.add("hidden");
    el.btnStopQuiz?.classList.remove("hidden");
    el.finishPanel.classList.remove("hidden");
    renderLeaderboards();
    if (state.confettiFiredForPin !== pin) {
      state.confettiFiredForPin = pin;
      launchConfetti();
    }
  }
}

function formatCorrection(q) {
  if (q.type === "qcm_single") return q.options?.[q.answer] ?? "";
  if (q.type === "qcm_multi") return (q.answer || []).map((i) => q.options?.[i]).join(", ");
  if (q.type === "true_false") return q.answer ? "Vrai" : "Faux";
  if (q.type === "numeric") return `${q.answer} ${q.unit || ""} (±${q.tolerance || 0})`;
  if (q.type === "short_text" || q.type === "fill_blank") return (q.acceptedAnswers || []).join(" / ");
  if (q.type === "ordering") return (q.answer || []).map((i) => q.items?.[i]).join(" → ");
  if (q.type === "matching") {
    if (!Array.isArray(q.pairs) || q.pairs.length === 0 || !Array.isArray(q.left) || !Array.isArray(q.right)) return "Voir l'explication";
    return q.pairs
      .map((p) => `${escapeHtml(q.left[p.leftIndex] ?? "")} → ${escapeHtml(q.right[p.rightIndex] ?? "")}`)
      .join(", ");
  }
  return "Voir l'explication";
}

function startLocalTimer(startedAtTs, timerSec, autoReveal) {
  clearInterval(state.timerInterval);
  const startMs = startedAtTs?.toMillis ? startedAtTs.toMillis() : Date.now();
  const durationMs = (Number(timerSec) || 20) * 1000;
  const tick = () => {
    const remMs = Math.max(0, durationMs - (Date.now() - startMs));
    const remainingSec = Math.ceil(remMs / 1000);
    el.qTimer.textContent = `${remainingSec}s`;
    if (el.qTimerFill) {
      const pct = Math.max(0, (remMs / durationMs) * 100);
      el.qTimerFill.style.width = `${pct}%`;
      el.qTimerFill.style.background = pct > 50 ? "var(--timer-ok)" : pct > 25 ? "var(--timer-warn)" : "var(--timer-danger)";
    }
    if (remainingSec === 0) {
      clearInterval(state.timerInterval);
      playEndTimerBeep();
      if (autoReveal && state.pin && state.session?.status === "question") triggerReveal();
    }
  };
  tick();
  state.timerInterval = setInterval(tick, 200);
}

// Les réponses « matching » sont stockées côté élève sous forme plate
// (ex. ["0:2","1:0","2:1"]) car Firestore rejette les tableaux imbriqués.
// On les reconvertit en paires [leftIndex, rightIndex] avant le scoring.
function normalizeStoredAnswer(question, answer) {
  if (!answer || question.type !== "matching" || !Array.isArray(answer.value)) return answer;
  if (answer.value.every((item) => typeof item === "string")) {
    return { ...answer, value: answer.value.map((s) => s.split(":").map(Number)) };
  }
  return answer;
}

async function applyScoresBatchAndReveal(pin, session, questionIndex, question) {
  if (state.batchAppliedForIndex === questionIndex) return;
  state.batchAppliedForIndex = questionIndex;
  const qs = getSessionQuestions();
  const modeConfig = { ...(session.modeConfig || {}), questionIndex, totalQuestions: qs.length };

  const rawEvaluations = state.players.map((player) => {
    const answer = normalizeStoredAnswer(question, state.currentAnswers.get(player.uid) || null);
    return computeScoreUpdate({ mode: session.gameMode, question, answer, player, modeConfig });
  });

  const pooledEvaluations = applyPoolDistribution(rawEvaluations, {
    mode: session.gameMode,
    question,
    questions: qs,
    modeConfig
  });

  const evaluations = applyTieBreak(pooledEvaluations, { tieBonus: Number(modeConfig.tieBonus ?? 0) });

  // Mise à jour en mémoire (0 écriture N×players dans Firestore)
  const evalByUid = new Map(evaluations.map((e) => [e.uid, e]));
  state.players = state.players.map((player) => {
    const ev = evalByUid.get(player.uid);
    if (!ev) return player;
    const next = {
      ...player,
      score: Number(ev.score ?? player.score ?? 0),
      lives: Number(ev.lives ?? player.lives ?? 0),
      streak: Number(ev.streak ?? 0),
      eliminated: Boolean(ev.eliminated),
      lastAnsweredIndex: Number(questionIndex),
      lastAnswerCorrect: Boolean(ev.isCorrect),
      answersCount: Number(ev.answersCount ?? player.answersCount ?? 0),
      avgResponseMs: Number(ev.avgResponseMs ?? player.avgResponseMs ?? 0),
      totalElapsedMs: Number(ev.totalElapsedMs ?? player.totalElapsedMs ?? 0)
    };
    if (ev.newlyEliminated) next.eliminatedAtIndex = Number(questionIndex);
    return next;
  });

  const rankedAfter = computeLeaderboard(state.players);
  const rankByUid = new Map(rankedAfter.map((p) => [p.uid, p.rank]));
  state.players = state.players.map((p) => ({ ...p, classement: Number(rankByUid.get(p.uid) ?? 0) }));

  // 2 écritures seulement au reveal : meta/board (sans e-mail) + sessions/{pin}
  const batch = writeBatch(db);
  batch.set(doc(db, "sessions", pin, "meta", "board"), {
    updatedAtIndex: Number(questionIndex),
    players: buildPublicBoardPlayers()
  });
  batch.update(doc(db, "sessions", pin), {
    status: "reveal",
    revealedAt: serverTimestamp()
  });

  try {
    await batch.commit();
    renderLeaderboards();
  } catch (err) {
    state.batchAppliedForIndex = -1;
    console.error("[Scoring/Batch]", err?.code || "unknown", err);
    showError(`Erreur Firestore lors du calcul des scores (${err?.code || "inconnue"}). Réessayez.`);
  }
}

async function startQuestion(index) {
  if (!state.pin || !state.session) return;
  const question = getSessionQuestions()[index];
  if (!question) return;
  const baseTimerSec = Number(question.timerSec || 20);
  const reductionPct = Number(state.session.modeConfig?.timerReductionPct || 0);
  const effectiveTimerSec = state.session.gameMode === "sprint_blitz" && reductionPct > 0
    ? Math.max(5, Math.round(baseTimerSec * (1 - reductionPct / 100)))
    : baseTimerSec;
  const startingScore = Number(state.session.modeConfig?.startingScore ?? 0);
  if (index === 0 && startingScore > 0 && state.players.length > 0) {
    state.players = state.players.map((p) => (p.score ?? 0) === 0 ? { ...p, score: startingScore } : p);
    const batch = writeBatch(db);
    batch.set(doc(db, "sessions", state.pin, "meta", "board"), {
      updatedAtIndex: -1,
      players: buildPublicBoardPlayers()
    });
    batch.update(doc(db, "sessions", state.pin), {
      status: "question", currentIndex: index, timerSec: effectiveTimerSec, questionStartedAt: serverTimestamp()
    });
    await batch.commit();
    return;
  }
  await updateDoc(doc(db, "sessions", state.pin), {
    status: "question", currentIndex: index, timerSec: effectiveTimerSec, questionStartedAt: serverTimestamp()
  });
}
async function triggerReveal() {
  if (!state.pin || !state.session || state.session.status !== "question") return;
  const idx = state.session.currentIndex;
  const question = getSessionQuestions()[idx];
  if (!question) return;
  await applyScoresBatchAndReveal(state.pin, state.session, idx, question);
}
async function finishQuiz() { if (state.pin) await updateDoc(doc(db, "sessions", state.pin), { status: "finished" }); }

function renderLobbyPlayers() {
  el.playersCount.textContent = String(state.players.length);
  el.lobbyPlayers.innerHTML = "";
  for (const p of state.players) {
    const li = document.createElement("li");
    li.className = "player-chip";
    li.title = p.email || "";
    li.innerHTML = `<span><strong>${escapeHtml(p.pseudo)}</strong>${p.team ? ` · ${escapeHtml(p.team)}` : ""}</span><button type="button" class="kick-btn" data-uid="${p.uid}">Expulser</button>`;
    li.querySelector(".kick-btn").addEventListener("click", () => deleteDoc(doc(db, "sessions", state.pin, "players", p.uid)));
    el.lobbyPlayers.appendChild(li);
  }
}

function renderLeaderboards() {
  const ranked = computeLeaderboard(state.players);
  const currentIdx = state.session?.currentIndex ?? -1;
  const isReveal = state.session?.status === "reveal";

  const liveHtml = ranked.map((p) => {
    let statusClass = "";
    if (isReveal && p.lastAnsweredIndex === currentIdx) {
      statusClass = p.lastAnswerCorrect ? "row-correct" : "row-wrong";
    }
    return `<li class="${statusClass}" title="${escapeHtml(p.email || "")}"><span>#${p.rank} ${escapeHtml(p.pseudo)}${p.eliminated ? " (éliminé)" : ""}</span><strong>${p.score ?? 0} pts</strong></li>`;
  }).join("");
  el.liveLeaderboard.innerHTML = liveHtml;

  if (el.questionLeaderboard) {
    const qRows = state.players.map((p) => {
      const ans = state.currentAnswers.get(p.uid);
      const answered = Boolean(ans);
      const elapsedMs = answered ? Number(ans.clientElapsedMs ?? 0) : Number.MAX_SAFE_INTEGER;
      const isCorrect = isReveal && p.lastAnsweredIndex === currentIdx ? Boolean(p.lastAnswerCorrect) : null;
      return { player: p, answered, elapsedMs, isCorrect };
    })
      .filter((row) => isReveal || row.answered)
      .sort((a, b) => {
        if (isReveal) {
          const ca = a.isCorrect ? 0 : 1;
          const cb = b.isCorrect ? 0 : 1;
          if (ca !== cb) return ca - cb;
        }
        if (a.answered !== b.answered) return a.answered ? -1 : 1;
        return a.elapsedMs - b.elapsedMs;
      });

    el.questionLeaderboard.innerHTML = qRows.map(({ player, answered, elapsedMs, isCorrect }, i) => {
      let statusClass = "";
      if (isReveal) {
        statusClass = isCorrect ? "row-correct" : "row-wrong";
      }
      const timeLabel = answered ? `${(elapsedMs / 1000).toFixed(2).replace(".", ",")} s` : "Non répondu";
      return `<li class="${statusClass}" title="${escapeHtml(player.email || "")}"><span>#${i + 1} ${escapeHtml(player.pseudo)}</span><strong>${timeLabel}</strong></li>`;
    }).join("");
  }

  if (el.finalPodium) {
    const top3 = ranked.slice(0, 3);
    const podiumOrder = [
      { player: top3[1], place: 2, medal: "🥈" },
      { player: top3[0], place: 1, medal: "🥇" },
      { player: top3[2], place: 3, medal: "🥉" }
    ].filter((slot) => Boolean(slot.player));

    el.finalPodium.innerHTML = podiumOrder.map(({ player, place, medal }) => `
      <div class="podium-slot podium-${place}" title="${escapeHtml(player.email || "")}">
        <div class="podium-medal" aria-hidden="true">${medal}</div>
        <div class="podium-name">${escapeHtml(player.pseudo)}${player.eliminated ? " <small>(élim.)</small>" : ""}</div>
        <div class="podium-score">${player.score ?? 0} pts</div>
        <div class="podium-pedestal">#${player.rank}</div>
      </div>
    `).join("");
  }

  const rest = ranked.slice(3);
  if (el.finalRestTitle) {
    el.finalRestTitle.classList.toggle("hidden", rest.length === 0);
  }
  el.finalLeaderboard.innerHTML = rest
    .map((p) => `<li title="${escapeHtml(p.email || "")}"><span><strong>#${p.rank}</strong> ${escapeHtml(p.pseudo)}${p.eliminated ? " (éliminé)" : ""}</span><strong>${p.score ?? 0} pts</strong></li>`)
    .join("");
  if (state.session?.gameMode === "team") {
    const teams = computeTeamStandings(state.players);
    const teamsHtml = "<h3>Classement équipes (moyenne)</h3><ol class='leaderboard'>" +
      teams.map((t, i) => `<li><span>#${i + 1} ${escapeHtml(t.team)} (${t.members})</span><strong>${t.averageScore} pts moy.</strong></li>`).join("") + "</ol>";
    el.teamsPodium.classList.remove("hidden");
    el.teamsPodium.innerHTML = teamsHtml;
    if (el.liveTeamsPodium) {
      el.liveTeamsPodium.classList.remove("hidden");
      el.liveTeamsPodium.innerHTML = teamsHtml;
    }
  } else {
    el.teamsPodium.classList.add("hidden");
    el.liveTeamsPodium?.classList.add("hidden");
  }
}

function escapeHtml(str) {
  return String(str ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function toggleFullscreen() {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
  else document.exitFullscreen?.().catch(() => {});
}

document.addEventListener("keydown", (e) => {
  if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
  if (e.key === "f" || e.key === "F") toggleFullscreen();
  if ((e.code === "Space" || e.key === "ArrowRight") && state.session) {
    e.preventDefault();
    if (state.session.status === "question") triggerReveal();
    else if (state.session.status === "reveal") {
      const nextIdx = state.session.currentIndex + 1;
      if (nextIdx < state.session.selectedQuestions.length) startQuestion(nextIdx);
      else finishQuiz();
    }
  }
});

el.strategySelect.addEventListener("change", syncStrategyUI);
el.btnManualLoad?.addEventListener("click", loadManualQuestions);
el.btnManualAll?.addEventListener("click", () => {
  el.manualQuestionsList?.querySelectorAll(".manual-q-check").forEach((cb) => { cb.checked = true; });
  updateManualCount();
});
el.btnManualNone?.addEventListener("click", () => {
  el.manualQuestionsList?.querySelectorAll(".manual-q-check").forEach((cb) => { cb.checked = false; });
  updateManualCount();
});
el.modeSelect.addEventListener("change", syncModeUI);
el.modeButtons?.addEventListener("click", (e) => {
  const btn = e.target.closest(".mode-btn");
  if (!btn) return;
  el.modeSelect.value = btn.dataset.mode;
  syncModeUI();
});
[el.paramLives, el.paramTimerReduction, el.paramSpeedSplit, el.paramStreakCap, el.paramBossMult].forEach((inp) => {
  inp?.addEventListener("input", updateParamLabels);
});
syncModeUI();
el.themeSelect?.addEventListener("change", () => applyTheme(el.themeSelect.value));
el.optAutoNext?.addEventListener("change", syncAutoNextUI);
el.btnPauseAuto?.addEventListener("click", () => {
  if (!state.autoNextInterval) return;
  state.autoNextPaused = !state.autoNextPaused;
  el.btnPauseAuto.textContent = state.autoNextPaused ? "Reprendre" : "Pause";
  const isLast = (state.session?.currentIndex ?? 0) >= (state.session?.selectedQuestions?.length ?? 1) - 1;
  const suffix = state.autoNextPaused ? "en pause" : `${state.autoNextRemainingSec}s`;
  if (isLast) el.btnFinishQuiz.textContent = `Terminer et afficher le podium (${suffix})`;
  else el.btnNextQuestion.textContent = `Question suivante (${suffix})`;
});
el.btnCreate.addEventListener("click", createSession);
el.btnStart.addEventListener("click", () => startQuestion(0));
el.btnForceReveal.addEventListener("click", triggerReveal);
el.btnNextQuestion.addEventListener("click", () => startQuestion((state.session?.currentIndex ?? 0) + 1));
el.btnFinishQuiz.addEventListener("click", finishQuiz);
function resetToSetup() {
  cleanupListeners();
  state.pin = null;
  state.session = null;
  state.selectedQuestions = [];
  state.players = [];
  state.batchAppliedForIndex = -1;
  el.pinBadge.classList.add("hidden");
  el.statusBadge.textContent = "Préparation";
  el.btnEndPodium?.classList.add("hidden");
  el.btnStopQuiz?.classList.add("hidden");
  [el.lobbyPanel, el.livePanel, el.finishPanel, el.testPanel, el.historyPanel, el.importerPanel, el.statsPanel].forEach((p) => p?.classList.add("hidden"));
  el.setupPanel.classList.remove("hidden");
  showWarning("");
}

// =========================================================================
// ÉDITEUR / IMPORTEUR DE BANQUES JSON (validation + prévisualisation)
// =========================================================================
const VALID_Q_TYPES = new Set([
  "qcm_single", "qcm_multi", "true_false", "short_text",
  "fill_blank", "numeric", "ordering", "matching"
]);
let lastValidatedBank = null;
const importedBanksData = new Map();

function validateBankJson(raw) {
  const errors = [];
  let data;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    return { ok: false, errors: [`Syntaxe JSON invalide : ${err.message}`], data: null };
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, errors: ["La racine doit être un objet JSON."], data: null };
  }
  if (!data.title || typeof data.title !== "string") errors.push("Champ « title » manquant ou invalide.");
  if (!Array.isArray(data.questions) || data.questions.length === 0) {
    errors.push("Champ « questions » manquant ou vide.");
  } else {
    data.questions.forEach((q, idx) => {
      const label = `Question #${idx + 1} (${q?.id || "sans id"})`;
      if (!q || typeof q !== "object") { errors.push(`${label} : objet invalide.`); return; }
      if (!VALID_Q_TYPES.has(q.type)) errors.push(`${label} : type inconnu « ${q.type} ».`);
      if (!q.prompt || typeof q.prompt !== "string") errors.push(`${label} : énoncé « prompt » manquant.`);
      if (q.type === "qcm_single") {
        if (!Array.isArray(q.options) || q.options.length < 2) errors.push(`${label} : « options » doit contenir au moins 2 choix.`);
        else if (typeof q.answer !== "number" || q.answer < 0 || q.answer >= q.options.length) errors.push(`${label} : « answer » doit être un index valide.`);
      }
      if (q.type === "qcm_multi") {
        if (!Array.isArray(q.options) || q.options.length < 2) errors.push(`${label} : « options » invalide.`);
        if (!Array.isArray(q.answer) || q.answer.length === 0) errors.push(`${label} : « answer » doit être un tableau d'index.`);
      }
      if (q.type === "true_false" && typeof q.answer !== "boolean") errors.push(`${label} : « answer » doit être true ou false.`);
      if ((q.type === "short_text" || q.type === "fill_blank") && (!Array.isArray(q.acceptedAnswers) || q.acceptedAnswers.length === 0)) {
        errors.push(`${label} : « acceptedAnswers » doit être un tableau non vide.`);
      }
      if (q.type === "numeric" && typeof q.answer !== "number") errors.push(`${label} : « answer » doit être un nombre.`);
      if (q.type === "ordering" && (!Array.isArray(q.items) || !Array.isArray(q.answer) || q.items.length !== q.answer.length)) {
        errors.push(`${label} : « items » et « answer » doivent être des tableaux de même taille.`);
      }
      if (q.type === "matching") {
        if (!Array.isArray(q.left) || !Array.isArray(q.right) || !Array.isArray(q.pairs)) {
          errors.push(`${label} : « left », « right » et « pairs » sont requis.`);
        } else if (q.pairs.some((p) => Array.isArray(p))) {
          errors.push(`${label} : « pairs » ne doit pas contenir de tableaux imbriqués (utiliser { leftIndex, rightIndex }).`);
        }
      }
    });
  }
  return { ok: errors.length === 0, errors, data };
}

el.btnImporter?.addEventListener("click", () => {
  [el.setupPanel, el.lobbyPanel, el.livePanel, el.finishPanel, el.testPanel, el.historyPanel].forEach((p) => p?.classList.add("hidden"));
  el.importerPanel?.classList.remove("hidden");
});
el.btnImporterClose?.addEventListener("click", resetToSetup);

el.importFile?.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    if (el.importTextarea) el.importTextarea.value = String(reader.result || "");
  };
  reader.readAsText(file, "utf-8");
});

el.btnImportValidate?.addEventListener("click", () => {
  const raw = el.importTextarea?.value || "";
  const { ok, errors, data } = validateBankJson(raw);
  if (!ok) {
    lastValidatedBank = null;
    el.btnImportUse?.classList.add("hidden");
    el.btnImportDownload?.classList.add("hidden");
    if (el.importFeedback) {
      el.importFeedback.innerHTML = `<div class="alert error">${errors.map((err) => `<div>• ${escapeHtml(err)}</div>`).join("")}</div>`;
    }
    if (el.importPreview) el.importPreview.innerHTML = "";
    return;
  }
  lastValidatedBank = data;
  el.btnImportUse?.classList.remove("hidden");
  el.btnImportDownload?.classList.remove("hidden");
  if (el.importFeedback) {
    el.importFeedback.innerHTML = `<div class="alert info">✅ JSON valide : <strong>${escapeHtml(data.title)}</strong> (${data.questions.length} questions).</div>`;
  }
  if (el.importPreview) {
    el.importPreview.innerHTML = data.questions.map((q, i) => `
      <div class="bank-row"><span><strong>${i + 1}. [${escapeHtml(q.type)}]</strong> ${escapeHtml(q.prompt)}</span><span class="muted">${Number(q.timerSec ?? data.defaultTimerSec ?? 20)}s</span></div>
    `).join("");
  }
});

el.btnImportUse?.addEventListener("click", () => {
  if (!lastValidatedBank) return;
  const id = String(lastValidatedBank.bankId || `import-${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, "-");
  const entry = {
    id,
    title: `${lastValidatedBank.title} (importée)`,
    level: lastValidatedBank.level || "Importées",
    count: lastValidatedBank.questions.length,
    isImported: true
  };
  importedBanksData.set(id, { id, title: entry.title, questions: lastValidatedBank.questions });
  state.banks = [...state.banks.filter((b) => b.id !== id), entry];

  // Ajoute une case à cocher dans #banks-list si absente
  let group = el.banksList.querySelector(`.bank-group[data-level="${entry.level}"]`);
  if (!group) {
    group = document.createElement("details");
    group.className = "bank-group";
    group.dataset.level = entry.level;
    group.open = true;
    group.innerHTML = `<summary class="bank-group-header"><strong>${escapeHtml(entry.level)}</strong></summary><div class="stack bank-group-list"></div>`;
    el.banksList.prepend(group);
  }
  const listWrap = group.querySelector(".bank-group-list");
  if (listWrap && !listWrap.querySelector(`.bank-check[data-bank-id="${id}"]`)) {
    const row = document.createElement("div");
    row.className = "bank-row";
    row.dataset.search = `${entry.title} ${entry.level} ${entry.id}`.toLowerCase();
    row.innerHTML = `<label><input type="checkbox" class="bank-check" data-bank-id="${escapeHtml(id)}" data-level="${escapeHtml(entry.level)}" checked /> <strong>${escapeHtml(entry.title)}</strong> <span class="muted">(${entry.count} q.)</span></label>`;
    row.querySelector(".bank-check").addEventListener("change", updateBanksSummary);
    listWrap.appendChild(row);
  }
  updateBanksSummary();
  showWarning(`Banque « ${entry.title} » ajoutée en mémoire (prête à tester ou lancer).`);
  resetToSetup();
});

el.btnImportDownload?.addEventListener("click", () => {
  if (!lastValidatedBank) return;
  const name = `${lastValidatedBank.bankId || "banque-quiz"}.json`;
  const blob = new Blob([JSON.stringify(lastValidatedBank, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
});

// =========================================================================
// GESTION DES ANCIENNES SESSIONS (lister, ouvrir, exporter CSV, supprimer)
// =========================================================================
async function loadSessionsHistory() {
  if (!state.user || !el.historyList) return;
  el.historyList.innerHTML = `<p class="muted">Chargement des sessions…</p>`;
  try {
    const q = query(collection(db, "sessions"), where("ownerUid", "==", state.user.uid));
    const snap = await getDocs(q);
    const items = snap.docs
      .map((d) => ({ pin: d.id, ...d.data() }))
      .sort((a, b) => {
        const ta = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
        const tb = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
        return tb - ta;
      });

    if (items.length === 0) {
      el.historyList.innerHTML = `<p class="muted">Aucune session trouvée.</p>`;
      return;
    }

    el.historyList.innerHTML = "";
    for (const s of items) {
      const dateStr = s.createdAt?.toDate ? s.createdAt.toDate().toLocaleString("fr-FR") : "Date inconnue";
      const qCount = s.questionsCount ?? (Array.isArray(s.selectedQuestions) ? s.selectedQuestions.length : "—");
      const row = document.createElement("div");
      row.className = "bank-row";
      row.style.flexWrap = "wrap";
      row.innerHTML = `
        <div>
          <strong>PIN ${escapeHtml(s.pin)}</strong>
          <span class="badge">${escapeHtml(s.status || "—")}</span>
          <span class="badge">${escapeHtml(s.gameMode || "normal")}</span>
          <span class="muted" style="margin-left:6px;">${qCount} q. • ${escapeHtml(dateStr)}</span>
        </div>
        <div class="group-actions">
          <button type="button" class="primary btn-xs btn-hist-open">Ouvrir</button>
          <button type="button" class="secondary btn-xs btn-hist-stats">📊 Stats</button>
          <button type="button" class="secondary btn-xs btn-hist-csv">Exporter CSV</button>
          <button type="button" class="kick-btn btn-xs btn-hist-del">Supprimer</button>
        </div>
      `;
      row.querySelector(".btn-hist-open").addEventListener("click", () => openPastSession(s.pin));
      row.querySelector(".btn-hist-stats").addEventListener("click", () => openSessionStats(s.pin));
      row.querySelector(".btn-hist-csv").addEventListener("click", () => exportSessionCsv(s.pin));
      row.querySelector(".btn-hist-del").addEventListener("click", () => deleteSessionCompletely(s.pin, row));
      el.historyList.appendChild(row);
    }
  } catch (err) {
    console.error("[History/Load]", err?.code || "unknown", err);
    el.historyList.innerHTML = `<p class="muted">Erreur de chargement (${escapeHtml(err?.code || err.message)}).</p>`;
  }
}

async function openPastSession(pin) {
  clearError();
  try {
    const quizSnap = await getDoc(doc(db, "sessions", pin, "meta", "quiz"));
    state.selectedQuestions = quizSnap.exists() ? (quizSnap.data().selectedQuestions || []) : [];
    const boardSnap = await getDoc(doc(db, "sessions", pin, "meta", "board"));
    if (boardSnap.exists()) {
      const boardPlayers = boardSnap.data().players || [];
      state.players = boardPlayers;
    }
    state.pin = pin;
    state.batchAppliedForIndex = -1;
    el.historyPanel?.classList.add("hidden");
    attachSessionListeners(pin);
  } catch (err) {
    console.error("[History/Open]", err?.code || "unknown", err);
    showError(`Impossible d'ouvrir la session ${pin} (${err?.code || "erreur"}).`);
  }
}

async function exportSessionCsv(pin) {
  clearError();
  try {
    const [playersSnap, boardSnap] = await Promise.all([
      getDocs(collection(db, "sessions", pin, "players")),
      getDoc(doc(db, "sessions", pin, "meta", "board"))
    ]);
    const emailByUid = new Map();
    const rawPlayers = playersSnap.docs.map((d) => {
      const data = d.data();
      emailByUid.set(d.id, data.email || "");
      return { uid: d.id, ...data };
    });
    const boardPlayers = boardSnap.exists() ? (boardSnap.data().players || []) : [];
    const source = boardPlayers.length > 0 ? boardPlayers : rawPlayers;
    const ranked = computeLeaderboard(source);

    const header = ["Rang", "Pseudo", "Email", "Equipe", "Score", "Vies", "Elimine", "Reponses"];
    const lines = [header.join(";")];
    for (const p of ranked) {
      const csvRow = [
        p.rank ?? p.classement ?? "",
        p.pseudo ?? "",
        emailByUid.get(p.uid) ?? p.email ?? "",
        p.team ?? "",
        p.score ?? 0,
        p.lives ?? 0,
        p.eliminated ? "oui" : "non",
        p.answersCount ?? 0
      ].map((v) => `"${String(v).replace(/"/g, '""')}"`);
      lines.push(csvRow.join(";"));
    }

    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `resultats_${pin}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  } catch (err) {
    console.error("[History/CSV]", err?.code || "unknown", err);
    showError(`Export CSV impossible (${err?.code || "erreur"}).`);
  }
}

async function deleteSessionCompletely(pin, rowEl) {
  if (!window.confirm(`Supprimer définitivement la session PIN ${pin} et toutes ses données (joueurs, réponses, méta) ?`)) return;
  clearError();
  try {
    const [playersSnap, answersSnap] = await Promise.all([
      getDocs(collection(db, "sessions", pin, "players")),
      getDocs(collection(db, "sessions", pin, "answers"))
    ]);
    const refs = [
      ...playersSnap.docs.map((d) => d.ref),
      ...answersSnap.docs.map((d) => d.ref),
      doc(db, "sessions", pin, "meta", "quiz"),
      doc(db, "sessions", pin, "meta", "board"),
      doc(db, "sessions", pin)
    ];
    // Batch par paquets de 400 max (limite Firestore = 500)
    for (let i = 0; i < refs.length; i += 400) {
      const batch = writeBatch(db);
      refs.slice(i, i + 400).forEach((r) => batch.delete(r));
      await batch.commit();
    }
    rowEl?.remove();
    if (el.historyList && el.historyList.children.length === 0) {
      el.historyList.innerHTML = `<p class="muted">Aucune session trouvée.</p>`;
    }
  } catch (err) {
    console.error("[History/Delete]", err?.code || "unknown", err);
    showError(`Suppression impossible (${err?.code || "erreur"}).`);
  }
}

el.btnHistory?.addEventListener("click", () => {
  [el.setupPanel, el.lobbyPanel, el.livePanel, el.finishPanel, el.testPanel].forEach((p) => p?.classList.add("hidden"));
  el.historyPanel?.classList.remove("hidden");
  loadSessionsHistory();
});
el.btnHistoryRefresh?.addEventListener("click", loadSessionsHistory);
el.btnHistoryClose?.addEventListener("click", resetToSetup);
el.btnStatsBack?.addEventListener("click", () => {
  el.statsPanel?.classList.add("hidden");
  el.historyPanel?.classList.remove("hidden");
});

async function openSessionStats(pin) {
  clearError();
  [el.setupPanel, el.lobbyPanel, el.livePanel, el.finishPanel, el.testPanel, el.historyPanel, el.importerPanel].forEach((p) => p?.classList.add("hidden"));
  el.statsPanel?.classList.remove("hidden");
  if (el.statsTitle) el.statsTitle.textContent = `📊 Statistiques — PIN ${pin}`;
  if (el.statsList) el.statsList.innerHTML = `<p class="muted">Chargement des statistiques…</p>`;
  try {
    const [quizSnap, answersSnap] = await Promise.all([
      getDoc(doc(db, "sessions", pin, "meta", "quiz")),
      getDocs(collection(db, "sessions", pin, "answers"))
    ]);
    const questions = quizSnap.exists() ? (quizSnap.data().selectedQuestions || []) : [];
    const answers = answersSnap.docs.map((d) => d.data());
    if (questions.length === 0) {
      if (el.statsList) el.statsList.innerHTML = `<p class="muted">Aucune question trouvée pour cette session.</p>`;
      return;
    }
    if (el.statsList) {
      el.statsList.innerHTML = questions.map((q, idx) => {
        const qAns = answers.filter((a) => a.questionIndex === idx);
        const correct = qAns.filter((a) => evaluateQuestion(q, normalizeStoredAnswer(q, a)?.value).isCorrect).length;
        const pct = qAns.length > 0 ? Math.round((correct / qAns.length) * 100) : 0;
        const cls = pct >= 70 ? "row-correct" : pct >= 40 ? "" : "row-wrong";
        return `
          <div class="bank-row ${cls}" style="flex-wrap:wrap;">
            <span style="flex:1;"><strong>Q${idx + 1}.</strong> ${escapeHtml(q.prompt)}</span>
            <span><strong>${pct}%</strong> <span class="muted">(${correct}/${qAns.length} justes)</span></span>
          </div>
        `;
      }).join("");
    }
  } catch (err) {
    console.error("[History/Stats]", err?.code || "unknown", err);
    if (el.statsList) el.statsList.innerHTML = `<p class="muted">Erreur de chargement (${escapeHtml(err?.code || err.message)}).</p>`;
  }
}

// =========================================================================
// CONTRASTE ÉLEVÉ / ACCESSIBILITÉ DYS, AUDIO & CONFETTIS
// =========================================================================
const CONTRAST_KEY = "quiz_classe_high_contrast";
const SOUND_KEY = "quiz_classe_sound_on";

function setContrast(on) {
  document.body.classList.toggle("high-contrast", on);
  if (el.btnContrast) {
    el.btnContrast.setAttribute("aria-pressed", String(on));
    el.btnContrast.textContent = on ? "👁️ Contraste ✓" : "👁️ Contraste";
  }
}
if (localStorage.getItem(CONTRAST_KEY) === "1") setContrast(true);
el.btnContrast?.addEventListener("click", () => {
  const next = !document.body.classList.contains("high-contrast");
  localStorage.setItem(CONTRAST_KEY, next ? "1" : "0");
  setContrast(next);
});

let soundEnabled = localStorage.getItem(SOUND_KEY) !== "0";
function updateSoundBtn() {
  if (!el.btnSound) return;
  el.btnSound.setAttribute("aria-pressed", String(soundEnabled));
  el.btnSound.textContent = soundEnabled ? "🔊 Son" : "🔇 Muet";
}
updateSoundBtn();
el.btnSound?.addEventListener("click", () => {
  soundEnabled = !soundEnabled;
  localStorage.setItem(SOUND_KEY, soundEnabled ? "1" : "0");
  updateSoundBtn();
});

function playEndTimerBeep() {
  if (!soundEnabled) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch { /* ignore audio errors */ }
}

function launchConfetti() {
  const layer = document.createElement("div");
  layer.className = "confetti-layer";
  const colors = ["#facc15", "#38bdf8", "#22c55e", "#f43f5e", "#a855f7", "#fb923c"];
  for (let i = 0; i < 60; i++) {
    const piece = document.createElement("span");
    piece.className = "confetti-piece";
    piece.style.left = `${Math.random() * 100}vw`;
    piece.style.background = colors[i % colors.length];
    piece.style.animationDelay = `${Math.random() * 0.8}s`;
    layer.appendChild(piece);
  }
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 3600);
}

// Mode test local (sans écriture Firestore) reprenant l'interface élève et le mode de jeu sélectionné
const testState = {
  questions: [], index: 0, correctCount: 0, startedPerf: 0, timerInterval: null,
  mode: "normal", modeConfig: {}, player: null
};

function buildCurrentModeConfig(gameMode) {
  const def = MODE_DEFAULTS[gameMode] || {};
  const livesVal = def.showLives ? Math.max(1, Number(el.paramLives?.value) || def.lives || 3) : 0;
  const basePct = def.showSpeedSplit ? Number(el.paramSpeedSplit?.value ?? def.basePct ?? 50) : null;
  return {
    allowLateJoin: el.optLateJoin.checked,
    allowPracticeAfterOut: el.optPracticeOut.checked,
    autoReveal: el.optAutoReveal.checked,
    autoNext: Boolean(el.optAutoNext?.checked),
    autoNextDelaySec: Math.max(3, Number(el.autoNextDelayInput?.value) || 10),
    startingLives: livesVal,
    lives: livesVal,
    startingScore: def.showStartingScore ? Math.max(0, Number(el.paramStartingScore?.value) || 0) : 0,
    globalPool: def.showGlobalPool ? Math.max(0, Number(el.paramGlobalPool?.value) || 20000) : 0,
    timerReductionPct: def.showTimerReduction ? Math.max(0, Math.min(80, Number(el.paramTimerReduction?.value) || 40)) : 0,
    baseWeight: basePct !== null ? basePct / 100 : undefined,
    speedWeight: basePct !== null ? (100 - basePct) / 100 : undefined,
    streakCap: def.showStreakCap ? Math.max(1, Number(el.paramStreakCap?.value) || 6) : 6,
    eliminateOnZeroLives: isSurvivalMode(gameMode),
    teamsCount: gameMode === "team" ? Number(el.teamsCountInput.value) || 2 : 0,
    bossMultiplier: def.showBossMult ? Math.max(1, Number(el.paramBossMult?.value) || 2) : 2,
    graceMs: 250
  };
}

function renderTestHud(question) {
  const p = testState.player;
  const mode = testState.mode;
  if (el.testModeBadge) el.testModeBadge.textContent = `Mode : ${mode}`;
  if (el.testScore) el.testScore.textContent = `${p?.score ?? 0} pts`;
  if (el.testCorrectCount) el.testCorrectCount.textContent = `${testState.correctCount} / ${testState.index}`;

  if (el.testLives) {
    if (isSurvivalMode(mode)) {
      el.testLives.textContent = p?.eliminated ? "Éliminé" : `♥ ${Number(p?.lives ?? 0)}`;
      el.testLives.classList.remove("hidden");
    } else {
      el.testLives.classList.add("hidden");
    }
  }
  if (el.testStreak) {
    const st = Number(p?.streak ?? 0);
    if (mode === "combo" || mode === "hybrid_streak_speed" || st > 0) {
      el.testStreak.textContent = `🔥 Série ${st}`;
      el.testStreak.classList.remove("hidden");
    } else {
      el.testStreak.classList.add("hidden");
    }
  }
  if (el.testPool) {
    if (mode === "question_pool") {
      el.testPool.textContent = `💰 Cagnotte : ${Number(question?.points ?? 1000)} pts`;
      el.testPool.classList.remove("hidden");
    } else if (mode === "session_pool") {
      el.testPool.textContent = `💰 Cagnotte : ${Number(testState.modeConfig.globalPool ?? 20000)} pts`;
      el.testPool.classList.remove("hidden");
    } else {
      el.testPool.classList.add("hidden");
    }
  }
}

function stopTestTimer() {
  clearInterval(testState.timerInterval);
  testState.timerInterval = null;
}

function startTestTimer(timerSec) {
  stopTestTimer();
  const durationMs = (Number(timerSec) || 20) * 1000;
  const endPerf = performance.now() + durationMs;
  if (el.btnTestSubmit) el.btnTestSubmit.disabled = false;
  const tick = () => {
    const remMs = Math.max(0, endPerf - performance.now());
    const rem = Math.ceil(remMs / 1000);
    if (el.testQTimer) el.testQTimer.textContent = `${rem}s`;
    if (el.testQTimerFill) {
      const pct = Math.max(0, (remMs / durationMs) * 100);
      el.testQTimerFill.style.width = `${pct}%`;
      el.testQTimerFill.style.background = pct > 50 ? "var(--timer-ok)" : pct > 25 ? "var(--timer-warn)" : "var(--timer-danger)";
    }
    if (rem === 0) {
      stopTestTimer();
      if (el.btnTestSubmit) el.btnTestSubmit.disabled = true;
    }
  };
  tick();
  testState.timerInterval = setInterval(tick, 200);
}

function shuffleTestIndices(length) {
  const arr = Array.from({ length }, (_, i) => i);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildTestControls(q) {
  el.testQControls.innerHTML = "";
  const shapes = ["▲", "◆", "●", "■"];
  const optClasses = ["opt-a", "opt-b", "opt-c", "opt-d"];
  const isInstantSubmit = q.type === "qcm_single" || q.type === "true_false";
  el.btnTestSubmit?.classList.toggle("hidden", isInstantSubmit);

  if (q.type === "qcm_single") {
    const order = shuffleTestIndices((q.options || []).length);
    order.forEach((origIdx, pos) => {
      const opt = q.options[origIdx];
      const cls = optClasses[pos % optClasses.length];
      const sym = shapes[pos % shapes.length];
      el.testQControls.innerHTML += `<label class="choice-card ${cls}"><input type="radio" name="test_qcm_single" value="${origIdx}" required /><span class="choice-shape" aria-hidden="true">${sym}</span><span>${escapeHtml(opt)}</span></label>`;
    });
    el.testQControls.querySelectorAll('input[name="test_qcm_single"]').forEach((inp) => {
      inp.addEventListener("change", () => el.testAnswerForm.requestSubmit());
    });
  } else if (q.type === "qcm_multi") {
    const order = shuffleTestIndices((q.options || []).length);
    order.forEach((origIdx, pos) => {
      const opt = q.options[origIdx];
      const cls = optClasses[pos % optClasses.length];
      const sym = shapes[pos % shapes.length];
      el.testQControls.innerHTML += `<label class="choice-card ${cls}"><input type="checkbox" name="test_qcm_multi" value="${origIdx}" /><span class="choice-shape" aria-hidden="true">${sym}</span><span>${escapeHtml(opt)}</span></label>`;
    });
  } else if (q.type === "true_false") {
    el.testQControls.innerHTML = `<label class="choice-card opt-true"><input type="radio" name="test_true_false" value="true" required /><span class="choice-shape" aria-hidden="true">✓</span><span>Vrai</span></label><label class="choice-card opt-false"><input type="radio" name="test_true_false" value="false" required /><span class="choice-shape" aria-hidden="true">✗</span><span>Faux</span></label>`;
    el.testQControls.querySelectorAll('input[name="test_true_false"]').forEach((inp) => {
      inp.addEventListener("change", () => el.testAnswerForm.requestSubmit());
    });
  } else if (q.type === "short_text" || q.type === "fill_blank") {
    el.testQControls.innerHTML = `<input id="test-text-answer" type="text" placeholder="Votre réponse…" autocomplete="off" required />`;
  } else if (q.type === "numeric") {
    el.testQControls.innerHTML = `<input id="test-num-answer" type="number" step="any" placeholder="Valeur numérique" required />`;
  } else if (q.type === "ordering") {
    const items = q.items || [];
    const order = shuffleTestIndices(items.length);
    const opts = `<option value="" selected disabled>Choisir…</option>` +
      items.map((_, pos) => `<option value="${pos}">Position ${pos + 1}</option>`).join("");
    order.forEach((origIdx) => {
      el.testQControls.innerHTML += `<div class="order-row"><span>${escapeHtml(items[origIdx])}</span><select class="test-order-select" data-item-index="${origIdx}" required>${opts}</select></div>`;
    });
  } else if (q.type === "matching") {
    const left = q.left || [];
    const right = q.right || [];
    const leftOrder = shuffleTestIndices(left.length);
    const opts = `<option value="" selected disabled>Choisir…</option>` +
      right.map((r, j) => `<option value="${j}">${escapeHtml(r)}</option>`).join("");
    leftOrder.forEach((origIdx) => {
      el.testQControls.innerHTML += `<div class="order-row"><span>${escapeHtml(left[origIdx])}</span><select class="test-match-select" data-left-index="${origIdx}" required>${opts}</select></div>`;
    });
  }
}

function collectTestAnswer(q) {
  if (q.type === "qcm_single") { const c = el.testQControls.querySelector('input[name="test_qcm_single"]:checked'); return c ? Number(c.value) : null; }
  if (q.type === "true_false") { const c = el.testQControls.querySelector('input[name="test_true_false"]:checked'); return c ? c.value === "true" : null; }
  if (q.type === "qcm_multi") return [...el.testQControls.querySelectorAll('input[name="test_qcm_multi"]:checked')].map((i) => Number(i.value));
  if (q.type === "short_text" || q.type === "fill_blank") return document.getElementById("test-text-answer")?.value ?? "";
  if (q.type === "numeric") { const r = document.getElementById("test-num-answer")?.value; return r === "" || r === undefined ? null : Number(r); }
  if (q.type === "ordering") {
    const selects = [...el.testQControls.querySelectorAll(".test-order-select")];
    if (selects.some((sel) => sel.value === "")) return null;
    const entries = selects.map((sel) => ({ itemIndex: Number(sel.dataset.itemIndex), position: Number(sel.value) }));
    entries.sort((a, b) => a.position - b.position);
    return entries.map((e) => e.itemIndex);
  }
  if (q.type === "matching") {
    const selects = [...el.testQControls.querySelectorAll(".test-match-select")];
    if (selects.some((sel) => sel.value === "")) return null;
    return selects.map((sel) => ({ leftIndex: Number(sel.dataset.leftIndex), rightIndex: Number(sel.value) }));
  }
  return null;
}

function renderTestQuestion() {
  const q = testState.questions[testState.index];
  if (!q) { resetToSetup(); return; }
  el.testQIndex.textContent = `Test — Question ${testState.index + 1} / ${testState.questions.length}`;
  renderTestHud(q);
  el.testQPrompt.textContent = q.prompt;
  if (q.media) { el.testQMedia.src = q.media; el.testQMediaWrap.classList.remove("hidden"); }
  else { el.testQMediaWrap.classList.add("hidden"); }
  if (el.testBetWrap) {
    if (testState.mode === "bet") {
      const maxBet = Math.max(0, Number(testState.player?.score ?? 0));
      el.testBetWrap.classList.remove("hidden");
      if (el.testBetMax) el.testBetMax.textContent = String(maxBet);
      if (el.testBetInput) { el.testBetInput.max = String(maxBet); el.testBetInput.value = "0"; }
    } else {
      el.testBetWrap.classList.add("hidden");
    }
  }
  buildTestControls(q);
  el.testAnswerForm.classList.remove("hidden");
  el.testRevealPanel.classList.add("hidden");
  el.btnTestNext.textContent = testState.index >= testState.questions.length - 1 ? "Terminer le test" : "Question suivante →";
  testState.startedPerf = performance.now();
  const baseTimerSec = Number(q.timerSec || 20);
  const reductionPct = Number(testState.modeConfig.timerReductionPct || 0);
  const effectiveTimer = testState.mode === "sprint_blitz" && reductionPct > 0
    ? Math.max(5, Math.round(baseTimerSec * (1 - reductionPct / 100)))
    : baseTimerSec;
  startTestTimer(effectiveTimer);
}

async function startBankTest() {
  clearError(); showWarning("");
  const checkedIds = [...document.querySelectorAll(".bank-check:checked")].map((c) => c.dataset.bankId);
  const selectedEntries = state.banks.filter((b) => checkedIds.includes(b.id));
  if (selectedEntries.length === 0) { showError("Sélectionne au moins une banque à tester."); return; }
  el.btnTestBanks.disabled = true;
  try {
    const { loaded, errors } = await loadBanksIncludingImported(selectedEntries);
    if (errors.length > 0) showWarning("Banques en erreur : " + errors.map((e) => `${e.bankId} (${e.message})`).join(", "));
    if (loaded.length === 0) { showError("Aucune banque valide chargée."); return; }
    const quotasByBank = {};
    document.querySelectorAll(".bank-quota").forEach((inp) => { quotasByBank[inp.dataset.bankId] = Number(inp.value) || 0; });
    let questions = [];
    if (el.strategySelect.value === "manual") {
      questions = getSelectedManualQuestions();
    } else if (el.strategySelect.value === "full") {
      questions = getFullBankQuestions(loaded);
    } else {
      const snap = buildSessionSnapshot(loaded, {
        strategy: el.strategySelect.value,
        quotasByBank,
        poolCount: Number(el.poolCountInput.value) || 10,
        shuffleFinalOrder: el.optShuffleOrder.checked,
        shuffleOptions: false
      });
      questions = snap.questions;
    }
    if (questions.length === 0) { showError("Aucune question sélectionnée."); return; }
    const gameMode = el.modeSelect.value;
    const modeConfig = buildCurrentModeConfig(gameMode);
    testState.mode = gameMode;
    testState.modeConfig = modeConfig;
    testState.questions = questions;
    testState.index = 0;
    testState.correctCount = 0;
    testState.player = {
      uid: "test-player",
      score: Number(modeConfig.startingScore || 0),
      lives: Number(modeConfig.startingLives || 0),
      streak: 0,
      eliminated: false,
      answersCount: 0,
      avgResponseMs: 0,
      totalElapsedMs: 0
    };
    el.setupPanel.classList.add("hidden");
    el.testPanel.classList.remove("hidden");
    renderTestQuestion();
  } catch (err) {
    showError(`Erreur lors du test : ${err.message}`);
  } finally {
    el.btnTestBanks.disabled = false;
  }
}

el.btnTestBanks?.addEventListener("click", startBankTest);
el.btnExitTest?.addEventListener("click", () => {
  stopTestTimer();
  resetToSetup();
});
el.testAnswerForm?.addEventListener("submit", (e) => {
  e.preventDefault();
  stopTestTimer();
  const q = testState.questions[testState.index];
  if (!q) return;
  const val = collectTestAnswer(q);
  const elapsedMs = Math.max(0, Math.round(performance.now() - testState.startedPerf));
  const elapsedSec = (elapsedMs / 1000).toFixed(2).replace(".", ",");
  const betAmount = testState.mode === "bet"
    ? Math.max(0, Math.min(Number(testState.player?.score ?? 0), Number(el.testBetInput?.value || 0)))
    : 0;
  const cfg = { ...testState.modeConfig, questionIndex: testState.index, totalQuestions: testState.questions.length };
  let evalUpdate = computeScoreUpdate({
    mode: testState.mode,
    question: q,
    answer: { value: val, clientElapsedMs: elapsedMs, betAmount },
    player: testState.player,
    modeConfig: cfg
  });
  [evalUpdate] = applyPoolDistribution([evalUpdate], {
    mode: testState.mode,
    question: q,
    questions: testState.questions,
    modeConfig: cfg
  });
  testState.player = {
    ...testState.player,
    score: evalUpdate.score,
    lives: evalUpdate.lives,
    streak: evalUpdate.streak,
    eliminated: evalUpdate.eliminated,
    answersCount: evalUpdate.answersCount,
    avgResponseMs: evalUpdate.avgResponseMs,
    totalElapsedMs: evalUpdate.totalElapsedMs
  };
  if (evalUpdate.isCorrect) testState.correctCount += 1;
  renderTestHud(q);
  if (el.testCorrectCount) el.testCorrectCount.textContent = `${testState.correctCount} / ${testState.index + 1}`;
  const delta = Number(evalUpdate.pointsEarned ?? 0);
  const deltaStr = delta >= 0 ? `+${delta}` : String(delta);
  el.testRevealVerdict.textContent = evalUpdate.isCorrect ? `✅ Bonne réponse ! (${deltaStr} pts)` : `❌ Réponse incorrecte (${deltaStr} pts)`;
  el.testRevealTime.textContent = `⏱ Temps de réponse : ${elapsedSec} s`;
  el.testRevealAnswer.textContent = formatCorrection(q);
  el.testRevealExplanation.textContent = q.explanation || "";
  el.testAnswerForm.classList.add("hidden");
  el.testRevealPanel.classList.remove("hidden");
});
el.btnTestNext?.addEventListener("click", () => {
  if (testState.index >= testState.questions.length - 1) {
    showWarning(`Test terminé (${testState.mode}) : ${testState.player?.score ?? 0} pts • ${testState.correctCount} / ${testState.questions.length} bonnes réponses.`);
    resetToSetup();
    return;
  }
  testState.index += 1;
  renderTestQuestion();
});

el.btnNewSession.addEventListener("click", resetToSetup);
el.btnStopQuiz?.addEventListener("click", resetToSetup);
el.btnEndPodium?.addEventListener("click", finishQuiz);
el.btnFullscreen.addEventListener("click", toggleFullscreen);
el.btnLogout.addEventListener("click", () => logout());

watchAuth(async (user) => {
  if (!user) { window.location.href = "index.html"; return; }
  state.user = user;
  await initCatalog();
});
