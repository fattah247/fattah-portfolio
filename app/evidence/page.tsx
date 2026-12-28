import { EvidenceLedgerApp } from "@/components/evidence-ledger-app";
import { pageMetadata } from "@/lib/link-preview";

export const metadata = pageMetadata({
  title: "Evidence ledger",
  description: "Public evidence and limits for payment reliability, service observability, and Android device trust cases.",
  path: "/evidence",
});

export default function EvidencePage() {
  return <EvidenceLedgerApp />;
}
