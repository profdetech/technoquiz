export function shuffleArray(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function resolveMediaPath(bankFile, mediaPath) {
  if (!mediaPath || typeof mediaPath !== "string") return null;
  if (/^(https?:\/\/|\/ |\.\/)/i.test(mediaPath)) {
    return mediaPath.replace(/^\.\//, "");
  }
  const baseDir = bankFile.includes("/")
    ? bankFile.slice(0, bankFile.lastIndexOf("/") + 1)
    : "";
  return `${baseDir}${mediaPath}`;
}

export async function loadManifest(manifestUrl = "data/manifest.json") {
  const sep = manifestUrl.includes("?") ? "&" : "?";
  const url = `${manifestUrl}${sep}v=${Date.now()}`;
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Impossible de charger le manifeste (${res.status}).`);
  }
  const data = await res.json();
  if (!Array.isArray(data.banks)) {
    throw new Error("Format de manifest.json invalide : 'banks' manquant.");
  }
  return data.banks;
}

export async function loadBanks(bankEntries) {
  const tasks = bankEntries.map(async (entry) => {
    const sep = entry.file.includes("?") ? "&" : "?";
    const url = `${entry.file}${sep}v=${Date.now()}`;
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const json = await res.json();
    if (!Array.isArray(json.questions)) {
      throw new Error("Champ 'questions' manquant ou invalide.");
    }

    const bankId = json.bankId || entry.id;
    const defaultTimerSec = Number(json.defaultTimerSec) || 25;
    const defaultPoints = Number(json.defaultPoints) || 1000;

    const questions = json.questions.map((q, idx) => {
      const rawId = q.id ?? `idx-${idx}`;
      const media = resolveMediaPath(entry.file, q.media);
      return {
        ...q,
        id: rawId,
        uid: `${bankId}:${rawId}`,
        sourceBankId: bankId,
        sourceBankTitle: json.title || entry.title || bankId,
        media,
        timerSec: Number(q.timerSec) || defaultTimerSec,
        points: Number(q.points) || defaultPoints
      };
    });

    return {
      bankId,
      title: json.title || entry.title || bankId,
      file: entry.file,
      questions
    };
  });

  const results = await Promise.allSettled(tasks);
  const loaded = [];
  const errors = [];

  results.forEach((result, i) => {
    const entry = bankEntries[i];
    if (result.status === "fulfilled") {
      loaded.push(result.value);
    } else {
      errors.push({
        bankId: entry.id,
        file: entry.file,
        message: result.reason?.message || "Erreur de lecture JSON."
      });
    }
  });

  return { loaded, errors };
}

function filterQuestions(questions, { difficulty = "", tags = [] } = {}) {
  return questions.filter((q) => {
    const okDiff = !difficulty || q.difficulty === difficulty;
    const okTags =
      !Array.isArray(tags) ||
      tags.length === 0 ||
      (Array.isArray(q.tags) && q.tags.some((t) => tags.includes(t)));
    return okDiff && okTags;
  });
}

function shuffleQuestionOptions(question) {
  if (question.type === "qcm_single" && Array.isArray(question.options)) {
    const indexed = question.options.map((text, oldIndex) => ({ text, oldIndex }));
    const shuffled = shuffleArray(indexed);
    return {
      ...question,
      options: shuffled.map((item) => item.text),
      answer: shuffled.findIndex((item) => item.oldIndex === question.answer)
    };
  }

  if (question.type === "qcm_multi" && Array.isArray(question.options) && Array.isArray(question.answer)) {
    const indexed = question.options.map((text, oldIndex) => ({ text, oldIndex }));
    const shuffled = shuffleArray(indexed);
    const oldSet = new Set(question.answer);
    const newAnswer = shuffled
      .map((item, newIndex) => (oldSet.has(item.oldIndex) ? newIndex : -1))
      .filter((idx) => idx !== -1);
    return {
      ...question,
      options: shuffled.map((item) => item.text),
      answer: newAnswer
    };
  }

  return question;
}

export function buildSessionSnapshot(loadedBanks, config = {}) {
  const {
    strategy = "pool",
    quotasByBank = {},
    poolCount = 10,
    difficulty = "",
    tags = [],
    shuffleFinalOrder = true,
    shuffleOptions = true
  } = config;

  const warnings = [];
  let picked = [];

  if (strategy === "quota") {
    for (const bank of loadedBanks) {
      const requested = Number(quotasByBank[bank.bankId] ?? 0);
      if (requested <= 0) continue;

      const filtered = filterQuestions(bank.questions, { difficulty, tags });
      const shuffled = shuffleArray(filtered);

      if (shuffled.length < requested) {
        warnings.push(
          `Banque "${bank.title}" : ${shuffled.length} question(s) disponible(s) pour ${requested} demandée(s).`
        );
      }
      picked.push(...shuffled.slice(0, requested));
    }
  } else {
    const allFiltered = loadedBanks.flatMap((bank) =>
      filterQuestions(bank.questions, { difficulty, tags })
    );
    const shuffled = shuffleArray(allFiltered);
    const target = Math.max(1, Number(poolCount) || shuffled.length);

    if (shuffled.length < target) {
      warnings.push(
        `Pool global : ${shuffled.length} question(s) disponible(s) pour ${target} demandée(s).`
      );
    }
    picked = shuffled.slice(0, target);
  }

  if (shuffleFinalOrder) {
    picked = shuffleArray(picked);
  }

  const questions = picked.map((q, index) => {
    const prepared = shuffleOptions ? shuffleQuestionOptions(q) : { ...q };
    return {
      ...prepared,
      questionIndex: index
    };
  });

  return { questions, warnings };
}
