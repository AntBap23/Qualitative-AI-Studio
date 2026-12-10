import { initEvaluation, initReport } from "/frontend/evaluation.js?v=evaluation-1";
import "/frontend/support-widget.js?v=human-handoff-1";
const STORAGE_KEY = "active-study-id";
const PAGE_LABELS = {
  home: "Home",
  dashboard: "Dashboard",
  support: "Support",
  studies: "Studies",
  workspace: "Workspace",
  protocol: "Protocol",
  personas: "Personas",
  "interview-guide": "Interview Guide",
  transcripts: "Transcripts",
  simulations: "Simulations",
  comparisons: "Comparison",
  evaluation: "Evaluation",
  report: "Report",
  settings: "Settings",
  "sign-in": "Sign In",
};

const PRIMARY_NAV = [
  { key: "home", label: "Home", href: "/", icon: "home" },
  { key: "dashboard", label: "Dashboard", href: "/dashboard", icon: "grid" },
  { key: "studies", label: "Studies", href: "/studies", icon: "folder" },
  { key: "workspace", label: "Workspace", href: "/workspace", icon: "layers" },
];

const SETUP_NAV = [
  { key: "protocol", label: "Protocol", href: "/protocol", icon: "clipboard" },
  { key: "personas", label: "Personas", href: "/personas", icon: "users" },
  { key: "interview-guide", label: "Interview Guide", href: "/interview-guide", icon: "spark" },
  { key: "transcripts", label: "Transcripts", href: "/transcripts", icon: "file" },
];

const ANALYSIS_NAV = [
  { key: "simulations", label: "Simulations", href: "/simulations", icon: "play" },
  { key: "comparisons", label: "Comparison", href: "/comparisons", icon: "chart" },
  { key: "evaluation", label: "Evaluation", href: "/evaluation", icon: "clipboard" },
  { key: "report", label: "Report", href: "/report", icon: "file" },
  { key: "support", label: "Support", href: "/support", icon: "message" },
];

const UTILITY_NAV = [{ key: "settings", label: "Settings", href: "/settings", icon: "gear" }];

const WORKSPACE_NAV = [
  { key: "workspace", label: "Study", href: "/workspace" },
  { key: "protocol", label: "Protocol", href: "/protocol" },
  { key: "transcripts", label: "Interviews", href: "/transcripts" },
  { key: "comparisons", label: "Comparison", href: "/comparisons" },
  { key: "evaluation", label: "Evaluation", href: "/evaluation" },
  { key: "report", label: "Report", href: "/report" },
];

const WORKSPACE_PAGES = new Set([...WORKSPACE_NAV.map((item) => item.key), "personas", "interview-guide", "simulations"]);
const SETUP_PAGES = new Set(SETUP_NAV.map((item) => item.key));
const WORKFLOW_STAGES = ["Study", "Protocol", "Interviews", "Comparison", "Evaluation", "Report"];
const PUBLIC_PAGES = new Set(["home", "sign-in"]);
const CONSENT_PENDING = "pending";
const CONSENT_ACCEPTED = "accepted";
const CONSENT_DECLINED = "declined";
const state = {
  studies: [],
  activeStudyId: "",
  extractedQuestions: [],
  auth: {
    authenticated: false,
    user: null,
  },
  consent: {
    status: CONSENT_PENDING,
    allowsAnalytics: false,
    consentedAt: null,
    updatedAt: null,
  },
};

let page = document.body.dataset.page || "home";
let pageEventController = null;
let navigationToken = 0;
const pageDateFormatter = new Intl.DateTimeFormat(undefined, {
  month: "long",
  day: "numeric",
  year: "numeric",
});
const relativeDateFormatter = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

function el(tagName, options = {}) {
  const node = document.createElement(tagName);
  if (options.className) node.className = options.className;
  if (options.text) node.textContent = options.text;
  if (options.html) node.innerHTML = options.html;
  if (options.attrs) {
    Object.entries(options.attrs).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== false) {
        node.setAttribute(key, value === true ? "" : value);
      }
    });
  }
  return node;
}

function pretty(value) {
  return typeof value === "string" ? value : JSON.stringify(value, null, 2);
}

function bodyReady() {
  requestAnimationFrame(() => document.body.classList.add("is-ready"));
}

function installPageTransitions() {
  document.addEventListener("click", async (event) => {
    const link = event.target.closest("a[href]");
    if (!link || link.hasAttribute("download") || new URL(link.href, window.location.origin).pathname.startsWith("/api/")) return;
    const url = new URL(link.href, window.location.origin);
    const target = `${url.pathname}${url.search}${url.hash}`;
    if (url.origin !== window.location.origin) return;
    if (url.pathname === window.location.pathname && url.search === window.location.search && url.hash) return;
    if (link.target === "_blank" || event.metaKey || event.ctrlKey || event.shiftKey) return;
    if (target === `${window.location.pathname}${window.location.search}${window.location.hash}`) return;
    event.preventDefault();
    await navigateTo(target);
  });
}

async function callApi(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  const isFormData = options.body instanceof FormData;
  if (!isFormData && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(path, { ...options, headers });
  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = text;
  }

  if (!response.ok) {
    const detail = data && typeof data === "object" ? data.detail : null;
    const message = typeof data === "string" ? data
      : typeof detail === "string" ? detail
      : Array.isArray(detail) ? detail.map((item) => item.msg || "Check the form fields.").join(" ")
      : "The request could not be completed. Please try again.";
    throw new Error(message);
  }
  return data;
}

async function loadAuthSession() {
  try {
    const session = await callApi("/api/auth/session");
    state.auth.authenticated = Boolean(session?.authenticated);
    state.auth.user = session?.user || null;
  } catch {
    state.auth.authenticated = false;
    state.auth.user = null;
  }
}

function resetConsentState() {
  state.consent = {
    status: CONSENT_PENDING,
    allowsAnalytics: false,
    consentedAt: null,
    updatedAt: null,
  };
}

function currentStudy() {
  return state.studies.find((study) => study.id === state.activeStudyId) || null;
}

function activeStudyStorageKey() {
  const userId = state.auth.user?.id || "guest";
  return `${STORAGE_KEY}:${userId}`;
}

function migrateLegacyActiveStudyKey() {
  const legacyValue = localStorage.getItem(STORAGE_KEY);
  if (!legacyValue || !state.auth.user?.id) return;
  const scopedKey = activeStudyStorageKey();
  if (!localStorage.getItem(scopedKey)) {
    localStorage.setItem(scopedKey, legacyValue);
  }
  localStorage.removeItem(STORAGE_KEY);
}

function loadActiveStudyId() {
  if (!state.auth.authenticated || !state.auth.user?.id) {
    state.activeStudyId = "";
    localStorage.removeItem(STORAGE_KEY);
    return;
  }
  migrateLegacyActiveStudyKey();
  state.activeStudyId = localStorage.getItem(activeStudyStorageKey()) || "";
}

function setActiveStudyId(studyId) {
  state.activeStudyId = studyId || "";
  if (!state.auth.authenticated || !state.auth.user?.id) {
    localStorage.removeItem(STORAGE_KEY);
    return;
  }
  const scopedKey = activeStudyStorageKey();
  if (state.activeStudyId) {
    localStorage.setItem(scopedKey, state.activeStudyId);
  } else {
    localStorage.removeItem(scopedKey);
  }
}

function resetPageEventController() {
  pageEventController?.abort();
  pageEventController = new AbortController();
  return pageEventController.signal;
}

function scopedPath(path) {
  if (!state.activeStudyId) return path;
  const url = new URL(path, window.location.origin);
  url.searchParams.set("study_id", state.activeStudyId);
  return `${url.pathname}${url.search}`;
}

function formatDate(value) {
  if (!value) return "Unknown date";
  try {
    return new Date(value).toLocaleString();
  } catch {
    return value;
  }
}

function formatRelativeDate(value) {
  if (!value) return "No timestamp";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "No timestamp";
  const diffMs = date.getTime() - Date.now();
  const diffHours = Math.round(diffMs / (1000 * 60 * 60));
  if (Math.abs(diffHours) < 24) {
    return relativeDateFormatter.format(diffHours, "hour");
  }
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));
  return relativeDateFormatter.format(diffDays, "day");
}

function getUserInitial(user) {
  const email = user?.email || "";
  const localPart = email.split("@")[0] || "";
  const match = localPart.match(/[a-z0-9]/i);
  return match ? match[0].toUpperCase() : "R";
}

function formatUserDisplayName(user) {
  return `Researcher ${getUserInitial(user)}`;
}

function userRoleLabel(user) {
  return user?.role || "Research workspace";
}

function userInitials(user) {
  return getUserInitial(user);
}

function consentStatusLabel() {
  if (state.consent.status === CONSENT_ACCEPTED) return "User data sharing on";
  if (state.consent.status === CONSENT_DECLINED) return "User data sharing off";
  return "User data sharing pending";
}

function consentStatusDescription() {
  if (state.consent.status === CONSENT_ACCEPTED) {
    return "User ID and event data can be used for experiments and analytics.";
  }
  if (state.consent.status === CONSENT_DECLINED) {
    return "User ID and event data stay out of analytics and A/B testing.";
  }
  return "User ID and event data stay off until the user accepts.";
}

function analyticsContext() {
  const trackingAllowed = Boolean(state.auth.authenticated && state.auth.user?.id && state.consent.allowsAnalytics);
  return {
    consentStatus: state.consent.status,
    trackingAllowed,
    userId: trackingAllowed ? state.auth.user?.id || null : null,
    studyId: trackingAllowed ? state.activeStudyId || null : null,
  };
}

function trackAnalyticsEvent(eventName, payload = {}) {
  const context = analyticsContext();
  if (!context.trackingAllowed) return false;

  const detail = {
    event: eventName,
    payload,
    page,
    path: window.location.pathname,
    studyId: context.studyId,
    userId: context.userId,
    timestamp: new Date().toISOString(),
  };

  if (Array.isArray(window.dataLayer)) {
    window.dataLayer.push(detail);
  }

  window.dispatchEvent(new CustomEvent("qa:analytics-event", { detail }));
  return true;
}

function syncAnalyticsContext() {
  const context = analyticsContext();

  window.qualitativeResearchAnalytics = {
    canTrack() {
      return analyticsContext().trackingAllowed;
    },
    getContext() {
      return { ...analyticsContext() };
    },
    track(eventName, payload = {}) {
      return trackAnalyticsEvent(eventName, payload);
    },
  };

  window.dispatchEvent(new CustomEvent("qa:analytics-consent", { detail: { ...context } }));
}

function applyConsentState(consent) {
  state.consent = {
    status: consent?.status || CONSENT_PENDING,
    allowsAnalytics: Boolean(consent?.allows_analytics),
    consentedAt: consent?.consented_at || null,
    updatedAt: consent?.updated_at || null,
  };
  syncAnalyticsContext();
}

async function loadPrivacyConsent() {
  if (!state.auth.authenticated) {
    resetConsentState();
    syncAnalyticsContext();
    return;
  }

  try {
    const consent = await callApi("/api/privacy-consent");
    applyConsentState(consent);
  } catch (error) {
    console.error("Unable to load privacy consent state.", error);
    resetConsentState();
    syncAnalyticsContext();
  }
}

async function updatePrivacyConsent(status) {
  const consent = await callApi("/api/privacy-consent", {
    method: "PUT",
    body: JSON.stringify({ status }),
  });
  applyConsentState(consent);
  return consent;
}

function latestRecord(items) {
  return [...items].sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())[0] || null;
}

