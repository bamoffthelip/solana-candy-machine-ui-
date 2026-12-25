export type WalletActivityItem = {
  id: string;
  status: string;
  createdAt: string;
  token: string;
  amount: string | null;
  recipient: string;
  txId: string;
};

type RawCrossmintTx = {
  id?: string;
  status?: string;
  createdAt?: string;
  sendParams?: {
    token?: string;
    params?: {
      amount?: string | null;
      recipient?: string;
      recipientAddress?: string;
    };
  };
  onChain?: {
    txId?: string;
    txHash?: string;
  };
};

export function parseCrossmintTransactions(raw: unknown): WalletActivityItem[] {
  const list: RawCrossmintTx[] = Array.isArray(raw)
    ? (raw as RawCrossmintTx[])
    : raw &&
        typeof raw === "object" &&
        "transactions" in raw &&
        Array.isArray((raw as { transactions?: unknown }).transactions)
      ? ((raw as { transactions: RawCrossmintTx[] }).transactions)
      : [];

  return list.slice(0, 15).map((tx) => ({
    id: tx.id || "",
    status: tx.status || "unknown",
    createdAt: tx.createdAt || "",
    token: tx.sendParams?.token || "",
    amount: tx.sendParams?.params?.amount ?? null,
    recipient:
      tx.sendParams?.params?.recipientAddress ||
      tx.sendParams?.params?.recipient ||
      "",
    txId: tx.onChain?.txId || tx.onChain?.txHash || "",
  }));
}

function shortAddress(addr: string): string {
  if (addr.length <= 12) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

function formatActionLabel(item: WalletActivityItem): string {
  const stripped = item.token.replace(/^solana:/i, "");
  const upper = stripped.toUpperCase();
  if (item.amount && (upper === "SOL" || upper === "USDC")) {
    return `Send ${item.amount} ${upper}`;
  }
  if (item.amount && stripped) {
    return `Send ${item.amount} ${shortAddress(stripped)}`;
  }
  if (stripped) {
    return `Transfer NFT (${shortAddress(stripped)})`;
  }
  return "Wallet transaction";
}

function statusBadgeClass(status: string): string {
  switch (status) {
    case "success":
      return "bg-emerald-500/20 text-emerald-200 border-emerald-500/30";
    case "failed":
      return "bg-red-500/20 text-red-200 border-red-500/30";
    case "awaiting-approval":
    case "pending":
      return "bg-amber-500/20 text-amber-200 border-amber-500/30";
    default:
      return "bg-white/10 text-white/75 border-white/15";
  }
}

function statusLabel(status: string): string {
  switch (status) {
    case "success":
      return "Confirmed";
    case "awaiting-approval":
      return "Awaiting approval";
    case "pending":
      return "Pending";
    case "failed":
      return "Failed";
    default:
      return status;
  }
}

type WalletActivityProps = {
  items: WalletActivityItem[];
  loading: boolean;
  error: string;
};

export function WalletActivity({ items, loading, error }: WalletActivityProps) {
  return (
    <section className="rounded-xl border border-white/10 bg-black/30 p-5 space-y-3">
      <div>
        <h2 className="text-lg font-semibold text-white">Recent activity</h2>
        <p className="text-xs opacity-70">
          Outgoing transfers initiated from this wallet.
        </p>
      </div>

      {error ? (
        <p className="text-xs text-red-300">Could not load activity: {error}</p>
      ) : loading && items.length === 0 ? (
        <p className="text-xs opacity-70">Loading activity…</p>
      ) : items.length === 0 ? (
        <p className="text-xs opacity-65">No transactions yet.</p>
      ) : (
        <div className="divide-y divide-white/10 rounded-lg border border-white/10 bg-black/25">
          {items.map((item) => {
            const formattedDate = item.createdAt
              ? new Date(item.createdAt).toLocaleString()
              : "";
            return (
              <div
                key={item.id || `${item.createdAt}-${item.txId}`}
                className="flex flex-wrap items-center justify-between gap-2 p-3 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="font-medium text-white">{formatActionLabel(item)}</p>
                  <p className="text-[11px] opacity-65">
                    {item.recipient ? `To ${shortAddress(item.recipient)}` : ""}
                    {item.recipient && formattedDate ? " · " : ""}
                    {formattedDate}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`rounded border px-2 py-0.5 text-[10px] font-medium ${statusBadgeClass(
                      item.status
                    )}`}
                  >
                    {statusLabel(item.status)}
                  </span>
                  {item.txId ? (
                    <a
                      href={`https://solscan.io/tx/${item.txId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] underline opacity-75 hover:opacity-100"
                    >
                      Solscan
                    </a>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
