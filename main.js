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

const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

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
const frames = new Array(FRAME_COUNT).fill(null);
const ctx = canvas ? canvas.getContext("2d") : null;

let lastDrawnIndex = -1;
let currentState = "hero";
let currentProgress = 0;
let storyTimeline = null;

function frameUrl(idx) {
  return `${FRAME_BASE}${String(idx).padStart(3, "0")}.webp`;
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

function safePlay(video) {
  if (!video || prefersReducedMotion.matches || document.hidden) return;
  const p = video.play();
  if (p && typeof p.catch === "function") {
    p.catch(() => {
      // Autoplay blocked; keep gracefully silent
    });
  }
}

function safePause(video) {
  if (!video) return;
  video.pause();
}

function syncVideosForState(state) {
  if (prefersReducedMotion.matches || document.hidden) {
    safePause(heroVideo);
    safePause(aboutVideo);
    return;
  }

  if (state === "hero") {
    safePlay(heroVideo);
    safePause(aboutVideo);
  } else if (state === "scrub") {
    safePause(heroVideo);
    safePause(aboutVideo);
  } else if (state === "about") {
    safePause(heroVideo);
    safePlay(aboutVideo);
  }
}

function applyState(p, frameVal) {
  currentProgress = p;

  if (aboutPanel) {
    aboutPanel.classList.toggle("is-visible", p >= 0.72);
  }
  setCurrentNav(p >= 0.55 ? "sobre" : "inicio");

  let nextState = "scrub";
  if (p <= 0.008) {
    nextState = "hero";
  } else if (p >= 0.985 && aboutVideo && aboutVideo.readyState >= 2) {
    nextState = "about";
  }

  if (nextState === "scrub") {
    drawCanvasFrame(Math.round(frameVal));
  } else {
    // Never leave the static canvas visible underneath a looping transparent WebM
    clearCanvas();
  }

  if (nextState !== currentState) {
    currentState = nextState;
    if (avatarStage) {
      avatarStage.dataset.state = nextState;
    }
    syncVideosForState(nextState);
  }
}

function warmAboutVideo() {
  if (!aboutVideo) return;
  aboutVideo.load();
  aboutVideo.addEventListener("canplay", () => {
    if (currentProgress >= 0.985 && currentState !== "about") {
      applyState(currentProgress, FRAME_COUNT - 1);
    }
  });
}

function onLenisTick(time) {
  if (lenis) lenis.raf(time * 1000);
}

function destroyStory() {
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

function initStory() {
  destroyStory();

  if (prefersReducedMotion.matches) {
    safePause(heroVideo);
    safePause(aboutVideo);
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
    scrollTrigger: {
      trigger: track,
      start: "top top",
      end: "bottom bottom",
      scrub: 0.85,
      invalidateOnRefresh: true,
      onUpdate: (self) => {
        applyState(self.progress, playhead.frame);
      },
    },
  });

  // Total timeline duration = 100 (maps cleanly to 0%..100% scroll progress)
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

  applyState(storyTimeline.scrollTrigger?.progress || 0, playhead.frame);
  syncVideosForState(currentState);
  warmAboutVideo();
  preloadFrames();
}

document.addEventListener("visibilitychange", () => syncVideosForState(currentState));
prefersReducedMotion.addEventListener("change", initStory);

initStory();