function iconSprite(name) {
  const sprites = {
    home:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 10.5 8-6 8 6M6.5 9v10h11V9m-7.5 10v-5h4v5"/></svg>',
    grid:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/></svg>',
    folder:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H10l2 2h6.5A2.5 2.5 0 0 1 21 9.5v7A2.5 2.5 0 0 1 18.5 19h-13A2.5 2.5 0 0 1 3 16.5z"/></svg>',
    layers:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 4 8 4.5-8 4.5-8-4.5zm-8 8 8 4.5 8-4.5M4 15.5 12 20l8-4.5"/></svg>',
    clipboard:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4.5h6M9.75 3h4.5A1.75 1.75 0 0 1 16 4.75V6h2.5A1.5 1.5 0 0 1 20 7.5v11A2.5 2.5 0 0 1 17.5 21h-11A2.5 2.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H8V4.75A1.75 1.75 0 0 1 9.75 3Z"/></svg>',
    users:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7 1a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM4.5 19a4.5 4.5 0 0 1 9 0m1 0a3.5 3.5 0 0 1 6.5-1.75"/></svg>',
    spark:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 1.8 4.7L18.5 9 13.8 10.8 12 15.5l-1.8-4.7L5.5 9l4.7-1.3zm6.5 10.5.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9zM6 15l1 2.5L9.5 18 7 19l-1 2.5L5 19l-2.5-1L5 17.5z"/></svg>',
    file:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h7l4 4v13A1.5 1.5 0 0 1 16.5 22h-9A1.5 1.5 0 0 1 6 20.5v-15A2 2 0 0 1 8 3.5Zm7 1.5v3h3"/></svg>',
    play:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6.5A2.5 2.5 0 0 1 8.8 4.4l8 5.1a2.5 2.5 0 0 1 0 4.2l-8 5.1A2.5 2.5 0 0 1 5 16.7z"/></svg>',
    chart:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19.5h14M8 17V11m4 6V6m4 11v-8"/></svg>',
    message:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 5h13A2.5 2.5 0 0 1 21 7.5v7A2.5 2.5 0 0 1 18.5 17H10l-5 3v-3.5A2.5 2.5 0 0 1 3 14V7.5A2.5 2.5 0 0 1 5.5 5Zm2 4.5h9m-9 3h6"/></svg>',
    gear:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 1.3 2.6 2.9.5.9 2.8 2.4 1.7-1.1 2.7 1.1 2.7-2.4 1.7-.9 2.8-2.9.5L12 21l-1.3-2.6-2.9-.5-.9-2.8-2.4-1.7 1.1-2.7-1.1-2.7 2.4-1.7.9-2.8 2.9-.5zm0 5.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z"/></svg>',
    arrow:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-5-5 5 5-5 5"/></svg>',
    chevron:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 9.5 5 5 5-5"/></svg>',
  };
  return sprites[name] || sprites.grid;
}

function setNodeContent(node, content) {
  if (!node) return;
  node.textContent = typeof content === "string" ? content : pretty(content);
}

function setMessageState(node, message, options = {}) {
  if (!node) return;
  node.setAttribute("role", options.error ? "alert" : "status");
  node.setAttribute("aria-live", options.error ? "assertive" : "polite");
  setNodeContent(node, message);
  node.classList.toggle("is-loading", Boolean(options.loading));
  node.classList.toggle("is-error", Boolean(options.error));
}

function startButtonLoading(button, loadingText) {
  if (!button) return;
  if (!button.dataset.originalText) {
    button.dataset.originalText = button.textContent || "";
  }
  button.disabled = true;
  button.classList.add("is-loading");
  if (loadingText) {
    button.textContent = loadingText;
  }
}

function stopButtonLoading(button) {
  if (!button) return;
  button.disabled = false;
  button.classList.remove("is-loading");
  if (button.dataset.originalText) {
    button.textContent = button.dataset.originalText;
  }
}

function makeEmptyNote(message, action = null) {
  const note = el("div", { className: "empty-note empty-state" });
  note.appendChild(el("p", { text: message }));
  if (action?.label && action?.href) {
    note.appendChild(
      el("a", {
        className: "button button--primary empty-state__action",
        text: action.label,
        attrs: { href: action.href },
      }),
    );
  }
  return note;
}

function createMetaPills(items) {
  const row = el("div", { className: "meta-row" });
  items.forEach((item) => row.appendChild(el("span", { className: "pill", text: item })));
  return row;
}

function appendCardAction(card, label, href, secondary = false) {
  if (!card || !label || !href) return card;
  card.appendChild(
    el("a", {
      className: `button ${secondary ? "button--secondary" : "button--primary"} resource-card__action`,
      text: label,
      attrs: { href },
    }),
  );
  return card;
}

async function signOutCurrentSession() {
  try {
    await callApi("/api/auth/sign-out", { method: "POST" });
  } catch (error) {
    console.error("Sign out request failed", error);
  } finally {
    state.auth.authenticated = false;
    state.auth.user = null;
    resetConsentState();
    syncAnalyticsContext();
    setActiveStudyId("");
    window.location.assign("/sign-in");
  }
}

async function fetchPageDocument(path) {
  const response = await fetch(path, {
    headers: { "X-Requested-With": "partial-navigation" },
    credentials: "same-origin",
  });
  const html = await response.text();
  const parser = new DOMParser();
  const nextDocument = parser.parseFromString(html, "text/html");
  const main = nextDocument.querySelector("main");
  const nextPage = nextDocument.body?.dataset.page || "home";
  const nextTitle = nextDocument.title || document.title;
  const finalUrl = response.url ? new URL(response.url, window.location.origin) : new URL(path, window.location.origin);
  return { main, nextPage, nextTitle, finalUrl };
}

async function navigateTo(path, options = {}) {
  const url = new URL(path, window.location.origin);
  const target = `${url.pathname}${url.search}${url.hash}`;
  if (!options.force && target === `${window.location.pathname}${window.location.search}${window.location.hash}`) return;

  const token = ++navigationToken;

  try {
    const { main, nextPage, nextTitle, finalUrl } = await fetchPageDocument(target);
    if (token !== navigationToken || !main) return;

    const currentMain = document.querySelector("main");
    if (!currentMain) return;

    currentMain.replaceWith(main);
    page = nextPage;
    document.body.dataset.page = nextPage;
    document.title = nextTitle;

    const finalPath = `${finalUrl.pathname}${finalUrl.search}${finalUrl.hash}`;
    if (options.replaceHistory) {
      window.history.replaceState({ path: finalPath }, "", finalPath);
    } else {
      window.history.pushState({ path: finalPath }, "", finalPath);
    }

    await refreshCurrentPage({ scrollToTop: options.scrollToTop !== false });
  } catch (error) {
    console.error("Partial navigation failed, falling back to full navigation.", error);
    window.location.assign(target);
    return;
  }
}

function installSkipLink() {
  const main = document.querySelector("main");
  if (main) { main.id = "main-content"; main.tabIndex = -1; }
  if (!document.querySelector(".skip-link")) {
    const skipLink = el("a", { className: "skip-link", text: "Skip to content", attrs: { href: "#main-content" } });
    skipLink.addEventListener("click", (event) => {
      event.preventDefault();
      const content = document.getElementById("main-content");
      content?.focus();
      content?.scrollIntoView({ block: "start" });
    });
    document.body.prepend(skipLink);
  }
}

function renderHeader() {
  const header = document.querySelector("[data-site-header]");
  if (!header) return;

  if (PUBLIC_PAGES.has(page)) {
    const masthead = el("div", { className: "public-masthead" });
    const identity = el("a", { className: "public-identity", attrs: { href: "/" } });
    identity.append(el("span", { className: "public-identity__mark", text: "q.", attrs: { "aria-hidden": "true" } }), el("span", { text: "Qualitative AI Studio" }));
    const nav = el("nav", { className: "public-nav", attrs: { "aria-label": "Studio navigation" } });
    nav.append(el("a", { text: "The method", attrs: { href: "/#method-desk-title" } }), el("a", { text: state.auth.authenticated ? "Research desk" : "Sign in", attrs: { href: state.auth.authenticated ? "/dashboard" : "/sign-in", ...(page === "sign-in" ? { "aria-current": "page" } : {}) } }));
    masthead.append(identity, nav);
    header.replaceChildren(masthead);
    installSkipLink();
    return;
  }

  const shell = el("div", { className: "shell-chrome" });
  const sidebar = el("aside", { className: "app-sidebar", attrs: { "aria-label": "Primary navigation" } });
  const brand = el("a", { className: "app-brand", attrs: { href: "/dashboard" } });
  brand.appendChild(el("span", { className: "app-brand__mark", text: "q.", attrs: { "aria-hidden": "true" } }));
  const brandCopy = el("span", { className: "app-brand__copy" });
  brandCopy.appendChild(el("strong", { text: "Qualitative AI" }));
  brandCopy.appendChild(el("span", { text: "Interview research studio" }));
  brand.appendChild(brandCopy);

  const nav = el("nav", { className: "sidebar-nav", attrs: { "aria-label": "Application navigation" } });
  const appendNavLink = (container, item, className = "sidebar-nav__link") => {
    const link = el("a", {
      className: `${className}${isTopNavActive(item.key) ? " is-active" : ""}`,
      attrs: { href: item.href, title: item.label, ...(isTopNavActive(item.key) ? { "aria-current": "page" } : {}) },
    });
    link.appendChild(el("span", { className: "sidebar-nav__icon", html: iconSprite(item.icon) }));
    link.appendChild(el("span", { className: "sidebar-nav__label", text: item.label }));
    container.appendChild(link);
  };

  PRIMARY_NAV.forEach((item) => appendNavLink(nav, item));

  const setupGroup = el("details", {
    className: `sidebar-nav__group${SETUP_PAGES.has(page) ? " is-active" : ""}`,
    attrs: { open: true },
  });
  const setupSummary = el("summary", { className: "sidebar-nav__group-toggle", attrs: { title: "Study setup" } });
  setupSummary.appendChild(el("span", { className: "sidebar-nav__icon", html: iconSprite("clipboard") }));
  setupSummary.appendChild(el("span", { className: "sidebar-nav__label", text: "Study setup" }));
  setupSummary.appendChild(el("span", { className: "sidebar-nav__chevron", html: iconSprite("chevron") }));
  const setupLinks = el("div", { className: "sidebar-nav__subnav" });
  SETUP_NAV.forEach((item) => appendNavLink(setupLinks, item, "sidebar-nav__sublink"));
  setupGroup.append(setupSummary, setupLinks);
  nav.appendChild(setupGroup);

  ANALYSIS_NAV.forEach((item) => appendNavLink(nav, item));

  const utilityNav = el("nav", { className: "sidebar-nav sidebar-nav--utility", attrs: { "aria-label": "Utility navigation" } });
  UTILITY_NAV.forEach((item) => {
    const link = el("a", {
      className: `sidebar-nav__link${page === item.key ? " is-active" : ""}`,
      attrs: { href: item.href, title: item.label, ...(isTopNavActive(item.key) ? { "aria-current": "page" } : {}) },
    });
    link.appendChild(el("span", { className: "sidebar-nav__icon", html: iconSprite(item.icon) }));
    link.appendChild(el("span", { className: "sidebar-nav__label", text: item.label }));
    utilityNav.appendChild(link);
  });

  const topbar = el("div", { className: "header-bar" });
  const pageIntro = el("div", { className: "page-intro" });
  pageIntro.appendChild(el("span", { className: "page-intro__eyebrow", text: "Study workspace" }));
  pageIntro.appendChild(el("strong", { className: "page-intro__title", text: PAGE_LABELS[page] || "Workspace" }));
  pageIntro.appendChild(
    el("span", {
      className: "page-intro__copy",
      text: currentStudy() ? currentStudy().name : "Select a study to work with its materials.",
    }),
  );

  const utility = el("div", { className: "header-utility" });
  const switcher = el("div", { className: "study-switcher" });
  const switcherTop = el("div", { className: "study-switcher__top" });
  switcherTop.appendChild(el("span", { className: "field-label", text: "Active study" }));
  switcherTop.appendChild(
    el("span", {
      className: `study-status${currentStudy() ? " is-active" : " is-empty"}`,
      text: currentStudy() ? "Active workspace" : "Choose your focus",
    }),
  );
  const select = el("select", { attrs: { id: "global-study-select", "aria-label": "Active study" } });
  select.appendChild(el("option", { text: "Choose a study", attrs: { value: "" } }));
  state.studies.forEach((study) => {
    select.appendChild(el("option", { text: study.name, attrs: { value: study.id } }));
  });
  select.value = state.activeStudyId;
  select.addEventListener("change", async () => {
    setActiveStudyId(select.value);
    await refreshCurrentPage();
  });
  switcher.append(switcherTop, select);

  const account = el("div", { className: "account-chip" });
  account.appendChild(el("span", { className: "account-chip__avatar", text: userInitials(state.auth.user) }));
  const accountCopy = el("div", { className: "account-chip__copy" });
  accountCopy.appendChild(
    el("strong", { text: state.auth.authenticated ? formatUserDisplayName(state.auth.user) : "Your research starts here" }),
  );
  accountCopy.appendChild(
    el("span", {
      className: "brand__copy",
      text: state.auth.authenticated
        ? `${userRoleLabel(state.auth.user)} • ${consentStatusLabel()}`
        : "A space for deeper inquiry.",
    }),
  );
  account.appendChild(accountCopy);

  if (state.auth.authenticated) {
    const signOutButton = el("button", {
      className: "button button--secondary sidebar-signout",
      text: "Log out",
      attrs: { type: "button" },
    });
    signOutButton.addEventListener("click", async () => {
      await signOutCurrentSession();
    });
    utilityNav.appendChild(signOutButton);
  } else {
    utilityNav.appendChild(el("a", { className: "button button--secondary sidebar-signout", text: "Sign in", attrs: { href: "/sign-in" } }));
  }

  utility.append(switcher, account);
  const menuButton = el("button", { className: "mobile-menu", text: "Navigation", attrs: { type: "button", "aria-expanded": "false", "aria-controls": "desk-navigation" } });
  nav.id = "desk-navigation";
  menuButton.addEventListener("click", () => {
    const expanded = sidebar.classList.toggle("is-expanded");
    menuButton.setAttribute("aria-expanded", String(expanded));
    menuButton.textContent = expanded ? "Close navigation" : "Navigation";
  });
  sidebar.append(brand, menuButton, nav, utilityNav);
  topbar.append(pageIntro, utility);
  shell.append(sidebar, topbar);
  header.replaceChildren(shell);
  installSkipLink();
}

