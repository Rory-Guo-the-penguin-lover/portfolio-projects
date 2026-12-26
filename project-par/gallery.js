(() => {
  const launchers = document.querySelectorAll("[data-gallery]");
  if (!launchers.length || !window.HTMLDialogElement?.prototype.showModal) return;

  // Each description corresponds to assets/{group}-{one-based position}.webp.
  const galleries = {
    par: {
      title: "Project Par",
      photos: [
        "Four team members hold their golf clubs out towards the camera.",
        "Three presenters address a seated audience in front of a Project Par screen.",
        "The group poses on the turf of an indoor golf simulator.",
        "Team members in red shirts walk across the gym floor.",
        "Six team members gather beside a yellow basket and a green bucket.",
        "A team member steps forward as the others applaud."
      ]
    },
    thornhill: {
      title: "Thornhill Community Centre",
      photos: [
        "A team member helps a young player grip a club at a practice station.",
        "Children hold up wrapped red roses for a group photo with the team.",
        "Five young golfers pose with three team members in the gym.",
        "Two golfers practise side by side on marked putting mats.",
        "Children mirror the team’s outstretched arms during a warm-up.",
        "A leader points across the gym as players gather by their stations.",
        "A team member holds two putters while talking with a young golfer.",
        "A small group lines up with clubs at the ends of the putting lanes.",
        "Young golfers practise their swings at individual green mats.",
        "Children watch a putting demonstration from across three practice lanes.",
        "Two young golfers stand by blue and yellow baskets at the hitting mats.",
        "A volunteer stands with children facing a circular target against the wall.",
        "A child in a yellow sweatshirt carries a club between stations."
      ]
    },
    angus: {
      title: "Angus Glen Community Centre",
      photos: [
        "Players and team members pose behind two golf bags at centre court.",
        "A volunteer kneels to help a child line up a putt among white and yellow balls.",
        "Children wait beside clubs and practice balls laid out on a mat.",
        "A young golfer bends over a putting mat with a practice hole at the far end.",
        "Children sit in a wide circle with practice targets set up behind them.",
        "Team members join the circle of players on the gym floor.",
        "Children form a circle as an instructor holds out a club.",
        "The group warms up with clubs across their shoulders.",
        "Players and volunteers stretch together on one knee.",
        "A staff member stands beside a child with a putter on a long green mat.",
        "Children gather at a station marked with orange cones beneath the gym windows."
      ]
    }
  };

  const viewer = document.createElement("dialog");
  viewer.className = "photo-viewer";
  viewer.setAttribute("aria-labelledby", "photo-title");
  viewer.setAttribute("aria-describedby", "photo-details");
  viewer.innerHTML = `
    <div class="photo-toolbar">
      <strong id="photo-title"></strong>
      <button type="button" class="photo-close" aria-label="Close gallery" autofocus>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
      </button>
    </div>
    <div class="photo-stage">
      <span role="status"></span>
    </div>
    <div id="photo-details" role="status" aria-atomic="true">
      <span class="photo-count"></span>
      <span class="photo-caption"></span>
    </div>
    <button type="button" class="photo-prev" aria-label="Previous photo">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7"/></svg>
    </button>
    <button type="button" class="photo-next" aria-label="Next photo">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>
    </button>`;
  document.body.append(viewer);

  const stage = viewer.querySelector(".photo-stage");
  const status = stage.querySelector("[role=status]");
  const count = viewer.querySelector(".photo-count");
  const caption = viewer.querySelector(".photo-caption");
  let launcher;
  let index;

  function showPhoto(position) {
    const group = launcher.dataset.gallery;
    const { photos } = galleries[group];
    index = (position + photos.length) % photos.length;
    count.textContent = `${index + 1} / ${photos.length}`;
    caption.textContent = photos[index];

    // A slow response for a previous slide must never replace the current one.
    const image = new Image();
    image.alt = photos[index];
    image.hidden = true;
    stage.replaceChildren(status, image);
    status.textContent = "Loading photo…";
    image.onload = () => {
      if (!image.isConnected) return;
      status.textContent = "";
      image.hidden = false;
    };
    image.onerror = () => {
      if (!image.isConnected) return;
      status.textContent = "This photo couldn’t load. Try another photo or come back later.";
    };
    image.src = `assets/${group}-${index + 1}.webp`;
  }

  for (const trigger of launchers) {
    const gallery = galleries[trigger.dataset.gallery];
    if (!gallery?.photos) continue;
    trigger.hidden = false;
    trigger.setAttribute("aria-haspopup", "dialog");
    trigger.addEventListener("click", event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      launcher = trigger;
      viewer.querySelector("#photo-title").textContent = gallery.title;
      const start = Number(trigger.dataset.start) - 1;
      showPhoto(gallery.photos[start] ? start : 0);
      viewer.showModal();
    });
  }

  viewer.querySelector(".photo-close").addEventListener("click", () => viewer.close());
  viewer.querySelector(".photo-prev").addEventListener("click", () => showPhoto(index - 1));
  viewer.querySelector(".photo-next").addEventListener("click", () => showPhoto(index + 1));
  viewer.addEventListener("keydown", event => {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    showPhoto(index + (event.key === "ArrowRight" ? 1 : -1));
  });
  viewer.addEventListener("click", event => {
    if (event.target !== viewer) return;
    const { left, right, top, bottom } = viewer.getBoundingClientRect();
    const { clientX: x, clientY: y } = event;
    if (x < left || x > right || y < top || y > bottom) viewer.close();
  });
  viewer.addEventListener("close", () => {
    // The native dialog usually restores focus before the close event fires.
    // Only step in if focus was lost, so a quick Tab can reach the next link.
    if (!viewer.open && document.activeElement === document.body) {
      launcher.focus({ preventScroll: true });
    }
  });

  let touch;
  stage.addEventListener("touchstart", event => {
    touch = event.touches.length === 1 ? event.touches[0] : null;
  }, { passive: true });
  stage.addEventListener("touchend", event => {
    if (!touch) return;
    const end = event.changedTouches[0];
    const dx = end.clientX - touch.clientX;
    const dy = end.clientY - touch.clientY;
    touch = null;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      showPhoto(index + (dx < 0 ? 1 : -1));
    }
  }, { passive: true });
})();
