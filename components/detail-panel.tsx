"use client";

import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowIcon } from "./icons";
import type { Detail, DetailLines } from "../lib/detail";

// The Technical details of a "Try it": what TrustGate's and Payflow's share.

type Blocks = Record<string, DetailLines>;

export const fileName = (file: string) => file.split("/").at(-1) ?? file;

/** Keeps the room of the largest of `sizes`, whatever it shows, so nothing moves when that changes. */
export function Steady({ children, className = "", sizes }: { children?: ReactNode; className?: string; sizes: ReactNode[] }) {
  return (
    <span className={`lab-steady ${className}`}>
      {children}
      {sizes.map((size, index) => <span aria-hidden="true" className="lab-size" key={index}>{size}</span>)}
    </span>
  );
}

/** What it shows and, unseen after a moment, what it showed before. `name` says when that is something else. */
export function Swap({ children, name }: { children: ReactNode; name: string }) {
  const [shown, setShown] = useState<{ children: ReactNode; name: string; old: ReactNode; turn: number }>({ children, name, old: null, turn: 0 });
  if (shown.name !== name) setShown({ children, name, old: shown.children, turn: shown.turn + 1 });
  const { old, turn } = shown;
  return (
    <>
      {turn ? <span aria-hidden="true" className="lab-old" inert key={turn - 1}>{old}</span> : null}
      <span className="lab-new" data-enters={turn > 0 || undefined} key={turn}>{children}</span>
    </>
  );
}

/** What it is now or, once it is gone, what it was, so a part keeps its words while it fades out. */
export function useLast<T>(value: T | null) {
  const [last, setLast] = useState(value);
  if (value !== null && value !== last) setLast(value);
  return value ?? last;
}

