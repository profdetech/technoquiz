import {
  getFirestore, doc, getDoc, setDoc, onSnapshot, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { app } from "./firebase-config.js";
import { watchAuth, logout, getAuthErrorMessage } from "./auth.js";

const db = getFirestore(app);
const STORAGE_KEY = "quiz_classe_v1_session";

const state = {
  user: null, pin: null, session: null, quizQuestions: [], player: null, unsubSession: null, unsubPlayer: null, unsubBoard: null,
  timerInterval: null, questionStartPerf: 0, questionAcceptingAnswers: false,
  hasSubmittedCurrent: false, submittedQuestionIndex: -1,
  lastScoreBeforeReveal: 0, lastLivesBeforeReveal: 0, lateJoinWaitingNext: false
};

const el = {
  hudPseudo: document.getElementById("hud-pseudo"),
  hudRank: document.getElementById("hud-rank"),
  hudScore: document.getElementById("hud-score"),
  hudLives: document.getElementById("hud-lives"),
  btnLeave: document.getElementById("btn-leave"),
  btnLogout: document.getElementById("btn-logout"),
  btnContrast: document.getElementById("btn-contrast"),
  error: document.getElementById("student-error"),
  info: document.getElementById("student-info"),
  joinPanel: document.getElementById("join-panel"),
  joinForm: document.getElementById("join-form"),
  pinInput: document.getElementById("pin-input"),
  pseudoInput: document.getElementById("pseudo-input"),
  teamField: document.getElementById("team-field"),
  teamSelect: document.getElementById("team-select"),
  btnJoin: document.getElementById("btn-join"),
  waitingPanel: document.getElementById("waiting-panel"),
  waitingText: document.getElementById("waiting-text"),
  playPanel: document.getElementById("play-panel"),
  qIndex: document.getElementById("q-index"),
  qTimer: document.getElementById("q-timer"),
  qTimerFill: document.getElementById("q-timer-fill"),
  qPrompt: document.getElementById("q-prompt"),
  qMediaWrap: document.getElementById("q-media-wrap"),
  qMedia: document.getElementById("q-media"),
  answerForm: document.getElementById("answer-form"),
  betWrap: document.getElementById("bet-wrap"),
  betMax: document.getElementById("bet-max"),
  betInput: document.getElementById("bet-input"),
  qControls: document.getElementById("q-controls"),
  btnSubmit: document.getElementById("btn-submit-answer"),
  submittedBanner: document.getElementById("submitted-banner"),
  submittedTimeBadge: document.getElementById("submitted-time-badge"),
  revealPanel: document.getElementById("reveal-panel"),
  revealVerdict: document.getElementById("reveal-verdict"),
  revealDelta: document.getElementById("reveal-delta"),
  revealAnswer: document.getElementById("reveal-answer"),
  revealExplanation: document.getElementById("reveal-explanation"),
  endPanel: document.getElementById("end-panel"),
  endScore: document.getElementById("end-score"),
  endRank: document.getElementById("end-rank"),
  btnReplayJoin: document.getElementById("btn-replay-join"),
  lightbox: document.getElementById("lightbox"),
  lightboxImg: document.getElementById("lightbox-img"),
  lightboxClose: document.getElementById("lightbox-close")
};

function showError(msg) { el.error.textContent = msg; el.error.classList.remove("hidden"); }
function clearError() { el.error.textContent = ""; el.error.classList.add("hidden"); }
function showInfo(msg) {
  if (!msg) { el.info.classList.add("hidden"); return; }
  el.info.textContent = msg; el.info.classList.remove("hidden");
}
function normalizePseudo(raw) {
  return String(raw ?? "").replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/\s+/g, " ").trim().slice(0, 10);
}
function saveSessionStorage(pin, pseudo) { sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ pin, pseudo })); }
function clearSessionStorage() { sessionStorage.removeItem(STORAGE_KEY); }
function cleanupListeners() {
  state.unsubSession?.(); state.unsubPlayer?.(); state.unsubBoard?.();
  state.unsubSession = state.unsubPlayer = state.unsubBoard = null;
  clearInterval(state.timerInterval); state.timerInterval = null;
}
function setActiveScreen(name) {
  el.joinPanel.classList.toggle("hidden", name !== "join");
  el.waitingPanel.classList.toggle("hidden", name !== "waiting");
  el.playPanel.classList.toggle("hidden", name !== "play");
  el.endPanel.classList.toggle("hidden", name !== "end");
  el.btnLeave.classList.toggle("hidden", name === "join");
}
function renderHud() {
  if (!state.player) {
    [el.hudPseudo, el.hudRank, el.hudScore, el.hudLives].forEach((n) => n?.classList.add("hidden"));
    return;
  }
  el.hudPseudo.textContent = state.player.pseudo;
  el.hudScore.textContent = `${state.player.score ?? 0} pts`;
  [el.hudPseudo, el.hudScore].forEach((n) => n.classList.remove("hidden"));
  if (el.hudRank) {
    const rank = Number(state.player.classement ?? 0);
    if (rank > 0) {
      el.hudRank.textContent = `🏅 #${rank}`;
      el.hudRank.classList.remove("hidden");
    } else {
      el.hudRank.classList.add("hidden");
    }
  }
  if (state.session?.gameMode === "three_lives" || state.session?.gameMode === "sudden_death" || state.session?.gameMode === "survival") {
    el.hudLives.textContent = state.player.eliminated ? "Éliminé" : `♥ ${Number(state.player.lives ?? 0)}`;
    el.hudLives.classList.remove("hidden");
  } else {
    el.hudLives.classList.add("hidden");
  }
}

