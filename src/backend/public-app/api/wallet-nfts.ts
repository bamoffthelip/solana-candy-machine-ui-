import type { NextApiRequest, NextApiResponse } from "next";
import { PublicKey } from "@solana/web3.js";

export type WalletNftItem = {
  id: string;
  name: string;
  symbol: string;
  description: string;
  image: string;
  animationUrl: string;
  compressed: boolean;
};

type DasAsset = {
  id?: string;
  interface?: string;
  burnt?: boolean;
  compression?: { compressed?: boolean };
  content?: {
    metadata?: { name?: string; symbol?: string; description?: string };
    links?: { image?: string; animation_url?: string };
    files?: Array<{ uri?: string; mime?: string }>;
  };
};

function resolveRpcUrl(): string {
  return (
    process.env.SOLANA_RPC_URL ||
    process.env.NEXT_PUBLIC_RPC_URL ||
    ""
  ).trim();
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const rawOwner = typeof req.query.owner === "string" ? req.query.owner.trim() : "";
  if (!rawOwner) {
    return res.status(400).json({ error: "Missing owner query parameter" });
  }

  let ownerAddress: string;
  try {
    ownerAddress = new PublicKey(rawOwner).toBase58();
  } catch {
    return res.status(400).json({ error: "Invalid Solana wallet address" });
  }

  const rpcUrl = resolveRpcUrl();
  if (!rpcUrl) {
    return res.status(500).json({ error: "SOLANA_RPC_URL is not configured on the server" });
  }

  try {
    const rpcRes = await fetch(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: "wallet-nfts",
        method: "getAssetsByOwner",
        params: {
          ownerAddress,
          page: 1,
          limit: 50,
          displayOptions: {
            showFungible: false,
            showNativeBalance: false,
          },
        },
      }),
    });

    if (!rpcRes.ok) {
      return res.status(502).json({ error: `RPC returned HTTP ${rpcRes.status}` });
    }

    const payload = (await rpcRes.json()) as {
      result?: { items?: DasAsset[] };
      error?: { message?: string };
    };

    if (payload.error) {
      return res.status(502).json({ error: payload.error.message || "RPC error" });
    }

    const items = Array.isArray(payload.result?.items) ? payload.result.items : [];
    const assets: WalletNftItem[] = items
      .filter((item) => Boolean(item.id) && !item.burnt)
      .map((item) => {
        const image =
          item.content?.links?.image ||
          item.content?.files?.find((f) => f.mime?.startsWith("image/"))?.uri ||
          item.content?.files?.[0]?.uri ||
          "";
        const animationUrl =
          item.content?.links?.animation_url ||
          item.content?.files?.find((f) => f.mime?.startsWith("video/"))?.uri ||
          "";
        return {
          id: item.id as string,
          name: item.content?.metadata?.name || "Unnamed NFT",
          symbol: item.content?.metadata?.symbol || "",
          description: item.content?.metadata?.description || "",
          image,
          animationUrl,
          compressed: Boolean(item.compression?.compressed),
        };
      });

    return res.status(200).json({ owner: ownerAddress, assets });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load wallet NFTs";
    return res.status(500).json({ error: message });
  }
}
