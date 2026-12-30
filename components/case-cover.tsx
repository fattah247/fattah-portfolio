import type { ScenarioSlug } from "../lib/scenarios";

/**
 * Cover schematics for the three case files. Each one draws the shape of its own problem
 * (a second tap answered with the first payment, check times crossing the page's limit, a total changed after signing)
 * rather than a generic illustration. They are schematic, not measurements.
 */
export function CaseCover({ slug, className = "" }: { slug: ScenarioSlug; className?: string }) {
  return (
    <svg aria-hidden="true" className={`case-cover case-cover-${slug} ${className}`.trim()} focusable="false" preserveAspectRatio="xMidYMid meet" viewBox="0 0 240 150">
      <rect className="case-cover-ground" height="150" width="240" />
      {slug === "payflow" ? <PaymentCover /> : slug === "iyup" ? <ServiceCover /> : <DeviceCover />}
    </svg>
  );
}

function PaymentCover() {
  return (
    <g>
      <text className="case-cover-label" x="16" y="24">card</text>
      <text className="case-cover-label" x="118" y="24">Payflow</text>
      <text className="case-cover-label" x="174" y="24">payment</text>
      <path className="case-cover-rule" d="M16 34h208" />
      {/* The first tap for order 12 passes Payflow and makes the payment. */}
      <path className="case-cover-flow" d="M24 62h96" />
      <path className="case-cover-arrow" d="m114 57 6 5-6 5" />
      <rect className="case-cover-event" height="16" width="22" x="18" y="54" />
      <text className="case-cover-event-text" x="23" y="66">12</text>
      {/* The second tap for the same order is answered with the first payment and stops. */}
      <path className="case-cover-flow case-cover-flow-repeat" d="M24 98h82" />
      <rect className="case-cover-event case-cover-event-repeat" height="16" width="22" x="18" y="90" />
      <text className="case-cover-event-text" x="23" y="102">12</text>
      <path className="case-cover-stop" d="M110 88v20" />
      <rect className="case-cover-boundary" height="70" width="30" x="124" y="46" />
      <path className="case-cover-flow case-cover-flow-designed" d="M154 62h20" />
      <rect className="case-cover-state" height="26" width="50" x="174" y="49" />
      <text className="case-cover-state-text" textAnchor="middle" x="199" y="66">PAID</text>
      <text className="case-cover-note" x="16" y="138">2 taps · 1 payment</text>
    </g>
  );
}

function ServiceCover() {
  return (
    <g>
      <text className="case-cover-label" x="16" y="24">check time</text>
      <path className="case-cover-rule" d="M16 34h208" />
      <path className="case-cover-threshold" d="M16 74h208" />
      <text className="case-cover-label case-cover-threshold-label" x="182" y="69">1 s limit</text>
      <path className="case-cover-trace" d="M16 112 46 108 76 110 106 100 136 86 166 66 196 52 224 44" />
      <circle className="case-cover-breach" cx="152" cy="76" r="4" />
      <text className="case-cover-label" x="16" y="128">verdict</text>
      <path className="case-cover-health" d="M58 125h166" />
      <text className="case-cover-health-text" x="192" y="121">SLOW</text>
      <text className="case-cover-note" x="16" y="144">up, but slow · 2 regions agree</text>
    </g>
  );
}

function DeviceCover() {
  return (
    <g>
      <text className="case-cover-label" x="16" y="24">signed</text>
      <text className="case-cover-label" x="138" y="24">arrived</text>
      <path className="case-cover-rule" d="M16 34h208" />
      <rect className="case-cover-phone" height="80" rx="6" width="60" x="17" y="42" />
      <path className="case-cover-flow" d="M41 48h12" />
      <rect className="case-cover-event" height="16" width="36" x="29" y="57" />
      <text className="case-cover-amount" textAnchor="middle" x="47" y="68.5">1,250</text>
      <path className="case-cover-signature" d="M29 101c5-3 9-14 7-17-3-2-5 14-2 16 3 1 4-7 7-7 3 1 0 7 3 7 3 0 4-7 7-7 3 1 0 7 4 7 4-1 6-5 10-6" />
      <path className="case-cover-flow" d="M90 82h32" />
      <path className="case-cover-arrow" d="m115 75 8 7-8 7" />
      <path className="case-cover-paper" d="M138 42h70v80l-7-5-7 5-7-5-7 5-7-5-7 5-7-5-7 5-7-5-7 5z" />
      <rect className="case-cover-changed" height="18" width="56" x="145" y="50" />
      <text className="case-cover-amount case-cover-amount-changed" textAnchor="middle" x="173" y="62.5">12,500</text>
      <path className="case-cover-signature" d="M147 101c5-3 9-14 7-17-3-2-5 14-2 16 3 1 4-7 7-7 3 1 0 7 3 7 3 0 4-7 7-7 3 1 0 7 4 7 4-1 6-5 10-6" />
      <path className="case-cover-cross" d="m196 86 26 26M222 86l-26 26" />
      <text className="case-cover-note" x="16" y="140">changed after signing · refused</text>
    </g>
  );
}
