"use client";

import Image from "next/image";
import type { ReactNode } from "react";
import { Swap, useLast } from "./detail-panel";
import type { WatchMark, WatchMove, WatchScene, WatchView } from "../lib/shop-watch";

const CHECKS = Array.from({ length: 11 }, (_, index) => index);
const STRIPES = Array.from({ length: 14 }, (_, index) => index);

const signs = { ok: "M4 13L10 19L20 6", slow: "M12 5V13L17 16", bad: "M5 5L19 19M19 5L5 19" };
const words: Partial<Record<WatchView["state"], string>> = { loading: "opening", failed: "failed", silent: "no news" };
const results: Partial<Record<WatchView["state"], keyof typeof signs>> = { open: "ok", slow: "slow", failed: "bad" };

/** Painted, each in its own proportions. Everything else is drawn. */
const goods = [
  { name: "tee", width: 240, height: 211 },
  { name: "mug", width: 206, height: 193 },
  { name: "bag", width: 165, height: 240 },
];

function ShopSite() {
  return (
    <div className="watch-shop">
      <span className="watch-awning">{STRIPES.map((stripe) => <i key={stripe} />)}</span>
      <span className="watch-goods">
        {goods.map(({ height, name, width }) => (
          <span key={name}><Image alt="" height={height} src={`/shop/${name}.webp`} unoptimized width={width} /><i /><b /></span>
        ))}
      </span>
    </div>
  );
}

/** iYup's demo pages answer 503 when they are down. */
function BrowserError() {
  return (
    <div className="watch-error">
      <svg viewBox="0 0 34 40"><path d="M3 2H22L31 11V38H3ZM22 2V11H31M11 18V21M23 18V21M11 31Q17 25 23 31" /></svg>
      <span><b>This page can’t open</b><span>Error 503</span></span>
    </div>
  );
}

/** The browser in one place, with the shop's site in it, and how its last checks went. */
function Place({ marks, name, view: { state, took } }: { marks: WatchMark[]; name: string; view: WatchView }) {
  const result = useLast(results[state] ?? null);
  const word = words[state] ?? took ?? "";
  const shown = marks.slice(-CHECKS.length);
  return (
    <div className="watch-place" data-state={state}>
      <div className="watch-tab">
        <b>{name}</b>
        <span className="watch-word"><Swap name={word}>{word}</Swap></span>
        <i className="watch-result"><svg viewBox="0 0 24 24">{result ? <path d={signs[result]} /> : null}</svg></i>
      </div>
      <div className="watch-address">
        <svg viewBox="0 0 16 16"><path d="M13.6 9.6A5.6 5.6 0 1 1 11.9 4" /><path d="M14.6 1.2V6.6H9.2Z" /></svg>
        <span>yourshop.example</span>
        <i />
      </div>
      <div className="watch-page">
        <ShopSite />
        <BrowserError />
        <span className="watch-silent">No news from here</span>
      </div>
      <span className="watch-marks">{CHECKS.map((check) => <i data-mark={shown[check]} key={check} />)}</span>
    </div>
  );
}

const noticeSigns = {
  message: "M4 5H20V16H11L6 20V16H4Z",
  ring: "M6 4L10 3L12 9L9.5 11Q11 15 14 16.5L16 14L21 16L20 20Q19 21 17 21Q4 19 4 6Q4 5 6 4Z",
};

/** Your phone: the time, what iYup says about the shop, and what it sends. */
function Phone({ headline, notice, time }: Pick<WatchScene, "headline" | "notice" | "time">) {
  const sent = useLast(notice);
  return (
    <div className="watch-phone" data-notice={notice?.kind}>
      <div className="watch-glass">
        <b className="watch-time">{time}</b>
        <div className="watch-iyup"><small>iYup</small><b><Swap name={headline}>{headline}</Swap></b></div>
        <div className="watch-notice" data-kind={sent?.kind}>
          <svg viewBox="0 0 24 24">{sent ? <path d={noticeSigns[sent.kind]} /> : null}</svg>
          <span>{sent?.text}</span>
        </div>
      </div>
    </div>
  );
}

/**
 * Service observability's "Try it": a shop's page opened from two places, and the phone beside it that rings
 * only when the shop is down. It draws exactly the scene it is given. While it is `covered` it says nothing.
 */
