export const GAME_MODES = [
  "normal",
  "speed",
  "sudden_death",
  "three_lives",
  "survival",
  "bet",
  "combo",
  "precision",
  "boss",
  "comeback",
  "team",
  "hybrid_streak_speed",
  "sprint_blitz",
  "double_or_nothing",
  "question_pool",
  "session_pool"
];

export function normalizeText(value) {
  if (typeof value !== "string") return "";
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeMatchingPair(pair) {
  if (pair === null || pair === undefined) return null;
  if (typeof pair === "string") {
    const [l, r] = pair.split(":");
    const leftIndex = Number(l);
    const rightIndex = Number(r);
    if (Number.isNaN(leftIndex) || Number.isNaN(rightIndex)) return null;
    return `${leftIndex}:${rightIndex}`;
  }
  if (Array.isArray(pair)) {
    const leftIndex = Number(pair[0]);
    const rightIndex = Number(pair[1]);
    if (Number.isNaN(leftIndex) || Number.isNaN(rightIndex)) return null;
    return `${leftIndex}:${rightIndex}`;
  }
  if (typeof pair === "object") {
    if (Array.isArray(pair.nestedItems)) {
      const leftIndex = Number(pair.nestedItems[0]);
      const rightIndex = Number(pair.nestedItems[1]);
      if (Number.isNaN(leftIndex) || Number.isNaN(rightIndex)) return null;
      return `${leftIndex}:${rightIndex}`;
    }
    const leftIndex = Number(pair.leftIndex);
    const rightIndex = Number(pair.rightIndex);
    if (Number.isNaN(leftIndex) || Number.isNaN(rightIndex)) return null;
    return `${leftIndex}:${rightIndex}`;
  }
  return null;
}

function extractMatchingArray(raw) {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === "object" && Array.isArray(raw.nestedItems)) {
    return raw.nestedItems;
  }
  return [];
}

export function evaluateQuestion(question, submittedValue) {
  if (!question || submittedValue === undefined || submittedValue === null) {
    return { isCorrect: false, accuracy: 0 };
  }

  switch (question.type) {
    case "qcm_single": {
      const ok = Number(submittedValue) === Number(question.answer);
      return { isCorrect: ok, accuracy: ok ? 1 : 0 };
    }
    case "true_false": {
      const ok = typeof submittedValue === "boolean" && typeof question.answer === "boolean"
        ? submittedValue === question.answer
        : Boolean(submittedValue) === Boolean(question.answer);
      return { isCorrect: ok, accuracy: ok ? 1 : 0 };
    }
    case "qcm_multi": {
      const expected = Array.isArray(question.answer)
        ? [...new Set(question.answer.map(Number))]
        : [];
      const given = Array.isArray(submittedValue)
        ? [...new Set(submittedValue.map(Number))]
        : [];
      if (expected.length === 0) return { isCorrect: false, accuracy: 0 };
      const expectedSet = new Set(expected);
      const hits = given.filter((x) => expectedSet.has(x)).length;
      const wrong = given.filter((x) => !expectedSet.has(x)).length;
      const isExact = hits === expected.length && wrong === 0;
      const rawPartial = Math.max(0, (hits - wrong) / expected.length);
      return { isCorrect: isExact, accuracy: isExact ? 1 : rawPartial };
    }
    case "short_text":
    case "fill_blank": {
      const accepted = Array.isArray(question.acceptedAnswers)
        ? question.acceptedAnswers.map(normalizeText)
        : [];
      const norm = normalizeText(submittedValue);
      const ok = norm.length > 0 && accepted.includes(norm);
      return { isCorrect: ok, accuracy: ok ? 1 : 0 };
    }
    case "numeric": {
      const rawStr = String(submittedValue).trim().replace(",", ".");
      if (rawStr === "") return { isCorrect: false, accuracy: 0 };
      const num = Number(rawStr);
      const target = Number(question.answer);
      const tol = Math.max(0, Number(question.tolerance ?? 0));
      if (Number.isNaN(num) || Number.isNaN(target)) {
        return { isCorrect: false, accuracy: 0 };
      }
      const ok = Math.abs(num - target) <= tol;
      return { isCorrect: ok, accuracy: ok ? 1 : 0 };
    }
    case "ordering": {
      const expected = Array.isArray(question.answer) ? question.answer.map(Number) : [];
      const given = Array.isArray(submittedValue) ? submittedValue.map(Number) : [];
      if (expected.length === 0 || given.length !== expected.length) {
        return { isCorrect: false, accuracy: 0 };
      }
      let matches = 0;
      for (let i = 0; i < expected.length; i++) {
        if (expected[i] === given[i]) matches++;
      }
      const isExact = matches === expected.length;
      return { isCorrect: isExact, accuracy: matches / expected.length };
    }
    case "matching": {
      const expectedPairs = extractMatchingArray(question.pairs);
      const givenPairs = extractMatchingArray(submittedValue);
      if (expectedPairs.length === 0) return { isCorrect: false, accuracy: 0 };
      const expectedSet = new Set(expectedPairs.map(normalizeMatchingPair).filter(Boolean));
      const givenSet = new Set(givenPairs.map(normalizeMatchingPair).filter(Boolean));
      if (expectedSet.size === 0) return { isCorrect: false, accuracy: 0 };
      let matches = 0;
      for (const k of givenSet) {
        if (expectedSet.has(k)) matches++;
      }
      const isExact = matches === expectedSet.size && givenSet.size === expectedSet.size;
      return { isCorrect: isExact, accuracy: matches / expectedSet.size };
    }
    default:
      return { isCorrect: false, accuracy: 0 };
  }
}

