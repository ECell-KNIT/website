// Loaded only for allowlisted public routes. Native links, details and forms stay usable without JS.
export function enhancePublic(main: HTMLElement, signal: AbortSignal) {
  const opts = { signal };
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const roster = main.querySelector<HTMLElement>("[data-roster]");
  if (roster)
    void import("./team-showcase")
      .then(({ showcase }) => showcase(roster, signal))
      .catch(() => {
        /* Keep the original grid if the optional chunk cannot load. */
      });
  const header = document.querySelector("header");
  const story = main.querySelector(".story");
  const progress = document.createElement("div");
  progress.className = "story-progress";
  if (story) main.append(progress);
  const events = Array.from(main.querySelectorAll<HTMLElement>(".event-card"));
  let last = window.scrollY,
    frame = 0;
  function update() {
    frame = 0;
    const y = window.scrollY;
    if (header) {
      header.classList.toggle("raised", y > 40);
      if (Math.abs(y - last) > 6 || y < 100) {
        header.classList.toggle(
          "away",
          !reduce.matches && y > 130 && y > last && !header.querySelector(".open,details[open]"),
        );
        last = y;
      }
    }
    if (story) {
      const rect = story.getBoundingClientRect();
      progress.style.transform =
        "scaleX(" + Math.max(0, Math.min(1, (innerHeight - rect.top) / rect.height)) + ")";
    }
    for (const card of events) {
      const r = card.getBoundingClientRect();
      if (r.top < innerHeight && r.bottom > 0)
        card.style.setProperty(
          "--fill",
          Math.min(1, Math.max(0, (innerHeight * 0.65 - r.top) / r.height)).toString(),
        );
    }
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }
  window.addEventListener("scroll", schedule, { signal, passive: true });
  window.addEventListener("resize", schedule, opts);
  reduce.addEventListener("change", () => header?.classList.remove("away"), opts);
  update();
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        const el = entry.target as HTMLElement;
        if (reduce.matches || location.hash || el.matches(":focus-within")) continue;
        el.classList.add("arrive");
        if (el.matches(".impact")) {
          for (const value of el.querySelectorAll("strong")) {
            const final = value.textContent || "";
            if (!/^[1-9]\d{0,6}$/.test(final)) continue;
            const t = performance.now();
            const draw = (now: number) => {
              const p = Math.min(1, (now - t) / 850);
              if (p >= 1 || signal.aborted || reduce.matches) {
                value.textContent = final;
                return;
              }
              value.textContent = String(Math.round(Number(final) * (1 - (1 - p) ** 3)));
              requestAnimationFrame(draw);
            };
            requestAnimationFrame(draw);
          }
        }
      }
    },
    { threshold: 0 },
  );
  for (const item of main.querySelectorAll(
    ".launch-card,.about,.impact,.directory,.event-card,.paper,.entry,.event-report-block",
  ))
    observer.observe(item);
  for (const link of main.querySelectorAll<HTMLElement>(".launch-card")) {
    link.addEventListener(
      "pointermove",
      (e) => {
        if (e.pointerType !== "mouse" || reduce.matches) return;
        const r = link.getBoundingClientRect();
        link.style.setProperty("--x", e.clientX - r.left + "px");
        link.style.setProperty("--ypos", e.clientY - r.top + "px");
      },
      opts,
    );
  }
  signal.addEventListener(
    "abort",
    () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      header?.classList.remove("away", "raised");
      progress.remove();
    },
    { once: true },
  );
  for (const gallery of main.querySelectorAll<HTMLElement>(".event-gallery")) lightbox(gallery, signal);
}

function lightbox(gallery: HTMLElement, signal: AbortSignal) {
  const links = Array.from(gallery.querySelectorAll<HTMLAnchorElement>("figure > a"));
  if (!links.length || typeof HTMLDialogElement === "undefined") return;
  const dialog = document.createElement("dialog");
  dialog.className = "event-viewer";
  dialog.setAttribute("aria-label", "Event gallery");
  const image = document.createElement("img"),
    caption = document.createElement("p");
  caption.setAttribute("aria-live", "polite");
  let current = 0;
  function show(i: number) {
    current = (i + links.length) % links.length;
    const link = links[current];
    image.src = link.href;
    image.alt = link.querySelector("img")?.alt || "";
    caption.textContent =
      current +
      1 +
      " / " +
      links.length +
      " · " +
      (link.parentElement?.querySelector("figcaption")?.textContent || image.alt);
  }
  function control(label: string, fn: () => void) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.addEventListener("click", fn, { signal });
    return b;
  }
  dialog.append(
    control("Close ×", () => dialog.close()),
    image,
    caption,
  );
  if (links.length > 1)
    dialog.append(
      control("← Previous", () => show(current - 1)),
      control("Next →", () => show(current + 1)),
    );
  gallery.append(dialog);
  links.forEach((a, i) => {
    a.addEventListener(
      "click",
      (e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        show(i);
        dialog.showModal();
      },
      { signal },
    );
  });
  dialog.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "ArrowRight") show(current + 1);
      if (e.key === "ArrowLeft") show(current - 1);
    },
    { signal },
  );
  let x = 0;
  image.addEventListener(
    "touchstart",
    (e) => {
      x = e.touches[0].clientX;
    },
    { signal, passive: true },
  );
  image.addEventListener(
    "touchend",
    (e) => {
      const delta = e.changedTouches[0].clientX - x;
      if (Math.abs(delta) > 55) show(current + (delta < 0 ? 1 : -1));
    },
    { signal },
  );
  signal.addEventListener("abort", () => dialog.remove(), { once: true });
}