function renderConsentBanner() {
  document.querySelector("[data-consent-banner]")?.remove();

  if (!state.auth.authenticated || state.consent.status !== CONSENT_PENDING) return;

  const banner = el("aside", {
    className: "consent-banner",
    attrs: { "data-consent-banner": "true", role: "dialog", "aria-live": "polite", "aria-label": "Analytics consent" },
  });

  const copy = el("div", { className: "consent-banner__copy" });
  copy.appendChild(el("span", { className: "panel-card__label", text: "Privacy choice" }));
  copy.appendChild(el("strong", { text: "Can we collect user ID and event data for site analytics and A/B testing?" }));
  copy.appendChild(
    el("p", {
      text: "This keeps experiment tracking off until each signed-in user explicitly accepts. You can change the choice later in Settings.",
    }),
  );

  const actions = el("div", { className: "consent-banner__actions" });
  const declineButton = el("button", {
    className: "button button--secondary",
    text: "No thanks",
    attrs: { type: "button" },
  });
  const acceptButton = el("button", {
    className: "button button--primary",
    text: "Accept",
    attrs: { type: "button" },
  });

  const setConsent = async (status, button, loadingText) => {
    try {
      startButtonLoading(button, loadingText);
      await updatePrivacyConsent(status);
      renderHeader();
      renderConsentBanner();
      if (page === "settings") {
        await initSettings(pageEventController?.signal);
      }
      if (status === CONSENT_ACCEPTED) {
        trackAnalyticsEvent("consent_accepted", { source: "banner" });
      }
    } catch (error) {
      console.error("Unable to save consent choice.", error);
    } finally {
      stopButtonLoading(button);
    }
  };

  declineButton.addEventListener("click", async () => {
    await setConsent(CONSENT_DECLINED, declineButton, "Saving...");
  });
  acceptButton.addEventListener("click", async () => {
    await setConsent(CONSENT_ACCEPTED, acceptButton, "Saving...");
  });

  actions.append(declineButton, acceptButton);
  banner.append(copy, actions);
  document.body.appendChild(banner);
}

function renderWorkspaceNav() {
  const nav = document.querySelector("[data-workspace-nav]");
  if (!nav) return;
  nav.replaceChildren();
  WORKSPACE_NAV.forEach((item) => {
    nav.appendChild(
      el("a", {
        className: `workspace-nav__link${page === item.key ? " is-active" : ""}`,
        text: item.label,
        attrs: { href: item.href },
      }),
    );
  });
}

function workflowStageIndex() {
  return {workspace:0, protocol:1, personas:1, "interview-guide":1, transcripts:2, simulations:2, comparisons:3, evaluation:4, report:5}[page] || 0;
}

function updateWorkflowProgress(stageIndex) {
  document.querySelectorAll(".workflow-progress__step").forEach((item, index) => {
    item.classList.toggle("is-complete", index < stageIndex);
    item.classList.toggle("is-active", index === stageIndex);
    item.classList.toggle("is-upcoming", index > stageIndex);
  });
}

function renderPageContext() {
  const main = document.querySelector("main.page");
  if (!main) return;
  main.querySelector(".page-context")?.remove();

  const contextPages = new Set(["dashboard", "studies", ...WORKSPACE_PAGES]);
  if (!contextPages.has(page)) return;

  const context = el("section", { className: "page-context", attrs: { "aria-label": "Workspace context" } });
  const breadcrumbs = el("nav", { className: "breadcrumbs", attrs: { "aria-label": "Breadcrumb" } });

  if (WORKSPACE_PAGES.has(page)) {
    breadcrumbs.appendChild(el("a", { text: "Studies", attrs: { href: "/studies" } }));
    breadcrumbs.appendChild(el("span", { className: "breadcrumbs__separator", text: "/" }));
    breadcrumbs.appendChild(
      el("a", {
        text: currentStudy()?.name || "Choose a study",
        attrs: { href: currentStudy() ? "/workspace" : "/studies" },
      }),
    );
    if (page !== "workspace") {
      breadcrumbs.appendChild(el("span", { className: "breadcrumbs__separator", text: "/" }));
      breadcrumbs.appendChild(el("strong", { text: PAGE_LABELS[page] || page }));
    }
  } else {
    breadcrumbs.appendChild(el("strong", { text: page === "dashboard" ? "Research workflow" : "Study portfolio" }));
  }

  const stageIndex = workflowStageIndex();
  const progress = el("ol", { className: "workflow-progress", attrs: { "aria-label": "Research workflow progress" } });
  const stageHrefs = ["/workspace", "/protocol", "/transcripts", "/comparisons", "/evaluation", "/report"];
  WORKFLOW_STAGES.forEach((stage, index) => {
    const status = index < stageIndex ? "is-complete" : index === stageIndex ? "is-active" : "is-upcoming";
    const item = el("li", { className: `workflow-progress__step ${status}` });
    item.appendChild(el("span", { className: "workflow-progress__dot", text: String(index + 1) }));
    item.appendChild(el("a", { text: stage, attrs: { href: stageHrefs[index] } }));
    progress.appendChild(item);
  });

  context.append(breadcrumbs, progress);
  main.prepend(context);
  updateWorkflowProgress(stageIndex);
}

function isTopNavActive(key) {
  return page === key;
}

function requireActiveStudy(containerId, message) {
  if (currentStudy()) return false;
  const node = document.getElementById(containerId);
  if (node) {
    node.replaceChildren(makeEmptyNote(message, { label: "Create or select a study", href: "/studies" }));
  }
  return true;
}

function renderResourceCards(container, items, formatter, emptyState = {}) {
  if (!container) return;
  container.replaceChildren();
  if (!items.length) {
    container.appendChild(
      makeEmptyNote(emptyState.message || "No records found in the current scope.", emptyState.action || null),
    );
    return;
  }
  items.forEach((item) => container.appendChild(formatter(item)));
}

function resourceCard(title, bodyText, pills = []) {
  const card = el("article", { className: "resource-card" });
  card.appendChild(el("h3", { text: title }));
  if (bodyText) card.appendChild(el("p", { text: bodyText }));
  if (pills.length) card.appendChild(createMetaPills(pills));
  return card;
}

function joinNonEmpty(parts, separator = " ") {
  return parts.filter(Boolean).join(separator).trim();
}

function normalizeSentence(text) {
  return String(text || "")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim();
}

function scoreComparisonEntry(entry) {
  const text = normalizeSentence(joinNonEmpty([
    entry.theme,
    entry.difference,
    entry.review_note,
    entry.real_pattern,
    entry.ai_pattern,
    entry.research_implication,
    entry.real_evidence,
    entry.ai_evidence,
  ])).toLowerCase();

  const alignedHits = [
    "align",
    "aligned",
    "overlap",
    "shared",
    "same",
    "similar",
    "consistent",
    "converge",
    "common",
    "parallel",
  ].reduce((total, token) => total + (text.includes(token) ? 1 : 0), 0);

  const divergenceHits = [
    "miss",
    "missed",
    "fail",
    "failed",
    "lack",
    "lacks",
    "absent",
    "generic",
    "shallow",
    "diverge",
    "diverged",
    "flatten",
    "omit",
    "omits",
    "limited",
    "hallucinat",
    "over-structure",
    "overstructured",
  ].reduce((total, token) => total + (text.includes(token) ? 1 : 0), 0);

  return { alignedHits, divergenceHits };
}

