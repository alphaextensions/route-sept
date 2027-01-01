"use client";

/** The first stop on every page. Pages have their own main element, and this finds it. */
export const SkipLink = () => (
  <a
    href="#content"
    className="btn skip-link"
    onClick={(event) => {
      const main = document.querySelector<HTMLElement>("main");
      if (!main) return;
      event.preventDefault();
      main.tabIndex = -1;
      main.focus();
      main.scrollIntoView();
    }}
  >
    Skip to the content
  </a>
);
