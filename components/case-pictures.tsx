import type { ReactNode } from "react";
import { SIGNATURE, TEAR } from "./lab-paper";
import { TapPicture } from "./tap-picture";
import { printed, TOTAL } from "../lib/lab-run";
import type { Scenario } from "../lib/scenarios";

/* The light comes from the top left: a light edge there, a dark one at the bottom right, a hard shadow 9 units off. */
const steel = { face: "#46566a", light: "#8496a3" };
const glass = "#1a1722";
const sand = "#d8b660";
const SHADOW = "translate(9 9)";

const HOURGLASS = "M14 16H98V36C98 62 66 70 66 84C66 98 98 106 98 132V152H14V132C14 106 46 98 46 84C46 70 14 62 14 36Z";
const plate = (y: number) => <><path d={`M4 ${y}H108V${y + 18}H4Z`} fill="var(--line-ink)" /><path d={`M4 ${y}H106.5V${y + 16.5}H4Z`} fill={steel.light} /><path d={`M5.5 ${y + 1.5}H106.5V${y + 16.5}H5.5Z`} fill={steel.face} /></>;

/** A shop that opens slowly: one product has arrived, the next has not, and the hourglass still runs. */
function SlowShopPicture() {
  return (
    <>
      <path d="M44 48H448V340H44Z" fill="var(--tap-shade)" transform={SHADOW} />
      <path d="M44 48H448V340H44Z" fill="var(--line-ink)" />
      <path d="M46 50H446V340H46Z" fill="var(--raised)" />
      <path d="M46 50H446V102H46Z" fill="var(--surface-2)" />
      <path d="M64 60H428V92H64Z" fill="var(--border)" />
      <path d="M65.5 61.5H426.5V90.5H65.5Z" fill="var(--raised)" />
      <text data-plain="true" x="76" y="85">yourshop.example</text>
      <path d="M46 102H446V104H46Z" fill="var(--line-ink)" />
      <path d="M46 104H446V114H46Z" fill="var(--recessed)" />
      <path d="M46 104H192V114H46Z" fill="var(--uncertain)" />

      <path d="M66 136H182V252H66Z" fill="var(--recessed)" />
      <image height="95" href="/shop/mug.webp" width="101" x="74" y="147" />
      <path d="M66 266H150V278H66Z" fill="var(--border)" />
      <path d="M207 137H321V251H207Z" fill="none" stroke="var(--border)" strokeDasharray="7 7" strokeWidth="2" />
      <path d="M206 266H290V278H206Z" fill="var(--recessed)" />

      <g transform="translate(384 114)">
        <path d={`M4 0H108V18H98V36C98 62 66 70 66 84C66 98 98 106 98 132V150H108V168H4V150H14V132C14 106 46 98 46 84C46 70 14 62 14 36V18H4Z`} fill="var(--tap-shade)" transform={SHADOW} />
        <path d={HOURGLASS} fill="var(--sheet)" stroke="var(--line-ink)" strokeWidth="3" />
        <path d="M25 46H87C81 60 60 66 57.5 80V124C74 128 88 136 88 149H24C24 136 38 128 54.5 124V80C52 66 31 60 25 46Z" fill={sand} />
        {plate(0)}
        {plate(150)}
      </g>
    </>
  );
}

/** The phone signed one total. The paper that arrives carries another, under the same signature. */
function ChangedTotalPicture() {
  return (
    <>
      <path d="M72 48H232A16 16 0 0 1 248 64V340H56V64A16 16 0 0 1 72 48Z" fill="var(--tap-shade)" transform={SHADOW} />
      <path d="M72 48H232A16 16 0 0 1 248 64V340H56V64A16 16 0 0 1 72 48Z" fill="var(--line-ink)" />
      <path d="M72 48H230A15 15 0 0 1 245 63V340H56V64A16 16 0 0 1 72 48Z" fill={steel.light} />
      <path d="M73 50H230A15 15 0 0 1 245 65V340H58V65A15 15 0 0 1 73 50Z" fill={steel.face} />
      <path d="M130 62H174V67H130Z" fill={glass} />
      <path d="M68 80H235V340H68Z" fill={glass} />
      <path d="M73 85H230V340H73Z" fill="var(--raised)" />
      <text textAnchor="middle" x="152" y="150">{printed(TOTAL)}</text>
      <path d={SIGNATURE} data-ink="true" transform="translate(77 116) scale(.74)" />

      <g transform="translate(314 60) rotate(5 95 105) scale(.95)">
        <path d={TEAR} fill="var(--tap-shade)" transform={SHADOW} />
        <path d={TEAR} fill="var(--sheet)" stroke="var(--line-ink)" strokeWidth="1.8" />
        <path d="M22 28H112M22 45H84" stroke="var(--border)" strokeWidth="7" />
        <path d={SIGNATURE} data-ink="true" transform="translate(12 52) scale(.9)" />
        <g transform="rotate(-8 100 88)">
          <path d="M27 63H175V111H27Z" fill="var(--tap-shade)" transform="translate(4 4)" />
          <path d="M27 63H175V111H27Z" fill="var(--sheet)" stroke="var(--line-ink)" strokeWidth="1.8" />
          <text data-tone="adverse" textAnchor="middle" x="101" y="98">{printed(TOTAL * 10)}</text>
        </g>
      </g>
    </>
  );
}

const pictures: Record<Scenario["slug"], () => ReactNode> = { payflow: TapPicture, iyup: SlowShopPicture, trustgate: ChangedTotalPicture };

/** On phones the stylesheet shows only the middle 250 units of the height, so what matters lies between 40 and 290. */
export function CasePicture({ slug }: { slug: Scenario["slug"] }) {
  const Picture = pictures[slug];
  return <svg aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMid slice" viewBox="0 0 560 330"><Picture /></svg>;
}
