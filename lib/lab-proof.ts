import { trustgateCodeLink } from "./device-proof";
import { HEADER, reasonOf, type Authorization, type CheckId, type LabAnswer, type RejectionReason } from "./lab";
import { type CodeExcerpt, type Proof } from "./pay-rounds";

// Every quote is copied from the commit `device-proof.ts` pins.
const BACKEND = "backend/src/main/kotlin/id/fatarc/trustgate/backend";
const BACKEND_TESTS = "backend/src/test/kotlin/id/fatarc/trustgate/backend";
const SERVER = "server/src/main/kotlin/id/fatarc/trustgate/server";
const APP = "app/src/main/java/id/fatarc/trustgate";

export const timeExcerpt: CodeExcerpt = {
  file: `${BACKEND}/ReferenceBackend.kt`,
  from: 797,
  lines: [
    "if (Duration.between(signedAt, receivedAt).abs() > ReferenceSigningScheme.TIME_WINDOW) {",
    "    return SignatureCheck.Failed(RejectionReason.OUTSIDE_TIME_WINDOW)",
    "}",
  ],
};

const keyExcerpt: CodeExcerpt = {
  file: `${BACKEND}/ReferenceBackend.kt`,
  from: 800,
  lines: [
    "val key = store.key(keyId) ?: return SignatureCheck.Failed(RejectionReason.UNKNOWN_KEY)",
  ],
};

export const signatureExcerpt: CodeExcerpt = {
  file: `${BACKEND}/ReferenceBackend.kt`,
  from: 802,
  lines: [
    "val input = ReferenceSigningScheme.signingInput(",
    "    method = request.method,",
    "    path = request.path,",
    "    timestamp = timestamp,",
    "    nonce = nonce,",
    "    keyId = keyId,",
    "    idempotencyKey = idempotencyKey,",
    "    confirmation = confirmation,",
    "    bodyHash = ReferenceSigningScheme.sha256Hex(request.body),",
    ")",
    "val presented = ReferenceSigningScheme.decodeOrNull(signature)",
    "    ?: return SignatureCheck.Failed(RejectionReason.SIGNATURE_MISMATCH)",
    "return if (verifySignature(key, input, presented)) {",
    "    SignatureCheck.Passed(key)",
    "} else {",
    "    SignatureCheck.Failed(RejectionReason.SIGNATURE_MISMATCH)",
    "}",
  ],
};

export const codeExcerpt: CodeExcerpt = {
  file: `${BACKEND}/ReferenceBackend.kt`,
  from: 691,
  lines: [
    "val nonce = request.header(ReferenceSigningScheme.HEADER_NONCE).orEmpty()",
    "challengeFor(nonce, ChallengePurpose.VERIFICATION, key.deviceKeyId, receivedAt)",
    "    ?: return VerificationResult.Rejected(missingChallengeReason(nonce))",
    "store.spendChallenge(nonce, receivedAt)",
    "return VerificationResult.Accepted",
  ],
};

export const paymentCodeExcerpt: CodeExcerpt = {
  file: `${BACKEND}/ReferenceBackend.kt`,
  from: 741,
  lines: [
    "val challenge = challengeFor(nonce, ChallengePurpose.PAYMENT, key.deviceKeyId, receivedAt)",
    "    ?: return PaymentResponse.Rejected(missingChallengeReason(nonce))",
  ],
};

export const reusedExcerpt: CodeExcerpt = {
  file: `${BACKEND}/ReferenceBackend.kt`,
  from: 845,
  lines: [
    "private fun missingChallengeReason(nonce: String): RejectionReason =",
    "    if (store.isSpent(nonce)) RejectionReason.CHALLENGE_REUSED else RejectionReason.UNKNOWN_CHALLENGE",
  ],
};

export const chargeOnceExcerpt: CodeExcerpt = {
  file: `${BACKEND}/ReferenceBackend.kt`,
  from: 728,
  lines: [
    "store.ledgerEntry(key.deviceKeyId, idempotencyKey)?.let { entry ->",
    "    return if (entry.fingerprint == fingerprint) {",
    "        PaymentResponse.Processed(entry.payment, replayed = true)",
    "    } else {",
    "        PaymentResponse.Rejected(RejectionReason.IDEMPOTENCY_CONFLICT)",
    "    }",
    "}",
  ],
};