function toSentences(text) {
  return normalizeSentence(text)
    .split(/(?<=[.!?])\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function uniqueSentences(parts, limit = 4) {
  const seen = new Set();
  const result = [];

  parts.forEach((part) => {
    toSentences(part).forEach((sentence) => {
      const key = sentence.toLowerCase();
      if (!seen.has(key) && result.length < limit) {
        seen.add(key);
        result.push(sentence);
      }
    });
  });

  return result;
}

function buildCardNarrative(intro, entries, fields, fallback) {
  const entryParts = entries.flatMap((entry) => fields.map((field) => entry[field]).filter(Boolean));
  const sentences = uniqueSentences([intro, ...entryParts], 5);
  const narrative = sentences.join(" ");
  return narrative || fallback;
}

function buildComparisonCards(payload) {
  const overview = payload.overview || {};
  const table = Array.isArray(payload.comparison_table) ? payload.comparison_table : [];
  const entries = table.filter(Boolean);

  const scoredEntries = entries.map((entry) => ({ entry, ...scoreComparisonEntry(entry) }));
  const alignedEntries = scoredEntries
    .filter((item) => item.alignedHits > 0)
    .sort((a, b) => b.alignedHits - a.alignedHits)
    .map((item) => item.entry);
  const missedEntries = scoredEntries
    .filter((item) => item.divergenceHits > 0)
    .sort((a, b) => b.divergenceHits - a.divergenceHits)
    .map((item) => item.entry);

  return [
    {
      tone: "catch",
      title: "Catch",
      subtitle: "topics aligned",
      body: buildCardNarrative(
        overview.real_summary || "The comparison surfaced several places where the AI interview tracked the same broad themes as the human interview.",
        (alignedEntries.length ? alignedEntries : table.slice(0, 3)).slice(0, 3),
        ["real_pattern", "ai_pattern"],
        "The comparison surfaced several places where the AI interview tracked the same broad themes as the human interview.",
      ),
    },
    {
      tone: "miss",
      title: "Miss",
      subtitle: "topics diverged",
      body: buildCardNarrative(
        overview.key_takeaway || "The comparison also identified where the AI output drifted away from the depth or context found in the human interview.",
        (missedEntries.length ? missedEntries : table.slice(0, 3)).slice(0, 3),
        ["difference", "research_implication"],
        "The comparison also identified where the AI output drifted away from the depth or context found in the human interview.",
      ),
    },
    {
      tone: "strengths",
      title: "Strengths",
      subtitle: "AI advantages",
      body: buildCardNarrative(
        overview.ai_summary || "The structured run still reveals useful AI advantages for repeatable comparison and protocol checking.",
        table.slice(0, 3),
        ["ai_pattern"],
        "The structured run still reveals useful AI advantages for repeatable comparison and protocol checking.",
      ),
    },
    {
      tone: "weaknesses",
      title: "Weaknesses",
      subtitle: "AI limitations",
      body: buildCardNarrative(
        overview.key_takeaway || "The analysis also shows the main limitations that keep the AI interview from substituting for human data.",
        (missedEntries.length ? missedEntries : table.slice(0, 3)).slice(0, 3),
        ["difference"],
        "The analysis also shows the main limitations that keep the AI interview from substituting for human data.",
      ),
    },
  ];
}

function comparisonSummaryCard({ tone, title, subtitle, body }) {
  const card = el("article", { className: `comparison-summary-card comparison-summary-card--${tone}` });
  const header = el("div", { className: "comparison-summary-card__header" });
  header.appendChild(el("h3", { text: title }));
  header.appendChild(el("span", { className: "comparison-summary-card__subtitle", text: subtitle }));
  card.appendChild(header);
  card.appendChild(el("p", { className: "comparison-summary-card__body", text: body }));
  return card;
}

function thematicCodingCard(item) {
  const card = el("article", { className: "resource-card thematic-coding-card" });
  const heading = joinNonEmpty([
    item.dimension ? `${item.dimension}:` : "",
    item.theme,
  ]);
  card.appendChild(el("h3", { text: heading || "Theme review" }));

  if (Array.isArray(item.first_order_concepts) && item.first_order_concepts.length) {
    card.appendChild(
      el("p", {
        text: `First-order concepts: ${item.first_order_concepts.filter(Boolean).join(", ")}`,
      }),
    );
  }
  if (item.real_evidence) {
    card.appendChild(el("p", { text: `Real evidence: ${item.real_evidence}` }));
  }
  if (item.ai_evidence) {
    card.appendChild(el("p", { text: `AI evidence: ${item.ai_evidence}` }));
  }
  if (item.review_note) {
    card.appendChild(el("p", { text: `Coding note: ${item.review_note}` }));
  }

  return card;
}

function dashboardEntityCard({ label, title, count, copy, href, icon, meta }) {
  const card = el("article", { className: "dashboard-entity-card" });
  const header = el("div", { className: "dashboard-entity-card__header" });
  header.appendChild(el("span", { className: "dashboard-entity-card__icon", html: iconSprite(icon) }));
  const heading = el("div");
  heading.appendChild(el("span", { className: "panel-card__label", text: label }));
  heading.appendChild(el("h3", { text: title }));
  header.appendChild(heading);

  const countNode = el("strong", { className: "dashboard-entity-card__count", text: String(count) });
  const copyNode = el("p", { text: copy });
  const footer = el("div", { className: "dashboard-entity-card__footer" });
  if (meta) footer.appendChild(el("span", { className: "dashboard-entity-card__meta", text: meta }));
  footer.appendChild(el("a", { className: "text-link", text: "Open", attrs: { href, "aria-label": `Open ${title.toLowerCase()}` } }));

  card.append(header, countNode, copyNode, footer);
  return card;
}

function nextStepForWorkspace({ active, protocols, personas, guides, transcripts, simulations, comparisons }) {
  if (!active) {
    return {
      title: state.studies.length ? "Choose an active study" : "Create your first study",
      copy: state.studies.length
        ? "Select the study you want to continue so every workspace view is properly scoped."
        : "Start with a named research workspace, then build the protocol and source assets inside it.",
      label: state.studies.length ? "Choose study" : "Create study",
      href: "/studies",
    };
  }
  if (!protocols.length) {
    return { title: "Define the protocol", copy: "Set the shared context, interview style, and analysis focus.", label: "Create protocol", href: "/protocol" };
  }
  if (!personas.length) {
    return { title: "Prepare participant personas", copy: "Ground the simulation in specific participant context.", label: "Create personas", href: "/personas" };
  }
  if (!guides.length) {
    return { title: "Build the interview guide", copy: "Create the shared question structure used across interviews.", label: "Build guide", href: "/interview-guide" };
  }
  if (!simulations.length) {
    return { title: "Run a simulation", copy: "Your core setup is ready for a generated interview.", label: "Run simulation", href: "/simulations" };
  }
  if (!transcripts.length) {
    return { title: "Add a real transcript", copy: "Load real interview evidence before evaluating the simulation.", label: "Add transcript", href: "/transcripts" };
  }
  if (!comparisons.length) {
    return { title: "Generate a comparison", copy: "Pair a transcript and simulation to inspect alignment and gaps.", label: "Compare evidence", href: "/comparisons" };
  }
  return { title: "Continue the evidence review", copy: "Open the latest comparison and add researcher notes to the strongest themes.", label: "Review comparisons", href: "/comparisons" };
}

async function loadStudies() {
  state.studies = await callApi("/api/studies");
  if (state.activeStudyId && !state.studies.some((study) => study.id === state.activeStudyId)) {
    setActiveStudyId("");
  }
}

async function loadCollection(name) {
  return callApi(scopedPath(`/api/${name}`));
}

async function initDashboard() {
  const [protocols, personas, guides, transcripts, simulations, comparisons] = await Promise.all([
    loadCollection("protocols"),
    loadCollection("personas"),
    loadCollection("question-guides"),
    loadCollection("transcripts"),
    loadCollection("simulations"),
    loadCollection("comparisons"),
  ]);

  const active = currentStudy();
  const setupAssets = protocols.length + personas.length + guides.length + transcripts.length;
  const analysisRuns = simulations.length + comparisons.length;
  const workflowStage = !active
    ? "Waiting for study selection"
    : !protocols.length
      ? "Protocol setup"
      : !personas.length || !guides.length
        ? "Asset preparation"
        : !simulations.length
          ? "Ready for simulation"
          : !comparisons.length
            ? "Comparison setup"
            : "Analysis in progress";

  updateWorkflowProgress(comparisons.length ? 3 : simulations.length ? 2 : 0);

  setNodeContent(document.getElementById("dashboard-studies-count"), state.studies.length);
  setNodeContent(document.getElementById("dashboard-assets-count"), setupAssets);
  setNodeContent(document.getElementById("dashboard-analysis-count"), analysisRuns);

  setNodeContent(document.getElementById("dashboard-date-label"), pageDateFormatter.format(new Date()));
  setNodeContent(
    document.getElementById("dashboard-greeting"),
    state.auth.authenticated ? `Welcome back, ${formatUserDisplayName(state.auth.user)}.` : "Welcome to your research portal.",
  );
  setNodeContent(
    document.getElementById("dashboard-greeting-copy"),
    active
      ? `${active.name} is active. Continue from the recommended next move or review the latest evidence.`
      : "Choose a study to turn this dashboard into a focused research workspace.",
  );
  setNodeContent(document.getElementById("dashboard-active-study"), active ? active.name : "No study selected");
  setNodeContent(document.getElementById("dashboard-active-stage"), workflowStage);
  setNodeContent(document.getElementById("dashboard-active-study-sidebar"), active ? active.name : "No study selected");
  setNodeContent(
    document.getElementById("dashboard-active-study-copy"),
    active
      ? active.description || "This study is currently active across the app."
      : "Select a study from the top bar to scope dashboard summaries and workflow links.",
  );

  const entityGrid = document.getElementById("dashboard-entity-grid");
  entityGrid.replaceChildren(
    dashboardEntityCard({
      label: "Protocol",
      title: "Protocol Guidance",
      count: protocols.length,
      copy: protocols.length ? "Review the rules shaping interview behavior and analysis focus." : "Create protocol guidance to anchor the study workflow.",
      href: "/protocol",
      icon: "clipboard",
      meta: latestRecord(protocols) ? `Updated ${formatRelativeDate(latestRecord(protocols).created_at)}` : "No protocol records yet",
    }),
    dashboardEntityCard({
      label: "Participants",
      title: "Personas",
      count: personas.length,
      copy: personas.length ? "Ground participant profiles are ready for simulation work." : "Extract or author study personas before simulation begins.",
      href: "/personas",
      icon: "users",
      meta: latestRecord(personas) ? `Updated ${formatRelativeDate(latestRecord(personas).created_at)}` : "No personas created yet",
    }),
    dashboardEntityCard({
      label: "Interview Design",
      title: "Interview Guide",
      count: guides.length,
      copy: guides.length ? "Shared interview questions are available for reuse." : "Extract and save a guide to standardize the interview flow.",
      href: "/interview-guide",
      icon: "spark",
      meta: latestRecord(guides) ? `Updated ${formatRelativeDate(latestRecord(guides).created_at)}` : "No guides saved yet",
    }),
    dashboardEntityCard({
      label: "Source Material",
      title: "Transcripts",
      count: transcripts.length,
      copy: transcripts.length ? "Real interview material is stored for grounded comparison." : "Upload transcripts to compare AI outputs against real interviews.",
      href: "/transcripts",
      icon: "file",
      meta: latestRecord(transcripts) ? `Updated ${formatRelativeDate(latestRecord(transcripts).created_at)}` : "No transcripts loaded yet",
    }),
    dashboardEntityCard({
      label: "Generation",
      title: "Simulations",
      count: simulations.length,
      copy: simulations.length ? "Generated interviews are ready for export and review." : "Run simulations once personas, guides, and protocol are in place.",
      href: "/simulations",
      icon: "play",
      meta: latestRecord(simulations) ? `Updated ${formatRelativeDate(latestRecord(simulations).created_at)}` : "No simulations generated yet",
    }),
    dashboardEntityCard({
      label: "Review",
      title: "Comparisons",
      count: comparisons.length,
      copy: comparisons.length ? "Comparison reports are available for analytic review." : "Generate comparisons after transcripts and simulations are available.",
      href: "/comparisons",
      icon: "chart",
      meta: latestRecord(comparisons) ? `Updated ${formatRelativeDate(latestRecord(comparisons).created_at)}` : "No comparisons saved yet",
    }),
  );

  const readiness = document.getElementById("dashboard-readiness");
  readiness.replaceChildren(
    resourceCard("Protocol coverage", protocols.length ? `${protocols.length} protocol record(s) are available in the current scope.` : "No protocol records yet."),
    resourceCard("Participant preparation", personas.length ? `${personas.length} persona record(s) are available for simulations.` : "No personas created yet."),
    resourceCard(
      "Interview assets",
      guides.length && transcripts.length
        ? `${guides.length} guide(s) and ${transcripts.length} transcript(s) are available for structured comparison work.`
        : "Guides and transcripts are still incomplete in the current scope.",
    ),
    resourceCard(
      "Analysis readiness",
      simulations.length
        ? comparisons.length
          ? "Simulations and comparisons both exist, so analytic review is already underway."
          : "Simulations exist and can now be paired with transcripts for comparison."
        : "Run simulations to unlock comparison work.",
    ),
  );

  const recentRecords = [
    ...protocols.map((item) => ({ label: "Protocol", name: item.name, created_at: item.created_at })),
    ...personas.map((item) => ({ label: "Persona", name: item.name, created_at: item.created_at })),
    ...guides.map((item) => ({ label: "Interview guide", name: item.name, created_at: item.created_at })),
    ...transcripts.map((item) => ({ label: "Transcript", name: item.name, created_at: item.created_at })),
    ...simulations.map((item) => ({ label: "Simulation", name: `Simulation ${item.id.slice(0, 8)}`, created_at: item.created_at })),
    ...comparisons.map((item) => ({ label: "Comparison", name: `Comparison ${item.id.slice(0, 8)}`, created_at: item.created_at })),
  ].sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());

  const nextStep = nextStepForWorkspace({ active, protocols, personas, guides, transcripts, simulations, comparisons });
  const heroActivity = document.getElementById("dashboard-hero-activity");
  if (heroActivity) {
    const latest = recentRecords[0];
    const latestItem = el("div", { className: "dashboard-hero-activity__item" });
    latestItem.appendChild(el("span", { text: latest ? "Latest activity" : "Workspace activity" }));
    latestItem.appendChild(el("strong", { text: latest ? latest.name : "No records yet" }));
    latestItem.appendChild(
      el("small", {
        text: latest ? `${latest.label} • ${formatRelativeDate(latest.created_at)}` : "Create the first study record to begin the activity trail.",
      }),
    );

    const nextItem = el("div", { className: "dashboard-hero-activity__item dashboard-hero-activity__item--action" });
    nextItem.appendChild(el("span", { text: "Recommended next move" }));
    nextItem.appendChild(el("strong", { text: nextStep.title }));
    nextItem.appendChild(el("a", { text: nextStep.label, attrs: { href: nextStep.href } }));
    heroActivity.replaceChildren(latestItem, nextItem);
  }

  const collections = document.getElementById("dashboard-collections");
  if (!recentRecords.length) {
    collections.replaceChildren(
      makeEmptyNote("No scoped records yet. Your latest study activity will appear here.", {
        label: nextStep.label,
        href: nextStep.href,
      }),
    );
  } else {
    collections.replaceChildren(
      ...recentRecords.slice(0, 4).map((record) =>
        resourceCard(record.label, record.name, [formatRelativeDate(record.created_at), formatDate(record.created_at)]),
      ),
    );
  }

  const nextSteps = document.getElementById("dashboard-next-steps");
  const recommendedCard = resourceCard(nextStep.title, nextStep.copy, ["Recommended next move"]);
  appendCardAction(recommendedCard, nextStep.label, nextStep.href);
  const workspaceCard = resourceCard("Open workspace", "Inspect setup coverage and move between every stage of the active study.", ["Workflow overview"]);
  appendCardAction(workspaceCard, "Open workspace", "/workspace", true);
  const nextStepCards = [recommendedCard, workspaceCard];
  nextSteps?.replaceChildren(...nextStepCards);
}

async function initStudies() {
  const portfolioCount = document.getElementById("studies-portfolio-count");
  const portfolioCopy = document.getElementById("studies-portfolio-copy");
  const activeCard = document.getElementById("active-study-card");
  const list = document.getElementById("study-list");

  setNodeContent(portfolioCount, `${state.studies.length} ${state.studies.length === 1 ? "study" : "studies"} loaded`);
  setNodeContent(
    portfolioCopy,
    state.studies.length
      ? "Select an active study from the top bar or the list below to scope the rest of the platform."
      : "Create a study to start building a structured workflow around a specific research question.",
  );

  const active = currentStudy();
  activeCard.replaceChildren(
    active
      ? resourceCard(active.name, active.description || "No description added yet.", [
          `Created ${formatDate(active.created_at)}`,
          "Current active study",
        ])
      : makeEmptyNote("No study is active yet.", {
          label: state.studies.length ? "Choose from the library" : "Create your first study",
          href: state.studies.length ? "#study-list" : "#study-create-form",
        }),
  );

  renderResourceCards(list, state.studies, (study) => {
    const card = resourceCard(study.name, study.description || "No description added yet.", [
      `Created ${formatDate(study.created_at)}`,
      study.id === state.activeStudyId ? "Active study" : "Available",
    ]);
    const button = el("button", {
      className: "button button--secondary",
      text: study.id === state.activeStudyId ? "Selected" : "Set active study",
      attrs: { type: "button" },
    });
    button.addEventListener("click", async () => {
      setActiveStudyId(study.id);
      await refreshCurrentPage();
    });
    card.appendChild(button);
    return card;
  }, {
    message: "No studies yet. Create your first study to start a research workflow.",
    action: { label: "Create your first study", href: "#study-create-form" },
  });

  const form = document.getElementById("study-create-form");
  if (form) form.onsubmit = async (event) => {
    event.preventDefault();
    const output = document.getElementById("study-create-output");
    const submitButton = form.querySelector('button[type="submit"]');
    const formData = new FormData(form);
    const payload = {
      name: String(formData.get("name") || "").trim(),
      description: String(formData.get("description") || "").trim(),
    };

    try {
      startButtonLoading(submitButton, "Creating study...");
      setMessageState(output, "Creating study workspace...", { loading: true });
      const record = await callApi("/api/studies", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setActiveStudyId(record.id);
      setMessageState(output, `Created study: ${record.name}`);
      await loadStudies();
      renderHeader();
      await initStudies();
    } catch (error) {
      setMessageState(output, error.message, { error: true });
    } finally {
      stopButtonLoading(submitButton);
    }
  };
}

async function initWorkspace() {
  const title = document.getElementById("workspace-title");
  const copy = document.getElementById("workspace-copy");
  const stage = document.getElementById("workspace-stage");
  const stageCopy = document.getElementById("workspace-stage-copy");
  const workflow = document.getElementById("workspace-workflow");

  if (!currentStudy()) {
    workflow.replaceChildren(
      makeEmptyNote("Select a study to unlock its workflow, assets, and analysis status.", {
        label: "Create or select a study",
        href: "/studies",
      }),
    );
    return;
  }

  const [protocols, personas, guides, simulations, comparisons] = await Promise.all([
    loadCollection("protocols"),
    loadCollection("personas"),
    loadCollection("question-guides"),
    loadCollection("simulations"),
    loadCollection("comparisons"),
  ]);

  updateWorkflowProgress(comparisons.length ? 3 : simulations.length ? 2 : 0);

  title.textContent = currentStudy().name;
  copy.textContent = currentStudy().description || "This study is now the active workspace for protocol, asset, and comparison work.";

  let stageText = "Protocol setup";
  let stageBody = "Define the protocol that should guide the rest of the workflow.";
  if (protocols.length && (!personas.length || !guides.length)) {
    stageText = "Asset preparation";
    stageBody = "The protocol exists. Prepare personas and the shared guide next.";
  } else if (protocols.length && personas.length && guides.length && !comparisons.length) {
    stageText = "Ready for simulation and comparison";
    stageBody = "Core study assets exist. You can move into simulation and comparative review.";
  } else if (comparisons.length) {
    stageText = "Analysis in progress";
    stageBody = "Comparison records already exist for this study.";
  }

  stage.textContent = stageText;
  stageCopy.textContent = stageBody;

  setNodeContent(document.getElementById("workspace-protocol-count"), protocols.length);
  setNodeContent(document.getElementById("workspace-persona-count"), personas.length);
  setNodeContent(document.getElementById("workspace-guide-count"), guides.length);
  setNodeContent(document.getElementById("workspace-comparison-count"), comparisons.length);

  workflow.replaceChildren(
    resourceCard("1. Protocol", protocols.length ? `${protocols.length} protocol record(s) saved.` : "No protocol yet."),
    resourceCard("2. Personas and guide", personas.length && guides.length ? "Both are available." : "Prepare personas and the shared guide."),
    resourceCard("3. Interviews", simulations.length ? `${simulations.length} simulation run(s) saved. Add reference interviews and compare.` : "Load permitted reference material or generate authorized simulations."),
    resourceCard("4. Comparison", comparisons.length ? `${comparisons.length} comparison record(s) saved.` : "Pair a reference interview with a simulation."),
    resourceCard("5. Evaluation", "Review excerpt-linked codes, apply a consistent rubric and retain independent judgments."),
    resourceCard("6. Report", "Export evidence, limitations, reviewer notes and reproducibility metadata."),
  );
}

async function initProtocols(signal) {
  if (requireActiveStudy("protocol-list", "Select a study before saving or viewing protocol records.")) return;
  const list = document.getElementById("protocol-list");
  const output = document.getElementById("protocol-output");
  const form = document.getElementById("protocol-form");
  const uploadForm = document.getElementById("protocol-upload-form");
  const sourceText = form?.querySelector('textarea[name="source_text"]');
  const sharedContext = form?.querySelector('textarea[name="shared_context"]');

  async function refresh() {
    const protocols = await loadCollection("protocols");
    renderResourceCards(
      list,
      protocols,
      (protocol) =>
        resourceCard(protocol.name, protocol.analysis_focus || "No analysis focus provided.", [formatDate(protocol.created_at)]),
      {
        message: "No protocol has been saved for this study.",
        action: { label: "Create protocol", href: "#protocol-form" },
      },
    );
  }

  uploadForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submitButton = uploadForm.querySelector('button[type="submit"]');
    const formData = new FormData(uploadForm);
    const file = formData.get("file");
    if (!(file instanceof File) || !file.name) {
      setMessageState(output, "Choose a protocol document before uploading.");
      return;
    }

    const payload = new FormData();
    payload.append("file", file);

    try {
      startButtonLoading(submitButton, "Loading document...");
      setMessageState(output, "Extracting protocol text from the uploaded file...", { loading: true });
      const extracted = await callApi("/api/protocols/extract-upload", {
        method: "POST",
        body: payload,
      });
      if (sourceText) {
        sourceText.value = extracted.text || "";
      }
      if (sharedContext && !sharedContext.value.trim()) {
        sharedContext.value = extracted.text || "";
      }
      setMessageState(output, `Loaded protocol text from ${file.name}. Review and split it across the protocol fields as needed.`);
    } catch (error) {
      setMessageState(output, error.message, { error: true });
    } finally {
      stopButtonLoading(submitButton);
    }
  }, { signal });

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submitButton = form.querySelector('button[type="submit"]');
    const formData = new FormData(form);
    const payload = {
      name: String(formData.get("name") || "").trim(),
      shared_context: String(formData.get("shared_context") || "").trim(),
      interview_style_guidance: String(formData.get("interview_style_guidance") || "").trim(),
      consistency_rules: String(formData.get("consistency_rules") || "").trim(),
      analysis_focus: String(formData.get("analysis_focus") || "").trim(),
      study_id: state.activeStudyId,
    };

    try {
      startButtonLoading(submitButton, "Saving protocol...");
      setMessageState(output, "Saving protocol guidance for this study...", { loading: true });
      const record = await callApi("/api/protocols", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setMessageState(output, `Saved protocol: ${record.name}`);
      await refresh();
    } catch (error) {
      setMessageState(output, error.message, { error: true });
    } finally {
      stopButtonLoading(submitButton);
    }
  }, { signal });

  await refresh();
}

