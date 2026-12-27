"use client";

import { useState, type ReactNode } from "react";
import { CodeLink, DetailPanel, fileName, Lines, Steady, Wrapping } from "./detail-panel";
import { trustgateCodeLink } from "../lib/device-proof";
import { HEADER, serverChecks, type CheckId, type CheckStatus, type LabAnswer } from "../lib/lab";
import { detailLines, detailLink, everySentence, type Detail, type DetailLines } from "../lib/lab-detail";
import { checkSource, labProofFor } from "../lib/lab-proof";
import type { CodeExcerpt } from "../lib/pay-rounds";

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
        {tests.map(({ file, line: at, name }) => <li key={name}><span>{name}</span><CodeLink href={trustgateCodeLink(file, at)}><code>{fileName(file)}:{at}</code></CodeLink></li>)}
      </ul>
      <h4>The code behind it</h4>
      {notes.map((note) => <p key={note}>{note}</p>)}
      {code.map((excerpt) => {
        const { file, from, lines } = excerpt;
        return (
          <figure className="lab-excerpt" key={`${file}:${from}`}>
            <figcaption><CodeLink href={trustgateCodeLink(file, from, from + lines.length - 1)}><code>{fileName(file)}</code>, {placeOf(excerpt)}</CodeLink></figcaption>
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
                <CodeLink href={link}><code>{word}</code></CodeLink>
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

/** TrustGate's Technical details, beside or under the paper. */
export function LabTechnical({ answer, detail, read, reading, shown }: Answers & { detail: Detail; shown: boolean }) {
  const [last, setLast] = useState<Finished | null>(null);
  if (answer && answer !== last?.answer) setLast({ answer, code: detailLines[detail.code], line: detail.phase === "answered" ? detail.line : null });
  return (
    <DetailPanel
      blocks={detailLines}
      detail={detail}
      hrefFor={detailLink}
      label="How TrustGate decided"
      more={{ show: "All checks, request and tests", hide: "Hide checks, request and tests" }}
      sentences={everySentence}
      shown={shown}
    >
      {(list) => <Everything answer={answer} last={last} read={read} reading={reading} {...list} />}
    </DetailPanel>
  );
}