export function computeSpeedFactor(elapsedMs, timerSec, graceMs = 250) {
  const durationMs = Math.max(1000, (Number(timerSec) || 20) * 1000);
  const rawElapsed = Math.max(0, Number(elapsedMs) || 0);
  const effectiveElapsed = Math.max(0, rawElapsed - Math.max(0, Number(graceMs) || 0));
  return Math.max(0, Math.min(1, 1 - effectiveElapsed / durationMs));
}

export function computeStreakMultiplier(streak, streakCap = 6, step = 0.15) {
  const s = Math.max(0, Number(streak) || 0);
  const cap = Math.max(0, Number(streakCap) || 6);
  return 1 + Math.min(s, cap) * step;
}

export function isSurvivalMode(mode) {
  return mode === "survival" || mode === "three_lives" || mode === "sudden_death";
}

export function computeScoreUpdate({
  mode = "normal",
  question,
  answer = null,
  player,
  modeConfig = {}
}) {
  const graceMs = modeConfig.graceMs ?? 250;
  const allowPracticeAfterOut = Boolean(modeConfig.allowPracticeAfterOut);
  const basePoints = Math.max(0, Number(question?.points ?? 1000));
  const timerSec = Math.max(5, Number(question?.timerSec ?? 20));
  const questionIndex = Number.isInteger(modeConfig.questionIndex) ? modeConfig.questionIndex : 0;

  const initialLives = Number(modeConfig.lives ?? modeConfig.startingLives ?? (mode === "sudden_death" ? 1 : 3));
  const eliminateOnZeroLives = modeConfig.eliminateOnZeroLives !== false;
  const scorePenalty = Number(modeConfig.scorePenalty ?? modeConfig.pointsOnElimination ?? 0);
  const streakCap = Number(modeConfig.streakCap ?? 6);
  const pointsFloor = Math.max(0, Number(modeConfig.pointsFloor ?? modeConfig.minPoints ?? 0));

  const prevScore = Math.max(0, Number(player?.score ?? 0));
  const prevLives = player?.lives !== undefined && player?.lives !== null
    ? Math.max(0, Number(player.lives))
    : (isSurvivalMode(mode) ? initialLives : 0);
  const prevStreak = Math.max(0, Number(player?.streak ?? 0));
  const prevEliminated = Boolean(player?.eliminated);
  const prevCount = Math.max(0, Number(player?.answersCount ?? 0));
  const prevAvgMs = Math.max(0, Number(player?.avgResponseMs ?? 0));
  const prevTotalMs = Math.max(0, Number(player?.totalElapsedMs ?? 0));

  const hasAnswered = Boolean(answer);
  const elapsedMs = hasAnswered ? Math.max(0, Number(answer.clientElapsedMs ?? timerSec * 1000)) : timerSec * 1000;
  const evalResult = hasAnswered ? evaluateQuestion(question, answer.value) : { isCorrect: false, accuracy: 0 };
  const speedFactor = hasAnswered ? computeSpeedFactor(elapsedMs, timerSec, graceMs) : 0;

  const nextAnswersCount = hasAnswered ? prevCount + 1 : prevCount;
  const nextTotalElapsedMs = hasAnswered ? prevTotalMs + elapsedMs : prevTotalMs;
  const nextAvgResponseMs = hasAnswered
    ? Math.round((prevAvgMs * prevCount + elapsedMs) / nextAnswersCount)
    : prevAvgMs;

  if (prevEliminated) {
    return {
      uid: player?.uid ?? "",
      pointsDelta: 0,
      pointsEarned: 0,
      isCorrect: evalResult.isCorrect,
      accuracy: evalResult.accuracy,
      score: prevScore,
      lives: prevLives,
      streak: 0,
      eliminated: true,
      newlyEliminated: false,
      eliminatedAtIndex: player?.eliminatedAtIndex ?? null,
      lastAnsweredIndex: questionIndex,
      lastAnswerCorrect: evalResult.isCorrect,
      hasAnswered,
      clientElapsedMs: elapsedMs,
      totalElapsedMs: nextTotalElapsedMs,
      answersCount: nextAnswersCount,
      avgResponseMs: nextAvgResponseMs
    };
  }

  const nextStreak = evalResult.isCorrect ? prevStreak + 1 : 0;
  const streakMult = computeStreakMultiplier(evalResult.isCorrect ? nextStreak : 0, streakCap);

  let pointsDelta = 0;
  let nextLives = prevLives;
  let nextEliminated = prevEliminated;

  switch (mode) {
    case "normal": {
      const bw = modeConfig.baseWeight ?? 0.5;
      const sw = modeConfig.speedWeight ?? (1 - bw);
      pointsDelta = evalResult.isCorrect ? Math.round(basePoints * (bw + sw * speedFactor)) : 0;
      break;
    }
    case "speed":
      pointsDelta = evalResult.isCorrect ? Math.round(basePoints * speedFactor) : 0;
      break;
    case "sprint_blitz": {
      const bw = modeConfig.baseWeight ?? 0.2;
      const sw = modeConfig.speedWeight ?? (1 - bw);
      pointsDelta = evalResult.isCorrect ? Math.round(basePoints * (bw + sw * speedFactor)) : 0;
      break;
    }
    case "double_or_nothing": {
      const totalQ = Number(modeConfig.totalQuestions ?? 1);
      const isLastTwo = questionIndex >= Math.max(0, totalQ - 2);
      if (isLastTwo) {
        pointsDelta = evalResult.isCorrect ? Math.round(basePoints * 2) : -Math.floor(prevScore / 2);
      } else {
        const bw = modeConfig.baseWeight ?? 0.5;
        const sw = modeConfig.speedWeight ?? (1 - bw);
        pointsDelta = evalResult.isCorrect ? Math.round(basePoints * (bw + sw * speedFactor)) : 0;
      }
      break;
    }
    case "question_pool":
    case "session_pool":
      // La cagnotte est répartie entre les k bonnes réponses dans applyPoolDistribution()
      pointsDelta = 0;
      break;
    case "precision":
      pointsDelta = Math.round(basePoints * evalResult.accuracy);
      break;
    case "combo":
      pointsDelta = evalResult.isCorrect ? Math.round(basePoints * streakMult) : 0;
      break;
    case "hybrid_streak_speed": {
      if (evalResult.isCorrect) {
        const bw = modeConfig.baseWeight ?? 0.6;
        const sw = modeConfig.speedWeight ?? (1 - bw);
        const raw = Math.round(basePoints * (bw + sw * speedFactor) * streakMult);
        pointsDelta = Math.max(pointsFloor, raw);
      } else {
        pointsDelta = 0;
      }
      break;
    }
    case "bet": {
      const rawBet = Number(answer?.betAmount ?? 0);
      const bet = Math.max(0, Math.min(prevScore, Number.isFinite(rawBet) ? rawBet : 0));
      pointsDelta = evalResult.isCorrect ? bet : -bet;
      break;
    }
    case "boss": {
      const bw = modeConfig.baseWeight ?? 0.5;
      const sw = modeConfig.speedWeight ?? (1 - bw);
      const totalQ = Number(modeConfig.totalQuestions ?? 1);
      const bossEveryN = Number(modeConfig.bossEveryN ?? 0);
      const isBoss = questionIndex === totalQ - 1 || (bossEveryN > 0 && (questionIndex + 1) % bossEveryN === 0);
      const bossMult = isBoss ? Math.max(1, Number(modeConfig.bossMultiplier ?? 2)) : 1;
      pointsDelta = evalResult.isCorrect ? Math.round(basePoints * (bw + sw * speedFactor) * bossMult) : 0;
      break;
    }
    case "sudden_death":
      if (evalResult.isCorrect) {
        const bw = modeConfig.baseWeight ?? 0.7;
        const sw = modeConfig.speedWeight ?? (1 - bw);
        pointsDelta = Math.round(basePoints * (bw + sw * speedFactor));
      } else {
        nextLives = 0;
        nextEliminated = eliminateOnZeroLives;
        if (nextEliminated && scorePenalty !== 0) {
          pointsDelta = -Math.min(prevScore, Math.abs(scorePenalty));
        }
      }
      break;
    case "survival":
    case "three_lives":
      if (evalResult.isCorrect) {
        const bw = modeConfig.baseWeight ?? 0.7;
        const sw = modeConfig.speedWeight ?? (1 - bw);
        pointsDelta = Math.round(basePoints * (bw + sw * speedFactor));
        if (Number(modeConfig.lifeRegenOnCorrect) > 0) {
          nextLives = prevLives + Number(modeConfig.lifeRegenOnCorrect);
        }
      } else {
        nextLives = Math.max(0, prevLives - 1);
        nextEliminated = prevEliminated || (eliminateOnZeroLives && nextLives === 0);
        if (nextEliminated && scorePenalty !== 0) {
          pointsDelta = -Math.min(prevScore, Math.abs(scorePenalty));
        }
      }
      break;
    case "comeback": {
      const bw = modeConfig.baseWeight ?? 0.5;
      const sw = modeConfig.speedWeight ?? (1 - bw);
      const underdogBonus = prevScore === 0 && evalResult.isCorrect ? 1.25 : 1;
      pointsDelta = evalResult.isCorrect ? Math.round(basePoints * (bw + sw * speedFactor) * underdogBonus) : 0;
      break;
    }
    case "team":
    default: {
      const bw = modeConfig.baseWeight ?? 0.5;
      const sw = modeConfig.speedWeight ?? (1 - bw);
      pointsDelta = evalResult.isCorrect ? Math.round(basePoints * (bw + sw * speedFactor)) : 0;
      break;
    }
  }

  if (prevEliminated && allowPracticeAfterOut) {
    pointsDelta = 0;
  }

  const nextScore = Math.max(0, prevScore + pointsDelta);
  const actualDelta = nextScore - prevScore;
  const newlyEliminated = !prevEliminated && nextEliminated;

  return {
    uid: player?.uid ?? "",
    pointsDelta: actualDelta,
    pointsEarned: actualDelta,
    isCorrect: evalResult.isCorrect,
    accuracy: evalResult.accuracy,
    score: nextScore,
    lives: nextLives,
    streak: nextStreak,
    eliminated: nextEliminated,
    newlyEliminated,
    eliminatedAtIndex: newlyEliminated ? questionIndex : (player?.eliminatedAtIndex ?? null),
    lastAnsweredIndex: questionIndex,
    lastAnswerCorrect: evalResult.isCorrect,
    hasAnswered,
    clientElapsedMs: elapsedMs,
    totalElapsedMs: nextTotalElapsedMs,
    answersCount: nextAnswersCount,
    avgResponseMs: nextAvgResponseMs
  };
}

