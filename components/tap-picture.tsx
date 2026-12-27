import { Card, Machine } from "./pay-tap-scene";
import { PAYMENT_AMOUNT } from "../lib/payment-flow";
import { printed } from "../lib/pay-tap-detail";

const TOTAL = printed(PAYMENT_AMOUNT);

/** The payment case in one picture, with the card and the machine of its own game: tapped twice, is it paid twice? */
export function TapPicture() {
  return (
    <>
      <Machine />
      <path d="M316 108H496V330H316Z" fill="var(--raised)" />
      <text textAnchor="end" x="464" y="166">{TOTAL}</text>
      <text data-tone="uncertain" textAnchor="end" x="464" y="212">+{TOTAL}</text>
      <text data-tone="uncertain" x="466" y="212">?</text>
      <g opacity=".42" transform="translate(34 -96) scale(.9)"><Card /></g>
      <g transform="translate(6 -6) scale(.9)"><Card /></g>
    </>
  );
}
