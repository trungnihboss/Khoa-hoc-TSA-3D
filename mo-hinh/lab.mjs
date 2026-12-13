const icons = {
  bookmark: 'M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4z',
  search: 'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0M15 15l6 6',
  moon: 'M20.6 14A9 9 0 0 1 10 3.4 9 9 0 1 0 20.6 14Z',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  arrow: 'M5 12h14m-6-6 6 6-6 6'
};
export function icon(name) {
  return `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
}
const memory = new Map();
export function read(key, fallback) {
  try {
    const value=JSON.parse(localStorage.getItem("tsa.v2." + key)) ?? memory.get(key) ?? fallback;
    if(Array.isArray(fallback))return Array.isArray(value)?value:fallback;
    return typeof value===typeof fallback&&value!==null?value:fallback;
  } catch { return memory.get(key) ?? fallback; }
}
export function save(key, value) {
  memory.set(key, value);
  try { localStorage.setItem("tsa.v2." + key, JSON.stringify(value)); }
  catch { document.querySelector("#storage-note").hidden = false; }
}
export function mountHeader(current = "") {
  const root = new URL("../", import.meta.url);
  const nav = document.querySelector("#mast");
  nav.innerHTML = `<div class="wrap headrow">
    <a class="brand" href="${root}"><svg aria-hidden="true" viewBox="0 0 42 40">
      <path d="M3 33 20 4l6 10-11 19Z" fill="currentColor"/>
      <path d="M19 33 28 17l10 16Z" fill="#47c6fa"/>
      <circle cx="34" cy="7" r="4" fill="#ffb865"/></svg>TSA <span>Interactive Lab</span></a>
    <nav aria-label="Điều hướng chính">
      <a data-page="explore" href="${root}">Khám phá</a>
      <a data-page="library" href="${root}mo-hinh/">Thư viện</a>
      <a data-page="casio" href="${root}mo-hinh/casio.html">Casio Lab</a>
    </nav>
    <a data-page="saved" class="saved" href="${root}mo-hinh/?saved=1" aria-label="Đã lưu">${icon("bookmark")}<span>Đã lưu</span></a>
    <button class="theme" type="button"></button>
  </div><p hidden id="storage-note">Trình duyệt đang chặn lưu trên thiết bị. Tiến độ chỉ có trong trang hiện tại.</p>`;
  nav.querySelector('[data-page="' + current + '"]')?.setAttribute("aria-current", "page");
  const theme = nav.querySelector(".theme");
  function apply(light) {
    document.documentElement.dataset.theme = light ? "light" : "dark";
    theme.innerHTML = icon(light ? "moon" : "sun");
    theme.title = light ? "Chuyển sang nền tối" : "Chuyển sang nền sáng";
    theme.setAttribute("aria-label", theme.title);
  }
  apply(read("light",false));
  theme.onclick = () => {
    const light = document.documentElement.dataset.theme !== "light";
    apply(light);
    save("light",light);
  };
}
export function bookmark(button,id,title) {
  const update = () => {
    const active = read("saved",[]).includes(id);
    button.innerHTML = icon("bookmark");
    button.setAttribute("aria-pressed",active);
    button.title = (active ? "Bỏ lưu " : "Lưu ") + title;
    button.setAttribute("aria-label",button.title);
  };
  update();
  button.onclick = () => {
    const ids = new Set(read("saved",[]));
    if (ids.has(id)) ids.delete(id);
    else ids.add(id);
    save("saved",[...ids]);
    update();
    document.dispatchEvent(new Event("saved-change"));
  };
}