async function joinSession(pin, rawPseudo, { isReconnect = false } = {}) {
  clearError(); showInfo("");
  const cleanPin = String(pin ?? "").trim();
  const pseudo = normalizePseudo(rawPseudo);
  if (!cleanPin) { showError("Saisissez le code PIN."); return; }
  if (!isReconnect && (pseudo.length < 1 || pseudo.length > 10)) { showError("Pseudo : 1 à 10 caractères."); return; }

  el.btnJoin.disabled = true;
  try {
    // Reconnexion rapide : évite les 2 getDoc() redondants avec onSnapshot
    if (isReconnect) {
      state.pin = cleanPin;
      state.player = { pseudo };
      saveSessionStorage(cleanPin, pseudo);
      attachListeners(cleanPin);
      showInfo("Reconnexion effectuée.");
      return;
    }

    const sessionSnap = await getDoc(doc(db, "sessions", cleanPin));
    if (!sessionSnap.exists()) { showError("Session introuvable."); return; }
    const sessionData = sessionSnap.data();

    const playerRef = doc(db, "sessions", cleanPin, "players", state.user.uid);
    const existingPlayerSnap = await getDoc(playerRef);
    if (existingPlayerSnap.exists()) {
      const existing = existingPlayerSnap.data();
      state.pin = cleanPin; state.player = existing;
      saveSessionStorage(cleanPin, existing.pseudo);
      attachListeners(cleanPin);
      showInfo("Reconnexion effectuée.");
      return;
    }

    if (sessionData.status !== "lobby" && !sessionData.modeConfig?.allowLateJoin) {
      showError("Partie déjà lancée.");
      return;
    }

    const teamsCount = Number(sessionData.modeConfig?.teamsCount || 0);
    let team = null;
    if (sessionData.gameMode === "team" && teamsCount >= 2) {
      team = el.teamSelect.value || "Équipe 1";
      if (el.teamField.classList.contains("hidden")) {
        el.teamSelect.innerHTML = Array.from({ length: teamsCount }, (_, i) => `<option value="Équipe ${i + 1}">Équipe ${i + 1}</option>`).join("");
        el.teamField.classList.remove("hidden");
        showError("Choisissez une équipe puis cliquez à nouveau sur Rejoindre.");
        return;
      }
    }

    const newPlayer = {
      pseudo, email: state.user.email || "", team, score: 0, classement: 0,
      lives: Number(sessionData.modeConfig?.startingLives || 0),
      streak: 0, eliminated: false, answersCount: 0, avgResponseMs: 0, joinedAt: serverTimestamp()
    };
    await setDoc(playerRef, newPlayer);
    state.pin = cleanPin; state.player = newPlayer;
    state.lateJoinWaitingNext = sessionData.status !== "lobby";
    saveSessionStorage(cleanPin, pseudo);
    attachListeners(cleanPin);
  } catch (err) {
    showError(getAuthErrorMessage(err) || err.message);
  } finally {
    el.btnJoin.disabled = false;
  }
}

