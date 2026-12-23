"use client";

import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowIcon } from "./icons";
import { trustgateCodeLink } from "../lib/device-proof";
import { HEADER, serverChecks, type CheckId, type CheckStatus, type LabAnswer } from "../lib/lab";
import { detailLines, detailLink, everySentence, type Detail, type DetailLines } from "../lib/lab-detail";
import { checkSource, labProofFor } from "../lib/lab-proof";
import type { CodeExcerpt } from "../lib/pay-rounds";

const fileName = (file: string) => file.split("/").at(-1) ?? file;

/** Keeps the room of the largest of `sizes`, whatever it shows, so nothing moves when that changes. */
function Steady({ children, className = "", sizes }: { children?: ReactNode; className?: string; sizes: ReactNode[] }) {
  return (
    <span className={`lab-steady ${className}`}>
      {children}
      {sizes.map((size, index) => <span aria-hidden="true" className="lab-size" key={index}>{size}</span>)}
    </span>
  );
}

/** What it shows and, unseen after a moment, what it showed before. `name` says when that is something else. */
function Swap({ children, name }: { children: ReactNode; name: string }) {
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

/** Long code wraps after a dot, bracket, comma or colon before it wraps inside a word. The text is unchanged. */
function Wrapping({ text }: { text: string }) {
  return text.split(/(->)|(?<=[.(,:])(?=[^\s])/).filter(Boolean).map((part, index) => <Fragment key={index}>{part === "->" ? <span className="lab-whole">{part}</span> : <>{index ? <wbr /> : null}{part}</>}</Fragment>);
}

function Lines({ lines, marked }: { lines: DetailLines["lines"]; marked?: number | null }) {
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

const said: Record<Detail["sign"], string> = { "=": "the same as", "≠": "not the same as", "<": "less than", "?": "compared with" };
const spoken = ({ captions: [first, second], left, right, sign }: Detail) => `${first} ${left}, ${right === "?" ? `${second} not known yet` : `${said[sign]} ${second} ${right}`}`;

const blocks = Object.values(detailLines);
const longestLink = blocks.flatMap(({ file, lines }) => lines.map(({ number }) => `${fileName(file)}, line ${number}`)).reduce((longest, link) => (link.length > longest.length ? link : longest));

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

/** The lines of TrustGate that the paper has reached, with one band on the line that is asked or that decided. */
function Code({ code, line }: Pick<Detail, "code" | "line">) {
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
      <Steady sizes={blocks.map(({ lines }, index) => <Lines key={index} lines={lines} />)}>
        <Swap name={code}><Lines lines={detailLines[code].lines} marked={line} /></Swap>
      </Steady>
    </div>
  );
}

function RepoLink({ children, file, from, to }: { children: ReactNode; file: string; from: number; to?: number }) {
  return <a className="lab-code-link" href={trustgateCodeLink(file, from, to)} rel="noreferrer" target="_blank">{children}<span className="sr-only">, opens in a new tab</span><ArrowIcon /></a>;
}

const statusWord: Record<CheckStatus, string> = { idle: "Waiting", passed: "Passed", stopped: "Stopped here", unreached: "Not reached", skipped: "Payments only" };
const faultOf: Partial<Record<CheckId, [field: string, state: string]>> = {
  time: ["Time", "Too old"],
  charged: ["Charge-once key", "Already charged"],
  code: ["One-time code", "Already used"],
  signature: ["Body", "Changed since signing"],
};

const sample = {
  body: JSON.stringify({ amountMinor: 1_250_000, currency: "IDR", merchantReference: "TG-2026-12-23", payee: "trustgate-store" }),
  code: "0".repeat(32),
  hash: "0".repeat(64),
  key: `k_${"0".repeat(16)}`,
  once: `pay_${"0".repeat(32)}`,
  signature: "0".repeat(88),
  time: "2026-12-23T00:00:00.000Z",
};

function Row({ children, decided, name, note, state, status }: { children?: ReactNode; decided?: boolean; name: string; note?: string; state?: string; status?: string }) {
  return (
    <li data-decided={decided || undefined} data-status={status}>
      <span className="lab-row-name">{name}{note ? <> <code>{note}</code></> : null}</span>
      <span className="lab-row-state">{state}</span>
      <span className="lab-row-value">{children}</span>
    </li>
  );
}

/** A value of the request. Values are the same length in every run, so a sample keeps their room. */
function Value({ children, none, room }: { children?: string; none?: string; room: string }) {
  return <Steady sizes={[<code key="room">{room}</code>]}>{children ? <code>{children}</code> : <span className="lab-none">{none}</span>}</Steady>;
}

const placeOf = ({ from, lines }: CodeExcerpt) => (lines.length > 1 ? `lines ${from} to ${from + lines.length - 1}` : `line ${from}`);

/** What the server answered, and the tests and code behind it. */
function Behind({ answer, code: { file: decidedFile }, line }: Finished) {
  const { code, notes, result, tests } = labProofFor(answer);
  return (
    <>
      <h4>What the server answered</h4>
      <p><code>{result}</code></p>
      <h4>The tests for this rule</h4>
      <ul>
        {tests.map(({ file, line: at, name }) => <li key={name}><span>{name}</span><RepoLink file={file} from={at}><code>{fileName(file)}:{at}</code></RepoLink></li>)}
      </ul>
      <h4>The code behind it</h4>
      {notes.map((note) => <p key={note}>{note}</p>)}
      {code.map((excerpt) => {
        const { file, from, lines } = excerpt;
        return (
          <figure className="lab-excerpt" key={`${file}:${from}`}>
            <figcaption><RepoLink file={file} from={from} to={from + lines.length - 1}><code>{fileName(file)}</code>, {placeOf(excerpt)}</RepoLink></figcaption>
            <Lines lines={lines.map((text, index) => ({ number: from + index, text }))} marked={decidedFile === file ? line : null} />
          </figure>
        );
      })}
    </>
  );
}

/** An answer with the lines that decided it. */
type Finished = { answer: LabAnswer; code: DetailLines; line: number | null };
type Answers = {
  /** The last finished answer. Null before the first run and while one plays. */
  answer: LabAnswer | null;
  /** How many checks the machine has read in the run that plays. It stops at the one that stopped the paper. */
  read: number;
  /** The answer that is being played. */
  reading: LabAnswer | null;
};

/**
 * Everything behind the comparison, as plain lists. The checks fill in while the machine reads. The rest is
 * about the last answer, and stays until the next one, so the page never gets shorter under the reader.
 */
function Everything({ answer, id, last, leaving, read, reading }: Answers & { id: string; last: Finished | null; leaving?: true }) {
  const source = answer ?? reading;
  const request = last?.answer.deliveries.at(-1)?.request;
  const stopped = last && serverChecks.find(({ id: check }) => last.answer.checks[check] === "stopped")?.id;
  const [faulty, fault] = (stopped && faultOf[stopped]) || [];
  const signed = (name: string) => (fault && name === faulty ? fault : "Signed");
  const fields: Array<[name: string, header: string, room: string]> = [
    ["Time", HEADER.timestamp, sample.time],
    ["One-time code", HEADER.nonce, sample.code],
    ["Key", HEADER.keyId, sample.key],
    ["Charge-once key", HEADER.idempotencyKey, sample.once],
  ];
  return (
    <div className="lab-everything" data-last={!answer || undefined} data-leaving={leaving} id={id} inert={leaving}>
      <div>
        <h4>The test server&apos;s checks, in its order</h4>
        <ol className="lab-rows lab-rows-numbered">
          {serverChecks.map(({ id: check, name }, index) => {
            const status = source && (answer || index < read) ? source.checks[check] : "idle";
            const { answer: word, link } = checkSource(check, source?.endpoint ?? "pay");
            return (
              <Row decided={status === "stopped"} key={check} name={name} state={source?.outcome === "repeated" && status === "stopped" ? "Answered here" : statusWord[status]} status={status}>
                <a className="lab-code-link" href={link} rel="noreferrer" target="_blank"><code>{word}</code><span className="sr-only">, opens in a new tab</span><ArrowIcon /></a>
              </Row>
            );
          })}
        </ol>
        <h4>The request, and what its signature covers</h4>
        <ul className="lab-rows lab-request">
          <Row name="Method and path" state={request && "Signed"}><Value room="POST /payments/reference">{request && `${request.method} ${request.path}`}</Value></Row>
          {fields.map(([name, header, room]) => {
            const value = request?.headers[header];
            return <Row decided={name === faulty} key={name} name={name} note={header} state={value ? signed(name) : undefined}><Value none={request && "Not sent: only payments carry one."} room={room}>{value}</Value></Row>;
          })}
          <Row decided={faulty === "Body"} name="Body" state={request ? signed("Body") : undefined}><Steady sizes={[<code key="room"><Wrapping text={sample.body} /></code>]}>{request ? <code><Wrapping text={request.body} /></code> : null}</Steady></Row>
          <Row name="SHA-256 of that body"><Value room={sample.hash}>{last?.answer.signingInput.split("\n").at(-1)}</Value></Row>
          <Row name="Signature" note={HEADER.signature}><Value room={sample.signature}>{request?.headers[HEADER.signature]}</Value></Row>
        </ul>
      </div>
      <div>
        {last ? <Behind {...last} /> : <p className="lab-none">Send a payment, and the answer, its tests and its code show here.</p>}
      </div>
      <p className="lab-none">This page runs a copy of these rules with real P-256 signatures. It leaves out Android Keystore, key attestation, revoked keys, confirmations, the daily amount limit and the account&apos;s habit checks.</p>
    </div>
  );
}

/** As long as the panel takes to fade out in break-it.css. */
const LEAVES = 100;

/**
 * How TrustGate decides, for engineers: one comparison, one sentence and the lines behind them. It follows
 * the paper quietly while a run plays, and comes forward with the answer.
 */
export function LabTechnical({ answer, detail, read, reading, shown }: Answers & { detail: Detail; shown: boolean }) {
  const [{ enters, present }, setPresence] = useState({ enters: false, present: shown });
  const [open, setOpen] = useState(false);
  const [last, setLast] = useState<Finished | null>(null);
  const listId = useId();
  if (answer && answer !== last?.answer) setLast({ answer, code: detailLines[detail.code], line: detail.phase === "answered" ? detail.line : null });
  if (shown && !present) setPresence({ enters: true, present: true });
  useEffect(() => {
    if (shown) return;
    const timer = window.setTimeout(() => setPresence({ enters: false, present: false }), LEAVES);
    return () => window.clearTimeout(timer);
  }, [shown]);
  if (!present) return null;

  const { captions, code, left, line, phase, right, sentence, sign, wrong } = detail;
  const answered = phase === "answered";
  const file = fileName(detailLines[code].file);
  const linkName = answered && line !== null ? `${file}, line ${line}` : file;
  const leaving = shown ? undefined : true;
  const room = { "--caption": captions[0].length, "--left": left.length } as CSSProperties;
  return (
    <>
      <section aria-label="How TrustGate decided" className="lab-technical" data-enters={enters || undefined} data-leaving={leaving} data-phase={phase} inert={leaving}>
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
        <p className="lab-sentence"><Steady sizes={everySentence}><Swap name={sentence}>{sentence}</Swap></Steady></p>
        <Code code={code} line={line} />
        <div className="lab-foot">
          <a href={detailLink(code, answered ? line : null)} rel="noreferrer" target="_blank">
            <Steady sizes={[longestLink]}><Swap name={linkName}>{linkName}</Swap></Steady>
            <span className="sr-only">, opens in a new tab</span>
          </a>
          <button aria-controls={open ? listId : undefined} aria-expanded={open} onClick={() => setOpen(!open)} type="button">
            <Steady sizes={["All checks, request and tests", "Hide checks, request and tests"]}><span>{open ? "Hide" : "All"} checks, request and tests</span></Steady>
          </button>
        </div>
      </section>
      {open ? <Everything answer={answer} id={listId} last={last} leaving={leaving} read={read} reading={reading} /> : null}
    </>
  );
}