async function initPersonas(signal) {
  if (requireActiveStudy("persona-list", "Select a study before creating or viewing personas.")) return;
  const list = document.getElementById("persona-list");
  const output = document.getElementById("persona-output");
  const form = document.getElementById("persona-form");
  const uploadForm = document.getElementById("persona-upload-form");
  const personaText = form?.querySelector('textarea[name="text"]');

  async function refresh() {
    const personas = await loadCollection("personas");
    renderResourceCards(
      list,
      personas,
      (persona) =>
        resourceCard(persona.name, `${persona.job || "Participant role"} • ${persona.education || "Education not specified"}`, [
          persona.personality || "No personality note",
        ]),
      {
        message: "No participant personas are available for this study.",
        action: { label: "Create a persona", href: "#persona-form" },
      },
    );
  }

  uploadForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submitButton = uploadForm.querySelector('button[type="submit"]');
    const formData = new FormData(uploadForm);
    const file = formData.get("file");
    if (!(file instanceof File) || !file.name) {
      setMessageState(output, "Choose a document before uploading.");
      return;
    }

    const payload = new FormData();
    payload.append("file", file);

    try {
      startButtonLoading(submitButton, "Loading document...");
      setMessageState(output, "Reading source text from the uploaded file...", { loading: true });
      const extracted = await callApi("/api/personas/extract-upload", {
        method: "POST",
        body: payload,
      });
      if (personaText) {
        personaText.value = extracted.text || "";
      }
      setMessageState(output, `Loaded text from ${file.name}. Review it, then extract the persona.`);
    } catch (error) {
      setMessageState(output, error.message, { error: true });
    } finally {
      stopButtonLoading(submitButton);
    }
  }, { signal });

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submitButton = form.querySelector('button[type="submit"]');
    const formData = new FormData(form);
    try {
      startButtonLoading(submitButton, "Extracting persona...");
      setMessageState(output, "Extracting persona details and saving the study profile...", { loading: true });
      const extracted = await callApi("/api/personas/extract", {
        method: "POST",
        body: JSON.stringify({
          text: String(formData.get("text") || ""),
          suggested_name: String(formData.get("suggested_name") || "").trim() || null,
          external_model_authorized: formData.get("external_model_authorized") === "on",
        }),
      });
      const saved = await callApi("/api/personas", {
        method: "POST",
        body: JSON.stringify({ ...extracted, study_id: state.activeStudyId }),
      });
      setMessageState(output, `Saved persona: ${saved.name}`);
      await refresh();
    } catch (error) {
      setMessageState(output, error.message, { error: true });
    } finally {
      stopButtonLoading(submitButton);
    }
  }, { signal });

  await refresh();
}

