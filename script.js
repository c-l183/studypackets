// script.js: what moves. It opens the book and turns its pages.
{
  const reader = document.querySelector("#reader");
  const pages = document.querySelector(".pages");
  const back = document.querySelector("#back");
  const next = document.querySelector("#next");
  const place = document.querySelector("#place");
  const upright = matchMedia("(max-aspect-ratio: 1/1)");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let page = 1;  // the page being read
  let width = 0; // the width of the reader when we last looked

  // Upright, each stop is one page. Wide, it is an open book, two pages at a time.
  const stops = () => [...pages.querySelectorAll(upright.matches ? "img" : "figure")];
  const inside = (stop) => (stop.matches("img") ? [stop] : [...stop.querySelectorAll("img")]);
  const here = () => Math.round(pages.scrollLeft / pages.clientWidth);

  function show() {
    if (!reader.open || pages.clientWidth !== width) return;
    const all = stops(), i = Math.max(0, Math.min(here(), all.length - 1));
    page = Number(inside(all[i])[0].dataset.page);
    place.value = i === 0 ? "Front cover" : i === all.length - 1 ? "Back cover" : `${i + 1} of ${all.length}`;
    back.disabled = i === 0;
    next.disabled = i === all.length - 1;
    for (const stop of all.slice(i, i + 3)) for (const img of inside(stop)) img.loading = "eager";
  }

  function go(i, smooth = !calm.matches) {
    pages.scrollTo({ left: i * pages.clientWidth, behavior: smooth ? "smooth" : "instant" });
  }

  function goToPage(number) {
    width = pages.clientWidth;
    go(stops().findIndex((stop) => inside(stop).some((img) => Number(img.dataset.page) === number)), false);
    show();
  }

  for (const opener of document.querySelectorAll("[data-open]"))
    opener.addEventListener("click", () => { reader.showModal(); goToPage(Number(opener.dataset.open)); pages.focus(); });
  document.querySelector("#close").addEventListener("click", () => reader.close());

  back.addEventListener("click", () => go(here() - 1));
  next.addEventListener("click", () => go(here() + 1));
  reader.addEventListener("keydown", (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (step) { e.preventDefault(); go(here() + step); }
  });
  pages.addEventListener("scroll", () => requestAnimationFrame(show), { passive: true });

  let wait;
  const resized = new ResizeObserver(() => {
    if (!reader.open || pages.clientWidth === width) return;
    clearTimeout(wait);
    wait = setTimeout(() => goToPage(page), 150);
  });
  resized.observe(pages);
}
