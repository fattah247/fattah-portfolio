"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { LabPaper } from "./lab-paper";
import { LabTechnical } from "./lab-technical";
import { useSound } from "./sound-provider";
import { useWorkspaceManager } from "./workspace-manager";
import { LabBench, runMove, type LabAnswer, type LabRequest } from "../lib/lab";
import { answerDetail, waitingDetail, type Detail } from "../lib/lab-detail";
import { LONGEST, paperRunFor, RESTING, totalOf, type PaperRun } from "../lib/lab-run";

type Move = PaperRun["move"];

/** In the order Watch plays them. */
const moves: Array<{ id: Move; key: string }> = [
  { id: "own", key: "Send it" },
  { id: "replay", key: "Copy it" },
  { id: "changed", key: "Change the total" },
  { id: "late", key: "Send it late" },
  { id: "rapid", key: "Send six" },
  { id: "lie", key: "Fake a safe phone" },
];

const INSECURE = "This demo needs a secure connection (https).";
const readingTime = (text: string) => 1000 + text.length * 45;

/** The visitor's own payment. `used`: the server has charged it, so sending it again changes nothing. */
type Held = { request: LabRequest; used: boolean };
/**
 * Kept with the case's window, so a resize or a trip Home loses nothing. `run` is what the paper shows,
 * until the visitor slides it away; `answer` stays for Technical details.
 */
type Session = { bench: LabBench | null; held: Held | null; run: PaperRun | null; answer: LabAnswer | null };
const emptySession: Session = { bench: null, held: null, run: null, answer: null };
const DOCUMENT = "case:trustgate:lab";

/** `over`: this step's move has ended. `rolling`: go on by itself. `still`: the paper is held where it is. */
type Watch = { step: number; over: boolean; rolling: boolean; still: boolean };

function LabKey({ onPress, pressed, unavailable, word }: { onPress: () => void; pressed?: boolean; unavailable?: boolean; word: string }) {
  return (
    <button aria-disabled={unavailable || undefined} aria-pressed={pressed} className="lab-key" onClick={() => { if (!unavailable) onPress(); }} type="button">
      <span>{word}</span>
    </button>
  );
}

/**
 * TrustGate's "Try it": a signed payment and the machine that checks it, drawn by `LabPaper`. In Play the
 * visitor sends it or attacks it; Watch plays the same moves in order until they take over.
 */