async function initInterviewGuide(signal) {
  if (requireActiveStudy("guide-list", "Select a study before creating or viewing interview guides.")) return;
  const questionsOutput = document.getElementById("questions-output");
  const list = document.getElementById("guide-list");
  const extractForm = document.getElementById("questions-form");
  const saveForm = document.getElementById("guide-save-form");
  const uploadForm = document.getElementById("guide-upload-form");
  const guideText = extractForm?.querySelector('textarea[name="text"]');

  async function refresh() {
    const guides = await loadCollection("question-guides");
    renderResourceCards(
      list,
      guides,
      (guide) => resourceCard(guide.name, `${guide.questions.length} question(s)`, [formatDate(guide.created_at)]),
      {
        message: "No interview guide has been saved for this study.",
        action: { label: "Build an interview guide", href: "#questions-form" },
      },
    );
  }

  uploadForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submitButton = uploadForm.querySelector('button[type="submit"]');
    const formData = new FormData(uploadForm);
    const file = formData.get("file");
    if (!(file instanceof File) || !file.name) {
      setMessageState(questionsOutput, "Choose a guide document before uploading.");
      return;
    }

    const payload = new FormData();
    payload.append("file", file);

    try {
      startButtonLoading(submitButton, "Loading guide...");
      setMessageState(questionsOutput, "Reading interview guide text from the uploaded file...", { loading: true });
      const extracted = await callApi("/api/question-guides/extract-upload", {
        method: "POST",
        body: payload,
      });
      if (guideText) {
        guideText.value = extracted.text || "";
      }
      setMessageState(questionsOutput, `Loaded text from ${file.name}. Review it, then extract questions.`);
    } catch (error) {
      setMessageState(questionsOutput, error.message, { error: true });
    } finally {
      stopButtonLoading(submitButton);
    }
  }, { signal });

  extractForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submitButton = extractForm.querySelector('button[type="submit"]');
    const formData = new FormData(extractForm);
    try {
      startButtonLoading(submitButton, "Extracting questions...");
      setMessageState(questionsOutput, "Extracting interview questions from the guide text...", { loading: true });
      const questions = await callApi("/api/question-guides/extract", {
        method: "POST",
        body: JSON.stringify({
          text: String(formData.get("text") || ""),
          improve_with_ai: formData.get("improve_with_ai") === "on",
          external_model_authorized: formData.get("external_model_authorized") === "on",
        }),
      });
      state.extractedQuestions = questions;
      setMessageState(
        questionsOutput,
        questions.length ? questions.map((item, index) => `${index + 1}. ${item}`).join("\n") : "No questions extracted.",
      );
    } catch (error) {
      setMessageState(questionsOutput, error.message, { error: true });
    } finally {
      stopButtonLoading(submitButton);
    }
  }, { signal });

  saveForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submitButton = saveForm.querySelector('button[type="submit"]');
    const formData = new FormData(saveForm);
    if (!state.extractedQuestions.length) {
      setMessageState(questionsOutput, "Extract questions before saving a guide.");
      return;
    }
    try {
      startButtonLoading(submitButton, "Saving guide...");
      setMessageState(questionsOutput, "Saving extracted guide to the current study...", { loading: true });
      await callApi("/api/question-guides", {
        method: "POST",
        body: JSON.stringify({
          name: String(formData.get("name") || "").trim(),
          questions: state.extractedQuestions,
          study_id: state.activeStudyId,
        }),
      });
      setMessageState(questionsOutput, "Guide saved successfully.");
      await refresh();
    } catch (error) {
      setMessageState(questionsOutput, error.message, { error: true });
    } finally {
      stopButtonLoading(submitButton);
    }
  }, { signal });

  await refresh();
}

async function initTranscripts(signal) {
  if (requireActiveStudy("transcript-list", "Select a study before saving or viewing transcripts.")) return;
  const list = document.getElementById("transcript-list");
  const output = document.getElementById("transcript-output");
  const form = document.getElementById("transcript-form");
  const uploadForm = document.getElementById("transcript-upload-form");
  const transcriptText = form?.querySelector('textarea[name="content"]');
  const transcriptName = form?.querySelector('input[name="name"]');

  async function refresh() {
    const transcripts = await loadCollection("transcripts");
    renderResourceCards(
      list,
      transcripts,
      (transcript) =>
        resourceCard(transcript.name, `${transcript.content.slice(0, 180)}${transcript.content.length > 180 ? "..." : ""}`, [
          transcript.source_type || "text",
        ]),
      {
        message: "No real interview transcripts are available for comparison.",
        action: { label: "Add a transcript", href: "#transcript-form" },
      },
    );
  }

  uploadForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submitButton = uploadForm.querySelector('button[type="submit"]');
    const formData = new FormData(uploadForm);
    const file = formData.get("file");
    if (!(file instanceof File) || !file.name) {
      setMessageState(output, "Choose a transcript document before uploading.");
      return;
    }

    const payload = new FormData();
    payload.append("file", file);

    try {
      startButtonLoading(submitButton, "Loading transcript...");
      setMessageState(output, "Extracting transcript text from the uploaded file...", { loading: true });
      const extracted = await callApi("/api/transcripts/extract-upload", {
        method: "POST",
        body: payload,
      });
      if (transcriptText) {
        transcriptText.value = extracted.text || "";
      }
      if (transcriptName && !transcriptName.value.trim()) {
        transcriptName.value = file.name.replace(/\.[^.]+$/, "");
      }
      setMessageState(output, `Loaded text from ${file.name}. Review it, then save the transcript.`);
    } catch (error) {
      setMessageState(output, error.message, { error: true });
    } finally {
      stopButtonLoading(submitButton);
    }
  }, { signal });

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submitButton = form.querySelector('button[type="submit"]');
    const formData = new FormData(form);
    try {
      startButtonLoading(submitButton, "Saving transcript...");
      setMessageState(output, "Saving transcript to the current study...", { loading: true });
      const record = await callApi("/api/transcripts", {
        method: "POST",
        body: JSON.stringify({
          name: String(formData.get("name") || "").trim(),
          content: String(formData.get("content") || "").trim(),
          source_type: "uploaded_or_text",
          material_kind: String(formData.get("material_kind") || "private"),
          permission_note: String(formData.get("permission_note") || ""),
          external_model_allowed: formData.get("external_model_allowed") === "on",
          public_demo_allowed: false,
          study_id: state.activeStudyId,
        }),
      });
      setMessageState(output, `Saved transcript: ${record.name}`);
      await refresh();
    } catch (error) {
      setMessageState(output, error.message, { error: true });
    } finally {
      stopButtonLoading(submitButton);
    }
  }, { signal });

  await refresh();
}

function populateSelect(node, items, labelKey = "name", includeBlank = true) {
  if (!node) return;
  node.replaceChildren();
  if (includeBlank) {
    node.appendChild(el("option", { text: "Select an option", attrs: { value: "" } }));
  }
  items.forEach((item) => {
    node.appendChild(el("option", { text: item[labelKey], attrs: { value: item.id } }));
  });
  if (items.length === 1) node.value = items[0].id;
}

async function initSimulations(signal) {
  if (requireActiveStudy("simulation-list", "Select a study before running or viewing simulations.")) return;
  const [personas, guides, protocols] = await Promise.all([
    loadCollection("personas"),
    loadCollection("question-guides"),
    loadCollection("protocols"),
  ]);

  populateSelect(document.getElementById("simulation-persona-select"), personas);
  populateSelect(document.getElementById("simulation-guide-select"), guides);
  populateSelect(document.getElementById("simulation-protocol-select"), protocols);

  const form = document.getElementById("simulation-form");
  const output = document.getElementById("simulation-output");
  const list = document.getElementById("simulation-list");

  async function refresh() {
    const simulations = await loadCollection("simulations");
    renderResourceCards(
      list,
      simulations,
      (simulation) => {
        const card = resourceCard(
          `Simulation ${simulation.id.slice(0, 8)}`,
          `${simulation.responses.length} responses · ${simulation.provenance?.model || simulation.provenance?.supplied_generation_metadata?.model || "Legacy/imported model unrecorded"} · ${simulation.provenance?.prompt_version || simulation.provenance?.supplied_generation_metadata?.prompt_version || "Prompt unrecorded"}`,
          [formatDate(simulation.created_at)],
        );
        const exportsRow = el("div", { className: "meta-row" });
        ["txt", "docx", "pdf", "html", "csv"].forEach((fileType) => {
          exportsRow.appendChild(
            el("a", {
              className: "text-link",
              text: `Export ${fileType.toUpperCase()}`,
              attrs: { href: `/api/simulations/${simulation.id}/exports/${fileType}` },
            }),
          );
        });
        card.appendChild(exportsRow);
        return card;
      },
      {
        message: "No AI interviews have been generated for this study.",
        action: { label: "Run your first simulation", href: "#simulation-form" },
      },
    );
  }

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submitButton = form.querySelector('button[type="submit"]');
    const formData = new FormData(form);
    try {
      startButtonLoading(submitButton, "Running simulation...");
      setMessageState(output, "Running the AI interview simulation for this study...", { loading: true });
      const result = await callApi("/api/simulations", {
        method: "POST",
        body: JSON.stringify({
          persona_id: String(formData.get("persona_id") || ""),
          question_guide_id: String(formData.get("question_guide_id") || ""),
          protocol_id: String(formData.get("protocol_id") || "") || null,
          study_id: state.activeStudyId,
          model: String(formData.get("model") || "gpt-3.5-turbo"),
          prompt_version: String(formData.get("prompt_version") || "interview-v2"),
          repetitions: Number(formData.get("repetitions") || 1),
          temperature: Number(formData.get("temperature") || 0.7),
          inputs_authorized: formData.get("inputs_authorized") === "on",
        }),
      });
      setMessageState(output, `${result.repetitions.length} simulation run(s) saved with model, prompt, protocol and generation metadata.`);
      await refresh();
    } catch (error) {
      setMessageState(output, error.message, { error: true });
    } finally {
      stopButtonLoading(submitButton);
    }
  }, { signal });

  await refresh();
}

