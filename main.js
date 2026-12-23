import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";

gsap.registerPlugin(ScrollTrigger);

// Conditional Popover API polyfill for older browsers
if (!Object.hasOwn(HTMLElement.prototype, "popover")) {
  import("https://unpkg.com/@oddbird/popover-polyfill@latest/dist/popover.min.js");
}

const header = document.querySelector(".site-header");
const inner = document.querySelector(".header-inner");
const menu = document.getElementById("site-menu");
const navLinks = Array.from(document.querySelectorAll(".nav-link"));
const toast = document.querySelector(".nav-toast");

const track = document.querySelector(".story-track");
const avatarStage = document.querySelector(".avatar-stage");
const heroVideo = document.querySelector(".stage-hero-video");
const aboutVideo = document.querySelector(".stage-about-video");
const canvas = document.querySelector(".stage-transition-canvas");
const aboutPanel = document.querySelector(".about-panel");
const orbSlots = Array.from(document.querySelectorAll(".tech-orb-slot"));

const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const hasFinePointer = window.matchMedia("(hover: hover) and (pointer: fine)");

// ==========================================================================
// Responsive Navbar (Modern Web Guidance pattern)
// ==========================================================================

let lastHeaderWidth = 0;
let measureRaf = 0;

function syncNavLayout(force = false) {
  if (!header || !inner || !menu) return;

  const headerWidth = header.getBoundingClientRect().width;
  const currentlyWide = header.classList.contains("is-wide");

  if (!force && !currentlyWide && headerWidth <= lastHeaderWidth) {
    return;
  }
  lastHeaderWidth = headerWidth;

  const wasOpen = !currentlyWide && menu.matches(":popover-open");

  header.classList.add("is-measuring", "is-wide");
  menu.removeAttribute("popover");

  const fitsInline = inner.scrollWidth <= inner.clientWidth;

  if (fitsInline) {
    header.classList.add("is-wide");
    menu.removeAttribute("popover");
  } else {
    header.classList.remove("is-wide");
    menu.setAttribute("popover", "auto");
    if (wasOpen && typeof menu.showPopover === "function") {
      try {
        menu.showPopover();
      } catch {
        // Ignore if popover cannot be reopened during transition
      }
    }
  }

  cancelAnimationFrame(measureRaf);
  measureRaf = requestAnimationFrame(() => {
    header.classList.remove("is-measuring");
  });
}

if (header && inner && menu) {
  const ro = new ResizeObserver(() => syncNavLayout());
  ro.observe(header);
  ro.observe(menu);
  syncNavLayout(true);

  if (document.fonts?.ready) {
    document.fonts.ready.then(() => syncNavLayout(true));
  }
}

// ==========================================================================
// Navigation Tabs & Toast Feedback
// ==========================================================================

let toastTimer = 0;
let lenis = null;

function showToast(message) {
  if (!toast) return;
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast.hidden = true;
  }, 3000);
}

const tabLabels = {
  projetos: "Projetos",
  contato: "Contato",
};

function closeMobileMenu() {
  if (!header?.classList.contains("is-wide") && menu?.matches(":popover-open")) {
    try {
      menu.hidePopover();
    } catch {
      // No-op
    }
  }
}

function setCurrentNav(tab) {
  for (const link of navLinks) {
    if (link.dataset.tab === tab) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  }
}

function getTrackBounds() {
  if (!track) return { top: 0, maxScroll: 1 };
  const rect = track.getBoundingClientRect();
  const top = rect.top + window.scrollY;
  const maxScroll = Math.max(1, track.offsetHeight - window.innerHeight);
  return { top, maxScroll };
}

for (const link of navLinks) {
  link.addEventListener("click", (event) => {
    const tab = link.dataset.tab;
    closeMobileMenu();

    if (tab === "inicio") {
      event.preventDefault();
      if (lenis) {
        lenis.scrollTo(0, { duration: 1.5 });
      } else {
        window.scrollTo({ top: 0, behavior: prefersReducedMotion.matches ? "auto" : "smooth" });
      }
      return;
    }

    if (tab === "sobre") {
      event.preventDefault();
      const { top, maxScroll } = getTrackBounds();
      const dest = top + maxScroll;
      if (lenis) {
        lenis.scrollTo(dest, { duration: 1.7 });
      } else {
        window.scrollTo({ top: dest, behavior: prefersReducedMotion.matches ? "auto" : "smooth" });
      }
      return;
    }

    event.preventDefault();
    const label = tabLabels[tab] || link.textContent.trim();
    showToast(`A aba ${label} será adicionada em breve.`);
  });
}