export function ShopWatchScene({ covered = false, picture, say, scene }: { covered?: boolean; picture: string; say: string; scene: WatchScene }) {
  /* Emptying `say` makes the next sentence a new one for a screen reader. Nobody has to see that. */
  const sentence = useLast(say || null) ?? "";
  return (
    <div className="tap-frame">
      <div aria-hidden={covered || undefined} aria-label={picture} className="tap-stage watch-stage" role="img">
        <div className="watch-all">
          <Place marks={scene.marks.a} name="Place A" view={scene.a} />
          <Place marks={scene.marks.b} name="Place B" view={scene.b} />
          <Phone headline={scene.headline} notice={scene.notice} time={scene.time} />
        </div>
      </div>
      <div className="tap-say">
        <p className="sr-only" role="status">{covered ? "" : say}</p>
        <div aria-hidden="true"><Swap name={sentence}>{sentence}</Swap></div>
      </div>
    </div>
  );
}

const YES = "#a9d8bb", SLOW = "#f2c94c", QUIET = "#6d8594";

/** The browser window again, small, for the list. */
function SmallSite({ broken, x, y }: { broken?: true; x: number; y: number }) {
  return (
    <svg height="34" viewBox="0 0 120 78" width="52" x={x} y={y}>
      <path d="M0 0H120V78H0Z" fill="var(--sheet)" />
      <path d="M0 0H120V17H0Z" fill="var(--recessed)" />
      <path d="M22 4H112V13H22Z" fill="var(--sheet)" stroke="var(--border)" />
      <circle cx="11" cy="8.5" fill="none" r="4" stroke="var(--ink-secondary)" strokeWidth="2" />
      {broken ? <path d="M46 28H66L76 38V70H46ZM55 45V49M67 45V49M54 62Q61 54 68 62" fill="none" stroke="var(--adverse-ink)" strokeLinecap="round" strokeWidth="4" /> : (
        <>
          {STRIPES.slice(0, 8).map((stripe) => <path d={`M${stripe * 15} 17h15v11a7.5 6 0 0 1 -15 0Z`} fill={stripe % 2 ? "var(--sheet)" : "var(--accent)"} key={stripe} stroke="var(--accent)" strokeWidth=".8" />)}
          <image height="38" href="/shop/tee.webp" width="42" x="12" y="34" />
          <image height="38" href="/shop/mug.webp" width="40" x="66" y="34" />
        </>
      )}
      <path d="M0 0H120V78H0Z" fill="none" stroke="var(--line-ink)" strokeWidth="3" />
    </svg>
  );
}

/** What sets each scenario apart, drawn with the picture's own parts for the list, on 96 by 60. */
export const watchDrawings: Record<WatchMove, ReactNode> = {
  normal: <><SmallSite x={10} y={10} /><path d="M52 28H76V52H52Z" fill={YES} stroke="var(--line-ink)" /><path d={signs.ok} fill="none" stroke="var(--line-ink)" strokeWidth="3" transform="translate(52 28)" /></>,
  hiccup: <><SmallSite broken x={0} y={13} /><SmallSite x={44} y={13} /></>,
  slow: <><SmallSite x={10} y={10} /><circle cx="68" cy="38" fill={SLOW} r="15" stroke="var(--line-ink)" strokeWidth="1.6" /><path d="M68 28V38L75 42" fill="none" stroke="var(--line-ink)" strokeLinecap="round" strokeWidth="2.6" /></>,
  one: <><SmallSite x={0} y={13} /><SmallSite broken x={44} y={13} /></>,
  silent: <><SmallSite x={0} y={13} /><path d="M46 15H94V46H46Z" fill="var(--surface)" stroke={QUIET} strokeDasharray="4 3" strokeWidth="1.4" />{[60, 70, 80].map((x) => <circle className="quiet" cx={x} cy="30.5" fill={QUIET} key={x} r="2.6" />)}</>,
  down: <><path className="object-edge" d="M34 2H62V58H34Z" fill="var(--line-ink)" /><path d="M37 8H59V52H37Z" fill="var(--adverse-ink)" /><path d={noticeSigns.ring} fill="var(--sheet)" transform="translate(38.4 20.4) scale(.8)" /><path className="on-row" d="M70 20Q77 30 70 40M78 13Q90 30 78 47M26 20Q19 30 26 40M18 13Q6 30 18 47" fill="none" stroke="var(--adverse-ink)" strokeLinecap="round" strokeWidth="3" /></>,
};