const chargeExcerpt: CodeExcerpt = {
  file: `${BACKEND}/ReferenceBackend.kt`,
  from: 755,
  lines: [
    "// Checked when charging, so authorizations collected in advance can't add up past the limits.",
    "val deviceKey = store.key(key.deviceKeyId) ?: return PaymentResponse.Rejected(RejectionReason.UNKNOWN_KEY)",
    "limitBroken(deviceKey, payload.amountMinor, receivedAt)?.let { return PaymentResponse.Rejected(it) }",
    "",
    "val payment = Payment(",
    "    id = \"PAY-\" + ReferenceSigningScheme.sha256Hex(nonce + idempotencyKey).take(8).uppercase(),",
    "    amountMinor = payload.amountMinor,",
    "    currency = payload.currency,",
    "    signedWith = key.role,",
    "    confirmation = challenge.confirmation,",
    "    processedAt = receivedAt.toString(),",
    "    payee = payload.payee,",
    ")",
    "store.putLedgerEntry(key.deviceKeyId, idempotencyKey, LedgerEntry(fingerprint, payment))",
    "return PaymentResponse.Processed(payment, replayed = false)",
  ],
};

export const countExcerpt: CodeExcerpt = {
  file: `${BACKEND}/ReferenceBackend.kt`,
  from: 464,
  lines: [
    "if (store.paymentsOfAccount(account, at.minus(limits.window)).size >= limits.maxPayments) {",
    "    return RejectionReason.TOO_MANY_PAYMENTS",
    "}",
  ],
};

const limitsExcerpt: CodeExcerpt = {
  file: `${BACKEND}/PaymentLimits.kt`,
  from: 31,
  lines: [
    "fun development() = PaymentLimits(",
    "    maxPayments = 3,",
    "    window = Duration.ofMinutes(1),",
    "    dailyAmountMinor = 1_000_000_000,",
    "    newPhonePeriod = null,",
    "    newPhoneAmountMinor = null,",
    ")",
  ],
};

const verdictExcerpt: CodeExcerpt = {
  file: `${BACKEND}/RiskPolicy.kt`,
  from: 88,
  lines: [
    "val problem = when {",
    "    verdict.requestHash != requestHash -> \"Play Integrity check was for a different request\"",
    "    verdict.requestPackageName != packageName -> \"Play Integrity check was for another app\"",
    "    // A mock has nothing Google issued to date or judge, so it's settled before those checks.",
    "    verdict.mock -> if (acceptMockVerdicts) null else \"Test-mode Play Integrity not accepted\"",
    "    Duration.between(Instant.ofEpochMilli(verdict.timestampMillis), at).abs() > ReferenceSigningScheme.TIME_WINDOW ->",
    "        \"Play Integrity check out of date\"",
    "    verdict.appRecognition != PlayIntegrityLabels.PLAY_RECOGNIZED -> \"App not recognised by Google Play\"",
    "    signingCertificateDigests.isNotEmpty() && verdict.certificateDigests.none { it in signingCertificateDigests } ->",
    "        \"App signed by someone else\"",
    "    PlayIntegrityLabels.MEETS_DEVICE_INTEGRITY !in verdict.deviceRecognition -> \"Phone failed Play Integrity\"",
    "    else -> null",
    "}",
  ],
};

const developmentExcerpt: CodeExcerpt = {
  file: `${BACKEND}/BackendPolicy.kt`,
  from: 52,
  lines: [
    "risk = RiskPolicy(",
    "    integrity = MockIntegrityVerifier(packageName),",
    "    packageName = packageName,",
    "    signingCertificateDigests = signingCertificateDigests,",
    "    acceptSimulatedEvidence = true,",
    "    requireIntegrityVerdict = false,",
    "    acceptMockVerdicts = true,",
    "),",
  ],
};

export const invalidExcerpt: CodeExcerpt = {
  file: `${BACKEND}/RiskPolicy.kt`,
  from: 75,
  lines: [
    "val verdict = integrity?.verify(integrityToken)",
    "if (verdict != null && verdictHolds(verdict, requestHash, at, findings)) {",
    "    checkEnvironment(verdict, findings)",
    "    return findings.assessment().let {",
    "        Assessment(it.level, it.reasons, it.remedy, it.scamWarning, verdict.deviceRecall, googleVerdict = !verdict.mock)",
    "    }",
    "}",
    "if (verdict == null) findings.note(\"Play Integrity check invalid\", DeviceRiskLevel.HIGH)",
  ],
};