async function attachListeners(pin) {
  cleanupListeners();
  try {
    const quizSnap = await getDoc(doc(db, "sessions", pin, "meta", "quiz"));
    state.quizQuestions = quizSnap.exists() ? (quizSnap.data().selectedQuestions || []) : [];
  } catch {
    state.quizQuestions = [];
  }
  state.unsubPlayer = onSnapshot(doc(db, "sessions", pin, "players", state.user.uid), (snap) => {
    if (!snap.exists()) {
      cleanupListeners(); clearSessionStorage(); state.pin = null; state.player = null;
      renderHud(); setActiveScreen("join"); showError("Vous avez été retiré de la session."); return;
    }
    const base = snap.data();
    state.player = state.player ? { ...base, ...state.player, pseudo: base.pseudo, team: base.team ?? null } : base;
    renderHud();
  });
  state.unsubBoard = onSnapshot(doc(db, "sessions", pin, "meta", "board"), (snap) => {
    if (!snap.exists()) return;
    const players = snap.data().players || [];
    const mine = players.find((p) => p.uid === state.user.uid);
    if (mine) {
      state.player = { ...(state.player || {}), ...mine };
      renderHud();
    }
  });
  state.unsubSession = onSnapshot(doc(db, "sessions", pin), (snap) => {
    if (!snap.exists()) return;
    state.session = snap.data();
    if (state.quizQuestions.length === 0 && Array.isArray(state.session.selectedQuestions)) {
      state.quizQuestions = state.session.selectedQuestions;
    }
    renderHud();
    handleSessionUpdate(state.session);
  });
}

function handleSessionUpdate(session) {
  if (session.theme && session.theme !== "default") document.body.dataset.theme = session.theme;
  else document.body.removeAttribute("data-theme");
  if (session.status === "lobby") {
    clearInterval(state.timerInterval); state.lateJoinWaitingNext = false;
    el.waitingText.textContent = "Connecté ! En attente du lancement…";
    setActiveScreen("waiting"); return;
  }
  if (session.status === "finished") {
    clearInterval(state.timerInterval);
    el.endScore.textContent = `${state.player?.score ?? 0} pts`;
    const rank = Number(state.player?.classement ?? 0);
    el.endRank.textContent = rank > 0
      ? `Classement : #${rank} • Questions répondues : ${state.player?.answersCount ?? 0}`
      : `Questions répondues : ${state.player?.answersCount ?? 0}`;
    setActiveScreen("end"); return;
  }
  const idx = session.currentIndex;
  const qs = state.quizQuestions.length > 0 ? state.quizQuestions : (session.selectedQuestions || []);
  const question = qs[idx];
  if (!question) return;
  if (state.lateJoinWaitingNext && session.status === "question") {
    el.waitingText.textContent = "Partie en cours : vous entrerez à la question suivante.";
    setActiveScreen("waiting"); return;
  }
  state.lateJoinWaitingNext = false;
  setActiveScreen("play");
  el.qIndex.textContent = `Question ${idx + 1} / ${qs.length}`;
  el.qPrompt.textContent = question.prompt;

  if (state.submittedQuestionIndex !== idx) {
    state.hasSubmittedCurrent = false; state.submittedQuestionIndex = idx;
    el.submittedTimeBadge?.classList.add("hidden");
    buildQuestionControls(question);
    renderMedia(question.media, session, idx);
  }
  if (session.status === "question") {
    el.revealPanel.classList.add("hidden");
    state.lastScoreBeforeReveal = Number(state.player?.score ?? 0);
    state.lastLivesBeforeReveal = Number(state.player?.lives ?? 0);
    el.answerForm.classList.toggle("hidden", state.hasSubmittedCurrent);
    el.submittedBanner.classList.toggle("hidden", !state.hasSubmittedCurrent);
    if (session.gameMode === "bet") {
      const maxBet = Math.max(0, Number(state.player?.score ?? 0));
      el.betWrap.classList.remove("hidden"); el.betMax.textContent = String(maxBet); el.betInput.max = String(maxBet);
    } else el.betWrap.classList.add("hidden");
    if (!question.media || el.qMedia.complete) armQuestionTimer(session);
  } else if (session.status === "reveal") {
    clearInterval(state.timerInterval); state.questionAcceptingAnswers = false;
    el.answerForm.classList.add("hidden"); el.submittedBanner.classList.add("hidden");
    renderReveal(session, question);
  }
}

