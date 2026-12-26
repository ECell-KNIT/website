(() => {
  const nav = document.getElementById("nav"),
    menu = document.querySelector(".menu");
  if (menu) {
    const more = nav.querySelector("details.more");
    const dismissMore = (event) => {
      if (more.open && !more.contains(event.target)) more.open = false;
    };
    document.addEventListener("click", dismissMore);
    document.addEventListener("focusin", dismissMore);
    const toggle = (open) => {
      menu.setAttribute("aria-expanded", String(open));
      menu.textContent = open ? "Close ×" : "Menu";
      nav.classList.toggle("open", open);
    };
    menu.onclick = () => toggle(!nav.classList.contains("open"));
    menu.parentElement.classList.add("menu-ready");
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if (more.open) {
        more.open = false;
        more.querySelector("summary").focus();
      } else if (nav.classList.contains("open")) {
        toggle(false);
        menu.focus();
      }
    });
  }
  if (matchMedia("(max-width: 980px)").matches)
    document.querySelector(".council aside details")?.removeAttribute("open");
  for (const [i, el] of [...document.querySelectorAll("textarea[maxlength]")].entries()) {
    const count = document.createElement("small");
    count.id = "count" + i;
    count.className = "character-count";
    el.after(count);
    el.setAttribute("aria-describedby", count.id);
    const sync = () => (count.textContent = el.value.length + " / " + el.maxLength);
    el.addEventListener("input", sync);
    window.addEventListener("pageshow", sync);
    sync();
  }
  for (const form of document.querySelectorAll("form[method=post]")) {
    form.addEventListener("submit", (e) => {
      if (
        form.hasAttribute("aria-busy") ||
        ((form.dataset.confirm || form.querySelector("[name^=remove]:checked,[name=clear]:checked")) &&
          !confirm("Confirm this action? This change may be permanent."))
      ) {
        e.preventDefault();
        return;
      }
      if (form.elements._op?.value.startsWith("admin:export:") || form.elements._op?.value.startsWith("admin:event-export:")) return;
      form.setAttribute("aria-busy", "true");
      for (const btn of form.querySelectorAll("button[type=submit]")) btn.disabled = true;
    });
    window.addEventListener("pageshow", () => {
      form.removeAttribute("aria-busy");
      for (const btn of form.querySelectorAll("button[type=submit]")) btn.disabled = false;
    });
  }
  for (const panel of document.querySelectorAll("[data-new-category]")) {
    const select = panel.form.elements.namedItem("category");
    const input = panel.querySelector('[name="categoryName"]');
    const sync = () => {
      const creating = select.value === "new";
      panel.hidden = panel.disabled = !creating;
      input.required = creating;
      input.setAttribute("aria-required", String(creating));
    };
    select.addEventListener("change", sync);
    window.addEventListener("pageshow", sync);
    sync();
  }
  for (const group of document.querySelectorAll("[data-controller]")) {
    const control = group.querySelector('[name="' + group.dataset.controller + '"]');
    if (!control) continue;
    const sync = () =>
      group.querySelectorAll("[data-condition]").forEach((box) => {
        box.hidden = !box.dataset.condition.split("|").includes(control.value);
        for (const el of box.querySelectorAll("input,textarea,select")) el.disabled = box.hidden;
      });
    control.onchange = sync;
    sync();
  }
  for (const upload of document.querySelectorAll('input[accept^="image"]')) {
    const status = document.createElement("small"),
      preview = new Image();
    preview.alt = "Photo preview";
    preview.hidden = true;
    status.setAttribute("role", "status");
    upload.after(preview, status);
    upload.onchange = () => {
      const f = upload.files[0];
      preview.hidden = true;
      status.textContent = "";
      if (!f) return;
      if (f.size > 5242880 || !/^image\/(png|jpeg|webp)$/.test(f.type)) {
        status.textContent = "Choose a JPEG, PNG or WebP up to 5 MB.";
        return;
      }
      const reader = new FileReader();
      reader.onload = () => (preview.src = reader.result);
      preview.onload = () => {
        preview.hidden = false;
        status.textContent =
          preview.naturalWidth * preview.naturalHeight > 16000000
            ? "Image exceeds 16 megapixels"
            : preview.naturalWidth + " × " + preview.naturalHeight;
      };
      preview.onerror = () => (status.textContent = "Preview unavailable.");
      reader.readAsDataURL(f);
    };
  }
  function syncQuestion(row) {
    const select = row.querySelector("[name=answerType]");
    if (select)
      row.querySelector("[name=choices]").closest(".field").hidden = select.value !== "Single choice";
  }
  for (const builder of document.querySelectorAll("[data-report-builder]")) {
    const list = builder.querySelector("[data-report-list]");
    const add = builder.querySelector("[data-report-add]");
    // A native <template> can lose its content during React hydration.
    // Detach a disabled, hidden fieldset's row like the other repeat editors.
    const source = builder.querySelector("[data-report-template]");
    const template = source?.firstElementChild;
    if (!template) continue;
    source.remove();
    const status = builder.querySelector("[data-report-status]");
    const max = Number(builder.dataset.reportMax);
    const sync = () => {
      const rows = [...list.children];
      add.disabled = rows.length >= max;
      rows.forEach((row, i) => {
        row.querySelector("[data-report-move=up]").disabled = i === 0;
        row.querySelector("[data-report-move=down]").disabled = i === rows.length - 1;
        row.querySelector("[data-report-remove]").disabled = false;
        const type = row.querySelector("[name=reportSectionType]").value;
        const body = row.querySelector("[name=reportSectionBody]");
        const hint = row.querySelector("[data-report-hint]");
        body.rows = type === "stat" ? 2 : 3;
        body.placeholder = type === "stat" ? "e.g. 120 or 20–22" : type === "list" ? "One item per line" : "Write the details here";
        hint.textContent = type === "stat" ? "Short, single-line value (48 characters maximum)." : type === "list" ? "One bullet point per line." : "Plain text; line breaks are preserved.";
      });
    };
    add.addEventListener("click", () => {
      if (list.children.length >= max) return;
      list.append(template.cloneNode(true));
      sync();
      list.lastElementChild.querySelector("[name=reportSectionTitle]").focus();
      status.textContent = "Section added.";
    });
    builder.addEventListener("change", (event) => {
      if (event.target.name === "reportSectionType") sync();
    });
    list.addEventListener("click", (event) => {
      const button = event.target.closest("button");
      const row = button?.closest("[data-report-row]");
      if (!row) return;
      if (button.hasAttribute("data-report-remove")) {
        if (row.querySelector("[name=reportSectionBody]").value.trim() && !confirm("Remove this section from the report?")) return;
        const next = row.nextElementSibling || row.previousElementSibling;
        row.remove();
        sync();
        (next?.querySelector("[name=reportSectionTitle]") || add).focus();
        status.textContent = "Section removed. Save changes to apply.";
      } else if (button.dataset.reportMove) {
        const up = button.dataset.reportMove === "up";
        const adjacent = up ? row.previousElementSibling : row.nextElementSibling;
        if (!adjacent) return;
        if (up) adjacent.before(row);
        else adjacent.after(row);
        sync();
        (button.disabled ? row.querySelector("[name=reportSectionTitle]") : button).focus();
        status.textContent = "Section reordered.";
      }
    });
    window.addEventListener("pageshow", sync);
    sync();
  }
  const templates = new Map();
  for (const group of document.querySelectorAll("[data-repeat]")) {
    const source = group.querySelector("[data-template]");
    templates.set(group, source.firstElementChild);
    source.remove();
    group.querySelector("[data-add]").disabled = false;
  }
  document.querySelectorAll("[data-row]").forEach(syncQuestion);
  document.addEventListener("change", (e) => {
    if (e.target.name === "answerType") syncQuestion(e.target.closest("[data-row]"));
  });
  document.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const r = b.closest("[data-row]");
    if (b.hasAttribute("data-add")) {
      const parent = b.closest("[data-repeat]"),
        list = parent.querySelector("[data-sort]");
      list.append(templates.get(parent).cloneNode(true));
      const added = list.lastElementChild;
      for (const label of added.querySelectorAll("label[for]")) {
        const el = label.querySelector("input,select,textarea");
        if (el) {
          el.id = "added-" + crypto.getRandomValues(new Uint32Array(2)).join("-");
          label.htmlFor = el.id;
        }
      }
      syncQuestion(added);
      added.querySelector("input").focus();
    } else if (b.hasAttribute("data-remove") && confirm("Remove this entry?")) r.remove();
    else if (b.dataset.move) {
      const next = b.dataset.move === "1" ? r.nextElementSibling : r.previousElementSibling;
      if (next) {
        if (b.dataset.move === "1") next.after(r);
        else next.before(r);
        b.focus();
      }
    }
  });
  let dragging;
  document.addEventListener("dragstart", (e) => (dragging = e.target.closest("[data-row]")));
  document.addEventListener("dragover", (e) => {
    const row = e.target.closest("[data-row]");
    if (!dragging || !row || row === dragging || row.parentElement !== dragging.parentElement) return;
    e.preventDefault();
    const rect = row.getBoundingClientRect();
    if (e.clientY < rect.top + rect.height / 2) row.before(dragging);
    else row.after(dragging);
  });
  document.addEventListener("dragend", () => (dragging = null));
})();
