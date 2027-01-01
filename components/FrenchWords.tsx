"use client";

import { Fragment, isValidElement, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import type { Glossary } from "@/content/glossary/schema";
import { keyOf, lookupOf, piecesOf, type Lookup } from "@/lib/glossary";
import { markQuoted, unbroken } from "./French";

let loading: Promise<Lookup> | undefined;
/** The glossary is big, so it comes once, and only when the learner asks to look words up. */
function loadGlossary(): Promise<Lookup> {
  loading ??= import("@/content/glossary/fr-en.json").then(({ default: glossary }) => lookupOf(glossary as unknown as Glossary));
  // A lost connection: the next press tries again.
  loading.catch(() => (loading = undefined));
  return loading;
}

/** The glossary while words can be looked up, for every text, until the learner turns it off or leaves the site. */
let inUse: Lookup | null = null;
const watchers = new Set<() => void>();
function use(lookup: Lookup | null) {
  inUse = lookup;
  for (const changed of watchers) changed();
}
function watch(changed: () => void) {
  watchers.add(changed);
  return () => void watchers.delete(changed);
}
const useGlossary = () => useSyncExternalStore(watch, () => inUse, () => null);
/** The box needs the browser's own popovers. Without them, and without JavaScript, there is no button. */
const usePopovers = () => useSyncExternalStore(() => () => {}, () => "popover" in HTMLElement.prototype, () => false);

/** Goes with the texts of a question that has been marked: makes the words of `FrenchWords` ready to be tapped. */
export function LookUpWords() {
  const on = useGlossary() !== null;
  const [failed, setFailed] = useState(false);
  if (!usePopovers()) return null;
  return (
    <div className="grid gap-1.5">
      <button
        type="button"
        aria-pressed={on}
        onClick={() => {
          setFailed(false);
          if (on) use(null);
          else loadGlossary().then(use, () => setFailed(true));
        }}
        className="inline-flex min-h-11 cursor-pointer items-center gap-2 justify-self-start rounded-xl border-2 border-control bg-background px-3.5 font-bold text-spruce hover:border-spruce aria-pressed:border-spruce aria-pressed:bg-spruce aria-pressed:text-on-spruce"
      >
        {on && <span aria-hidden="true">✓</span>}Look up words
      </button>
      {on && <p className="text-sm text-muted">Tap a French word to see what it means. On a keyboard, go to the text with Tab, then use the arrow keys and Enter.</p>}
      <p role="status" className="empty:sr-only">
        {failed && "The meanings didn’t load. Check your connection, then press the button again."}
      </p>
    </div>
  );
}

const wordIn = (root: HTMLElement, at: number) => root.querySelector<HTMLElement>(`[data-word="${at}"]`);

/** The text, cut where the quotes of the explanation begin and end. */
function partsOf(text: string, why: string | undefined): { text: string; quoted: boolean }[] {
  const marked = why ? markQuoted(text, why) : unbroken(text);
  return [marked].flat().map((part) => (isValidElement<{ children: string }>(part) ? { text: part.props.children, quoted: true } : { text: String(part), quoted: false }));
}

/**
 * French text of a question that has been marked. Plain, so that a screen reader reads it in one go, until the learner presses
 * "Look up words": then each word that the glossary knows shows its meaning when it is tapped. Never before the question is
 * marked: a meaning would help with the answer. `why`: the words that it quotes are marked, as in `markQuoted`.
 */
export function FrenchWords({ text, why }: { text: string; why?: string }) {
  const root = useRef<HTMLSpanElement>(null);
  const lookup = useGlossary();
  const [near, setNear] = useState(false);
  const waiting = lookup !== null && !near;
  useEffect(() => {
    if (!waiting) return;
    const observer = new IntersectionObserver((entries) => entries.some(({ isIntersecting }) => isIntersecting) && setNear(true), {
      // A little before it scrolls into sight. What is inside a closed question is nowhere, so it waits.
      rootMargin: "800px 0px",
    });
    observer.observe(root.current!);
    return () => observer.disconnect();
  }, [waiting]);

  const parts = partsOf(text, why);
  if (lookup && near) return <Words parts={parts} lookup={lookup} />;
  return (
    <span ref={root} lang="fr">
      {parts.map(({ text, quoted }, i) => (quoted ? <mark key={i}>{text}</mark> : text))}
    </span>
  );
}

/**
 * The same text with its words ready to be tapped. It is one stop for the Tab key, and the arrow keys go from word to word:
 * a stop for each word would put hundreds of them before the next button.
 */
function Words({ parts, lookup }: { parts: ReturnType<typeof partsOf>; lookup: Lookup }) {
  const root = useRef<HTMLSpanElement>(null);
  const box = useRef<HTMLSpanElement>(null);
  /** The word that the Tab key goes to. */
  const [current, setCurrent] = useState(0);
  const [open, setOpen] = useState<{ at: number; key: string } | null>(null);
  /** The word that was open when the finger came down: by the time of the click, the browser has closed its box. */
  const pressed = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const bubble = box.current!;
    if (!bubble.matches(":popover-open")) bubble.showPopover();
    const word = [...wordIn(root.current!, open.at)!.getClientRects()].at(-1)!;
    const { width, height } = bubble.getBoundingClientRect();
    const { clientWidth, clientHeight } = document.documentElement;
    const below = word.bottom + 6;
    const top = below + height > clientHeight - 8 && word.top - height - 6 > 0 ? word.top - height - 6 : below;
    bubble.style.left = `${Math.max(8, Math.min(word.left, clientWidth - width - 8)) + window.scrollX}px`;
    bubble.style.top = `${top + window.scrollY}px`;
  }, [open]);

  const numberOf = (target: EventTarget) => {
    const word = (target as Element).closest<HTMLElement>("[data-word]");
    return word && { at: Number(word.dataset.word), key: keyOf(word.textContent) };
  };
  function close() {
    if (box.current?.matches(":popover-open")) box.current.hidePopover();
    setOpen(null);
  }

  function onClick(event: MouseEvent) {
    const word = numberOf(event.target);
    if (!word) return;
    setCurrent(word.at);
    if (pressed.current === word.at) close();
    else setOpen(word);
    pressed.current = null;
  }
  function onKeyDown(event: KeyboardEvent) {
    const word = numberOf(event.target);
    if (!word || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (open?.at === word.at) close();
      else setOpen(word);
      return;
    }
    if (event.key === "Escape" && open) return close();
    const last = root.current!.querySelectorAll("[data-word]").length - 1;
    const to = { ArrowRight: Math.min(word.at + 1, last), ArrowLeft: Math.max(word.at - 1, 0), Home: 0, End: last }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    close();
    setCurrent(to);
    wordIn(root.current!, to)!.focus();
  }

  let count = 0;
  const shown = parts.map(({ text, quoted }, i) => {
    const words = piecesOf(text, (key) => lookup.has(key)).map((piece, j) => {
      if (!piece.key || !lookup.has(piece.key)) return piece.text;
      const at = count++;
      return (
        <span
          key={j}
          // Not a <button>: that one can't be part of a line of text, and would let a comma start the next line.
          role="button"
          tabIndex={at === current ? 0 : -1}
          data-word={at}
          aria-expanded={open?.at === at || undefined}
          className="cursor-pointer rounded-sm decoration-2 underline-offset-4 hover:underline aria-expanded:bg-spruce aria-expanded:text-on-spruce"
        >
          {piece.text}
        </span>
      );
    });
    return quoted ? <mark key={i}>{words}</mark> : <Fragment key={i}>{words}</Fragment>;
  });

  const meanings = open && lookup.get(open.key);
  return (
    <>
      <span
        ref={root}
        lang="fr"
        onPointerDown={(event) => {
          pressed.current = open && numberOf(event.target)?.at === open.at ? open.at : null;
        }}
        onClick={onClick}
        onKeyDown={onKeyDown}
        onBlur={({ relatedTarget }) => !root.current!.contains(relatedTarget) && close()}
      >
        {shown}
      </span>
      {/* At the end of the page: here it would become part of the heading or the option that the text stands in. */}
      {createPortal(
        <>
          {/* The box is for the eye. A screen reader hears the same from the line under it. */}
          <span
            ref={box}
            popover="auto"
            aria-hidden="true"
            data-meaning
            onToggle={({ newState }) => newState === "closed" && setOpen(null)}
            className="absolute inset-auto m-0 w-max max-w-[min(20rem,calc(100vw-1rem))] rounded-xl border-2 border-control bg-background px-3.5 py-2.5 leading-snug text-text"
          >
            {meanings?.map(({ lemma, pos, en }) => (
              <span key={`${lemma} ${pos}`} className="block not-first:mt-2 not-first:border-t not-first:border-line not-first:pt-2">
                <strong lang="fr">{lemma}</strong> <span className="text-sm text-muted">{pos}</span>
                <span className="block">{en}</span>
              </span>
            ))}
          </span>
          <span role="status" data-meaning-said className="sr-only">
            {meanings?.map(({ lemma, pos, en }) => `${lemma}, ${pos}: ${en}.`).join(" ")}
          </span>
        </>,
        document.body,
      )}
    </>
  );
}
