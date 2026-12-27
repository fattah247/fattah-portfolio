"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { labDrawings, LabPaper } from "./lab-paper";
import { LabTechnical } from "./lab-technical";
import { ScenarioNow, ScenarioPlayer, type ShowPlayer } from "./scenario-player";
import { useSound } from "./sound-provider";
import { useScenarioPlayer } from "./use-scenario-player";
import { useWorkspaceManager } from "./workspace-manager";
import { LabBench, runMove, type LabAnswer, type LabRequest } from "../lib/lab";
import { answerDetail, waitingDetail, type Detail } from "../lib/lab-detail";
import { labScenarios, LONGEST, paperRunFor, TOTAL, type PaperRun } from "../lib/lab-run";

type Move = PaperRun["move"];

const INSECURE = "This demo needs a secure connection (https).";

/**
 * Kept with the case's window, so a resize or a trip Home loses nothing. `run` is what the paper shows, null
 * while the list is open; `answer` stays for Technical details. `sent` is the normal payment on screen, which can
 * go in again.
 */
type Session = { bench: LabBench | null; sent: LabRequest | null; run: PaperRun | null; answer: LabAnswer | null };
const emptySession: Session = { bench: null, sent: null, run: null, answer: null };
const DOCUMENT = "case:trustgate:lab";

/**
 * TrustGate's "Try it": six scenarios with a signed payment and the machine that checks it, drawn by
 * `LabPaper`. The visitor chooses one from the list, or plays them all, and only that one is on screen.
 */
export function LabInstrument({ foreground, onShow, technical, technicalKey }: { foreground: boolean; onShow?: ShowPlayer; technical: boolean; technicalKey: ReactNode }) {
  const { readDocumentState, writeDocumentState } = useWorkspaceManager();
  const { play } = useSound();
  const [session, setSession] = useState<Session>(() => (readDocumentState("work", DOCUMENT)?.data?.session as Session | undefined) ?? emptySession);
  const { answer, bench, run, sent } = session;
  const [insecure, setInsecure] = useState(false);
  const [say, setSay] = useState(run?.closing ?? "");
  const [playing, setPlaying] = useState(false);
  /** How many of the server's checks the machine has read in this run. */
  const [read, setRead] = useState(0);
  /** The step Technical details show. Null while nothing has been sent. */
  const [detail, setDetail] = useState<Detail | null>(() => run && answerDetail(run));
  /** What the lists in Technical details explain: the last answer the paper has finished showing. */
  const [explained, setExplained] = useState<LabAnswer | null>(answer);

  useEffect(() => { writeDocumentState("work", DOCUMENT, { data: { session } }); }, [session, writeDocumentState]);

  /** The phone's signing key takes a moment to make. A scenario chosen before then waits for it. */
  const opening = useRef<Promise<LabBench | null> | null>(null);
  const opened = bench !== null;
  useEffect(() => {
    if (opened) return;
    let alive = true;
    // Browsers offer WebCrypto only on https and localhost.
    opening.current ??= globalThis.crypto?.subtle ? LabBench.open(globalThis.crypto).catch(() => null) : Promise.resolve(null);
    void opening.current.then((next) => {
      if (!alive) return;
      if (next) setSession((before) => ({ ...before, bench: next }));
      else setInsecure(true);
    });
    return () => { alive = false; };
  }, [opened]);

  /** The run being signed. Only the last one asked for starts, and none once the list is open again. */
  const asking = useRef<object | null>(null);
  /** The server answers first; then the paper plays what happened. `again`: the accepted payment itself. */
  const start = async (move: Move, again: LabRequest | null = null) => {
    const mine = {};
    asking.current = mine;
    const open = bench ?? await opening.current;
    if (!open) return;
    const payment = move === "own" ? again ?? await open.newPayment() : null;
    const next = move === "own" ? await open.send(payment!) : await runMove(move, globalThis.crypto, open.phone);
    if (asking.current !== mine) return;
    asking.current = null;
    // Drawn at once: until then the paper before it is still running, and could speak for or end this run.
    flushSync(() => {
      setSession({ bench: open, sent: payment, run: paperRunFor(next), answer: next });
      // Emptied first, so the same sentence twice is still announced twice.
      setSay("");
      setRead(0);
      setPlaying(true);
    });
  };

  const leave = () => {
    asking.current = null;
    setSession({ ...session, run: null, sent: null });
    setPlaying(false);
    setSay("");
    setDetail(null);
  };

  const { all, paused, player } = useScenarioPlayer({
    current: run?.move ?? null,
    ended: run !== null && !playing,
    foreground,
    onLeave: leave,
    onStart: (move) => void start(move),
    scenarios: labScenarios,
  });

  const finish = () => {
    // The next run is already being signed, so this late end belongs to the one before it.
    if (!run || asking.current) return;
    setPlaying(false);
    setSay(run.closing);
    setDetail(answerDetail(run));
    setExplained(answer);
  };

  const paper = (
    <LabPaper
      covered={player.place === null && !insecure}
      detailed={technical}
      longest={LONGEST}
      onDetail={setDetail}
      onDone={finish}
      onRead={setRead}
      onSay={setSay}
      onSend={sent && !all ? () => void start("own", sent) : undefined}
      onStamp={(accepted) => play(accepted ? "pol.let-through" : "pol.block")}
      paused={!foreground || paused}
      playing={playing}
      run={run}
      say={insecure ? INSECURE : say}
      total={insecure ? null : TOTAL}
      used={run !== null}
    />
  );

  return (
    <div className="lab">
      <div className="lab-head">
        {insecure ? null : <ScenarioNow player={player} />}
        {technicalKey}
      </div>
      {insecure
        // Nothing can be signed, so there is nothing to choose: the machine says why.
        ? <div className="scenario-frame"><div className="scenario-screen">{paper}</div></div>
        : <ScenarioPlayer drawings={labDrawings} onShow={onShow} player={player}>{paper}</ScenarioPlayer>}
      <LabTechnical answer={playing ? null : explained} detail={detail ?? waitingDetail(TOTAL)} read={read} reading={playing ? answer : null} shown={technical} />
    </div>
  );
}
