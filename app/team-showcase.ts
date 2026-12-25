import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

// The original roster remains available for reduced motion, deep links and no JS.
export function showcase(grid: HTMLElement, signal: AbortSignal) {
  const cards = Array.from(grid.querySelectorAll<HTMLElement>(":scope > .profile"));
  if (cards.length < 2 || signal.aborted) return;
  gsap.registerPlugin(ScrollTrigger);
  const desktop = matchMedia("(min-width: 961px) and (min-height: 620px)");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const track = document.createElement("div");
  const stage = document.createElement("div");
  const rail = document.createElement("div");
  track.className = "crew-track";
  stage.className = "crew-stage";
  rail.className = "crew-rail";
  rail.setAttribute("role", "group");
  rail.setAttribute("aria-label", "Student council members");
  const portraits = cards.map((c) => c.firstElementChild as HTMLElement);
  const bios = cards.map((c) => c.lastElementChild as HTMLElement);
  const opts = { signal };
  let trigger: ScrollTrigger | undefined;
  let motion: gsap.core.Timeline | undefined;
  let active = -1;
  let requested = 0;
  let enabled = false;

  const thumbs = cards.map((card, i) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "crew-button";
    button.title = card.querySelector("h3")?.textContent || "Council member";
    button.setAttribute("aria-label", button.title);
    button.setAttribute("aria-controls", card.id);
    const image = card.querySelector("img");
    if (image) {
      const copy = image.cloneNode(false) as HTMLImageElement;
      copy.alt = "";
      button.append(copy);
    } else button.textContent = portraits[i].textContent;
    button.addEventListener("click", () => select(i), opts);
    rail.append(button);
    return button;
  });
  grid.before(track);
  track.append(stage);
  stage.append(rail, grid);

  function mark(i: number, initial: boolean) {
    if (active >= 0 && cards[active].contains(document.activeElement))
      thumbs[i].focus({ preventScroll: true });
    active = i;
    thumbs.forEach((b, j) => {
      b.setAttribute("aria-pressed", String(i === j));
      b.tabIndex = i === j ? 0 : -1;
    });
    const b = thumbs[i];
    const vertical = desktop.matches;
    const size = vertical ? rail.clientHeight : rail.clientWidth;
    const start = vertical ? b.offsetTop : b.offsetLeft;
    const scroll = vertical ? rail.scrollTop : rail.scrollLeft;
    if (start < scroll + 8 || start + b.offsetHeight > scroll + size - 8) {
      const center = start - (size - b.offsetHeight) / 2;
      rail.scrollTo({
        top: vertical ? center : 0,
        left: vertical ? 0 : center,
        behavior: initial ? "instant" : "smooth",
      });
    }
    for (const j of [i, i - 1, i + 1]) {
      const img = cards[j]?.querySelector("img");
      if (img) img.loading = "eager";
    }
  }

  // Finish an in-flight reveal, then go straight to the most recent target.
  // Never leave a half-sized portrait on screen when scrolling stops.
  function change(i: number) {
    requested = i;
    if (active === i) return;
    if (motion) {
      motion.timeScale(2.4);
      return;
    }
    const old = active;
    const sign = i > old ? 1 : -1;
    mark(i, false);
    const out = cards[old],
      incoming = cards[i];
    out.inert = true;
    incoming.hidden = false;
    incoming.inert = false;
    incoming.classList.add("crew-front");
    bios[i].scrollTop = 0;
    const duration = desktop.matches ? 0.5 : 0.36;
    const from = sign > 0 ? "inset(100% 0 0 0 round 18px)" : "inset(0 0 100% 0 round 18px)";
    motion = gsap.timeline({
      defaults: { ease: "power3.out" },
      onComplete: () => {
        out.hidden = true;
        out.inert = false;
        incoming.classList.remove("crew-front");
        clear(old);
        clear(i);
        motion = undefined;
        if (requested !== active) change(requested);
      },
    });
    motion
      .fromTo(
        portraits[i],
        { clipPath: from },
        { clipPath: "inset(0 0 0 0 round 18px)", duration, ease: "power2.inOut" },
        0,
      )
      .to(bios[old], { opacity: 0, y: -10 * sign, duration: duration * 0.32, ease: "power1.in" }, 0)
      .fromTo(
        bios[i],
        { opacity: 0, y: 16 * sign },
        { opacity: 1, y: 0, duration: duration * 0.72 },
        duration * 0.32,
      );
  }

  function clear(i: number) {
    portraits[i].style.removeProperty("clip-path");
    gsap.set(bios[i], { clearProps: "opacity,transform" });
  }
  function select(i: number) {
    if (!enabled || i < 0 || i >= cards.length) return;
    if (trigger) {
      const y = trigger.start + ((trigger.end - trigger.start) * (i + 0.5)) / cards.length;
      window.scrollTo({ top: y, behavior: "instant" });
      ScrollTrigger.update();
    }
    change(i);
  }
  function follow(self: ScrollTrigger) {
    const pos = self.progress * cards.length;
    // Small dead band prevents wheel jitter from oscillating between two profiles.
    if (pos >= requested - 0.055 && pos < requested + 1.055) return;
    change(Math.max(0, Math.min(cards.length - 1, Math.floor(pos))));
  }
  function reset() {
    trigger?.kill();
    trigger = undefined;
    motion?.kill();
    motion = undefined;
    track.style.height = "";
    active = -1;
    cards.forEach((card, i) => {
      card.hidden = false;
      card.inert = false;
      card.classList.remove("crew-front");
      bios[i].removeAttribute("tabindex");
      clear(i);
    });
  }
  function configure() {
    const current = requested;
    reset();
    enabled = !reduce.matches && !location.hash.startsWith("#person-");
    track.classList.toggle("is-showcase", enabled);
    track.classList.toggle("is-pinned", enabled && desktop.matches);
    rail.hidden = !enabled;
    if (!enabled) {
      if (location.hash.startsWith("#person-"))
        document
          .getElementById(location.hash.slice(1))
          ?.scrollIntoView({ block: "center", behavior: "instant" });
      return;
    }
    cards.forEach((card, i) => {
      card.hidden = i !== current;
    });
    mark(current, true);
    if (desktop.matches) {
      for (const bio of bios) bio.tabIndex = 0;
      track.style.height = "calc(100svh + " + Math.min(cards.length * 54, 1400) + "svh)";
      trigger = ScrollTrigger.create({
        trigger: track,
        start: "top top",
        end: "bottom bottom",
        onUpdate: follow,
        onRefresh: follow,
      });
      follow(trigger);
    }
  }
  window.addEventListener("hashchange", configure, opts);
  desktop.addEventListener("change", configure, opts);
  reduce.addEventListener("change", configure, opts);
  stage.addEventListener(
    "keydown",
    (e) => {
      if (!enabled || e.altKey || e.ctrlKey || e.metaKey) return;
      const target =
        e.key === "ArrowRight" || (e.key === "ArrowDown" && rail.contains(document.activeElement))
          ? requested + 1
          : e.key === "ArrowLeft" || (e.key === "ArrowUp" && rail.contains(document.activeElement))
            ? requested - 1
            : e.key === "Home"
              ? 0
              : e.key === "End"
                ? cards.length - 1
                : null;
      if (target === null) return;
      e.preventDefault();
      select(target);
      thumbs[requested].focus({ preventScroll: true });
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
      if (!start || trigger || !enabled) return;
      const dx = e.changedTouches[0].clientX - start.clientX;
      const dy = e.changedTouches[0].clientY - start.clientY;
      if (Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(dy)) select(requested + (dx < 0 ? 1 : -1));
      start = undefined;
    },
    { signal, passive: true },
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
}