// ==========================================================================
// Scroll-Synced Frame-by-Frame Avatar (GSAP ScrollTrigger + Lenis)
// ==========================================================================

const FRAME_COUNT = 96;
const FRAME_BASE = "assets/transition/frame_";
const FRAME_VERSION = "v=2";
const frames = new Array(FRAME_COUNT).fill(null);
const ctx = canvas ? canvas.getContext("2d") : null;

let lastDrawnIndex = -1;
let currentState = "hero"; // "hero" | "scrub" | "about"
let desiredZone = "hero";  // "hero" | "scrub" | "about"
let currentProgress = 0;
let transitionToken = 0;
let storyTimeline = null;
let floatTweens = [];
let parallaxCleanups = [];

const videoHealth = {
  hero: true,
  about: true,
};

function frameUrl(idx) {
  return `${FRAME_BASE}${String(idx).padStart(3, "0")}.webp?${FRAME_VERSION}`;
}

async function loadFrame(idx) {
  if (frames[idx]) return frames[idx];
  const url = frameUrl(idx);
  try {
    if ("createImageBitmap" in window) {
      const res = await fetch(url);
      if (!res.ok) return null;
      const blob = await res.blob();
      const bmp = await createImageBitmap(blob);
      frames[idx] = bmp;
      return bmp;
    }
  } catch {
    // Fallback below
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      frames[idx] = img;
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function getNearestFrame(idx) {
  if (frames[idx]) return frames[idx];
  for (let d = 1; d < FRAME_COUNT; d++) {
    if (idx - d >= 0 && frames[idx - d]) return frames[idx - d];
    if (idx + d < FRAME_COUNT && frames[idx + d]) return frames[idx + d];
  }
  return null;
}

function clearCanvas() {
  if (!ctx || !canvas) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  lastDrawnIndex = -1;
}

function drawCanvasFrame(idx) {
  if (!ctx || !canvas) return;
  const img = getNearestFrame(idx);
  if (!img) return;
  if (idx === lastDrawnIndex && frames[idx] === img) return;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  lastDrawnIndex = frames[idx] ? idx : -1;
}

function setStageState(nextState) {
  currentState = nextState;
  if (avatarStage) {
    avatarStage.dataset.state = nextState;
  }
}

function parkVideoAtStart(video) {
  if (!video) return;
  video.pause();
  try {
    if (video.readyState >= 1 && video.currentTime > 0.02) {
      video.currentTime = 0;
    }
  } catch {
    // Ignore seek error while video metadata is still loading
  }
}

function waitForSeekToZero(video, timeoutMs = 450) {
  return new Promise((resolve) => {
    if (!video || video.readyState < 1 || video.currentTime <= 0.03) {
      resolve();
      return;
    }

    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeEventListener("seeked", done);
      resolve();
    };

    const timer = window.setTimeout(done, timeoutMs);
    video.addEventListener("seeked", done, { once: true });
    try {
      video.currentTime = 0;
    } catch {
      done();
    }
  });
}

function canUseVideo(video, healthKey) {
  return Boolean(video && videoHealth[healthKey] && !video.error);
}

// Safely switch from the scrubbed WebP canvas to a looping video starting cleanly at frame 0.
// Do NOT gate on readyState >= 2: on HTTPS/CDNs (e.g. Cloudflare), paused hidden videos can stay
// at readyState 1 until play() is actually invoked.
async function enterVideoState(targetState, video, healthKey, fallbackFrameIdx) {
  const myToken = ++transitionToken;

  // Ensure the opposite video is paused and pre-parked at frame 0
  if (targetState === "hero") {
    parkVideoAtStart(aboutVideo);
  } else {
    parkVideoAtStart(heroVideo);
  }

  if (prefersReducedMotion.matches || document.hidden || !canUseVideo(video, healthKey)) {
    drawCanvasFrame(fallbackFrameIdx);
    setStageState("scrub");
    return;
  }

  // Keep canvas visible on the exact endpoint frame while resetting & starting playback
  if (currentState !== targetState) {
    drawCanvasFrame(fallbackFrameIdx);
    setStageState("scrub");
  }

  if (video.readyState === 0) {
    video.load();
  }

  await waitForSeekToZero(video);
  if (myToken !== transitionToken || desiredZone !== targetState || document.hidden || prefersReducedMotion.matches) {
    return;
  }

  try {
    const playPromise = video.play();
    if (playPromise && typeof playPromise.then === "function") {
      await playPromise;
    }
    if (myToken !== transitionToken || desiredZone !== targetState || document.hidden || prefersReducedMotion.matches) {
      parkVideoAtStart(video);
      return;
    }
    if (video.videoWidth === 0) {
      drawCanvasFrame(fallbackFrameIdx);
      setStageState("scrub");
      return;
    }
    setStageState(targetState);
    clearCanvas();
  } catch {
    // Autoplay/loop unavailable (e.g. VS Code Simple Browser, Low Power Mode) -> keep clean open-eye canvas frame
    if (myToken === transitionToken && desiredZone === targetState) {
      drawCanvasFrame(fallbackFrameIdx);
      setStageState("scrub");
    }
  }
}

function enterScrubState(frameIdx) {
  transitionToken++;
  parkVideoAtStart(heroVideo);
  parkVideoAtStart(aboutVideo);
  drawCanvasFrame(frameIdx);
  setStageState("scrub");
}

function updateTimelineState(p, frameVal) {
  currentProgress = p;

  if (aboutPanel) {
    aboutPanel.classList.toggle("is-visible", p >= 0.72);
  }
  setCurrentNav(p >= 0.55 ? "sobre" : "inicio");

  let nextZone = "scrub";
  if (p <= 0.01) {
    nextZone = "hero";
  } else if (p >= 0.985) {
    nextZone = "about";
  }

  if (nextZone === "scrub") {
    desiredZone = "scrub";
    const idx = Math.round(frameVal);
    if (currentState !== "scrub") {
      enterScrubState(idx);
    } else {
      drawCanvasFrame(idx);
    }
    return;
  }

  // Only trigger the handoff when entering the hero or about zone
  if (nextZone !== desiredZone) {
    desiredZone = nextZone;
    if (nextZone === "hero") {
      enterVideoState("hero", heroVideo, "hero", 0);
    } else {
      enterVideoState("about", aboutVideo, "about", FRAME_COUNT - 1);
    }
  }
}

async function preloadFrames() {
  await Promise.all([loadFrame(0), loadFrame(FRAME_COUNT - 1)]);
  if (currentState === "scrub") {
    drawCanvasFrame(Math.round(currentProgress * (FRAME_COUNT - 1)));
  }

  const queue = [];
  for (let i = 1; i < FRAME_COUNT - 1; i++) {
    queue.push(i);
  }
  const batchSize = 8;
  for (let i = 0; i < queue.length; i += batchSize) {
    const batch = queue.slice(i, i + batchSize);
    await Promise.all(batch.map(loadFrame));
    if (currentState === "scrub") {
      drawCanvasFrame(Math.round(currentProgress * (FRAME_COUNT - 1)));
    }
  }
}

let aboutBlobPromise = null;

function warmAboutVideo() {
  if (!aboutVideo || aboutBlobPromise) return;
  const sourceEl = aboutVideo.querySelector("source");
  const url = sourceEl?.getAttribute("src") || "assets/tiago-about-loop.webm?v=1";

  aboutBlobPromise = fetch(url)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.blob();
    })
    .then((blob) => {
      if (!aboutVideo || currentState === "about") return;
      const blobUrl = URL.createObjectURL(blob);
      aboutVideo.src = blobUrl;
      aboutVideo.load();
      if (desiredZone === "about" && !document.hidden && !prefersReducedMotion.matches) {
        enterVideoState("about", aboutVideo, "about", FRAME_COUNT - 1);
      }
    })
    .catch(() => {
      // Fallback silently to normal streaming <source> URL
    });
}

