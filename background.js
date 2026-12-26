"use strict";

importScripts("config.local.js");

const OMDB_API_KEY = globalThis.NETFLIX_OMDB_API_KEY || "";
const CACHE_DAYS = 14;
const pending = new Map();

function normalizedTitle(title) {
  return title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function storageGet(key) {
  return new Promise((resolve) =>
    chrome.storage.local.get(key, (value) => resolve(value[key])),
  );
}

function storageSet(key, value) {
  return new Promise((resolve) =>
    chrome.storage.local.set({ [key]: value }, resolve),
  );
}

async function lookup(title, year, mediaType) {
  const cacheKey = `imdb:${mediaType}:${normalizedTitle(title)}:${year || ""}`;
  const cached = await storageGet(cacheKey);

  if (cached && Date.now() - cached.at < CACHE_DAYS * 86400000) {
    return cached.result;
  }

  if (pending.has(cacheKey)) {
    return pending.get(cacheKey);
  }

  const task = (async () => {
    const params = new URLSearchParams({
      apikey: OMDB_API_KEY,
      t: title,
      type: mediaType,
      plot: "short",
    });

    if (year) {
      params.set("y", year);
    }

    const response = await fetch(`https://www.omdbapi.com/?${params}`);

    if (!response.ok) {
      throw new Error(`OMDb request failed (${response.status})`);
    }

    const data = await response.json();

    if (data.Response === "False") {
      if (/invalid api key|request limit/i.test(data.Error || "")) {
        throw new Error(data.Error);
      }

      const result = { score: null };

      await storageSet(cacheKey, { at: Date.now(), result });

      return result;
    }

    if (
      (data.Type && data.Type !== mediaType) ||
      normalizedTitle(data.Title || "") !== normalizedTitle(title) ||
      (year && data.Year && !data.Year.startsWith(year))
    ) {
      const result = { score: null };

      await storageSet(cacheKey, { at: Date.now(), result });

      return result;
    }

    const value = data.imdbRating;
    const numericScore = Number(value);
    const result = {
      score:
        value &&
        value !== "N/A" &&
        Number.isFinite(numericScore) &&
        numericScore >= 0 &&
        numericScore <= 10
          ? numericScore.toFixed(1)
          : null,
      imdbUrl: /^tt\d{7,10}$/.test(data.imdbID || "")
        ? `https://www.imdb.com/title/${data.imdbID}/`
        : null,
      votes: data.imdbVotes && data.imdbVotes !== "N/A" ? data.imdbVotes : null,
    };

    await storageSet(cacheKey, { at: Date.now(), result });

    return result;
  })();

  pending.set(cacheKey, task);

  try {
    return await task;
  } finally {
    pending.delete(cacheKey);
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const page = sender.url || sender.tab?.url || "";

  if (
    message?.type !== "lookupRating" ||
    !page.startsWith("https://www.netflix.com/")
  ) {
    return;
  }

  const mediaType = message.mediaType;

  if (mediaType !== "movie" && mediaType !== "series") {
    sendResponse({ score: null });
    return;
  }

  if (!OMDB_API_KEY) {
    sendResponse({
      error:
        "Add your OMDb API key in config.local.js and reload the extension.",
    });
    return;
  }

  const title = typeof message.title === "string" ? message.title.trim() : "";
  const year = typeof message.year === "string" ? message.year : "";

  if (
    !normalizedTitle(title) ||
    title.length > 150 ||
    (year && !/^(19|20)\d{2}$/.test(year))
  ) {
    sendResponse({ error: "Invalid title." });
    return;
  }

  lookup(title, year, mediaType)
    .then(sendResponse)
    .catch((error) =>
      sendResponse({ error: error.message || "OMDb request failed." }),
    );

  return true;
});
