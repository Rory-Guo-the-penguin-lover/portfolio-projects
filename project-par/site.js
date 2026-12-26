(() => {
  const menu = document.querySelector(".menu");
  const header = document.querySelector(".site-header");
  const nav = document.querySelector("#navigation");
  const setOpen = open => {
    menu.setAttribute("aria-expanded", String(open));
    menu.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  };
  menu.hidden = false;
  menu.addEventListener("click", () => setOpen(menu.getAttribute("aria-expanded") !== "true"));
  nav.addEventListener("click", () => setOpen(false));
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && menu.getAttribute("aria-expanded") === "true") {
      setOpen(false);
      menu.focus();
    }
  });
  for (const name of ["click", "focusin"]) {
    document.addEventListener(name, event => {
      if (!header.contains(event.target)) setOpen(false);
    });
  }
  window.matchMedia("(max-width: 980px)").addEventListener("change", () => setOpen(false));

  const hero = document.querySelector(".hero");
  if (!hero) return;
  // Follow the section at the top of the viewport, including deep links.
  const links = [...nav.querySelectorAll('a[href^="#"]')];
  const sections = links.map(link => document.querySelector(link.hash));
  let current = -1;
  function highlight() {
    let active = 0;
    let closest = -Infinity;
    const threshold = header.offsetHeight + 45;
    sections.forEach((section, i) => {
      const top = section.getBoundingClientRect().top;
      if (top <= threshold && top >= closest) {
        active = i;
        closest = top;
      }
    });
    if (current === active) return;
    links[current]?.removeAttribute("aria-current");
    links[active].setAttribute("aria-current", "location");
    current = active;
  }
  window.addEventListener("scroll", highlight, { passive: true });
  window.addEventListener("resize", highlight);
  highlight();

  // Slides change only when requested. The first slide also works without JS.
  const controls = hero.querySelector(".carousel-controls");
  const slides = [...hero.querySelectorAll(".slide")];
  const [previous, next] = controls.querySelectorAll("button");
  const count = controls.querySelector(".position span");
  const status = controls.querySelector('[role="status"]');
  let index = 0;
  function show(step) {
    slides[index].hidden = true;
    index = (index + step + slides.length) % slides.length;
    const slide = slides[index];
    slide.hidden = false;
    count.textContent = String(index + 1).padStart(2, "0");
    controls.style.setProperty("--progress", ((index + 1) / slides.length) * 100 + "%");
    status.textContent = `Slide ${index + 1} of ${slides.length}. ${slide.querySelector("h1, h2").innerText.replaceAll("\n", " ")}`;
  }
  controls.hidden = false;
  links[0].addEventListener("click", () => show(-index));
  previous.addEventListener("click", () => show(-1));
  next.addEventListener("click", () => show(1));
  controls.addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      show(event.key === "ArrowLeft" ? -1 : 1);
    }
  });
  for (const photo of hero.querySelectorAll("img")) {
    photo.addEventListener("error", () => { photo.hidden = true; });
    if (photo.hasAttribute("src") && photo.complete && !photo.naturalWidth) photo.hidden = true;
  }
})();
