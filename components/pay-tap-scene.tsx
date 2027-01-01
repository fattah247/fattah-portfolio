"use client";

import { useId, type ReactNode } from "react";
import { Swap, useLast } from "./detail-panel";
import type { PayMove, PayScene } from "../lib/pay-tap";
import { printed } from "../lib/pay-tap-detail";
import { PAYMENT_AMOUNT, WRONG_AMOUNT } from "../lib/payment-flow";

const four = [0, 1, 2, 3];
const days = [1, 2, 3] as const;
const TOTAL = printed(PAYMENT_AMOUNT);

/** The sign for a card that is read without touching. `size` 1 is about 20 units high. */
function Waves({ size, x, y }: { size: number; x: number; y: number }) {
  const arc = (step: number, height: number, bend: number) => `M${x + step * size} ${y - height * size}q${bend * size} ${height * size} 0 ${2 * height * size}`;
  return <path className="tap-waves" d={arc(0, 4, 3) + arc(5, 7, 5) + arc(10, 10, 7)} strokeWidth={1.9 * size} />;
}

/* Drawn like the site's icons: flat faces with a light edge at the top left and a dark one at the bottom right. */
export function Machine() {
  return (
    <>
      <path d="M308 74H520V340H308Z" fill="var(--tap-shade)" />
      <path d="M316 62H496A16 16 0 0 1 512 78V340H300V78A16 16 0 0 1 316 62Z" fill="var(--line-ink)" />
      <path d="M316 62H494A15 15 0 0 1 509 77V340H300V78A16 16 0 0 1 316 62Z" fill="#8496a3" />
      <path d="M317 64H494A15 15 0 0 1 509 79V340H302V79A15 15 0 0 1 317 64Z" fill="#46566a" />
      <path d="M302 98H509" stroke="var(--line-ink)" />
      <path d="M302 99H509" stroke="#6b7d8d" />
      <path d="M334 72H478V77H334Z" fill="#1a1722" />
      <path d="M334 77H478V78H334Z" fill="#6b7d8d" />
      {four.map((lamp) => <path className="tap-lamp" d={`M${376 + lamp * 16} 87h11v4h-11z`} key={lamp} />)}
      <path d="M311 104H501V340H311Z" fill="#1a1722" />
    </>
  );
}

const teeth = Array.from({ length: 11 }, (_, tooth) => `L${346 + tooth * 12} 10L${352 + tooth * 12} 6`).join("");
/** It slides up out of the slot, behind the machine's front. */
function Receipt() {
  const slot = useId();
  return (
    <>
      <clipPath id={slot}><path d="M300 -10H512V75H300Z" /></clipPath>
      <g clipPath={`url(#${slot})`}>
        <g className="tap-receipt">
          <path d="M340 6H472V90H340Z" fill="var(--sheet)" />
          <path d="M340 6H341V90H340Z" fill="var(--border)" />
          <path d="M471 6H472V90H471Z" fill="var(--border)" />
          <path d={`M340 6${teeth}V5H340Z`} fill="var(--recessed)" />
          <text fontSize="25" fontWeight="700" textAnchor="middle" x="406" y="50">PAID</text>
        </g>
      </g>
    </>
  );
}

export function Card() {
  return (
    <g transform="translate(28 168) rotate(-7 108 68)">
      <g className="tap-plastic">
        <rect className="tap-under" fill="var(--tap-shade)" height="136" rx="9" width="216" x="10" y="10" />
        <rect fill="#1c2f5e" height="136" rx="9" width="216" />
        <rect fill="#7f99d3" height="134.5" rx="9" width="215" />
        <rect fill="var(--accent)" height="133" rx="8" width="213.6" x="1.2" y="1.2" />
        <rect fill="#d8b660" height="28" rx="4" width="36" x="18" y="44" />
        <path d="M18 53H30V63H18M54 53H42V63H54M30 44V53M42 44V53M30 63V72M42 63V72" fill="none" stroke="#86692a" strokeWidth="1.2" />
        <Waves size={.95} x={64} y={58} />
        {four.map((group) => four.map((digit) => <circle cx={21 + group * 47 + digit * 9.4} cy="93" fill="var(--sheet)" key={`${group}${digit}`} r="2.7" />))}
      </g>
    </g>
  );
}

const SmallCard = () => (
  <>
    <rect className="object-edge" fill="#1c2f5e" height="136" rx="9" width="216" />
    <rect fill="#7f99d3" height="133" rx="9" width="213" />
    <rect fill="var(--accent)" height="131" rx="8" width="211" x="2" y="2" />
    <rect fill="#d8b660" height="34" rx="4" width="42" x="20" y="40" />
    <path d="M20 51H34V63H20M62 51H48V63H62M34 40V51M48 40V51M34 63V74M48 63V74" fill="none" stroke="#86692a" strokeWidth="2" />
    {four.map((group) => four.map((digit) => <circle cx={24 + group * 46 + digit * 9.6} cy="100" fill="var(--sheet)" key={`${group}${digit}`} r="3.4" />))}
  </>
);

