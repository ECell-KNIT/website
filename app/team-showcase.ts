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
  const alumni = grid.dataset.roster === "alumni";
  rail.setAttribute("aria-label", alumni ? "Alumni" : "Student council members");
  const portraits = cards.map((c) => c.firstElementChild as HTMLElement);
  const bios = cards.map((c) => c.lastElementChild as HTMLElement);
  const opts = { signal };
  let trigger: ScrollTrigger | undefined;
  let motion:
    | { from: number; to: number; tween: gsap.core.Tween; settle: (i: number) => void }
    | undefined;
  let entrance: gsap.core.Tween | undefined;
  let requestId = 0;
  let active = -1;
  let requested = 0;
  let enabled = false;

  const thumbs = cards.map((card, i) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "crew-button";
    button.title = card.querySelector("h3")?.textContent || (alumni ? "Alumni" : "Council member");
    button.setAttribute("aria-label", button.title);
    button.setAttribute("aria-controls", card.id);
    const image = card.querySelector("img");
    if (image) {
      const copy = image.cloneNode(false) as HTMLImageElement;
      copy.alt = "";
      button.append(copy);
    } else if (alumni) {
      const initials = document.createElement("b");
      initials.textContent = portraits[i].textContent;
      button.append(initials);
    } else button.textContent = portraits[i].textContent;
    if (alumni) {
      const label = document.createElement("span");
      label.textContent = button.title.split(/\s+/)[0];
      button.append(label);
    }
    button.addEventListener("click", () => select(i), opts);
    rail.append(button);
    return button;
  });
  grid.before(track);
  track.append(stage);
  const bar = document.createElement("div");
  const count = document.createElement("span");
  function stepButton(delta: number) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "alumni-step";
    button.textContent = delta < 0 ? "←" : "→";
    button.setAttribute("aria-label", delta < 0 ? "Previous alumni profile" : "Next alumni profile");
    button.addEventListener(
      "click",
      () => select((requested + delta + cards.length) % cards.length),
      opts,
    );
    return button;
  }
  if (alumni) {
    track.classList.add("alumni-track");
    bar.className = "alumni-bar";
    count.setAttribute("role", "status");
    count.setAttribute("aria-atomic", "true");
    bar.append(rail, count, stepButton(-1), stepButton(1));
    stage.append(bar, grid);
  } else stage.append(rail, grid);

  function mark(i: number, initial: boolean) {
    if (active >= 0 && cards[active].contains(document.activeElement))
      thumbs[i].focus({ preventScroll: true });
    active = i;
    thumbs.forEach((b, j) => {
      b.setAttribute("aria-pressed", String(i === j));
      b.tabIndex = i === j ? 0 : -1;
    });
    const b = thumbs[i];
    if (alumni) {
      count.textContent = String(i + 1).padStart(2, "0") + " / " + String(cards.length).padStart(2, "0");
      count.setAttribute("aria-label", thumbs[i].title + ", " + (i + 1) + " of " + cards.length);
    }
    const vertical = !alumni && desktop.matches;
    const extent = vertical ? b.offsetHeight : b.offsetWidth;
    const size = vertical ? rail.clientHeight : rail.clientWidth;
    const start = vertical ? b.offsetTop : b.offsetLeft;
    const scroll = vertical ? rail.scrollTop : rail.scrollLeft;
    if (start < scroll + 8 || start + extent > scroll + size - 8) {
      const center = start - (size - extent) / 2;
      rail.scrollTo({
        top: vertical ? center : 0,
        left: vertical ? 0 : center,
        behavior: initial ? "instant" : "smooth",
      });
    }
    for (const j of [i, i - 1, i + 1, i - 2, i + 2]) {
      const img = cards[j]?.querySelector("img");
      if (img) img.loading = "eager";
    }
  }

  // Slide a complete article. Both columns inherit the exact same position,
  // opacity and clock, including when the user reverses mid-transition.
  function slide(from: number, to: number) {
    const forward = to > from ? 1 : -1;
    const vertical = desktop.matches;
    const a = cards[from];
    const b = cards[to];
    mark(to, false);
    a.inert = true;
    b.inert = false;
    b.hidden = false;
    bios[to].scrollTop = 0;
    grid.classList.add("crew-moving");
    const startHeight = vertical ? 0 : a.offsetHeight;
    const endHeight = vertical ? 0 : b.offsetHeight;
    const state = { progress: 0 };
    function place(card: HTMLElement, offset: number) {
      const distance = Math.abs(offset);
      if (alumni && vertical) {
        card.style.transform = "translateY(" + offset * 24 + "px)";
        card.style.opacity = String(Math.max(0, 1 - 2 * distance));
        return;
      }
      // Ease into the space above/below the active row as it recedes.
      // The two rows stay separated even at the maximum bio height.
      const axis = vertical ? "0," + offset * (72 - 12 * distance) + "%" : offset * 105 + "%,0";
      const scale = 1 - distance * (vertical ? 0.74 : 0.055);
      card.style.transform = "translate3d(" + axis + ",0) scale(" + scale + ")";
      card.style.opacity = String(1 - distance * distance);
    }
    function draw() {
      const p = state.progress;
      place(a, -forward * p);
      place(b, forward * (1 - p));
      // Keep the mobile paragraph below the portrait, even for very different bios.
      if (!vertical) grid.style.height = startHeight + (endHeight - startHeight) * p + "px";
    }
    function settle(i: number) {
      for (const j of [from, to]) {
        cards[j].hidden = j !== i;
        cards[j].inert = false;
        clear(j);
      }
      grid.classList.remove("crew-moving");
      grid.style.removeProperty("height");
      motion = undefined;
      if (active !== i) mark(i, false);
      if (requested !== i) change(requested);
    }
    draw();
    const tween = gsap.to(state, {
      progress: 1,
      duration: alumni ? 0.44 : vertical ? 0.84 : 0.62,
      ease: "sine.inOut",
      onUpdate: draw,
      onComplete: () => settle(to),
      onReverseComplete: () => settle(from),
    });
    motion = { from, to, tween, settle };
  }

  function change(i: number) {
    requested = i;
    const id = ++requestId;
    if (motion) {
      const back = i === motion.from;
      if (back || i === motion.to) {
        mark(i, false);
        cards[motion.from].inert = !back;
        cards[motion.to].inert = back;
        if (back && motion.tween.progress() === 0) {
          motion.tween.kill();
          motion.settle(i);
        } else motion.tween.reversed(back);
      }
      // Coalesce fast input without speeding up the current transition.
      return;
    }
    if (i === active) return;
    const image = portraits[i].querySelector("img");
    const begin = () => {
      if (id === requestId && enabled && !signal.aborted) slide(active, i);
    };
    // Keep the previous pair intact until the incoming photo is ready to paint.
    if (image?.src && typeof image.decode === "function") {
      image.loading = "eager";
      void image.decode().then(begin, begin);
    } else begin();
  }

  function clear(i: number) {
    cards[i].style.removeProperty("transform");
    cards[i].style.removeProperty("opacity");
  }
  function select(i: number) {
    if (!enabled || i < 0 || i >= cards.length) return;
    if (trigger && !(alumni && i === requested)) {
      const y = trigger.start + ((trigger.end - trigger.start) * (i + 0.5)) / cards.length;
      window.scrollTo({ top: y, behavior: "instant" });
      ScrollTrigger.update();
    }
    if (requested !== i) change(i);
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
    requestId++;
    entrance?.kill();
    entrance = undefined;
    grid.classList.remove("crew-moving");
    grid.style.removeProperty("height");
    grid.style.removeProperty("opacity");
    grid.style.removeProperty("transform");
    motion?.tween.kill();
    motion = undefined;
    track.style.height = "";
    active = -1;
    cards.forEach((card, i) => {
      card.hidden = false;
      card.inert = false;
      bios[i].removeAttribute("tabindex");
      clear(i);
    });
  }
  let revealed = false;
  const reveal = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting || !enabled || revealed) return;
    revealed = true;
    reveal.disconnect();
    entrance = gsap.fromTo(
      grid,
      { y: 58, opacity: 0.32 },
      {
        y: 0,
        opacity: 1,
        duration: 0.78,
        ease: "power2.out",
        clearProps: "opacity,transform",
      },
    );
  });
  function configure() {
    const current = requested;
    reset();
    enabled = !reduce.matches && !location.hash.startsWith("#person-");
    track.classList.toggle("is-showcase", enabled);
    track.classList.toggle("is-pinned", enabled && desktop.matches);
    rail.hidden = !enabled;
    bar.hidden = !enabled;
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
    if (!revealed) reveal.observe(grid);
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
      reveal.disconnect();
      reset();
      track.replaceWith(grid);
    },
    { once: true },
  );
  configure();
}