export function LabInstrument({ foreground, technical, technicalKey }: { foreground: boolean; technical: boolean; technicalKey: ReactNode }) {
  const { readDocumentState, writeDocumentState } = useWorkspaceManager();
  const { play } = useSound();
  const [session, setSession] = useState<Session>(() => (readDocumentState("work", DOCUMENT)?.data?.session as Session | undefined) ?? emptySession);
  const { answer, bench, held, run } = session;
  const [say, setSay] = useState(run?.closing ?? RESTING);
  const [playing, setPlaying] = useState(false);
  /** How many of the server's checks the machine has read in this run. */
  const [read, setRead] = useState(0);
  /** The step Technical details show. Null while nothing has been sent. */
  const [detail, setDetail] = useState<Detail | null>(() => run && answerDetail(run));
  const [watch, setWatch] = useState<Watch | null>(null);
  /** What the lists in Technical details explain: the last answer the paper has finished showing. */
  const [explained, setExplained] = useState<LabAnswer | null>(answer);
  const asking = useRef(false);
  const playKey = useRef<HTMLButtonElement>(null);
  const keys = useRef<HTMLDivElement>(null);

  useEffect(() => { writeDocumentState("work", DOCUMENT, { data: { session } }); }, [session, writeDocumentState]);

  const opened = bench !== null;
  useEffect(() => {
    if (opened) return;
    let alive = true;
    const open = async () => {
      // Browsers offer WebCrypto only on https and localhost.
      if (!globalThis.crypto?.subtle) throw new Error("no WebCrypto");
      const next = await LabBench.open(globalThis.crypto);
      const request = await next.newPayment();
      if (alive) setSession({ ...emptySession, bench: next, held: { request, used: false } });
    };
    open().catch(() => { if (alive) setSay(INSECURE); });
    return () => { alive = false; };
  }, [opened]);

  /** The server answers first; then the paper plays what happened. */
  const start = useCallback(async (move: Move, fresh = false) => {
    if (!bench || !held || asking.current) return;
    asking.current = true;
    try {
      const own = move === "own";
      const again = own && !fresh && run !== null;
      const request = held.used && !again ? await bench.newPayment() : held.request;
      const next = own ? await bench.send(request) : await runMove(move, globalThis.crypto, bench.phone);
      // Drawn at once: until then the paper before it is still running, and could speak for or end this run.
      flushSync(() => {
        setSession({ bench, held: { request, used: own }, run: paperRunFor(next), answer: next });
        // Emptied first, so the same sentence twice is still announced twice.
        setSay("");
        setRead(0);
        setPlaying(true);
      });
    } finally {
      asking.current = false;
    }
  }, [bench, held, run]);

  /** The finished paper is slid away. A charged payment is replaced when the next one is sent. */
  const clear = () => {
    setSession({ ...session, run: null });
    setSay(RESTING);
    setDetail(null);
  };

  const finish = useCallback(() => {
    if (!run) return;
    setPlaying(false);
    setSay(run.closing);
    setDetail(answerDetail(run));
    setExplained(answer);
  }, [answer, run]);

  const leaveWatch = useCallback(() => {
    // Watch's own keys go away, so a keyboard on one of them moves to the key that is still there.
    if (keys.current?.contains(document.activeElement)) playKey.current?.focus({ preventScroll: true });
    setWatch(null);
  }, []);

  const step = useCallback((from: Watch) => {
    if (asking.current) return;
    const next = from.step + 1;
    if (next === moves.length) {
      finish();
      leaveWatch();
      return;
    }
    setWatch({ ...from, step: next, over: false, still: false });
    void start(moves[next].id, true);
  }, [finish, leaveWatch, start]);

  const done = () => {
    // The next run is already being signed, so this late end belongs to the one before it.
    if (asking.current) return;
    finish();
    if (watch?.step === moves.length - 1) leaveWatch();
    else if (watch) setWatch({ ...watch, over: true });
  };

  useEffect(() => {
    if (!watch?.over || !watch.rolling || !foreground || !run) return;
    const timer = window.setTimeout(() => step(watch), readingTime(run.closing));
    return () => window.clearTimeout(timer);
  }, [foreground, run, step, watch]);

  const total = held && totalOf(held.request.body);
  const ready = held !== null;
  const busy = !ready || playing;

  const startWatching = () => {
    if (watch || busy || asking.current) return;
    play("ui.key-on");
    setWatch({ step: 0, over: false, rolling: true, still: false });
    void start(moves[0].id, true);
  };
  const takeOver = () => {
    if (!watch) return;
    play("ui.key-on");
    finish();
    leaveWatch();
  };
  const moving = watch !== null && !watch.still && (!watch.over || watch.rolling);
  const pauseOrResume = () => {
    if (watch) setWatch({ ...watch, rolling: !moving, still: moving });
  };

  return (
    <div className="lab" data-mode={watch ? "watch" : "play"} data-ready={ready}>
      <div className="lab-head">
        <div aria-label="Play or watch" className="lab-mode" role="group">
          <button aria-pressed={!watch} className="lab-mode-key" onClick={takeOver} ref={playKey} type="button">Play</button>
          <button aria-disabled={(!watch && busy) || undefined} aria-pressed={watch !== null} className="lab-mode-key" onClick={startWatching} type="button">Watch</button>
        </div>
        {technicalKey}
      </div>

      <LabPaper
        detailed={technical}
        longest={LONGEST}
        onClear={watch ? undefined : clear}
        onDetail={setDetail}
        onDone={done}
        onRead={setRead}
        onSay={setSay}
        onSend={watch ? undefined : () => void start("own")}
        onStamp={(accepted) => play(accepted ? "pol.let-through" : "pol.block")}
        paused={!foreground || (watch?.still ?? false)}
        playing={playing}
        run={run}
        say={say}
        total={total}
        used={run !== null && held !== null && held.used}
      />

      <div aria-label={watch ? "Watching" : "Send it or attack it"} className="lab-keys" data-mode={watch ? "watch" : "play"} ref={keys} role="group">
        {watch ? (
          <>
            <LabKey onPress={pauseOrResume} word={moving ? "Pause" : "Resume"} />
            <LabKey onPress={() => step(watch)} word="Next step" />
            <LabKey onPress={takeOver} word="Take over" />
          </>
        ) : moves.map(({ id, key }) => (
          <LabKey key={id} onPress={() => void start(id)} pressed={playing && run?.move === id} unavailable={busy} word={key} />
        ))}
      </div>

      <LabTechnical answer={playing ? null : explained} detail={detail ?? waitingDetail(total)} read={read} reading={playing ? answer : null} shown={technical} />
    </div>
  );
}
