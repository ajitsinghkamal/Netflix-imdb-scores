(() => {
  "use strict";

  const CARD_SELECTOR =
    ".title-card-container, .title-card, .boxart-container, [data-uia='title-card']";
  const PREVIEW_SELECTOR =
    ".previewModal--wrapper, [data-uia='previewModal--container'], .jawBoneContainer";
  const MAX_LOOKUPS = 100;
  const processed = new WeakMap();
  const processedPreviews = new WeakMap();
  const queue = [];
  let active = 0;
  let lookups = 0;
  let scanScheduled = false;
  let keyError = false;

  function titleFrom(card) {
    const candidates = [
      card.querySelector("img[alt]")?.getAttribute("alt"),
      card.querySelector(".fallback-text, .boxart-text, .title-card-title")
        ?.textContent,
      card.getAttribute("aria-label"),
      card.querySelector("[aria-label]")?.getAttribute("aria-label"),
    ];

    return (
      candidates
        .map((value) => (value || "").trim())
        .find(
          (value) =>
            value.length > 1 && value.length < 150 && !/^netflix$/i.test(value),
        ) || ""
    );
  }

  function yearFrom(card) {
    const value =
      card.querySelector(".year, .videoMetadata--second-line")?.textContent ||
      "";

    return /\b(19\d{2}|20\d{2})\b/.exec(value)?.[1] || "";
  }

  function mediaTypeFrom(element) {
    const info = element.querySelector(
      ".previewModal--info, .previewModal--detailsMetadata, .titleCard--metadataWrapper",
    );

    const explicit = element.querySelector(
      "[data-uia='video-type'], .videoMetadata--container-container, .previewModal--detailsMetadata-info",
    );

    const typeLabel = [...(info?.querySelectorAll("span, div") || [])]
      .filter((node) => !node.children.length)
      .map((node) => node.textContent.trim())
      .find((value) =>
        /^(film|movie|series|tv show|limited series)$/i.test(value),
      );

    if (typeLabel) {
      return /^(film|movie)$/i.test(typeLabel) ? "movie" : "series";
    }

    const text = `${explicit?.textContent || ""} ${(
      info?.textContent || ""
    ).slice(0, 120)}`.trim();

    if (
      /\b(series|season|seasons|episode|episodes|tv show|limited series)\b/i.test(
        text,
      )
    ) {
      return "series";
    }

    if (/\b(film|movie)\b/i.test(text)) {
      return "movie";
    }

    return "unknown";
  }

  function videoIdFrom(element) {
    const direct =
      element.getAttribute("data-videoid") ||
      element.getAttribute("data-video-id") ||
      element
        .querySelector("[data-videoid], [data-video-id]")
        ?.getAttribute("data-videoid") ||
      element.querySelector("[data-video-id]")?.getAttribute("data-video-id") ||
      "";

    if (/^\d+$/.test(direct)) {
      return direct;
    }

    const href =
      element
        .querySelector("a[href*='/watch/'], a[href*='/title/']")
        ?.getAttribute("href") || "";

    return /\/(?:watch|title)\/(\d+)/.exec(href)?.[1] || "";
  }

  function titleFromPreview(preview) {
    const image = preview.querySelector(
      ".previewModal--boxart[alt], .playerModel--player__storyArt[alt], .previewModal--title img[alt]",
    );

    const direct =
      image?.getAttribute("alt")?.trim() ||
      preview
        .querySelector("[data-uia='video-title'], .fallback-text-title")
        ?.textContent?.trim() ||
      "";

    if (direct && direct.length < 150) {
      return direct;
    }

    const videoId = videoIdFrom(preview);

    if (videoId) {
      for (const card of document.querySelectorAll(CARD_SELECTOR)) {
        if (videoIdFrom(card) === videoId) {
          const title = titleFrom(card);

          if (title) {
            return title;
          }
        }
      }
    }

    return (preview.getAttribute("aria-label") || "").trim();
  }

  function showBadgeValue(badge, value, mode = "ready") {
    if (mode === "key" || mode === "error") {
      badge.textContent = mode === "key" ? "?" : "!";
      return;
    }

    if (mode === "prompt") {
      badge.textContent = "★";
      return;
    }

    if (mode === "missing") {
      const star = document.createElement("span");

      star.className = "codex-imdb-star codex-imdb-star--crossed";
      star.textContent = "★";
      badge.replaceChildren(star);

      return;
    }

    if (mode === "ready" && badge.dataset.preview === "true") {
      const star = document.createElement("span");

      star.className = "codex-imdb-star";
      star.textContent = "★";

      const number = document.createElement("span");

      number.textContent = value;
      badge.replaceChildren(star, number);
    } else {
      badge.textContent = mode === "ready" ? `★ ${value}` : value;
    }
  }

  function previewControlHost(preview) {
    const controls = preview.querySelector(
      ".previewModal--info .buttonControls--container, .previewModal--detailsMetadata .buttonControls--container, .buttonControls--container, .previewModal--buttons, [data-uia='previewModal--buttons']",
    );

    if (controls) {
      preview.querySelector(".codex-imdb-fallback-row")?.remove();
      return controls;
    }

    const info = preview.querySelector(
      ".previewModal--info, .previewModal--detailsMetadata",
    );

    if (!info) {
      return null;
    }

    let fallback = info.querySelector(":scope > .codex-imdb-fallback-row");

    if (!fallback) {
      fallback = document.createElement("div");
      fallback.className = "codex-imdb-fallback-row";
      info.prepend(fallback);
    }

    return fallback;
  }

  function addBadge(host, title, year, isPreview, mediaType) {
    if (getComputedStyle(host).position === "static") {
      host.style.position = "relative";
    }

    const badge = document.createElement("a");

    badge.className = "codex-imdb-badge";
    badge.dataset.preview = String(isPreview);
    badge.dataset.mediaType = mediaType;
    badge.dataset.state = title ? "idle" : "missing";

    showBadgeValue(
      badge,
      "…",
      title ? (mediaType === "series" ? "prompt" : "loading") : "missing",
    );

    badge.dataset.title = title;
    badge.dataset.year = year;
    badge.title = title
      ? mediaType === "series"
        ? `Click to fetch IMDb rating for ${title} via OMDb.`
        : `Looking up IMDb rating for ${title} via OMDb.`
      : "Netflix has not exposed a readable title for this preview yet.";
    badge.target = "_blank";
    badge.rel = "noopener noreferrer";

    badge.addEventListener("click", (event) => {
      if (!badge.href) {
        event.preventDefault();
        if (
          badge.dataset.mediaType === "series" &&
          badge.dataset.state === "idle" &&
          badge.dataset.title
        ) {
          enqueueBadge(badge, true);
        }
      }

      event.stopPropagation();
    });

    const expand = isPreview
      ? host.querySelector(
          ".previewModal--expandButton, [data-uia*='expand'], [aria-label*='More info' i]",
        )
      : null;

    let direct = expand;

    while (direct?.parentElement && direct.parentElement !== host) {
      direct = direct.parentElement;
    }

    if (direct?.parentElement === host) {
      host.insertBefore(badge, direct);
    } else {
      host.append(badge);
    }

    return badge;
  }

  function enqueueBadge(badge, first = false) {
    if (!badge.isConnected || badge.dataset.requested === "true") {
      return;
    }

    badge.dataset.requested = "true";
    badge.dataset.state = "loading";
    showBadgeValue(badge, "…", "loading");

    const item = {
      badge,
      title: badge.dataset.title,
      year: badge.dataset.year,
      mediaType: badge.dataset.mediaType,
    };

    if (first) {
      queue.unshift(item);
    } else {
      queue.push(item);
    }

    runQueue();
  }

  function runQueue() {
    while (!keyError && active < 2 && queue.length && lookups < MAX_LOOKUPS) {
      const { badge, title, year, mediaType } = queue.shift();

      if (!badge.isConnected) {
        continue;
      }

      active++;
      lookups++;

      chrome.runtime.sendMessage(
        {
          type: "lookupRating",
          mediaType,
          title,
          year,
        },
        (reply) => {
          active--;

          if (badge.isConnected) {
            const error = reply?.error || chrome.runtime.lastError?.message;

            if (error) {
              showBadgeValue(
                badge,
                "",
                /api key/i.test(error) ? "key" : "error",
              );
              badge.title = error;
              badge.dataset.state = "missing";

              if (/api key/i.test(error)) {
                keyError = true;
              }
            } else if (reply?.score) {
              showBadgeValue(badge, reply.score);
              badge.title = `IMDb rating ${reply.score} out of 10 via OMDb for ${title}${
                reply.votes ? ` · ${reply.votes} votes` : ""
              }. Click to verify.`;
              badge.dataset.state = "ready";
              badge.href =
                reply.imdbUrl ||
                `https://www.imdb.com/find/?q=${encodeURIComponent(title)}`;
            } else {
              showBadgeValue(badge, "", "missing");
              badge.title = `No verified IMDb rating found in OMDb for ${title}.`;
              badge.dataset.state = "missing";
            }
          }

          runQueue();
        },
      );
    }

    if (keyError) {
      for (const { badge } of queue.splice(0)) {
        if (badge.isConnected) {
          showBadgeValue(badge, "", "key");
          badge.title =
            "Add your OMDb API key to config.local.js and reload the extension.";
          badge.dataset.state = "missing";
        }
      }
    }

    if (lookups >= MAX_LOOKUPS) {
      for (const { badge } of queue.splice(0)) {
        if (badge.isConnected) {
          showBadgeValue(badge, "", "error");
          badge.title = "Refresh the page to look up more titles.";
          badge.dataset.state = "missing";
        }
      }
    }
  }

  const visible = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) {
          continue;
        }

        visible.unobserve(entry.target);
        const badge = entry.target.querySelector(":scope > .codex-imdb-badge");

        if (badge) {
          enqueueBadge(badge);
        }
      }
    },
    { rootMargin: "250px" },
  );

  function scan() {
    scanScheduled = false;

    for (const preview of document.querySelectorAll(PREVIEW_SELECTOR)) {
      if (preview.parentElement?.closest(PREVIEW_SELECTOR)) {
        continue;
      }

      const mediaType = mediaTypeFrom(preview);

      if (mediaType === "unknown") {
        for (const oldBadge of preview.querySelectorAll(
          ".codex-imdb-badge[data-preview='true']",
        )) {
          oldBadge.remove();
        }

        processedPreviews.delete(preview);
        continue;
      }

      const title = titleFromPreview(preview);
      const host = previewControlHost(preview);

      if (!host) {
        continue;
      }

      const identity = `${mediaType}:${title || "<missing>"}`;

      if (
        processedPreviews.get(preview) === identity &&
        host.querySelector(":scope > .codex-imdb-badge")
      ) {
        continue;
      }

      processedPreviews.set(preview, identity);

      for (const oldBadge of preview.querySelectorAll(
        ".codex-imdb-badge[data-preview='true']",
      )) {
        oldBadge.remove();
      }

      const badge = addBadge(host, title, yearFrom(preview), true, mediaType);

      if (title && mediaType === "movie") {
        enqueueBadge(badge, true);
      }
    }

    for (const card of document.querySelectorAll(CARD_SELECTOR)) {
      if (card.parentElement?.closest(CARD_SELECTOR)) {
        continue;
      }

      const mediaType = mediaTypeFrom(card);

      if (mediaType === "unknown") {
        visible.unobserve(card);
        card.querySelector(":scope > .codex-imdb-badge")?.remove();
        processed.delete(card);
        continue;
      }

      const title = titleFrom(card);

      if (!title) {
        continue;
      }

      const identity = `${mediaType}:${title}`;

      if (processed.get(card) === identity) {
        continue;
      }

      visible.unobserve(card);
      card.querySelector(":scope > .codex-imdb-badge")?.remove();
      processed.set(card, identity);
      addBadge(card, title, yearFrom(card), false, mediaType);

      if (mediaType === "movie") {
        visible.observe(card);
      }
    }
  }

  function scheduleScan() {
    if (scanScheduled) {
      return;
    }

    scanScheduled = true;
    requestAnimationFrame(scan);
  }

  new MutationObserver(scheduleScan).observe(document.documentElement, {
    childList: true,
    attributes: true,
    attributeFilter: ["alt", "aria-label", "data-videoid", "data-video-id"],
    subtree: true,
  });

  window.addEventListener("popstate", scheduleScan);

  scheduleScan();
})();