const googleExcerpt: CodeExcerpt = {
  file: `${SERVER}/PlayIntegrityVerifier.kt`,
  from: 31,
  lines: [
    "override fun verify(token: String): IntegrityVerdict? = runCatching {",
    "    credentials.refreshIfExpired()",
    "    val request = HttpRequest.newBuilder(URI(\"https://playintegrity.googleapis.com/v1/$packageName:decodeIntegrityToken\"))",
    "        .header(\"Authorization\", \"Bearer ${credentials.accessToken.tokenValue}\")",
    "        .header(\"Content-Type\", \"application/json\")",
    "        .timeout(Duration.ofSeconds(15))",
    "        .POST(HttpRequest.BodyPublishers.ofString(json.encodeToString(DecodeRequest.serializer(), DecodeRequest(token))))",
    "        .build()",
    "    val response = http.send(request, HttpResponse.BodyHandlers.ofString())",
    "    check(response.statusCode() == 200) { \"Play Integrity answered ${response.statusCode()}\" }",
    "    verdictFrom(response.body())",
    "}.onFailure { log.warn(\"Couldn't decode a Play Integrity token: {}\", it.message) }.getOrNull()",
  ],
};

const replayAttack: CodeExcerpt = {
  file: `${APP}/ui/TrustGateViewModel.kt`,
  from: 518,
  lines: [
    "LabTest.REPLAY -> listOf(request.asReceived(), request.asReceived())",
  ],
};

const changedAttack: CodeExcerpt = {
  file: `${APP}/ui/TrustGateViewModel.kt`,
  from: 519,
  lines: [
    "// The same canonical encoding with a bigger amount, as someone editing the body in transit would send.",
    "LabTest.CHANGED_AMOUNT -> listOf(",
    "    request.asReceived().copy(",
    "        body = requestSigner.canonicalize(request.payload.copy(amountMinor = request.payload.amountMinor * 10)),",
    "    ),",
    ")",
  ],
};

const lateAttack: CodeExcerpt = {
  file: `${APP}/ui/TrustGateViewModel.kt`,
  from: 525,
  lines: [
    "// A server can't be told when a request arrived, so send a copy signed just past the",
    "// window, which is exactly how a held-back request looks when it finally lands.",
    "LabTest.SENT_LATE -> listOf(heldBackCopy(request).asReceived())",
  ],
};

const rapidAttack: CodeExcerpt = {
  file: `${APP}/ui/TrustGateViewModel.kt`,
  from: 544,
  lines: [
    "val authorizations = List(RAPID_PAYMENT_TRIES) {",
    "    withContext(ioDispatcher) {",
    "        api.authorizePayment(authorizationRequest(scenarioRiskReport(DeviceRiskLevel.LOW), deviceKeyId, ReferencePayment.payload(), simulated = true))",
    "    }",
    "}",
  ],
};

const appTest = (line: number, name: string) => ({ file: "app/src/test/java/id/fatarc/trustgate/ui/TrustGateViewModelTest.kt", line, name });
const serverTest = (line: number, name: string) => ({ file: `${BACKEND_TESTS}/ReferenceBackendTest.kt`, line, name });
const policyTest = (line: number, name: string) => ({ file: `${BACKEND_TESTS}/PaymentAuthorizationTest.kt`, line, name });
const everyAttack = { file: "server/src/test/kotlin/id/fatarc/trustgate/server/AttackLabTest.kt", line: 41, name: "every attack in the lab is stopped" };

export type Deciding = { code: CodeExcerpt[]; notes: string[]; tests: Proof["tests"] };

/** For each refusal the page can show, the lines that made it: the deciding ones first. */
const refusals: Partial<Record<RejectionReason, Deciding>> = {
  CHALLENGE_REUSED: {
    code: [reusedExcerpt, codeExcerpt, replayAttack],
    notes: ["The first copy is accepted and spends the code. Removing it from the live codes is what refuses the second."],
    tests: [appTest(281, "a replayed request is accepted once and then refused"), serverTest(177, "verification spends the challenge so a replay is rejected")],
  },
  SIGNATURE_MISMATCH: {
    code: [signatureExcerpt, changedAttack],
    notes: ["The body is covered through its SHA-256, the last line of what was signed. A refused forgery doesn't use up the real payment's code, so the untouched one still works."],
    tests: [appTest(295, "a request with a changed amount or sent too late is refused"), serverTest(189, "changing the body after signing breaks the signature"), serverTest(199, "a rejected forgery does not use up the genuine request's challenge"), everyAttack],
  },
  OUTSIDE_TIME_WINDOW: {
    code: [timeExcerpt, lateAttack],
    notes: ["TIME_WINDOW is 5 minutes. The app can't tell a server when a request arrived, so its Lab dates a copy 6 minutes back; this page moves the server's clock on 6 minutes and sends the same request. The server sees the same gap."],
    tests: [appTest(295, "a request with a changed amount or sent too late is refused"), serverTest(208, "a request arriving after the time window is rejected"), everyAttack],
  },
  TOO_MANY_PAYMENTS: {
    code: [chargeExcerpt, countExcerpt, limitsExcerpt, rapidAttack],
    notes: ["The strict policy allows 5 payments in 10 minutes. The development one is low enough to reach by hand."],
    tests: [appTest(326, "paying many times at once runs into the server's payment limit"), { file: `${BACKEND_TESTS}/PaymentLimitsTest.kt`, line: 68, name: "authorizations collected in advance can't add up past the payment count" }, everyAttack],
  },
};

