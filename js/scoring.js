export const GAME_MODES = [
  "normal",
  "speed",
  "sudden_death",
  "three_lives",
  "bet",
  "combo",
  "precision",
  "boss",
  "comeback",
  "team",
  "hybrid_streak_speed"
];

function normalizeText(value) {
  if (typeof value !== "string") return "";
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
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
      const ok = Boolean(submittedValue) === Boolean(question.answer);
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
      const num = Number(String(submittedValue).replace(",", "."));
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
      const expectedPairs = Array.isArray(question.pairs) ? question.pairs : [];
      const givenPairs = Array.isArray(submittedValue) ? submittedValue : [];
      if (expectedPairs.length === 0) return { isCorrect: false, accuracy: 0 };
      const key = (p) => `${Number(p.leftIndex ?? p[0])}:${Number(p.rightIndex ?? p[1])}`;
      const expectedSet = new Set(expectedPairs.map(key));
      const givenSet = new Set(givenPairs.map(key));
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

export function computeStreakMultiplier(streak) {
  const s = Math.max(0, Number(streak) || 0);
  return 1 + Math.min(s, 6) * 0.15;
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

  const prevScore = Math.max(0, Number(player?.score ?? 0));
  const prevLives = Math.max(0, Number(player?.lives ?? 3));
  const prevStreak = Math.max(0, Number(player?.streak ?? 0));
  const prevEliminated = Boolean(player?.eliminated);
  const prevCount = Math.max(0, Number(player?.answersCount ?? 0));
  const prevAvgMs = Math.max(0, Number(player?.avgResponseMs ?? 0));

  const hasAnswered = Boolean(answer);
  const elapsedMs = hasAnswered ? Math.max(0, Number(answer.clientElapsedMs ?? timerSec * 1000)) : timerSec * 1000;
  const evalResult = hasAnswered ? evaluateQuestion(question, answer.value) : { isCorrect: false, accuracy: 0 };
  const speedFactor = hasAnswered ? computeSpeedFactor(elapsedMs, timerSec, graceMs) : 0;

  const nextAnswersCount = hasAnswered ? prevCount + 1 : prevCount;
  const nextAvgResponseMs = hasAnswered
    ? Math.round((prevAvgMs * prevCount + elapsedMs) / nextAnswersCount)
    : prevAvgMs;

  if (prevEliminated && !allowPracticeAfterOut) {
    return {
      pointsDelta: 0,
      isCorrect: evalResult.isCorrect,
      accuracy: evalResult.accuracy,
      score: prevScore,
      lives: prevLives,
      streak: 0,
      eliminated: true,
      answersCount: nextAnswersCount,
      avgResponseMs: nextAvgResponseMs
    };
  }

  const nextStreak = evalResult.isCorrect ? prevStreak + 1 : 0;
  const streakMult = computeStreakMultiplier(evalResult.isCorrect ? nextStreak : 0);

  let pointsDelta = 0;
  let nextLives = prevLives;
  let nextEliminated = prevEliminated;

  switch (mode) {
    case "normal":
      pointsDelta = evalResult.isCorrect ? Math.round(basePoints * (0.5 + 0.5 * speedFactor)) : 0;
      break;
    case "speed":
      pointsDelta = evalResult.isCorrect ? Math.round(basePoints * speedFactor) : 0;
      break;
    case "precision":
      pointsDelta = Math.round(basePoints * evalResult.accuracy);
      break;
    case "combo":
      pointsDelta = evalResult.isCorrect ? Math.round(basePoints * streakMult) : 0;
      break;
    case "hybrid_streak_speed":
      pointsDelta = evalResult.isCorrect ? Math.round(basePoints * (0.6 + 0.4 * speedFactor) * streakMult) : 0;
      break;
    case "bet": {
      const rawBet = Number(answer?.betAmount ?? 0);
      const bet = Math.max(0, Math.min(prevScore, Number.isFinite(rawBet) ? rawBet : 0));
      pointsDelta = evalResult.isCorrect ? bet : -bet;
      break;
    }
    case "boss": {
      const qIndex = Number(modeConfig.questionIndex ?? 0);
      const totalQ = Number(modeConfig.totalQuestions ?? 1);
      const bossEveryN = Number(modeConfig.bossEveryN ?? 0);
      const isBoss = qIndex === totalQ - 1 || (bossEveryN > 0 && (qIndex + 1) % bossEveryN === 0);
      const bossMult = isBoss ? Math.max(1, Number(modeConfig.bossMultiplier ?? 2)) : 1;
      pointsDelta = evalResult.isCorrect ? Math.round(basePoints * (0.5 + 0.5 * speedFactor) * bossMult) : 0;
      break;
    }
    case "sudden_death":
      if (evalResult.isCorrect) {
        pointsDelta = Math.round(basePoints * (0.7 + 0.3 * speedFactor));
      } else {
        nextLives = 0;
        nextEliminated = true;
      }
      break;
    case "three_lives":
      if (evalResult.isCorrect) {
        pointsDelta = Math.round(basePoints * (0.7 + 0.3 * speedFactor));
      } else {
        nextLives = Math.max(0, prevLives - 1);
        if (nextLives === 0) nextEliminated = true;
      }
      break;
    case "comeback": {
      const underdogBonus = prevScore === 0 && evalResult.isCorrect ? 1.25 : 1;
      pointsDelta = evalResult.isCorrect ? Math.round(basePoints * (0.5 + 0.5 * speedFactor) * underdogBonus) : 0;
      break;
    }
    case "team":
    default:
      pointsDelta = evalResult.isCorrect ? Math.round(basePoints * (0.5 + 0.5 * speedFactor)) : 0;
      break;
  }

  if (prevEliminated && allowPracticeAfterOut) {
    pointsDelta = 0;
  }

  const nextScore = Math.max(0, prevScore + pointsDelta);

  return {
    pointsDelta,
    isCorrect: evalResult.isCorrect,
    accuracy: evalResult.accuracy,
    score: nextScore,
    lives: nextLives,
    streak: nextStreak,
    eliminated: nextEliminated,
    answersCount: nextAnswersCount,
    avgResponseMs: nextAvgResponseMs
  };
}

export function comparePlayersForRanking(a, b) {
  const elimA = a.eliminated ? 1 : 0;
  const elimB = b.eliminated ? 1 : 0;
  if (elimA !== elimB) return elimA - elimB;
  const scoreDiff = (b.score ?? 0) - (a.score ?? 0);
  if (scoreDiff !== 0) return scoreDiff;
  const avgA = a.answersCount > 0 ? (a.avgResponseMs ?? Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER;
  const avgB = b.answersCount > 0 ? (b.avgResponseMs ?? Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER;
  return avgA - avgB;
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
