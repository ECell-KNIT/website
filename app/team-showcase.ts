import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

// Keep the server-rendered profiles, IDs and image links as the single source of truth.
export function showcase(grid: HTMLElement, signal: AbortSignal) {
  const cards = Array.from(grid.querySelectorAll<HTMLElement>(":scope > .profile"));
  if (cards.length < 2 || signal.aborted) return;
  gsap.registerPlugin(ScrollTrigger);
  const node = (cls: string) => {
    const el = document.createElement("div");
    el.className = cls;
    return el;
  };
  const track = node("crew-track");
  const stage = node("crew-stage");
  const rail = node("crew-rail");
  const controls = node("crew-controls");
  const status = node("crew-status");
  status.setAttribute("role", "status");
  const index = node("crew-index");
  index.setAttribute("aria-hidden", "true");
  const desktop = matchMedia("(min-width: 961px) and (min-height: 620px)");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let trigger: ScrollTrigger | undefined;
  let active = -1;
  let all = !!location.hash || reduce.matches;
  const opts = { signal };
  const pad = (n: number) => String(n).padStart(2, "0");
  const button = (text: string, label: string, fn: () => void) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "crew-button";
    b.textContent = text;
    b.setAttribute("aria-label", label);
    b.addEventListener("click", fn, opts);
    return b;
  };
  const prev = button("←", "Previous member", () => select(active - 1));
  const next = button("→", "Next member", () => select(active + 1));
  const toggle = button("View all", "View all members", () => {
    all = !all;
    configure();
    stage.scrollIntoView({ block: "start", behavior: "instant" });
  });
  const skip = button("Skip ↓", "Skip showcase", () => {
    const target = document.querySelector<HTMLElement>(".ec-footer a");
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "center", behavior: "instant" });
  });
  const portraits = cards.map((c) => c.firstElementChild as HTMLElement);
  const bios = cards.map((c) => c.lastElementChild as HTMLElement);
  const thumbs = cards.map((card, i) => {
    const name = card.querySelector("h3")?.textContent || pad(i + 1);
    const b = button("", name, () => select(i));
    b.title = name;
    const img = card.querySelector("img");
    if (img) {
      const copy = img.cloneNode(false) as HTMLImageElement;
      copy.alt = "";
      b.append(copy);
    } else b.textContent = portraits[i].textContent;
    rail.append(b);
    return b;
  });
  grid.before(track);
  track.append(stage);
  controls.append(prev, status, next, toggle, skip);
  stage.append(controls, rail, grid, index);

  function select(i: number) {
    if (all || i < 0 || i >= cards.length) return;
    if (trigger) {
      const y = trigger.start + (trigger.end - trigger.start) * ((i + 0.5) / cards.length);
      window.scrollTo({ top: y, behavior: "instant" });
      ScrollTrigger.update();
    } else {
      render(i + 0.5);
      if (
        stage.getBoundingClientRect().top < 0 ||
        stage.getBoundingClientRect().top > innerHeight * 0.35
      )
        stage.scrollIntoView({ block: "start", behavior: "instant" });
      if (!reduce.matches) cards[i].animate([{ opacity: 0.65 }, { opacity: 1 }], { duration: 200 });
    }
  }

  // Interpolate between the actual rail and portrait bounds. No copied profiles.
  function render(position: number, entering = false) {
    const i = Math.max(0, Math.min(cards.length - 1, Math.floor(position)));
    const photo = portraits[i],
      bio = bios[i];
    if (i !== active) {
      if (active >= 0 && cards[active].contains(document.activeElement))
        toggle.focus({ preventScroll: true });
      active = i;
      prev.setAttribute("aria-disabled", String(i === 0));
      next.setAttribute("aria-disabled", String(i === cards.length - 1));
      cards.forEach((card, j) => {
        card.hidden = j !== i;
        thumbs[j].setAttribute("aria-pressed", String(i === j));
      });
      status.textContent = pad(i + 1) + " / " + pad(cards.length);
      index.textContent = pad(i + 1);
      const image = photo.querySelector("img");
      if (image) image.loading = "eager";
      bio.scrollTop = 0;
      const thumb = thumbs[i];
      rail.scrollTop = thumb.offsetTop - (rail.clientHeight - thumb.offsetHeight) / 2;
      rail.scrollLeft = thumb.offsetLeft - (rail.clientWidth - thumb.offsetWidth) / 2;
    }
    const phase = position - i;
    const distance = Math.min(i === 0 && !entering ? 1 : phase, i === cards.length - 1 ? 1 : 1 - phase);
    const open = gsap.parseEase("power1.out")(Math.min(1, Math.max(0, distance / 0.27)));
    if (open < 1) {
      const small = thumbs[i].getBoundingClientRect();
      const box = cards[i].getBoundingClientRect();
      const k = 1 - open;
      const dx = small.left + small.width / 2 - box.left - photo.offsetWidth / 2;
      const dy = small.top + small.height / 2 - box.top - box.height / 2;
      photo.style.transform =
        "translate(" +
        dx * k +
        "px," +
        dy * k +
        "px) scale(" +
        (open + (k * small.width) / photo.offsetWidth) +
        ")";
    } else photo.style.transform = "";
    photo.style.opacity = String(Math.min(1, open * 4));
    // Keep the name legible even if scrolling stops exactly between portraits.
    bio.style.opacity = String(0.68 + open * 0.32);
    bio.style.transform = open === 1 ? "" : "translateX(" + (1 - open) * 36 + "px)";
  }
  let entrance: ScrollTrigger | undefined;
  function reset() {
    entrance?.kill();
    entrance = undefined;
    trigger?.kill();
    trigger = undefined;
    track.style.height = "";
    active = -1;
    cards.forEach((c, i) => {
      c.hidden = false;
      portraits[i].style.transform = bios[i].style.transform = "";
      portraits[i].style.opacity = bios[i].style.opacity = "";
      bios[i].removeAttribute("tabindex");
    });
  }
  function configure() {
    const current = Math.max(0, active);
    reset();
    track.classList.toggle("is-showcase", !all);
    track.classList.toggle("is-pinned", !all && desktop.matches && !reduce.matches);
    toggle.textContent = all ? "Showcase" : "View all";
    toggle.setAttribute("aria-label", all ? "Showcase" : "View all members");
    if (all) return;
    if (track.classList.contains("is-pinned")) {
      for (const bio of bios) bio.tabIndex = 0;
      track.style.height = "calc(100svh + " + Math.min(cards.length * 62, 1400) + "svh)";
      trigger = ScrollTrigger.create({
        trigger: track,
        start: "top top",
        end: "bottom bottom",
        onUpdate: (self) => render(self.progress * cards.length),
        onRefresh: (self) => render(self.progress * cards.length),
      });
    }
    render(trigger ? trigger.progress * cards.length : current + 0.5);
    if (trigger) {
      entrance = ScrollTrigger.create({
        trigger: track,
        start: "top 75%",
        end: "top 15%",
        onUpdate: (self) => {
          if (!trigger?.progress) render(self.progress * 0.3, true);
        },
      });
      if (!trigger.progress) render(entrance.progress * 0.3, true);
    }
  }
  function restoreGrid() {
    if (location.hash.startsWith("#person-")) {
      all = true;
      configure();
      document
        .getElementById(location.hash.slice(1))
        ?.scrollIntoView({ block: "center", behavior: "instant" });
    }
  }
  window.addEventListener("hashchange", restoreGrid, opts);
  desktop.addEventListener("change", configure, opts);
  reduce.addEventListener(
    "change",
    () => {
      all = reduce.matches;
      configure();
    },
    opts,
  );
  stage.addEventListener(
    "keydown",
    (e) => {
      if (all || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        select(active + (e.key === "ArrowRight" ? 1 : -1));
        thumbs[active]?.focus({ preventScroll: true });
      }
    },
    opts,
  );
  let start: Touch | undefined;
  grid.addEventListener(
    "touchstart",
    (e) => {
      start = e.touches.length === 1 ? e.touches[0] : undefined;
    },
    { signal, passive: true },
  );
  grid.addEventListener(
    "touchend",
    (e) => {
      if (!start || trigger || all) return;
      const dx = e.changedTouches[0].clientX - start.clientX;
      const dy = e.changedTouches[0].clientY - start.clientY;
      if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 2) select(active + (dx < 0 ? 1 : -1));
      start = undefined;
    },
    opts,
  );
  signal.addEventListener(
    "abort",
    () => {
      reset();
      track.replaceWith(grid);
    },
    { once: true },
  );
  configure();
  restoreGrid();
}