const outcomes: Record<Exclude<LabAnswer["outcome"], "stopped">, Deciding> = {
  accepted: {
    code: [chargeExcerpt, signatureExcerpt],
    notes: ["Every check passed, so the payment went into the server's ledger. There is no payment processor behind it."],
    tests: [serverTest(89, "low risk payment signed by the device key is charged once")],
  },
  repeated: {
    code: [chargeOnceExcerpt],
    notes: ["A payment carries a charge-once key, so an app that never got its answer can safely send it again. A repeat gets the first result back, before the one-time code is looked at."],
    tests: [serverTest(100, "resending the same request returns the original payment without charging again"), everyAttack],
  },
  through: {
    code: [invalidExcerpt, googleExcerpt, developmentExcerpt, verdictExcerpt],
    notes: [
      "The app's Lab has no such test. docs/LIMITATIONS.md says it: on-phone checks can be made to lie, and the development policy is deliberately weak.",
      "The phone's Play Integrity answer is made up, as in a debug build without Google Play. The test server runs the development policy, which takes it. The strict server sends it to Google to decode, and Google never issued it.",
      "This page doesn't call Google: a made-up answer can't be decoded, so the strict server's result never changes. The real one also accepts only phones whose keys come from secure hardware.",
    ],
    tests: [policyTest(148, "the development policy accepts a mock verdict and says so"), policyTest(100, "a strict server refuses simulated profiles and mock verdicts"), policyTest(131, "a device Google Play doesn't vouch for is blocked")],
  },
};

/** Every answer the page can show, so Technical details can keep room for the longest. */
export const everyDecision: Deciding[] = [...Object.values(refusals), ...Object.values(outcomes)];

function decidingFor(answer: LabAnswer): Deciding {
  if (answer.outcome !== "stopped") return outcomes[answer.outcome];
  const reason = reasonOf(answer);
  return (reason && refusals[reason]) || { code: [signatureExcerpt], notes: [], tests: [everyAttack] };
}

const linkTo = ({ file, from, lines }: CodeExcerpt) => trustgateCodeLink(file, from, from + lines.length - 1);

/** What each check answers when it isn't satisfied, in the repo's own names, and the pinned lines that say so. */
export function checkSource(check: CheckId, endpoint: LabAnswer["endpoint"]): { answer: string; link: string } {
  const sources: Record<CheckId, [answer: string, excerpt: CodeExcerpt]> = {
    time: ["OUTSIDE_TIME_WINDOW", timeExcerpt],
    key: ["UNKNOWN_KEY", keyExcerpt],
    signature: ["SIGNATURE_MISMATCH", signatureExcerpt],
    charged: ["replayed = true", chargeOnceExcerpt],
    code: ["CHALLENGE_REUSED", endpoint === "pay" ? paymentCodeExcerpt : codeExcerpt],
    limit: ["TOO_MANY_PAYMENTS", countExcerpt],
  };
  const [answer, excerpt] = sources[check];
  return { answer, link: linkTo(excerpt) };
}

export function labProofFor(answer: LabAnswer): Proof {
  const { code, notes, tests } = decidingFor(answer);
  const { deliveries, endpoint, report, strict } = answer;
  const authorized = (server: string, { decision, reasons }: Authorization) => `${server} server: authorize=${decision} (${reasons.join("; ")})`;
  const { request } = deliveries[deliveries.length - 1];
  return {
    request: [
      `${request.method} ${request.path}${endpoint === "check" ? "/check" : ""}`,
      ...Object.values(HEADER).filter((name) => request.headers[name]).map((name) => `${name}: ${request.headers[name]}`),
      request.body,
      ...(report ? [`report: ${report.evidence}`, `integrity token: ${report.integrityToken}`] : []),
    ],
    code,
    notes,
    result: [
      ...(report ? [authorized("test", report.authorization)] : []),
      ...deliveries.map(({ answer: sent }) => (sent.kind === "rejected" ? `rejected: ${sent.reason}` : sent.kind === "processed" ? `processed${sent.replayed ? " (replayed)" : ""}` : "accepted")),
      ...(strict ? [authorized("strict", strict)] : []),
    ].join(" → "),
    tests,
  };
}