function getDifficultyWeight(difficulty) {
  const d = String(difficulty ?? "").toLowerCase();
  if (d === "easy" || d === "facile") return 1;
  if (d === "medium" || d === "moyen") return 1.5;
  if (d === "hard" || d === "difficile") return 2;
  return 1;
}

/**
 * Répartit la cagnotte entre les k bonnes réponses pour question_pool et session_pool.
 */
export function applyPoolDistribution(evaluations, { mode, question, questions = [], modeConfig = {} }) {
  if (mode !== "question_pool" && mode !== "session_pool") return evaluations;
  const correctEvals = evaluations.filter((ev) => ev && ev.isCorrect && ev.hasAnswered !== false && !ev.newlyEliminated);
  const k = correctEvals.length;
  if (k === 0) return evaluations;

  let pool = Math.max(0, Number(question?.points ?? 1000));
  if (mode === "session_pool") {
    const globalPool = Math.max(0, Number(modeConfig.globalPool ?? 20000));
    const totalWeight = questions.length > 0
      ? questions.reduce((sum, q) => sum + getDifficultyWeight(q?.difficulty), 0)
      : Math.max(1, Number(modeConfig.totalQuestions ?? 1));
    const qWeight = getDifficultyWeight(question?.difficulty);
    pool = Math.round(globalPool * (qWeight / Math.max(1, totalWeight)));
  }

  const share = Math.round(pool / k);
  const correctUids = new Set(correctEvals.map((e) => e.uid));

  return evaluations.map((ev) => {
    if (!correctUids.has(ev.uid)) return ev;
    return {
      ...ev,
      pointsDelta: share,
      pointsEarned: share,
      score: Math.max(0, Number(ev.score ?? 0) + share)
    };
  });
}