function evidenceCoverage(item) {
  return { label: "AI suggestion · verify excerpts", score: 0, tone: "low" };
}

function buildEvidenceItems(payload) {
  const themeReview = Array.isArray(payload.theme_review) ? payload.theme_review.filter(Boolean) : [];
  if (themeReview.length) return themeReview;

  const realQuotes = Array.isArray(payload.quotes?.real) ? payload.quotes.real : [];
  const aiQuotes = Array.isArray(payload.quotes?.ai) ? payload.quotes.ai : [];
  const quoteCount = Math.max(realQuotes.length, aiQuotes.length);
  if (quoteCount) {
    return Array.from({ length: quoteCount }, (_, index) => {
      const real = realQuotes[index] || {};
      const ai = aiQuotes[index] || {};
      return {
        theme: real.theme || ai.theme || `Evidence theme ${index + 1}`,
        real_evidence: real.quote || "",
        ai_evidence: ai.quote || "",
        review_note: real.why_it_matters || ai.why_it_matters || "",
      };
    });
  }

  const table = Array.isArray(payload.comparison_table) ? payload.comparison_table : [];
  return table.map((item, index) => ({
    theme: item.theme || `Comparison theme ${index + 1}`,
    real_evidence: item.real_pattern || "",
    ai_evidence: item.ai_pattern || "",
    review_note: item.research_implication || item.difference || "",
  }));
}

function comparisonNoteKey(comparisonId, index) {
  return `comparison-researcher-note:${state.auth.user?.id || "guest"}:${comparisonId || "latest"}:${index}`;
}

function evidenceSnippetCard(item, index, comparisonId) {
  const coverage = evidenceCoverage(item);
  const card = el("article", { className: "evidence-card" });
  const header = el("div", { className: "evidence-card__header" });
  const heading = el("div");
  heading.appendChild(el("span", { className: "panel-card__label", text: item.dimension || `Theme ${index + 1}` }));
  heading.appendChild(el("h3", { text: item.theme || "Evidence theme" }));
  header.appendChild(heading);
  header.appendChild(
    el("span", {
      className: `confidence-badge confidence-badge--${coverage.tone}`,
      text: coverage.label,
      attrs: { title: "An AI suggestion is not a confidence estimate or a human-validated finding." },
    }),
  );

  const snippets = el("div", { className: "evidence-card__snippets" });
  const real = el("div", { className: "evidence-snippet evidence-snippet--real" });
  real.appendChild(el("span", { text: "AI-proposed reference excerpt · verify source" }));
  real.appendChild(el("blockquote", { text: item.real_evidence || "No real-interview excerpt was returned for this theme." }));
  const ai = el("div", { className: "evidence-snippet evidence-snippet--ai" });
  ai.appendChild(el("span", { text: "AI-proposed simulation excerpt · verify source" }));
  ai.appendChild(el("blockquote", { text: item.ai_evidence || "No AI-interview excerpt was returned for this theme." }));
  snippets.append(real, ai);

  const interpretation = el("div", { className: "evidence-card__interpretation" });
  interpretation.appendChild(el("strong", { text: "Interpretive signal" }));
  interpretation.appendChild(el("p", { text: item.review_note || "Add a researcher note to document how this evidence should shape the analysis." }));

  const noteField = el("label", { className: "researcher-note" });
  const noteHeading = el("span", { className: "researcher-note__heading" });
  noteHeading.appendChild(el("strong", { text: "Researcher note" }));
  const noteStatus = el("small", { text: "Saved in this browser" });
  noteHeading.appendChild(noteStatus);
  const noteInput = el("textarea", {
    attrs: {
      rows: "3",
      placeholder: "Record your interpretation, caveat, or follow-up question…",
      "aria-label": `Researcher note for ${item.theme || `theme ${index + 1}`}`,
    },
  });
  const storageKey = comparisonNoteKey(comparisonId, index);
  try {
    noteInput.value = localStorage.getItem(storageKey) || "";
  } catch {
    noteStatus.textContent = "Browser storage unavailable";
  }
  noteInput.readOnly = true;
  noteInput.placeholder = "Open Evaluation to record a persistent, evidence-linked researcher judgment.";
  noteInput.addEventListener("input", () => {
    try {
      localStorage.setItem(storageKey, noteInput.value);
      noteStatus.textContent = "Saved in this browser";
    } catch {
      noteStatus.textContent = "Could not save locally";
    }
  });
  noteStatus.textContent = "Legacy browser note; copy into Evaluation to include in reports";
  const evaluationLink = el("a", {className:"button button--secondary",text:"Review and code in Evaluation",attrs:{href:`/evaluation?comparison=${encodeURIComponent(comparisonId)}`}});
  noteField.append(noteHeading, noteInput, evaluationLink);

  card.append(header, snippets, interpretation, noteField);
  return card;
}

function renderComparisonReport(container, payload, comparisonId = "latest") {
  container.replaceChildren();
  if (!payload || typeof payload !== "object") {
    container.appendChild(
      makeEmptyNote("No comparison evidence is available yet.", {
        label: "Generate a comparison",
        href: "#comparison-form",
      }),
    );
    return;
  }

  const overview = payload.overview || {};
  const overviewBlock = el("section", { className: "comparison-overview" });
  overviewBlock.appendChild(el("p", {className:"muted-copy",text:payload.assessment_mode === "local" ? "Local comparison pair — ready for researcher evaluation" : "AI-generated assessment — human verification required"}));
  if (payload.validation_warnings?.length) {
    overviewBlock.appendChild(el("p",{className:"evaluation-warning",text:`${payload.validation_warnings.length} suggested excerpt(s) failed source validation and will be excluded from evaluation codes. Review the original text before interpreting these suggestions.`}));
  }
  overviewBlock.appendChild(el("span", { className: "panel-card__label", text: "Key takeaway" }));
  overviewBlock.appendChild(
    el("h3", { text: overview.key_takeaway || "Review the evidence themes below before drawing a conclusion." }),
  );
  if (overview.real_summary || overview.ai_summary) {
    overviewBlock.appendChild(
      el("p", {
        text: joinNonEmpty([overview.real_summary, overview.ai_summary], " "),
      }),
    );
  }
  container.appendChild(overviewBlock);

  const evidenceItems = buildEvidenceItems(payload);
  const evidenceSection = el("section", { className: "comparison-evidence-section" });
  const evidenceHeading = el("div", { className: "section-heading" });
  const evidenceHeadingCopy = el("div");
  evidenceHeadingCopy.appendChild(el("span", { className: "panel-card__label", text: "Evidence review" }));
  evidenceHeadingCopy.appendChild(el("h3", { text: "Verify excerpts and capture your interpretation" }));
  evidenceHeadingCopy.appendChild(
    el("p", {
      className: "muted-copy",
      text: "AI-generated suggestions require verification. Open Evaluation to validate excerpts, code themes and save attributed researcher judgments.",
    }),
  );
  evidenceHeading.appendChild(evidenceHeadingCopy);
  evidenceSection.appendChild(evidenceHeading);
  const evidenceGrid = el("div", { className: "comparison-evidence-grid" });
  if (evidenceItems.length) {
    evidenceItems.forEach((item, index) => evidenceGrid.appendChild(evidenceSnippetCard(item, index, comparisonId)));
  } else {
    evidenceGrid.appendChild(makeEmptyNote("This comparison did not return excerpt-level evidence. Generate it again to produce a more reviewable result.", {
      label: "Generate another comparison",
      href: "#comparison-form",
    }));
  }
  evidenceSection.appendChild(evidenceGrid);
  container.appendChild(evidenceSection);

  const summaryHeading = el("h3", { className: "comparison-section-title", text: "Synthesis at a glance" });
  container.appendChild(summaryHeading);
  const summaryGrid = el("section", { className: "comparison-summary-grid" });
  buildComparisonCards(payload).forEach((card) => summaryGrid.appendChild(comparisonSummaryCard(card)));
  container.appendChild(summaryGrid);

  const caption = el("p", {
    className: "comparison-summary-caption",
    text: overview.key_takeaway || "Structured comparison synthesized from the current real and AI interview pair.",
  });
  container.appendChild(caption);

  const themeReview = Array.isArray(payload.theme_review) ? payload.theme_review : [];
  if (themeReview.length) {
    const themeSection = el("section", { className: "thematic-coding-section" });
    themeSection.appendChild(el("h3", { className: "comparison-section-title", text: "Thematic coding review" }));

    const themeGrid = el("div", { className: "thematic-coding-grid" });
    themeReview.forEach((item) => themeGrid.appendChild(thematicCodingCard(item)));
    themeSection.appendChild(themeGrid);
    container.appendChild(themeSection);
  }

  if (payload.markdown_report) {
    const block = el("details", { className: "report-block comparison-narrative" });
    block.appendChild(el("summary", { text: "Open full narrative report" }));
    block.appendChild(el("p", { text: payload.markdown_report }));
    container.appendChild(block);
  }
}

async function initComparisons(signal) {
  if (requireActiveStudy("comparison-list", "Select a study before generating or viewing comparisons.")) return;
  const [transcripts, simulations, protocols] = await Promise.all([
    loadCollection("transcripts"),
    loadCollection("simulations"),
    loadCollection("protocols"),
  ]);

  populateSelect(document.getElementById("comparison-transcript-select"), transcripts);
  populateSelect(document.getElementById("comparison-simulation-select"), simulations, "id");
  populateSelect(document.getElementById("comparison-protocol-select"), protocols);

  const form = document.getElementById("comparison-form");
  const output = document.getElementById("comparison-output");
  const report = document.getElementById("comparison-report");
  const list = document.getElementById("comparison-list");
  let selectedComparisonId = "";

  async function refresh(preferredId = selectedComparisonId) {
    const comparisons = (await loadCollection("comparisons"))
      .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
    const selected = comparisons.find((item) => item.id === preferredId) || comparisons[0] || null;
    selectedComparisonId = selected?.id || "";
    renderResourceCards(
      list,
      comparisons,
      (comparison) => {
        const card = resourceCard(
          `Comparison ${comparison.id.slice(0, 8)}`,
          comparison.payload?.overview?.key_takeaway || "Open this comparison to review its evidence.",
          [formatDate(comparison.created_at), comparison.id === selectedComparisonId ? "Currently reviewing" : "Saved comparison"],
        );
        const button = el("button", {
          className: `button ${comparison.id === selectedComparisonId ? "button--primary" : "button--secondary"}`,
          text: comparison.id === selectedComparisonId ? "Reviewing evidence" : "Review evidence",
          attrs: { type: "button" },
        });
        button.addEventListener("click", async () => {
          selectedComparisonId = comparison.id;
          renderComparisonReport(report, comparison.payload, comparison.id);
          await refresh(comparison.id);
        });
        card.appendChild(button);
        card.appendChild(el("a", {className:"text-link",text:"Evaluate this comparison",attrs:{href:`/evaluation?comparison=${comparison.id}`}}));
        return card;
      },
      {
        message: "No comparison reports exist for this study.",
        action: { label: "Generate your first comparison", href: "#comparison-form" },
      },
    );
    if (selected) {
      renderComparisonReport(report, selected.payload, selected.id);
    } else {
      renderComparisonReport(report, null);
    }
  }

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submitButton = form.querySelector('button[type="submit"]');
    const formData = new FormData(form);
    try {
      startButtonLoading(submitButton, "Generating comparison...");
      setMessageState(output, "Comparing the selected transcript and simulation...", { loading: true });
      const result = await callApi("/api/comparisons", {
        method: "POST",
        body: JSON.stringify({
          transcript_id: String(formData.get("transcript_id") || ""),
          simulation_id: String(formData.get("simulation_id") || ""),
          protocol_id: String(formData.get("protocol_id") || "") || null,
          study_id: state.activeStudyId,
          assessment_mode: String(formData.get("assessment_mode") || "local"),
        }),
      });
      setMessageState(output, "Comparison saved. Open Evaluation to define criteria, code excerpts and record judgments.");
      selectedComparisonId = result.id;
      await refresh(result.id);
    } catch (error) {
      setMessageState(output, error.message, { error: true });
    } finally {
      stopButtonLoading(submitButton);
    }
  }, { signal });

  await refresh();
}