const THEIRS = "M8 33C15 20 24 3 30 5C35 8 20 31 13 34C9 35 15 23 27 21C34 20 27 32 33 32C39 32 40 21 45 21C49 22 43 32 49 32C56 32 62 6 68 5C72 6 60 30 65 32C70 33 73 22 78 21C82 22 76 31 82 31C87 31 88 24 92 24C95 25 92 30 97 30C104 30 108 24 117 19M30 39C54 35 84 35 106 36";
const FORGED = "M8 32C12 8 26 2 25 17C24 33 11 33 15 21C20 8 38 8 37 21C36 34 24 33 28 21C33 9 51 9 50 21C49 34 37 33 41 21C46 10 64 10 63 21C62 33 50 32 54 21C60 9 78 14 82 27L114 9";
const Signature = ({ forged }: { forged?: boolean }) => <svg className="tap-sign" viewBox="0 0 124 42"><path d={forged ? FORGED : THEIRS} /></svg>;

const marks = { pass: "M4 13L10 19L20 6", hold: "M12 4V14M12 17V20", refused: "M5 5L19 19M19 5L5 19" };
const Mark = ({ is }: { is: keyof typeof marks }) => <svg data-mark={is} viewBox="0 0 24 24"><path d={marks[is]} /></svg>;

const smallCard = (x: number, y: number) => <svg height="42" viewBox="0 0 216 136" width="66" x={x} y={y}><SmallCard /></svg>;
const wrong = printed(WRONG_AMOUNT).slice(0, 3);
/** What sets each scenario apart, drawn with the picture's own parts for the list, on 96 by 60. */
export const payDrawings: Record<PayMove, ReactNode> = {
  once: <>{smallCard(4, 9)}<path d="M62 30H90V58H62Z" fill="var(--tap-yes)" stroke="var(--line-ink)" /><path d="M68 44L74 50L84 37" fill="none" stroke="var(--line-ink)" strokeWidth="3" /></>,
  twice: <>{smallCard(2, 3)}{smallCard(27, 15)}</>,
  amount: <><path className="tap-slip" d="M2 12H94V48H2Z" /><text fill="var(--ink)" fontSize="27" fontWeight="700" textAnchor="middle" x="48" y="39.5">{Array.from(wrong, (digit, index) => <tspan fill={digit === TOTAL[index] ? undefined : "var(--adverse-ink)"} key={index}>{digit}</tspan>)}</text></>,
  fake: <><path className="tap-slip" d="M2 6H94V54H2Z" /><path d="M12 48H84" stroke="var(--border)" /><path d={FORGED} fill="none" stroke="var(--adverse-ink)" strokeLinecap="round" strokeWidth="3.4" transform="translate(9 14) scale(.66)" /></>,
  lost: <><path d="M2 14H56V46H2Z" fill="var(--tap-yes)" stroke="var(--line-ink)" /><g fill="none" stroke="var(--tap-yes-line)"><path d="M7 19H51V41H7Z" /><circle cx="29" cy="30" r="6" /></g>{[66, 78, 90].map((x) => <circle className="on-row" cx={x} cy="30" fill="var(--adverse-ink)" key={x} r="3.6" />)}</>,
};

/** A window with a title. The ones about what Payflow knows have a cobalt title. */
function Sheet({ children, className, is, title }: { children: ReactNode; className: string; is?: PayScene["check"]; title: string }) {
  return <div className={`tap-sheet ${className}`} data-is={is}><small>{title}</small>{children}</div>;
}

/** The amount in the message. Its wrong digits turn red once Payflow has compared it with the order. */
function Claimed({ amount }: { amount: number }) {
  const digits = printed(amount);
  return <b data-amount>{Array.from(digits, (digit, index) => (digits.length === TOTAL.length && digit !== TOTAL[index] ? <span data-differs key={index}>{digit}</span> : digit))}</b>;
}

const onScreen: Array<[screen: PayScene["screen"], words: ReactNode]> = [
  ["ask", <><svg className="tap-hint" viewBox="0 0 22 22"><Waves size={.95} x={4} y={11} /></svg>Tap card</>],
  ["checking", "Checking"],
  ["silent", "No answer"],
  ["paid", "Paid"],
];

/** One tap in the list of payments for the order. */
function Tap({ mark, name, result, second }: { mark: keyof typeof marks; name: string; result: string; second?: true }) {
  return <div className="tap-row" data-second={second}><span>{name}</span><b>{TOTAL}</b><span className="tap-result">{result}</span><i><Mark is={mark} /></i></div>;
}

