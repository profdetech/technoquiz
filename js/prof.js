import {
  getFirestore, doc, setDoc, updateDoc, deleteDoc, collection, query, where, onSnapshot, writeBatch, serverTimestamp, increment
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { app } from "./firebase-config.js";
import { watchAuth, logout, getAuthErrorMessage } from "./auth.js";
import { loadManifest, loadBanks, buildSessionSnapshot } from "./bank-loader.js";
import { computeScoreUpdate, applyTieBreak, computeLeaderboard, isSurvivalMode, computeTeamStandings } from "./scoring.js";

const db = getFirestore(app);

const state = {
  user: null, banks: [], loadedBanks: [], pin: null, session: null, players: [],
  currentAnswers: new Map(), unsubSession: null, unsubPlayers: null, unsubAnswers: null,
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
  strategySelect: document.getElementById("strategy-select"),
  poolCountField: document.getElementById("pool-count-field"),
  poolCountInput: document.getElementById("pool-count-input"),
  modeSelect: document.getElementById("mode-select"),
  teamsField: document.getElementById("teams-field"),
  teamsCountInput: document.getElementById("teams-count-input"),
  optShuffleOrder: document.getElementById("opt-shuffle-order"),
  optShuffleOptions: document.getElementById("opt-shuffle-options"),
  optLateJoin: document.getElementById("opt-late-join"),
  optPracticeOut: document.getElementById("opt-practice-out"),
  optAutoReveal: document.getElementById("opt-auto-reveal"),
  optAutoNext: document.getElementById("opt-auto-next"),
  autoNextDelayField: document.getElementById("auto-next-delay-field"),
  autoNextDelayInput: document.getElementById("auto-next-delay-input"),
  btnCreate: document.getElementById("btn-create-session"),
  lobbyPin: document.getElementById("lobby-pin"),
  lobbyMeta: document.getElementById("lobby-meta"),
  playersCount: document.getElementById("players-count"),
  lobbyPlayers: document.getElementById("lobby-players"),
  btnStart: document.getElementById("btn-start-quiz"),
  qCounter: document.getElementById("q-counter"),
  qBankTag: document.getElementById("q-bank-tag"),
  qTimer: document.getElementById("q-timer"),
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
  teamsPodium: document.getElementById("teams-podium"),
  finalPodium: document.getElementById("final-podium"),
  finalRestTitle: document.getElementById("final-rest-title"),
  finalLeaderboard: document.getElementById("final-leaderboard"),
  btnNewSession: document.getElementById("btn-new-session"),
  btnEndPodium: document.getElementById("btn-end-podium"),
  btnStopQuiz: document.getElementById("btn-stop-quiz"),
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

async function initCatalog() {
  try {
    state.banks = await loadManifest("data/manifest.json");
    el.banksList.innerHTML = "";
    for (const bank of state.banks) {
      const safeBankId = String(bank.id).replace(/[^a-zA-Z0-9_-]/g, "_");
      const quotaId = `quota-${safeBankId}`;
      const safeTitle = escapeHtml(bank.title);
      const row = document.createElement("div");
      row.className = "bank-row";
      row.innerHTML = `
        <label for="${quotaId}"><input type="checkbox" class="bank-check" data-bank-id="${bank.id}" checked /> <strong>${safeTitle}</strong> <span class="muted">(${escapeHtml(bank.level || "—")})</span></label>
        <input id="${quotaId}" name="${quotaId}" type="number" class="bank-quota hidden" data-bank-id="${bank.id}" min="0" max="50" value="5" aria-label="Quota pour ${safeTitle}" />
      `;
      el.banksList.appendChild(row);
    }
    syncStrategyUI();
  } catch (err) { showError(`Catalogue indisponible : ${err.message}`); }
}

function syncStrategyUI() {
  const isQuota = el.strategySelect.value === "quota";
  el.poolCountField.classList.toggle("hidden", isQuota);
  document.querySelectorAll(".bank-quota").forEach((inp) => inp.classList.toggle("hidden", !isQuota));
}
function syncModeUI() { el.teamsField.classList.toggle("hidden", el.modeSelect.value !== "team"); }
function syncAutoNextUI() { el.autoNextDelayField?.classList.toggle("hidden", !el.optAutoNext?.checked); }

async function createSession() {
  clearError(); showWarning("");
  const checkedIds = [...document.querySelectorAll(".bank-check:checked")].map((c) => c.dataset.bankId);
  const selectedEntries = state.banks.filter((b) => checkedIds.includes(b.id));
  if (selectedEntries.length === 0) { showError("Sélectionne au moins une banque de questions."); return; }

  el.btnCreate.disabled = true;
  try {
    const { loaded, errors } = await loadBanks(selectedEntries);
    if (errors.length > 0) showWarning("Banques en erreur : " + errors.map((e) => `${e.bankId} (${e.message})`).join(", "));
    if (loaded.length === 0) { showError("Aucune banque valide chargée."); return; }

    state.loadedBanks = loaded;
    const quotasByBank = {};
    document.querySelectorAll(".bank-quota").forEach((inp) => { quotasByBank[inp.dataset.bankId] = Number(inp.value) || 0; });

    const { questions, warnings } = buildSessionSnapshot(loaded, {
      strategy: el.strategySelect.value,
      quotasByBank,
      poolCount: Number(el.poolCountInput.value) || 10,
      shuffleFinalOrder: el.optShuffleOrder.checked,
      shuffleOptions: el.optShuffleOptions.checked
    });
    if (warnings.length > 0) showWarning(warnings.join(" | "));
    if (questions.length === 0) { showError("Aucune question sélectionnée."); return; }

    const pin = generatePin();
    const gameMode = el.modeSelect.value;
    const modeConfig = {
      allowLateJoin: el.optLateJoin.checked,
      allowPracticeAfterOut: el.optPracticeOut.checked,
      autoReveal: el.optAutoReveal.checked,
      autoNext: Boolean(el.optAutoNext?.checked),
      autoNextDelaySec: Math.max(3, Number(el.autoNextDelayInput?.value) || 10),
      shuffleAnswers: el.optShuffleOptions.checked,
      startingLives: (gameMode === "three_lives" || gameMode === "survival") ? 3 : gameMode === "sudden_death" ? 1 : 0,
      lives: (gameMode === "three_lives" || gameMode === "survival") ? 3 : gameMode === "sudden_death" ? 1 : 0,
      eliminateOnZeroLives: isSurvivalMode(gameMode),
      teamsCount: gameMode === "team" ? Number(el.teamsCountInput.value) || 2 : 0,
      bossMultiplier: 2,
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
const payload = sanitizeFirestoreValue({
  ownerUid: state.user.uid,
  status: "lobby",
  gameMode,
  modeConfig,
  currentIndex: 0,
  timerSec: questions[0]?.timerSec || 20,
  questionStartedAt: null,
  selectedQuestions: questions,
  createdAt: serverTimestamp()
}, "session", issues);

if (issues.length) {
  console.warn("[Firestore sanitize]", issues);
}

await setDoc(doc(db, "sessions", pin), payload);

    state.pin = pin;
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
    state.players = snap.docs.map((d) => ({ uid: d.id, ...d.data() }));
    renderLobbyPlayers();
    renderLeaderboards();
  });
}

function attachAnswersListenerForQuestion(pin, questionIndex) {
  state.unsubAnswers?.();
  state.currentAnswers = new Map();
  el.qAnswersCount.textContent = "0 réponse";
  const q = query(collection(db, "sessions", pin, "answers"), where("questionIndex", "==", questionIndex));
  state.unsubAnswers = onSnapshot(q, (snap) => {
    state.currentAnswers.clear();
    snap.forEach((d) => { const data = d.data(); state.currentAnswers.set(data.uid, data); });
    el.qAnswersCount.textContent = `${state.currentAnswers.size} réponse(s)`;
  });
}

function renderSessionState(pin, session) {
  el.pinBadge.textContent = `PIN : ${pin}`;
  el.pinBadge.classList.remove("hidden");
  el.statusBadge.textContent = session.status;
  [el.setupPanel, el.lobbyPanel, el.livePanel, el.finishPanel].forEach((p) => p.classList.add("hidden"));

  if (session.status === "lobby") {
    el.btnStopQuiz?.classList.remove("hidden");
    el.btnEndPodium?.classList.add("hidden");
    el.lobbyPanel.classList.remove("hidden");
    el.lobbyPin.textContent = pin;
    el.lobbyMeta.textContent = `Mode : ${session.gameMode} • ${session.selectedQuestions.length} questions`;
    return;
  }
  if (session.status === "question" || session.status === "reveal") {
    el.btnStopQuiz?.classList.remove("hidden");
    el.btnEndPodium?.classList.remove("hidden");
    el.livePanel.classList.remove("hidden");
    const idx = session.currentIndex;
    const question = session.selectedQuestions[idx];
    const total = session.selectedQuestions.length;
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
    const remainingSec = Math.max(0, Math.ceil((durationMs - (Date.now() - startMs)) / 1000));
    el.qTimer.textContent = `${remainingSec}s`;
    if (remainingSec === 0) {
      clearInterval(state.timerInterval);
      if (autoReveal && state.pin && state.session?.status === "question") triggerReveal();
    }
  };
  tick();
  state.timerInterval = setInterval(tick, 250);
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
  const batch = writeBatch(db);
  const modeConfig = { ...(session.modeConfig || {}), questionIndex, totalQuestions: session.selectedQuestions.length };

  const rawEvaluations = state.players.map((player) => {
    const answer = normalizeStoredAnswer(question, state.currentAnswers.get(player.uid) || null);
    return computeScoreUpdate({ mode: session.gameMode, question, answer, player, modeConfig });
  });

  const evaluations = applyTieBreak(rawEvaluations, { tieBonus: Number(modeConfig.tieBonus ?? 0) });

  // Calcul du classement après cette question (gère les égalités : 1, 1, 3)
  const projectedPlayers = state.players.map((player) => {
    const ev = evaluations.find((e) => e.uid === player.uid);
    if (!ev) return player;
    return {
      ...player,
      score: Number(ev.score ?? player.score ?? 0),
      eliminated: Boolean(ev.eliminated),
      totalElapsedMs: Number(ev.totalElapsedMs ?? player.totalElapsedMs ?? 0),
      streak: Number(ev.streak ?? player.streak ?? 0)
    };
  });
  const rankedAfter = computeLeaderboard(projectedPlayers);
  const rankByUid = new Map(rankedAfter.map((p) => [p.uid, p.rank]));

  for (const update of evaluations) {
    if (!update.uid) continue;
    const playerUpdate = {
      score: increment(Number(update.pointsEarned ?? 0)),
      classement: Number(rankByUid.get(update.uid) ?? 0),
      lives: Number(update.lives ?? 0),
      streak: Number(update.streak ?? 0),
      eliminated: Boolean(update.eliminated),
      lastAnsweredIndex: Number(questionIndex),
      lastAnswerCorrect: Boolean(update.isCorrect),
      answersCount: Number(update.answersCount ?? 0),
      avgResponseMs: Number(update.avgResponseMs ?? 0),
      totalElapsedMs: Number(update.totalElapsedMs ?? 0)
    };
    if (update.newlyEliminated) {
      playerUpdate.eliminatedAtIndex = Number(questionIndex);
    }
    batch.update(doc(db, "sessions", pin, "players", update.uid), playerUpdate);
  }

  batch.update(doc(db, "sessions", pin), {
    status: "reveal",
    revealedAt: serverTimestamp()
  });

  try {
    await batch.commit();
  } catch (err) {
    state.batchAppliedForIndex = -1;
    console.error("[Scoring/Batch]", err?.code || "unknown", err);
    showError(`Erreur Firestore lors du calcul des scores (${err?.code || "inconnue"}). Réessayez.`);
  }
}

async function startQuestion(index) {
  if (!state.pin || !state.session) return;
  const question = state.session.selectedQuestions[index];
  if (!question) return;
  await updateDoc(doc(db, "sessions", state.pin), {
    status: "question", currentIndex: index, timerSec: question.timerSec || 20, questionStartedAt: serverTimestamp()
  });
}
async function triggerReveal() {
  if (!state.pin || !state.session || state.session.status !== "question") return;
  const idx = state.session.currentIndex;
  const question = state.session.selectedQuestions?.[idx];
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
  const liveHtml = ranked
    .map((p) => `<li title="${escapeHtml(p.email || "")}"><span>#${p.rank} ${escapeHtml(p.pseudo)}${p.eliminated ? " (éliminé)" : ""}</span><strong>${p.score ?? 0} pts</strong></li>`)
    .join("");
  el.liveLeaderboard.innerHTML = liveHtml;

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
    el.teamsPodium.classList.remove("hidden");
    el.teamsPodium.innerHTML = "<h2>Classement équipes (moyenne)</h2><ol class='leaderboard'>" +
      teams.map((t, i) => `<li><span>#${i + 1} ${escapeHtml(t.team)} (${t.members})</span><strong>${t.averageScore} pts moy.</strong></li>`).join("") + "</ol>";
  } else {
    el.teamsPodium.classList.add("hidden");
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
el.modeSelect.addEventListener("change", syncModeUI);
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
  state.players = [];
  state.batchAppliedForIndex = -1;
  el.pinBadge.classList.add("hidden");
  el.statusBadge.textContent = "Préparation";
  el.btnEndPodium?.classList.add("hidden");
  el.btnStopQuiz?.classList.add("hidden");
  [el.lobbyPanel, el.livePanel, el.finishPanel].forEach((p) => p.classList.add("hidden"));
  el.setupPanel.classList.remove("hidden");
  showWarning("");
}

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
