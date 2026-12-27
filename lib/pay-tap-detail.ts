import { linesOf, type Detail, type DetailLines } from "./detail";
import { codeLink, REPO_AT, type CodeExcerpt, type Proof } from "./pay-rounds";
import type { PayCheck } from "./pay-tap";
import { PAYMENT_AMOUNT, PAYOUT_NET, WRONG_AMOUNT, type FlowOutcome } from "./payment-flow";

// What Technical details says beside the card machine. `payRunFor` decides when.

export type PayCode = "signature" | "forged" | "key" | "checks" | "paid" | "amount" | "missing";
export type PayDetail = Detail<PayCode>;

const MAIN = "src/main/java/id/fatarc/portfolio/payflowreliability";
const TESTS = "src/test/java/id/fatarc/portfolio/payflowreliability";
const WEBHOOKS = `${MAIN}/payment/ProviderWebhookService.java`;

const signatureExcerpt: CodeExcerpt = {
  file: `${MAIN}/provider/WebhookSignatureVerifier.java`,
  from: 48,
  lines: [
    "    String expected = WebhookSignatures.expectedSignature(secret, parsed.timestamp(), body);",
    "    for (String candidate : parsed.signatures()) {",
    "        if (Hashing.constantTimeEquals(expected, candidate)) {",
    "            return;",
    "        }",
    "    }",
    "}",
    "reject(\"signature_mismatch\", \"Invalid provider signature.\");",
  ],
};
const keyExcerpt: CodeExcerpt = {
  file: `${MAIN}/payment/PaymentIntentService.java`,
  from: 199,
  lines: [
    "return paymentIntentRepository.findForUpdateByMerchantIdAndIdempotencyKey(merchantId, idempotencyKey)",
    "        .map(existing -> new PaymentIntentCreation(replay(existing, request, idempotencyKey, caller), true))",
  ],
};
const newExcerpt: CodeExcerpt = { file: WEBHOOKS, from: 96, lines: ["if (previousDelivery.isPresent()) {"] };
const amountExcerpt: CodeExcerpt = {
  file: WEBHOOKS,
  from: 115,
  lines: [
    "if (intent.getAmount().compareTo(webhook.amount()) != 0) {",
    "    return holdAndReview(event, intent, ReviewReason.AMOUNT_MISMATCH,",
  ],
};
const unpaidExcerpt: CodeExcerpt = { file: WEBHOOKS, from: 145, lines: ["    previousState = applyProviderStatus(intent, webhook.status());"] };
const booksExcerpt: CodeExcerpt = {
  file: WEBHOOKS,
  from: 164,
  lines: [
    "if (webhook.status() == ProviderStatus.SUCCESS) {",
    "    ledgerService.capture(intent.getId(), intent.getMerchantId(), intent.getCurrency(), intent.getAmount());",
  ],
};
const windowExcerpt: CodeExcerpt = {
  file: `${MAIN}/reconciliation/ThreeWayReconciliationService.java`,
  from: 114,
  lines: ["    if (coveredThrough.isEmpty() || coveredThrough.get().isBefore(windowEnd)) {"],
};
const missingExcerpt: CodeExcerpt = { file: windowExcerpt.file, from: 138, lines: ["batch.markBroken(BrokenReason.MISSING_CREDIT, clock.instant());"] };

export const detailLines: Record<PayCode, DetailLines> = {
  signature: linesOf([signatureExcerpt, 48, 50, 51]),
  forged: linesOf([signatureExcerpt, 48, 50, 55]),
  key: linesOf([keyExcerpt, 199, 200]),
  checks: linesOf([newExcerpt, 96], [amountExcerpt, 115], [unpaidExcerpt, 145]),
  paid: linesOf([unpaidExcerpt, 145], [booksExcerpt, 164, 165]),
  amount: linesOf([amountExcerpt, 115, 116]),
  missing: linesOf([windowExcerpt, 114], [missingExcerpt, 138]),
};

/** The marked line in the repo, or the file while nothing is decided. */
export function detailLink(code: PayCode, line: number | null) {
  const { file } = detailLines[code];
  return line === null ? `${REPO_AT}/${file}` : codeLink(file, line);
}

export const printed = (amount: number) => amount.toLocaleString("en-US");
const PRICE = printed(PAYMENT_AMOUNT);

type Shown = Omit<PayDetail, "phase" | "wrong">;
const running = (shown: Shown): PayDetail => ({ ...shown, phase: "running", wrong: false });

/** Before anything is sent, and as a run begins. */
export const waitingDetail: PayDetail = {
  phase: "waiting", left: PRICE, sign: "=", right: "?", captions: ["order", "message"],
  sentence: "Payflow waits for the card company’s message about this order.", code: "checks", line: null, wrong: false,
};

const checks: Record<PayCheck, Shown> = {
  signature: { left: "signed", sign: "=", right: "theirs", captions: ["message", "expected"], sentence: "Payflow works out the signature again with a shared secret key and compares.", code: "signature", line: 50 },
  new: { left: "evt2", sign: "≠", right: "evt1", captions: ["message", "records"], sentence: "Every message has an id. This one is not in the records yet.", code: "checks", line: 96 },
  amount: { left: PRICE, sign: "=", right: PRICE, captions: ["order", "message"], sentence: "The id is new, so Payflow compares the amounts.", code: "checks", line: 115 },
  unpaid: { left: "unpaid", sign: "→", right: "paid", captions: ["order", "message"], sentence: "An unpaid order may become paid, so Payflow lets the message change it.", code: "checks", line: 145 },
};