/**
 * Traite les ex-æquo de façon déterministe sur clientElapsedMs pour les bonnes réponses.
 * Les joueurs ayant le même clientElapsedMs forment un même groupe et reçoivent le même bonus.
 */
export function applyTieBreak(evaluations, options = {}) {
  const tieBonus = Math.max(0, Number(options.tieBonus ?? options.bonusPoints ?? 0));
  const correctList = evaluations
    .filter((ev) => ev && ev.isCorrect && ev.hasAnswered !== false && !ev.newlyEliminated)
    .sort((a, b) => Number(a.clientElapsedMs ?? 0) - Number(b.clientElapsedMs ?? 0));

  const groups = new Map();
  for (const ev of correctList) {
    const ms = Number(ev.clientElapsedMs ?? 0);
    if (!groups.has(ms)) groups.set(ms, []);
    groups.get(ms).push(ev);
  }

  let currentRank = 1;
  const metaByUid = new Map();
  for (const [, group] of groups.entries()) {
    const bonus = currentRank === 1 && tieBonus > 0 ? tieBonus : 0;
    for (const ev of group) {
      metaByUid.set(ev.uid, {
        tieRank: currentRank,
        tieGroupSize: group.length,
        tieBonus: bonus
      });
    }
    currentRank += group.length;
  }

  return evaluations.map((ev) => {
    const meta = metaByUid.get(ev.uid);
    if (!meta) return { ...ev, tieRank: null, tieGroupSize: 0, tieBonus: 0 };
    const extra = meta.tieBonus;
    return {
      ...ev,
      tieRank: meta.tieRank,
      tieGroupSize: meta.tieGroupSize,
      tieBonus: extra,
      pointsDelta: Number(ev.pointsDelta ?? 0) + extra,
      pointsEarned: Number(ev.pointsEarned ?? ev.pointsDelta ?? 0) + extra,
      score: Number(ev.score ?? 0) + extra
    };
  });
}