function renderSupportAgentResult(container, ticket) {
  if (!container) return;
  if (!ticket) {
    container.replaceChildren(
      makeEmptyNote("Submit a support request to see the response here.", {
        label: "Create a support request",
        href: "#support-ticket-form",
      }),
    );
    return;
  }

  const result = el("article", { className: "support-agent-result" });
  result.appendChild(el("span", { className: "panel-card__label", text: "Request received" }));
  result.appendChild(el("h3", { text: ticket.subject || "Support request" }));
  result.appendChild(el("p", { className: "support-response-copy", text: ticket.suggested_response || "Thanks. Your request has been received." }));
  if (ticket.escalation_required) {
    result.appendChild(el("p", { className: "muted-copy", text: "This request may need a support owner to review it before final resolution." }));
  }
  container.replaceChildren(result);
}

async function initSupport(signal) {
  const form = document.getElementById("support-ticket-form");
  const output = document.getElementById("support-ticket-output");
  const result = document.getElementById("support-agent-result");

  renderSupportAgentResult(result, null);

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submitButton = form.querySelector('button[type="submit"]');
    const formData = new FormData(form);
    const payload = {
      customer_name: String(formData.get("customer_name") || "").trim(),
      customer_email: String(formData.get("customer_email") || "").trim(),
      product_area: String(formData.get("product_area") || "").trim() || "General workspace",
      category: String(formData.get("category") || "other"),
      priority: String(formData.get("priority") || "normal"),
      subject: String(formData.get("subject") || "").trim(),
      description: String(formData.get("description") || "").trim(),
      study_id: state.activeStudyId || null,
    };

    try {
      startButtonLoading(submitButton, "Submitting...");
      setMessageState(output, "Submitting your request...", { loading: true });
      const record = await callApi("/api/support-tickets", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setMessageState(output, "Request submitted. Your response is ready.");
      form.reset();
      const productArea = form.querySelector('input[name="product_area"]');
      if (productArea) productArea.value = "Research workspace";
      renderSupportAgentResult(result, record);
    } catch (error) {
      setMessageState(output, error.message, { error: true });
    } finally {
      stopButtonLoading(submitButton);
    }
  }, { signal });

}

async function initSettings(signal) {
  const stateNode = document.getElementById("settings-state");
  if (stateNode) {
    stateNode.replaceChildren(
      resourceCard("Current page", PAGE_LABELS[page] || page),
      resourceCard("Signed-in identity", state.auth.authenticated ? formatUserDisplayName(state.auth.user) : "Not signed in"),
      resourceCard("Active study", currentStudy() ? currentStudy().name : "No active study selected"),
      resourceCard("Known studies in browser session", `${state.studies.length}`),
    );
  }

  const consentNode = document.getElementById("settings-consent");
  if (consentNode) {
    const consentCard = resourceCard("Analytics and A/B testing", consentStatusDescription(), [
      consentStatusLabel(),
      state.consent.updatedAt ? `Updated ${formatDate(state.consent.updatedAt)}` : "No choice saved yet",
    ]);
    const actions = el("div", { className: "meta-row" });
    const declineButton = el("button", {
      className: "button button--secondary",
      text: "Decline tracking",
      attrs: { type: "button" },
    });
    const acceptButton = el("button", {
      className: "button button--primary",
      text: "Accept tracking",
      attrs: { type: "button" },
    });

    const onConsentClick = async (status, button, loadingText) => {
      try {
        startButtonLoading(button, loadingText);
        await updatePrivacyConsent(status);
        renderHeader();
        renderConsentBanner();
        await initSettings(signal);
        if (status === CONSENT_ACCEPTED) {
          trackAnalyticsEvent("consent_accepted", { source: "settings" });
        }
      } catch (error) {
        console.error("Unable to update consent settings.", error);
      } finally {
        stopButtonLoading(button);
      }
    };

    declineButton.addEventListener("click", async () => {
      await onConsentClick(CONSENT_DECLINED, declineButton, "Saving...");
    }, { signal });
    acceptButton.addEventListener("click", async () => {
      await onConsentClick(CONSENT_ACCEPTED, acceptButton, "Saving...");
    }, { signal });

    actions.append(declineButton, acceptButton);
    consentCard.appendChild(actions);
    consentNode.replaceChildren(consentCard);
  }

  document.getElementById("clear-study-selection")?.addEventListener("click", async () => {
    setActiveStudyId("");
    await refreshCurrentPage();
  }, { signal });
}

async function initSignIn(signal) {
  if (state.auth.authenticated) {
    window.location.assign("/dashboard");
    return;
  }

  const form = document.getElementById("sign-in-form");
  const output = document.getElementById("sign-in-output");
  const signInModeButton = document.getElementById("auth-mode-sign-in");
  const signUpModeButton = document.getElementById("auth-mode-sign-up");
  const authModeLabel = document.getElementById("auth-mode-label");
  const authModeCopy = document.getElementById("auth-mode-copy");
  const submitButton = form?.querySelector('button[type="submit"]');
  const passwordInput = form?.querySelector('input[name="password"]');
  const title = document.querySelector(".panel-card--auth h1");
  let authMode = "sign-in";

  function refreshAuthModeUi() {
    if (!submitButton) return;
    submitButton.textContent = authMode === "sign-up" ? "Create account" : "Sign in";
    if (title) {
      title.textContent =
        authMode === "sign-up"
          ? "Create your research account."
          : "Sign in to your research desk.";
    }
    if (authModeLabel) {
      authModeLabel.textContent = authMode === "sign-up" ? "Create your account" : "Welcome back";
    }
    if (authModeCopy) {
      authModeCopy.textContent =
        authMode === "sign-up"
          ? "Use your email and a password with at least 12 characters."
          : "Continue with the email you use for your research.";
    }
    if (passwordInput) {
      passwordInput.autocomplete = authMode === "sign-up" ? "new-password" : "current-password";
      if (authMode === "sign-up") {
        passwordInput.minLength = 12;
      } else {
        passwordInput.removeAttribute("minlength");
      }
    }
    signInModeButton?.classList.toggle("is-active", authMode === "sign-in");
    signUpModeButton?.classList.toggle("is-active", authMode === "sign-up");
    signInModeButton?.setAttribute("aria-pressed", authMode === "sign-in" ? "true" : "false");
    signUpModeButton?.setAttribute("aria-pressed", authMode === "sign-up" ? "true" : "false");
  }

  signInModeButton?.addEventListener("click", () => {
    authMode = "sign-in";
    setNodeContent(output, "Enter your credentials to start a session.");
    refreshAuthModeUi();
  }, { signal });
  signUpModeButton?.addEventListener("click", () => {
    authMode = "sign-up";
    setNodeContent(output, "Create-account mode enabled. Submit the form below to register.");
    refreshAuthModeUi();
  }, { signal });
  refreshAuthModeUi();

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(form);
    const email = String(formData.get("email") || "").trim();
    const password = String(formData.get("password") || "");
    if (!email || !password) {
      setNodeContent(output, "Email and password are required.");
      return;
    }

    try {
      startButtonLoading(submitButton, authMode === "sign-up" ? "Creating account..." : "Signing in...");
      setMessageState(output, authMode === "sign-up" ? "Creating your account..." : "Starting your session...", { loading: true });
      const endpoint = authMode === "sign-up" ? "/api/auth/sign-up" : "/api/auth/sign-in";
      const result = await callApi(endpoint, {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });

      if (result?.authenticated) {
        setMessageState(output, result?.message || "Signed in successfully. Redirecting...");
        window.setTimeout(() => window.location.assign("/dashboard"), 250);
        return;
      }

      if (authMode === "sign-up") {
        setMessageState(
          output,
          result?.message || "Account created. Check your email to confirm, then sign in.",
        );
        authMode = "sign-in";
        refreshAuthModeUi();
        return;
      }

      setMessageState(output, "Unable to start a session.");
    } catch (error) {
      setMessageState(output, error.message || "Sign in failed.", { error: true });
    } finally {
      stopButtonLoading(submitButton);
    }
  }, { signal });
}

async function initializeCurrentPage() {
  const signal = resetPageEventController();
  switch (page) {
    case "dashboard":
      await initDashboard();
      break;
    case "support":
      await initSupport(signal);
      break;
    case "studies":
      await initStudies(signal);
      break;
    case "workspace":
      await initWorkspace();
      break;
    case "protocol":
      await initProtocols(signal);
      break;
    case "personas":
      await initPersonas(signal);
      break;
    case "interview-guide":
      await initInterviewGuide(signal);
      break;
    case "transcripts":
      await initTranscripts(signal);
      break;
    case "simulations":
      await initSimulations(signal);
      break;
    case "comparisons":
      await initComparisons(signal);
      break;
    case "evaluation":
      await initEvaluation({ state, callApi, el, signal, requireActiveStudy, populateSelect });
      break;
    case "report":
      await initReport({ state, callApi, el, signal, requireActiveStudy, populateSelect });
      break;
    case "settings":
      await initSettings(signal);
      break;
    case "sign-in":
      await initSignIn(signal);
      break;
    default:
      break;
  }
}

async function refreshCurrentPage(options = {}) {
  renderHeader();
  renderConsentBanner();
  renderWorkspaceNav();
  renderPageContext();
  await initializeCurrentPage();
  trackAnalyticsEvent("page_view", { pageLabel: PAGE_LABELS[page] || page });
  if (options.scrollToTop) {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }
}

async function initPage() {
  try {
    await loadAuthSession();
    if (state.auth.authenticated) {
      loadActiveStudyId();
      await loadStudies();
      await loadPrivacyConsent();
    } else {
      state.studies = [];
      state.activeStudyId = "";
      resetConsentState();
      syncAnalyticsContext();
      localStorage.removeItem(STORAGE_KEY);
    }

    if (!PUBLIC_PAGES.has(page) && !state.auth.authenticated) {
      window.location.assign("/sign-in");
      return;
    }

    window.history.replaceState({ path: `${window.location.pathname}${window.location.search}${window.location.hash}` }, "", window.location.href);
    await refreshCurrentPage();
  } catch (error) {
    console.error(error);
  } finally {
    bodyReady();
  }
}

installPageTransitions();
window.addEventListener("popstate", async () => {
  await navigateTo(`${window.location.pathname}${window.location.search}${window.location.hash}`, {
    replaceHistory: true,
    force: true,
    scrollToTop: true,
  });
});
initPage();