function renderMedia(mediaSrc, session, idx) {
  if (!mediaSrc) { el.qMediaWrap.classList.add("hidden"); el.qMedia.removeAttribute("src"); return; }
  state.questionAcceptingAnswers = false; el.btnSubmit.disabled = true;
  el.qMediaWrap.classList.remove("hidden"); el.qMedia.src = mediaSrc;
  const onReady = () => { if (state.session?.status === "question" && state.session?.currentIndex === idx && !state.hasSubmittedCurrent) armQuestionTimer(session); };
  if (el.qMedia.complete) onReady();
  else { el.qMedia.addEventListener("load", onReady, { once: true }); el.qMedia.addEventListener("error", onReady, { once: true }); }
}

function armQuestionTimer(session) {
  if (state.questionAcceptingAnswers) return;
  state.questionAcceptingAnswers = true; state.questionStartPerf = performance.now(); el.btnSubmit.disabled = false;
  const totalMs = (Number(session.timerSec) || 20) * 1000;
  const endPerf = state.questionStartPerf + totalMs;
  clearInterval(state.timerInterval);
  const tick = () => {
    const remMs = Math.max(0, endPerf - performance.now());
    const rem = Math.ceil(remMs / 1000);
    el.qTimer.textContent = `${rem}s`;
    if (el.qTimerFill) {
      const pct = Math.max(0, (remMs / totalMs) * 100);
      el.qTimerFill.style.width = `${pct}%`;
      el.qTimerFill.style.background = pct > 50 ? "var(--timer-ok)" : pct > 25 ? "var(--timer-warn)" : "var(--timer-danger)";
    }
    if (rem === 0) { clearInterval(state.timerInterval); state.questionAcceptingAnswers = false; el.btnSubmit.disabled = true; }
  };
  tick(); state.timerInterval = setInterval(tick, 200);
}

