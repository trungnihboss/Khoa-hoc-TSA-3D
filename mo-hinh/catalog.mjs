import {models} from "./manifest.mjs";

export const fold = value => value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");
export function filterModels(entries, query, subject) {
  const terms = fold(query).trim().split(/\s+/).filter(Boolean);
  return entries.filter(model => (!subject || model.subjects.includes(subject)) &&
    terms.every(term => fold([model.title, model.topic, model.method].join(" ")).includes(term)));
}

if (typeof document !== "undefined") {
  const search = document.querySelector("input"), subject = document.querySelector("select");
  const recent = document.querySelector("#recent"), results = document.querySelector("#results");
  function cards(container, entries) {
    container.replaceChildren(...entries.map(model => {
      const item = document.createElement("li"), link = document.createElement("a");
      link.href = model.url;
      link.textContent = model.title;
      const detail = document.createElement("div");
      detail.textContent = `${model.subjects.join(" · ")} — ${model.topic}`;
      item.append(link, detail);
      if (model.status === "legacy_unreviewed") {
        const notes = document.createElement("details");
        const summary = document.createElement("summary");
        summary.textContent = "Hướng dẫn, nguồn và giới hạn";
        notes.append(summary);
        for (const field of ["focus", "guide", "source", "limits"]) {
          const note = document.createElement("p");
          note.textContent = model[field];
          notes.append(note);
        }
        item.append(notes);
      }
      return item;
    }));
  }
  function render() {
    recent.hidden = Boolean(search.value.trim() || subject.value);
    const matches = filterModels(models, search.value, subject.value);
    cards(results, matches);
    document.querySelector("#status").textContent = `${matches.length} mô hình`;
  }
  cards(recent.querySelector("ul"), models.filter(model => model.added).slice(0, 4));
  search.addEventListener("input", render);
  subject.addEventListener("change", render);
  render();
}