function bindVideoHealth() {
  if (heroVideo) {
    heroVideo.addEventListener("error", () => {
      videoHealth.hero = false;
      if (desiredZone === "hero") {
        drawCanvasFrame(0);
        setStageState("scrub");
      }
    });
    heroVideo.addEventListener("canplay", () => {
      if (desiredZone === "hero" && currentState !== "hero" && !document.hidden && !prefersReducedMotion.matches) {
        enterVideoState("hero", heroVideo, "hero", 0);
      }
    });
  }

  if (aboutVideo) {
    aboutVideo.addEventListener("error", () => {
      videoHealth.about = false;
      if (desiredZone === "about") {
        drawCanvasFrame(FRAME_COUNT - 1);
        setStageState("scrub");
      }
    });
    aboutVideo.addEventListener("canplay", () => {
      if (desiredZone === "about" && currentState !== "about" && !document.hidden && !prefersReducedMotion.matches) {
        enterVideoState("about", aboutVideo, "about", FRAME_COUNT - 1);
      }
    });
    warmAboutVideo();
  }
}

function onLenisTick(time) {
  if (lenis) lenis.raf(time * 1000);
}

function destroyStory() {
  transitionToken++;
  for (const tw of floatTweens) {
    tw.kill();
  }
  floatTweens = [];
  for (const fn of parallaxCleanups) {
    fn();
  }
  parallaxCleanups = [];
  if (storyTimeline) {
    storyTimeline.scrollTrigger?.kill();
    storyTimeline.kill();
    storyTimeline = null;
  }
  if (lenis) {
    gsap.ticker.remove(onLenisTick);
    lenis.destroy();
    lenis = null;
  }
  clearCanvas();
}

