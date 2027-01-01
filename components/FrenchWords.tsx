"use client";

import { Fragment, isValidElement, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import type { Glossary } from "@/content/glossary/schema";
import { keyOf, lookupOf, piecesOf, type Lookup } from "@/lib/glossary";
import { markQuoted, unbroken } from "./French";

let loading: Promise<Lookup> | undefined;
/** The glossary is big, so it comes once, and only when words that can be tapped are in sight. */
function loadGlossary(): Promise<Lookup> {
  loading ??= import("@/content/glossary/fr-en.json").then(({ default: glossary }) => lookupOf(glossary as unknown as Glossary));
  // A lost connection: the next text tries again.
  loading.catch(() => (loading = undefined));
  return loading;
}

const wordIn = (root: HTMLElement, at: number) => root.querySelector<HTMLElement>(`[data-word="${at}"]`);

/** The text, cut where the quotes of the explanation begin and end. */
function partsOf(text: string, why: string | undefined): { text: string; quoted: boolean }[] {
  const marked = why ? markQuoted(text, why) : unbroken(text);
  return [marked].flat().map((part) => (isValidElement<{ children: string }>(part) ? { text: part.props.children, quoted: true } : { text: String(part), quoted: false }));
}

/**
 * French text in which each word that the glossary knows shows its meaning when it is tapped. Only for a question that has
 * been marked: before that, a meaning would help with the answer. `why`: the words that it quotes are marked, as in `markQuoted`.
 *
 * The text is one stop for the Tab key, and the arrow keys go from word to word: a stop for each word would put hundreds of
 * them before the next button. Without JavaScript, or until the glossary is there, it is plain text.
 */
export function FrenchWords({ text, why }: { text: string; why?: string }) {
  const root = useRef<HTMLSpanElement>(null);
  const box = useRef<HTMLSpanElement>(null);
  const [lookup, setLookup] = useState<Lookup | null>(null);
  /** The word that the Tab key goes to. */
  const [current, setCurrent] = useState(0);
  const [open, setOpen] = useState<{ at: number; key: string } | null>(null);
  /** The word that was open when the finger came down: by the time of the click, the browser has closed its box. */
  const pressed = useRef<number | null>(null);

  useEffect(() => {
    if (!("popover" in HTMLElement.prototype)) return;
    let gone = false;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some(({ isIntersecting }) => isIntersecting)) return;
      observer.disconnect();
      loadGlossary().then((glossary) => gone || setLookup(glossary), () => {});
      // A little before it scrolls into sight. What is inside a closed question is nowhere, so it waits.
    }, { rootMargin: "800px 0px" });
    observer.observe(root.current!);
    return () => {
      gone = true;
      observer.disconnect();
    };
  }, []);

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

  const parts = partsOf(text, why);
  let count = 0;
  const shown = parts.map(({ text, quoted }, i) => {
    const words = !lookup
      ? text
      : piecesOf(text, (key) => lookup.has(key)).map((piece, j) => {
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

  const meanings = open && lookup?.get(open.key);
  return (
    <span
      ref={root}
      onPointerDown={(event) => {
        pressed.current = open && numberOf(event.target)?.at === open.at ? open.at : null;
      }}
      onClick={onClick}
      onKeyDown={onKeyDown}
      onBlur={({ relatedTarget }) => !root.current!.contains(relatedTarget) && close()}
    >
      {shown}
      {lookup && (
        <>
          {/* The box is for the eye. A screen reader hears the same from the line under it. */}
          <span
            ref={box}
            popover="auto"
            aria-hidden="true"
            lang="en"
            data-meaning
            onToggle={({ newState }) => newState === "closed" && setOpen(null)}
            className="absolute inset-auto m-0 w-max max-w-[min(20rem,calc(100vw-1rem))] rounded-xl border-2 border-control bg-background px-3.5 py-2.5 text-left font-sans text-base leading-snug font-normal tracking-normal whitespace-normal text-text"
          >
            {meanings?.map(({ lemma, pos, en }) => (
              <span key={`${lemma} ${pos}`} className="block not-first:mt-2 not-first:border-t not-first:border-line not-first:pt-2">
                <strong lang="fr">{lemma}</strong> <span className="text-sm text-muted">{pos}</span>
                <span className="block">{en}</span>
              </span>
            ))}
          </span>
          <span role="status" lang="en" className="sr-only">
            {meanings?.map(({ lemma, pos, en }) => `${lemma}, ${pos}: ${en}.`).join(" ")}
          </span>
        </>
      )}
    </span>
  );
}

/** Goes once with the texts of a question. */
export const WordsHint = () => (
  <p className="text-sm text-muted">
    Tap a French word to see what it means. On a keyboard, go to the text with Tab, then use the arrow keys and Enter.
  </p>
);