/** Steps that are no check of a message: the two taps' keys, and the wait for the bank. */
export const steps = {
  firstTap: running({ left: "key-12", sign: "→", right: "new", captions: ["1st tap", "payment"], sentence: "The first tap comes with a key Payflow has not seen, so it makes a payment.", code: "key", line: 199 }),
  secondTap: running({ left: "key-12", sign: "?", right: "key-12", captions: ["2nd tap", "records"], sentence: "The second tap comes with a key too. Payflow looks for it in its records.", code: "key", line: 199 }),
  bank: running({ left: printed(PAYOUT_NET), sign: "?", right: "0", captions: ["sent, after the fee", "bank"], sentence: "Payflow waits for the bank’s own statements, two days past the due date.", code: "missing", line: 114 }),
};

/** The model's answers that the picture can end on. */
export type PayOutcome = Extract<FlowOutcome, "APPLIED" | "IDEMPOTENCY_REPLAYED" | "SENT_TO_REVIEW" | "INVALID_SIGNATURE" | "MISSING_CREDIT">;

const answered = (shown: Shown, wrong = false): PayDetail => ({ ...shown, phase: "answered", wrong });
export const answerDetails: Record<PayOutcome, PayDetail> = {
  APPLIED: answered({ left: "unpaid", sign: "→", right: "paid", captions: ["before", "now"], sentence: "Payflow marks the order paid and writes the money in its books.", code: "paid", line: 165 }),
  IDEMPOTENCY_REPLAYED: answered({ left: "key-12", sign: "=", right: "key-12", captions: ["2nd tap", "records"], sentence: "It is the same key, so Payflow gives back the first payment and makes no second one.", code: "key", line: 200 }),
  SENT_TO_REVIEW: answered({ left: PRICE, sign: "≠", right: printed(WRONG_AMOUNT), captions: ["order", "message"], sentence: "The amounts differ, so Payflow holds the payment for a person.", code: "amount", line: 116 }, true),
  INVALID_SIGNATURE: answered({ left: "expected", sign: "≠", right: "forged", captions: ["signature", "message"], sentence: "The signature was not made with the shared secret key, so Payflow refuses the message and saves nothing.", code: "forged", line: 55 }, true),
  MISSING_CREDIT: answered({ left: printed(PAYOUT_NET), sign: "≠", right: "0", captions: ["sent, after the fee", "bank"], sentence: "The statements are in and the money isn’t, so Payflow reports it missing.", code: "missing", line: 138 }, true),
};

/** A check as it is asked. One that will stop the message already compares what its answer compares. */
export function checkDetail(check: PayCheck, stops?: PayOutcome): PayDetail {
  const asked = checks[check];
  if (!stops) return running(asked);
  const { captions, left, right } = answerDetails[stops];
  return running({ ...asked, captions, left, sign: "?", right: check === "signature" ? "signed" : right });
}

/** Every sentence it can show, so the panel keeps room for the longest. */
export const everySentence = [waitingDetail, ...Object.values(checks), ...Object.values(steps), ...Object.values(answerDetails)].map(({ sentence }) => sentence);

/** Behind "Answer and test". `more` is one paragraph each. */
export type PayAnswer = { result: string; test: Proof["tests"][number]; more: string[] };

const ALSO = "Between these checks Payflow also makes sure that it knows the payment, that it is not on hold, that the currency is right and that the transaction is not used elsewhere. The picture leaves those out.";
export const payAnswers: Record<PayOutcome, PayAnswer> = {
  APPLIED: {
    result: "APPLIED",
    test: { file: `${TESTS}/payment/ProviderWebhookTest.java`, line: 21, name: "shouldApplySuccessAndRecordTheProviderTransactionEventAndCaptureJournal" },
    more: [
      `The card machine only shows how a payment starts. Payflow’s own code begins when the shop’s request comes in. ${ALSO} An old message that arrives after the order is paid changes nothing (ProviderWebhookService.java, line 139).`,
      "The same message a second time stops at the second check and changes nothing (ProviderWebhookService.java, line 96).",
    ],
  },
  IDEMPOTENCY_REPLAYED: {
    result: "200 OK, Idempotent-Replayed: true",
    test: { file: `${TESTS}/payment/PaymentIntentIdempotencyTest.java`, line: 20, name: "shouldReturnSamePaymentIntentForSameIdempotencyKey" },
    more: ["This works because the shop sends the same key for the same order. With a new key, Payflow would see a new payment. The card machine is drawn only to show how a payment starts."],
  },
  SENT_TO_REVIEW: {
    result: "SENT_TO_REVIEW, reason AMOUNT_MISMATCH",
    test: { file: `${TESTS}/payment/ProviderWebhookTest.java`, line: 151, name: "shouldHoldAnInFlightPaymentForAmountMismatch" },
    more: [ALSO],
  },
  INVALID_SIGNATURE: {
    result: "401, INVALID_SIGNATURE",
    test: { file: `${TESTS}/payment/WebhookSignatureTest.java`, line: 34, name: "shouldRejectMissingForgedAndTamperedSignaturesWithoutWritingAnything" },
    more: ["A real signature here is a code worked out from the message and a secret key. The picture draws it as handwriting."],
  },
  MISSING_CREDIT: {
    result: "BROKEN, reason MISSING_CREDIT",
    test: { file: `${TESTS}/reconciliation/ThreeWayReconciliationTest.java`, line: 110, name: "shouldDeclareACreditMissingOnlyWhenEveryStatementThroughTheWindowHasArrived" },
    more: ["The picture leaves out the card company’s fee. Payflow reports this only after every bank statement up to two days past the due date is in, and gives it to the people who talk to the bank."],
  },
};