function initFloatingOrbs() {
  if (!orbSlots.length) return;

  // Lively symmetrical multi-axis floating motion scaled by depth
  // (fromTo -amp -> +amp with staggered starting progress so every logo glides right from frame 1)
  orbSlots.forEach((slot, i) => {
    const orb = slot.querySelector(".tech-orb");
    if (!orb) return;
    const depth = Number(slot.dataset.depth) || 1;
    const ampY = 16 + depth * 12;
    const ampX = 14 + depth * 14;
    const ampR = 4 + depth * 4;

    const ty = gsap.fromTo(
      orb,
      { y: -ampY },
      {
        y: ampY,
        duration: 3.4 + (i % 4) * 0.6,
        repeat: -1,
        yoyo: true,
        ease: "sine.inOut",
      }
    );
    ty.progress((i * 0.27) % 1);

    const tx = gsap.fromTo(
      orb,
      { x: -ampX },
      {
        x: ampX,
        duration: 4.4 + (i % 3) * 1.2,
        repeat: -1,
        yoyo: true,
        ease: "sine.inOut",
      }
    );
    tx.progress((i * 0.41) % 1);

    const tr = gsap.fromTo(
      orb,
      { rotation: -ampR },
      {
        rotation: ampR,
        duration: 4.6 + (i % 4) * 0.8,
        repeat: -1,
        yoyo: true,
        ease: "sine.inOut",
      }
    );
    tr.progress((i * 0.33) % 1);

    floatTweens.push(ty, tx, tr);
  });

  // Expressive depth-layered mouse parallax via gsap.quickTo
  if (!hasFinePointer.matches) return;
  const trackers = orbSlots
    .map((slot) => {
      const target = slot.querySelector(".tech-orb-parallax");
      if (!target) return null;
      const depth = Number(slot.dataset.depth) || 1;
      return {
        depth,
        xTo: gsap.quickTo(target, "x", { duration: 0.65, ease: "power3.out" }),
        yTo: gsap.quickTo(target, "y", { duration: 0.65, ease: "power3.out" }),
      };
    })
    .filter(Boolean);

  const onMove = (event) => {
    if (!hasFinePointer.matches || prefersReducedMotion.matches) return;
    const nx = (event.clientX / window.innerWidth - 0.5) * 2;
    const ny = (event.clientY / window.innerHeight - 0.5) * 2;
    for (const tr of trackers) {
      tr.xTo(nx * tr.depth * 32);
      tr.yTo(ny * tr.depth * 24);
    }
  };

  const onLeave = () => {
    for (const tr of trackers) {
      tr.xTo(0);
      tr.yTo(0);
    }
  };

  window.addEventListener("pointermove", onMove, { passive: true });
  document.addEventListener("pointerleave", onLeave);
  parallaxCleanups.push(() => {
    window.removeEventListener("pointermove", onMove);
    document.removeEventListener("pointerleave", onLeave);
    onLeave();
  });
}