/** Long code wraps after a dot, bracket, comma or colon before it wraps inside a word. The text is unchanged. */
export function Wrapping({ text }: { text: string }) {
  return text.split(/(->)|(?<=[.(,:])(?=[^\s])/).filter(Boolean).map((part, index) => <Fragment key={index}>{part === "->" ? <span className="lab-whole">{part}</span> : <>{index ? <wbr /> : null}{part}</>}</Fragment>);
}

export function Lines({ lines, marked }: { lines: DetailLines["lines"]; marked?: number | null }) {
  return (
    <code className="lab-code">
      {lines.map(({ number, text }) => (
        <span className="lab-code-line" data-marked={number === marked || undefined} data-n={number} key={number} style={{ "--inset": text.length - text.trimStart().length } as CSSProperties}>
          {text.trim() ? <Wrapping text={text.trimStart()} /> : " "}
        </span>
      ))}
    </code>
  );
}

/** A link into the repo. */
export function CodeLink({ children, href }: { children: ReactNode; href: string }) {
  return <a className="lab-code-link" href={href} rel="noreferrer" target="_blank">{children}<span className="sr-only">, opens in a new tab</span><ArrowIcon /></a>;
}

const said: Record<Detail["sign"], string> = { "=": "the same as ", "≠": "not the same as ", "<": "less than ", "?": "compared with ", "→": "" };
const spoken = ({ captions: [first, second], left, right, sign }: Detail) => `${first} ${left}, ${right === "?" ? `${second} not known yet` : `${said[sign]}${second} ${right}`}`;

const longestLink = (blocks: Blocks) => Object.values(blocks)
  .flatMap(({ file, lines }) => lines.map(({ number }) => `${fileName(file)}, line ${number}`))
  .reduce((longest, link) => (link.length > longest.length ? link : longest));

/** Lays the band on the marked line. It glides there, unless it wasn't on a line yet or the change is no step of the run. */
function placeBand(block: HTMLElement, atOnce: boolean) {
  const band = block.querySelector<HTMLElement>(".lab-band");
  const line = block.querySelector<HTMLElement>(".lab-new [data-marked]");
  if (!band) return;
  if (!line) {
    delete band.dataset.on;
    return;
  }
  const { offsetHeight, offsetTop } = line;
  const jumps = atOnce || band.dataset.on === undefined;
  if (jumps) band.style.transition = "none";
  band.style.transform = `translateY(${offsetTop}px)`;
  band.style.blockSize = `${offsetHeight}px`;
  if (atOnce) band.dataset.on = "";
  if (jumps) {
    band.getBoundingClientRect();
    band.style.transition = "";
  }
  band.dataset.on = "";
}

/** The lines the run has reached, with one band on the line that is asked or that decided. */
function Code({ blocks, code, line }: { blocks: Blocks; code: string; line: number | null }) {
  const block = useRef<HTMLDivElement>(null);
  const drawn = useRef(false);
  useLayoutEffect(() => {
    if (block.current) placeBand(block.current, !drawn.current);
    drawn.current = true;
  }, [code, line]);
  useEffect(() => {
    if (!block.current || typeof ResizeObserver === "undefined") return;
    const element = block.current;
    let width = element.offsetWidth;
    const observer = new ResizeObserver(() => {
      if (element.offsetWidth === width) return;
      width = element.offsetWidth;
      placeBand(element, true);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="lab-lines" ref={block}>
      <span aria-hidden="true" className="lab-band" />
      <Steady sizes={Object.values(blocks).map(({ lines }, index) => <Lines key={index} lines={lines} />)}>
        <Swap name={code}><Lines lines={blocks[code].lines} marked={line} /></Swap>
      </Steady>
    </div>
  );
}

/** As long as the panel takes to fade out in break-it.css. */
const LEAVES = 100;

/**
 * How a case decides, for engineers: one comparison, one sentence and the lines behind them. It follows
 * the picture quietly while a run plays, and comes forward with the answer.
 */
export function DetailPanel<Code extends string>({ blocks, children, detail, hrefFor, label, more, sentences, shown }: {
  /** Every block of code it can show. */
  blocks: Record<Code, DetailLines>;
  /** The list under the panel, once it is opened. */
  children: (list: { id: string; leaving?: true }) => ReactNode;
  detail: Detail<Code>;
  /** The line in the repo, or the file while nothing is decided. */
  hrefFor: (code: Code, line: number | null) => string;
  label: string;
  /** The words of the key that opens the list, and of the same key once it is open. */
  more: { hide: string; show: string };
  /** Every sentence it can show, so it keeps room for the longest. */
  sentences: string[];
  shown: boolean;
}) {
  const [{ enters, present }, setPresence] = useState({ enters: false, present: shown });
  const [open, setOpen] = useState(false);
  const listId = useId();
  if (shown && !present) setPresence({ enters: true, present: true });
  useEffect(() => {
    if (shown) return;
    const timer = window.setTimeout(() => setPresence({ enters: false, present: false }), LEAVES);
    return () => window.clearTimeout(timer);
  }, [shown]);
  if (!present) return null;

  const { captions, code, left, line, phase, right, sentence, sign, wrong } = detail;
  const answered = phase === "answered";
  const file = fileName(blocks[code].file);
  const linkName = answered && line !== null ? `${file}, line ${line}` : file;
  const leaving = shown ? undefined : true;
  const room = { "--caption": captions[0].length, "--left": left.length } as CSSProperties;
  return (
    <>
      <section aria-label={label} className="lab-technical" data-enters={enters || undefined} data-leaving={leaving} data-phase={phase} inert={leaving}>
        <div aria-label={spoken(detail)} className="lab-compare" role="img" style={room}>
          <span className="lab-values">
            <span><Swap name={left}>{left}</Swap></span>
            <span className="lab-sign"><Swap name={sign}>{sign}</Swap></span>
            <span data-wrong={wrong || undefined}><Swap name={right}>{right}</Swap></span>
          </span>
          <span className="lab-captions">
            {captions.map((caption, index) => <span key={index}><span><Swap name={caption}>{caption}</Swap></span></span>)}
          </span>
        </div>
        <p className="lab-sentence"><Steady sizes={sentences}><Swap name={sentence}>{sentence}</Swap></Steady></p>
        <Code blocks={blocks} code={code} line={line} />
        <div className="lab-foot">
          <a href={hrefFor(code, answered ? line : null)} rel="noreferrer" target="_blank">
            <Steady sizes={[longestLink(blocks)]}><Swap name={linkName}>{linkName}</Swap></Steady>
            <span className="sr-only">, opens in a new tab</span>
          </a>
          <button aria-controls={open ? listId : undefined} aria-expanded={open} onClick={() => setOpen(!open)} type="button">
            <Steady sizes={[more.show, more.hide]}><span>{open ? more.hide : more.show}</span></Steady>
          </button>
        </div>
      </section>
      {open ? children({ id: listId, leaving }) : null}
    </>
  );
}