/** Inside Payflow: the message on the left and, one check at a time, what Payflow knows on the right. */
function Inside({ check, count, message, orderPaid, verdict }: Pick<PayScene, "check" | "count" | "message" | "orderPaid" | "verdict">) {
  const claim = useLast(message);
  const number = useLast(count);
  const tag = useLast(verdict === "pass" ? null : verdict);
  return (
    <div className="tap-inside">
      <Sheet className="tap-list" title="Payments for order 12">
        <div className="tap-rows">
          <Tap mark="pass" name="1st tap" result="paid" />
          <Tap mark="refused" name="2nd tap" result="not charged" second />
        </div>
      </Sheet>
      <Sheet className="tap-message" title={claim?.forged ? "A message says" : "Card company says"}>
        <div className="tap-body">
          <span>Order 12</span>
          <b className="tap-word">Paid</b>
          <Claimed amount={claim?.amount ?? PAYMENT_AMOUNT} />
          <Signature forged={claim?.forged} />
        </div>
      </Sheet>
      <Sheet className="tap-known" is="signature" title="Signature on file">
        <div className="tap-body"><div className="tap-file"><span>Card company</span><Signature /></div></div>
      </Sheet>
      <Sheet className="tap-known" is="new" title="Messages so far">
        <div className="tap-body"><div className="tap-before"><span>Order 11</span><span className="tap-paid">Paid</span><Signature /></div></div>
      </Sheet>
      <Sheet className="tap-known" is="amount" title="Order 12">
        <div className="tap-body"><b className="tap-due">To pay</b><b data-amount>{TOTAL}</b></div>
      </Sheet>
      <Sheet className="tap-known" is="unpaid" title="Order 12 so far">
        <div className="tap-body"><div className="tap-track" data-paid={orderPaid || undefined}><span><i />Not paid</span><span><i />Paid</span></div></div>
      </Sheet>
      <span className="tap-badge"><Mark is="pass" /><Mark is="hold" /><Mark is="refused" /></span>
      <span className="tap-tag">{tag === "refused" ? "refused" : "on hold"}</span>
      <span className="tap-count" data-on={(check !== null && count !== null) || undefined}>{number ? `Check ${number} of 4` : ""}</span>
    </div>
  );
}

/** Days later: the money that leaves the card company and does not reach the shop's bank. */
function Later({ day, transfer }: Pick<PayScene, "day" | "transfer">) {
  const date = useLast(day || null) ?? 1;
  return (
    <div className="road">
      <div className="road-in">
        <span className="road-dots">{days.map((one) => <i data-on={day >= one || undefined} key={one} />)}</span>
        <Sheet className="road-from" title="Card company"><div><svg className="road-card" viewBox="0 0 216 136"><SmallCard /></svg><p>says “sent”</p></div></Sheet>
        <Sheet className="road-to" title="Shop’s bank"><div><p className="road-list">Money in</p><p className="road-state">{transfer === "lost" ? "nothing" : "nothing yet"}</p></div></Sheet>
        <span className="road-money">
          <svg preserveAspectRatio="none" viewBox="0 0 92 42"><path d="M4 4H88V38H4Z" /><path d="M4 12A8 8 0 0 0 12 4M80 4A8 8 0 0 0 88 12M4 30A8 8 0 0 1 12 38M80 38A8 8 0 0 1 88 30" /></svg>
          <span>{TOTAL}</span>
        </span>
        <span className="road-day" data-on={day > 0 || undefined}><small>Day</small><b>{date}</b></span>
        <div className="road-notice"><small>Payflow</small><span>{TOTAL} is missing. Ask the shop’s bank.</span></div>
      </div>
    </div>
  );
}

/**
 * Payflow's "Try it": a card tapped on a card machine and, through its screen, what Payflow does with it.
 * It draws exactly the scene it is given. Every change is a transition from what is on screen, so a new
 * press goes on from there. While it is `covered` it says nothing.
 */
export function PayTapScene({ covered = false, picture, say, scene }: { covered?: boolean; picture: string; say: string; scene: PayScene }) {
  const { arriving, check, corner, message, place, screen, taps, tapping, told, transfer, verdict } = scene;
  /* Emptying `say` makes the next sentence a new one for a screen reader. Nobody has to see that. */
  const words = useLast(say || null) ?? "";
  return (
    <div className="tap-frame">
      <div
        aria-hidden={covered || undefined}
        aria-label={picture}
        className="tap-stage"
        data-arriving={arriving || undefined}
        data-check={check ?? undefined}
        data-message={message !== null || undefined}
        data-place={place}
        data-screen={screen}
        data-tapping={tapping || undefined}
        data-taps={taps ?? undefined}
        data-told={told || undefined}
        data-transfer={transfer}
        data-verdict={verdict ?? undefined}
        role="img"
      >
        <div className="tap-world">
          <svg viewBox="0 0 560 330"><Machine /><Receipt /></svg>
          <div className="tap-screen">
            {onScreen.map(([is, line]) => <div className="tap-shown" data-shown={is} key={is}><small>Order 12</small><b>{TOTAL}</b><span>{line}</span></div>)}
            <Inside check={check} count={scene.count} message={message} orderPaid={scene.orderPaid} verdict={verdict} />
          </div>
          <svg viewBox="0 0 560 330"><Card /></svg>
          <div className="tap-arrives"><span>Order 12</span><b>Paid {TOTAL}</b></div>
        </div>
        <Later day={scene.day} transfer={transfer} />
        <div className="tap-corner"><Swap name={corner}>{corner}</Swap></div>
      </div>
      <div className="tap-say">
        <p className="sr-only" role="status">{covered ? "" : say}</p>
        <div aria-hidden="true"><Swap name={words}>{words}</Swap></div>
      </div>
    </div>
  );
}