function initStory() {
  destroyStory();

  if (prefersReducedMotion.matches) {
    parkVideoAtStart(heroVideo);
    parkVideoAtStart(aboutVideo);
    setCurrentNav("inicio");
    return;
  }

  // Smooth inertial scroll coupled directly to GSAP ticker
  lenis = new Lenis({
    duration: 1.35,
    easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    smoothWheel: true,
    wheelMultiplier: 0.9,
    touchMultiplier: 1.4,
  });

  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add(onLenisTick);
  gsap.ticker.lagSmoothing(0);

  const playhead = { frame: 0 };
  const aboutItems = gsap.utils.toArray([
    ".about-eyebrow",
    ".about-title",
    ".about-lead",
    ".about-card",
    ".about-tech",
  ]);

  storyTimeline = gsap.timeline({
    // Read timeline progress (NOT raw ScrollTrigger progress) so loop handoffs wait for scrub: 0.85 to finish!
    onUpdate: () => {
      if (storyTimeline) {
        updateTimelineState(storyTimeline.progress(), playhead.frame);
      }
    },
    scrollTrigger: {
      trigger: track,
      start: "top top",
      end: "bottom bottom",
      scrub: 0.85,
      invalidateOnRefresh: true,
    },
  });

  // Total timeline duration = 100 (maps cleanly to 0%..100% timeline progress)
  storyTimeline.to(
    playhead,
    { frame: FRAME_COUNT - 1, ease: "none", duration: 100 },
    0
  );

  storyTimeline.fromTo(
    avatarStage,
    { scale: 0.76 },
    { scale: 1, ease: "power2.inOut", duration: 30 },
    0
  );

  storyTimeline.to(
    ".hero-overlay",
    { opacity: 0, y: -28, ease: "power2.out", duration: 22 },
    0
  );

  storyTimeline.to(
    ".scroll-hint",
    { opacity: 0, y: 10, ease: "power2.out", duration: 8 },
    0
  );

  storyTimeline.fromTo(
    ".backdrop-glow",
    { left: "50%" },
    { left: "28%", ease: "sine.inOut", duration: 70 },
    15
  );

  storyTimeline.fromTo(
    aboutItems,
    { opacity: 0, y: 26 },
    {
      opacity: 1,
      y: 0,
      duration: 14,
      stagger: 3.5,
      ease: "power3.out",
    },
    70
  );

  // Scroll choreography: glide the 7 floating tech orbs into an orbit around the seated setup
  for (const slot of orbSlots) {
    const toX = slot.dataset.toX;
    const toY = slot.dataset.toY;
    if (toX !== undefined && toY !== undefined) {
      storyTimeline.to(
        slot,
        {
          left: `${toX}%`,
          top: `${toY}%`,
          ease: "power2.inOut",
          duration: 72,
        },
        10
      );
    }
  }

  initFloatingOrbs();

  // Initial state sync
  const initP = storyTimeline.progress();
  desiredZone = initP <= 0.01 ? "hero" : initP >= 0.985 ? "about" : "scrub";
  if (desiredZone === "hero") {
    enterVideoState("hero", heroVideo, "hero", 0);
  } else if (desiredZone === "about") {
    enterVideoState("about", aboutVideo, "about", FRAME_COUNT - 1);
  } else {
    enterScrubState(Math.round(playhead.frame));
  }

  preloadFrames();
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    transitionToken++;
    parkVideoAtStart(heroVideo);
    parkVideoAtStart(aboutVideo);
    return;
  }

  if (desiredZone === "hero") {
    enterVideoState("hero", heroVideo, "hero", 0);
  } else if (desiredZone === "about") {
    enterVideoState("about", aboutVideo, "about", FRAME_COUNT - 1);
  }
});

prefersReducedMotion.addEventListener("change", initStory);

bindVideoHealth();
initStory();