function shuffleIndices(length) {
  const arr = Array.from({ length }, (_, i) => i);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildQuestionControls(q) {
  el.qControls.innerHTML = "";
  const shapes = ["▲", "◆", "●", "■"];
  const optClasses = ["opt-a", "opt-b", "opt-c", "opt-d"];
  const isInstantSubmit = q.type === "qcm_single" || q.type === "true_false";
  el.btnSubmit.classList.toggle("hidden", isInstantSubmit);

  if (q.type === "qcm_single") {
    const order = shuffleIndices((q.options || []).length);
    order.forEach((origIdx, pos) => {
      const opt = q.options[origIdx];
      const cls = optClasses[pos % optClasses.length];
      const sym = shapes[pos % shapes.length];
      el.qControls.innerHTML += `<label class="choice-card ${cls}"><input type="radio" name="qcm_single" value="${origIdx}" required /><span class="choice-shape" aria-hidden="true">${sym}</span><span>${escapeHtml(opt)}</span></label>`;
    });
    el.qControls.querySelectorAll('input[name="qcm_single"]').forEach((inp) => {
      inp.addEventListener("change", () => el.answerForm.requestSubmit());
    });
  } else if (q.type === "qcm_multi") {
    const order = shuffleIndices((q.options || []).length);
    order.forEach((origIdx, pos) => {
      const opt = q.options[origIdx];
      const cls = optClasses[pos % optClasses.length];
      const sym = shapes[pos % shapes.length];
      el.qControls.innerHTML += `<label class="choice-card ${cls}"><input type="checkbox" name="qcm_multi" value="${origIdx}" /><span class="choice-shape" aria-hidden="true">${sym}</span><span>${escapeHtml(opt)}</span></label>`;
    });
  } else if (q.type === "true_false") {
    el.qControls.innerHTML = `<label class="choice-card opt-true"><input type="radio" name="true_false" value="true" required /><span class="choice-shape" aria-hidden="true">✓</span><span>Vrai</span></label><label class="choice-card opt-false"><input type="radio" name="true_false" value="false" required /><span class="choice-shape" aria-hidden="true">✗</span><span>Faux</span></label>`;
    el.qControls.querySelectorAll('input[name="true_false"]').forEach((inp) => {
      inp.addEventListener("change", () => el.answerForm.requestSubmit());
    });
  } else if (q.type === "short_text" || q.type === "fill_blank") el.qControls.innerHTML = `<input id="text-answer" type="text" placeholder="Votre réponse…" autocomplete="off" required />`;
  else if (q.type === "numeric") el.qControls.innerHTML = `<input id="num-answer" type="number" step="any" placeholder="Valeur numérique" required />`;
  else if (q.type === "ordering") {
    const items = q.items || [];
    const order = shuffleIndices(items.length);
    const opts = `<option value="" selected disabled>Choisir…</option>` +
      items.map((_, pos) => `<option value="${pos}">Position ${pos + 1}</option>`).join("");
    order.forEach((origIdx) => {
      el.qControls.innerHTML += `<div class="order-row"><span>${escapeHtml(items[origIdx])}</span><select class="order-select" data-item-index="${origIdx}" required>${opts}</select></div>`;
    });
  } else if (q.type === "matching") {
    const left = q.left || [];
    const right = q.right || [];
    const leftOrder = shuffleIndices(left.length);
    const opts = `<option value="" selected disabled>Choisir…</option>` +
      right.map((r, j) => `<option value="${j}">${escapeHtml(r)}</option>`).join("");
    leftOrder.forEach((origIdx) => {
      el.qControls.innerHTML += `<div class="order-row"><span>${escapeHtml(left[origIdx])}</span><select class="match-select" data-left-index="${origIdx}" required>${opts}</select></div>`;
    });
  }
}

function collectAnswerValue(q) {
  if (q.type === "qcm_single") { const c = el.qControls.querySelector('input[name="qcm_single"]:checked'); return c ? Number(c.value) : null; }
  if (q.type === "true_false") { const c = el.qControls.querySelector('input[name="true_false"]:checked'); return c ? c.value === "true" : null; }
  if (q.type === "qcm_multi") return [...el.qControls.querySelectorAll('input[name="qcm_multi"]:checked')].map((i) => Number(i.value));
  if (q.type === "short_text" || q.type === "fill_blank") return document.getElementById("text-answer")?.value ?? "";
  if (q.type === "numeric") { const r = document.getElementById("num-answer")?.value; return r === "" || r === undefined ? null : Number(r); }
  if (q.type === "ordering") {
    const selects = [...el.qControls.querySelectorAll(".order-select")];
    if (selects.some((sel) => sel.value === "")) return null;
    const entries = selects.map((sel) => ({ itemIndex: Number(sel.dataset.itemIndex), position: Number(sel.value) }));
    entries.sort((a, b) => a.position - b.position);
    return entries.map((e) => e.itemIndex);
  }
  if (q.type === "matching") {
    const selects = [...el.qControls.querySelectorAll(".match-select")];
    if (selects.some((sel) => sel.value === "")) return null;
    return selects.map((sel) => [Number(sel.dataset.leftIndex), Number(sel.value)]);
  }
  return null;
}

async function submitAnswer(e) {
  e.preventDefault(); clearError();
  if (!state.pin || !state.session || state.session.status !== "question" || state.hasSubmittedCurrent || !state.questionAcceptingAnswers) return;
  const idx = state.session.currentIndex;
  const qs = state.quizQuestions.length > 0 ? state.quizQuestions : (state.session.selectedQuestions || []);
  const question = qs[idx];
  const value = collectAnswerValue(question);
  // Firestore rejette les tableaux imbriqués : on stocke les appariements sous forme plate "left:right".
  const storedValue = question.type === "matching" && Array.isArray(value)
    ? value.map((p) => `${Number(p[0])}:${Number(p[1])}`)
    : value;
  if (value === null || (Array.isArray(value) && value.length === 0 && question.type === "qcm_multi")) {
    showError("Sélectionnez ou saisissez une réponse.");
    return;
  }

  el.btnSubmit.disabled = true; state.hasSubmittedCurrent = true; state.questionAcceptingAnswers = false; clearInterval(state.timerInterval);
  const clientElapsedMs = Math.max(0, Math.round(performance.now() - state.questionStartPerf));
  const betAmount = state.session.gameMode === "bet" ? Math.max(0, Math.min(Number(state.player?.score ?? 0), Number(el.betInput.value) || 0)) : 0;

  try {
    await setDoc(doc(db, "sessions", state.pin, "answers", `${idx}_${state.user.uid}`), {
      uid: state.user.uid, questionIndex: idx, value: storedValue, clientElapsedMs, betAmount, submittedAt: serverTimestamp()
    });
    if (el.submittedTimeBadge) {
      el.submittedTimeBadge.textContent = `⏱ ${(clientElapsedMs / 1000).toFixed(2).replace(".", ",")} s`;
      el.submittedTimeBadge.classList.remove("hidden");
    }
    el.answerForm.classList.add("hidden"); el.submittedBanner.classList.remove("hidden");
  } catch (err) { showError(getAuthErrorMessage(err) || "Envoi impossible."); }
}

function renderReveal(session, q) {
  const delta = Number(state.player?.score ?? 0) - state.lastScoreBeforeReveal;
  el.revealPanel.classList.remove("hidden");
  el.revealVerdict.textContent = delta > 0 ? "Bonne réponse !" : "Correction";
  el.revealDelta.textContent = `Variation : ${delta >= 0 ? `+${delta}` : delta} pts`;
  el.revealAnswer.textContent = q.explanation || "Voir l'écran professeur";
  el.revealExplanation.textContent = q.explanation || "";
}

function escapeHtml(str) { return String(str ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

el.qMedia.addEventListener("click", () => { if (el.qMedia.src) { el.lightboxImg.src = el.qMedia.src; el.lightbox.classList.remove("hidden"); } });
el.lightboxClose.addEventListener("click", () => el.lightbox.classList.add("hidden"));
el.lightbox.addEventListener("click", (e) => { if (e.target === el.lightbox) el.lightbox.classList.add("hidden"); });

el.joinForm.addEventListener("submit", (e) => { e.preventDefault(); joinSession(el.pinInput.value, el.pseudoInput.value); });
el.answerForm.addEventListener("submit", submitAnswer);
el.btnLeave.addEventListener("click", () => { cleanupListeners(); clearSessionStorage(); state.pin = null; state.player = null; renderHud(); setActiveScreen("join"); });
el.btnReplayJoin.addEventListener("click", () => { cleanupListeners(); clearSessionStorage(); state.pin = null; state.player = null; renderHud(); setActiveScreen("join"); });
el.btnLogout.addEventListener("click", () => { cleanupListeners(); clearSessionStorage(); logout(); });

// Mode Contraste Élevé / Accessibilité DYS (persisté en localStorage)
const CONTRAST_KEY = "quiz_classe_high_contrast";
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

watchAuth(async (user) => {
  if (!user) { window.location.href = "index.html"; return; }
  state.user = user; setActiveScreen("join");
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      if (saved?.pin) {
        el.pinInput.value = saved.pin; el.pseudoInput.value = saved.pseudo || "";
        await joinSession(saved.pin, saved.pseudo, { isReconnect: true });
      }
    }
  } catch { clearSessionStorage(); }
});
export function unwrapNestedArray(value) {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object" && Array.isArray(value.nestedItems)) {
    return value.nestedItems;
  }
  return [];
}

export function normalizePairList(rawPairs) {
  return unwrapNestedArray(rawPairs).map((entry) => {
    if (entry && typeof entry === "object" && !Array.isArray(entry)) {
      if (Array.isArray(entry.nestedItems)) {
        return {
          left: entry.nestedItems[0] ?? "",
          right: entry.nestedItems[1] ?? ""
        };
      }
      return {
        left: entry.left ?? entry.prompt ?? entry.key ?? "",
        right: entry.right ?? entry.match ?? entry.value ?? ""
      };
    }
    return { left: "", right: "" };
  });
}