export function comparePlayersForRanking(a, b) {
  const elimA = a.eliminated ? 1 : 0;
  const elimB = b.eliminated ? 1 : 0;
  if (elimA !== elimB) return elimA - elimB;
  const scoreDiff = Number(b.score ?? 0) - Number(a.score ?? 0);
  if (scoreDiff !== 0) return scoreDiff;
  const totalA = a.totalElapsedMs !== undefined ? Number(a.totalElapsedMs) : (a.answersCount > 0 ? Number(a.avgResponseMs ?? Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER);
  const totalB = b.totalElapsedMs !== undefined ? Number(b.totalElapsedMs) : (b.answersCount > 0 ? Number(b.avgResponseMs ?? Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER);
  if (totalA !== totalB) return totalA - totalB;
  const streakDiff = Number(b.streak ?? 0) - Number(a.streak ?? 0);
  if (streakDiff !== 0) return streakDiff;
  return String(a.pseudo ?? "").localeCompare(String(b.pseudo ?? ""), "fr");
}

/**
 * Calcule le classement avec rangs gérant les égalités (ex. 1, 1, 3).
 */
export function computeLeaderboard(players) {
  const sorted = [...players].sort(comparePlayersForRanking);
  const result = [];
  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i];
    let rank = i + 1;
    if (i > 0) {
      const prev = result[i - 1];
      const sameElim = Boolean(prev.eliminated) === Boolean(p.eliminated);
      const sameScore = Number(prev.score ?? 0) === Number(p.score ?? 0);
      if (sameElim && sameScore) {
        rank = prev.rank;
      }
    }
    result.push({ ...p, rank });
  }
  return result;
}

export function computeTeamStandings(players) {
  const buckets = new Map();
  for (const p of players) {
    const team = p.team || "Sans équipe";
    if (!buckets.has(team)) {
      buckets.set(team, { team, members: 0, totalScore: 0, totalAvgMs: 0, avgCount: 0 });
    }
    const entry = buckets.get(team);
    entry.members += 1;
    entry.totalScore += Number(p.score ?? 0);
    if ((p.answersCount ?? 0) > 0) {
      entry.totalAvgMs += Number(p.avgResponseMs ?? 0);
      entry.avgCount += 1;
    }
  }
  return [...buckets.values()]
    .map((e) => ({
      team: e.team,
      members: e.members,
      averageScore: e.members > 0 ? Math.round(e.totalScore / e.members) : 0,
      totalScore: e.totalScore,
      avgResponseMs: e.avgCount > 0 ? Math.round(e.totalAvgMs / e.avgCount) : Number.MAX_SAFE_INTEGER
    }))
    .sort((a, b) => {
      if (b.averageScore !== a.averageScore) return b.averageScore - a.averageScore;
      return a.avgResponseMs - b.avgResponseMs;
    });
}
