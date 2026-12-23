#!/usr/bin/env node
/**
 * Repair already-minted ZDP cNFT metadata URIs after re-pinning the metadata folder.
 *
 * Usage (repo root):
 *   set -a; . ./.env.local; set +a
 *   node scripts/update-zdp-metadata-uris.mjs \
 *     --metadata-base-uri "https://cyan-certain-rodent-24.mypinata.cloud/ipfs/<NEW_CID>" \
 *     --dry-run
 *
 *   node scripts/update-zdp-metadata-uris.mjs \
 *     --metadata-base-uri "https://cyan-certain-rodent-24.mypinata.cloud/ipfs/<NEW_CID>" \
 *     --broadcast
 *
 * Defaults to ZDP #2 and #3. Pass --include-1 to also retarget #1.
 */

import { createUmi } from "@metaplex-foundation/umi-bundle-defaults";
import {
  keypairIdentity,
  publicKey,
  publicKeyBytes,
  some,
  none,
} from "@metaplex-foundation/umi";
import {
  mplBubblegum,
  updateMetadata,
  TokenStandard,
  TokenProgramVersion,
} from "@metaplex-foundation/mpl-bubblegum";
import { fetchMerkleTree } from "@metaplex-foundation/spl-account-compression";
import {
  findMetadataPda,
  mplTokenMetadata,
} from "@metaplex-foundation/mpl-token-metadata";
import {
  toWeb3JsKeypair,
  toWeb3JsPublicKey,
  fromWeb3JsPublicKey,
} from "@metaplex-foundation/umi-web3js-adapters";
import {
  AddressLookupTableProgram,
  Connection,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import bs58 from "bs58";

const DEFAULT_COLLECTION =
  process.env.CNFT_COLLECTION || "DVaJS3FNBHvrWvZAEFNyNoi67ZqzJJ7gUoX6abHrQsM";

const ZDP_ASSETS = [
  {
    index: 1,
    assetId: "3gAoYFaB1nkDApyiyY5Y5ziYbHHB5kFANNiuLvCUkomn",
    brokenByDefault: false,
  },
  {
    index: 2,
    assetId: "BnWQrjxmhxAsFE1QeHd85mUdVQfEShwAU9aw2v3qLyTg",
    brokenByDefault: true,
  },
  {
    index: 3,
    assetId: "28PcjKuvpjeXfgHqEGVU9ZQWzEBNbyYTUof564cEGTFt",
    brokenByDefault: true,
  },
];

function parseArgs(argv) {
  const opts = {
    metadataBaseUri: "",
    dryRun: true,
    broadcast: false,
    include1: false,
    lut: "",
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      const v = argv[++i];
      if (v == null) throw new Error(`Missing value after ${a}`);
      return v;
    };
    if (a === "--metadata-base-uri") opts.metadataBaseUri = next();
    else if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--broadcast") {
      opts.broadcast = true;
      opts.dryRun = false;
    } else if (a === "--include-1") opts.include1 = true;
    else if (a === "--lut") opts.lut = next();
    else if (a === "--help" || a === "-h") {
      console.log(`See header comment in ${import.meta.url}`);
      process.exit(0);
    }
  }
  return opts;
}

async function rpcCall(rpcUrl, method, params) {
  const res = await fetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: "zdp-repair", method, params }),
  });
  const json = await res.json();
  if (json.error) {
    throw new Error(`${method} failed: ${JSON.stringify(json.error)}`);
  }
  return json.result;
}

async function assertUriOk(uri) {
  const res = await fetch(uri, { method: "GET" });
  if (!res.ok) throw new Error(`Metadata URI not reachable (${res.status}): ${uri}`);
  const body = await res.json();
  if (!body?.image) throw new Error(`Metadata JSON missing image: ${uri}`);
  return body;
}

/** Build the same shape mpl-bubblegum getAssetWithProof returns, via raw Helius DAS. */
async function loadAssetWithProof(umi, rpcUrl, assetIdStr) {
  const [rpcAsset, rpcAssetProof] = await Promise.all([
    rpcCall(rpcUrl, "getAsset", {
      id: assetIdStr,
      displayOptions: { showUnverifiedCollections: true },
    }),
    rpcCall(rpcUrl, "getAssetProof", { id: assetIdStr }),
  ]);

  const merkleTreeAccount = await fetchMerkleTree(umi, publicKey(rpcAssetProof.tree_id));
  const canopyDepth = Math.log2(merkleTreeAccount.canopy.length + 2) - 1;
  let proof = rpcAssetProof.proof;
  if (canopyDepth > 0) {
    proof = proof.slice(0, -canopyDepth);
  }

  const collectionString = (rpcAsset.grouping ?? []).find(
    (group) => group.group_key === "collection"
  )?.group_value;

  const metadata = {
    name: rpcAsset.content?.metadata?.name ?? "",
    symbol: rpcAsset.content?.metadata?.symbol ?? "",
    uri: rpcAsset.content?.json_uri,
    sellerFeeBasisPoints: rpcAsset.royalty?.basis_points ?? 0,
    primarySaleHappened: rpcAsset.royalty?.primary_sale_happened ?? false,
    isMutable: rpcAsset.mutable ?? true,
    editionNonce:
      rpcAsset.supply?.edition_nonce == null
        ? none()
        : some(rpcAsset.supply.edition_nonce),
    tokenStandard: some(TokenStandard.NonFungible),
    collection: collectionString
      ? some({ key: publicKey(collectionString), verified: true })
      : none(),
    uses: none(),
    tokenProgramVersion: TokenProgramVersion.Original,
    creators: (rpcAsset.creators || []).map((c) => ({
      address: publicKey(c.address),
      verified: Boolean(c.verified),
      share: c.share,
    })),
  };

  return {
    leafOwner: publicKey(rpcAsset.ownership.owner),
    leafDelegate: publicKey(
      rpcAsset.ownership.delegate || rpcAsset.ownership.owner
    ),
    merkleTree: publicKey(rpcAssetProof.tree_id),
    root: publicKeyBytes(rpcAssetProof.root),
    dataHash: publicKeyBytes(rpcAsset.compression.data_hash),
    creatorHash: publicKeyBytes(rpcAsset.compression.creator_hash),
    nonce: rpcAsset.compression.leaf_id,
    index: rpcAssetProof.node_index - 2 ** rpcAssetProof.proof.length,
    proof: proof.map((p) => publicKey(p)),
    metadata,
    rpcAsset,
    rpcAssetProof,
  };
}

async function main() {
  const opts = parseArgs(process.argv);
  const rpc = process.env.SOLANA_RPC_URL;
  const secret = process.env.CNFT_AUTHORITY_SECRET_KEY;
  if (!rpc) throw new Error("SOLANA_RPC_URL is required");
  if (!secret) throw new Error("CNFT_AUTHORITY_SECRET_KEY is required");
  if (!opts.metadataBaseUri) {
    throw new Error("--metadata-base-uri is required");
  }

  const base = opts.metadataBaseUri.replace(/\/$/, "");
  const targets = ZDP_ASSETS.filter((a) => a.brokenByDefault || opts.include1);

  console.log(`Collection: ${DEFAULT_COLLECTION}`);
  console.log(`Mode: ${opts.broadcast ? "BROADCAST (mainnet txs)" : "dry-run"}`);
  console.log(`Targets: ${targets.map((t) => `#${t.index}`).join(", ")}`);

  for (const t of targets) {
    const uri = `${base}/${t.index}.json`;
    const meta = await assertUriOk(uri);
    console.log(`OK #${t.index} -> ${uri} (${meta.name})`);
  }

  if (!opts.broadcast) {
    console.log("\nDry-run only. Re-run with --broadcast to submit updateMetadata txs.");
    return;
  }

  const umi = createUmi(rpc, "confirmed")
    .use(mplTokenMetadata())
    .use(mplBubblegum());
  const keypair = umi.eddsa.createKeypairFromSecretKey(bs58.decode(secret));
  umi.use(keypairIdentity(keypair));

  const collectionMint = publicKey(DEFAULT_COLLECTION);
  const collectionMetadata = findMetadataPda(umi, { mint: collectionMint });

  // Depth-14 tree has no canopy, so proofs don't fit a legacy tx. Use a
  // temporary Address Lookup Table for the proof accounts (V0 tx).
  const connection = new Connection(rpc, "confirmed");
  const payer = toWeb3JsKeypair(keypair);
  let sharedLutAddress = opts.lut
    ? new (await import("@solana/web3.js")).PublicKey(opts.lut)
    : null;
  let sharedUmiLut = null;
  if (sharedLutAddress) {
    console.log(`Reusing LUT ${sharedLutAddress.toBase58()}`);
  }

  async function sendV0(instructions, label) {
    const latest = await connection.getLatestBlockhash("confirmed");
    const msg = new TransactionMessage({
      payerKey: payer.publicKey,
      recentBlockhash: latest.blockhash,
      instructions,
    }).compileToV0Message();
    const tx = new VersionedTransaction(msg);
    tx.sign([payer]);
    const sig = await connection.sendTransaction(tx, {
      skipPreflight: false,
      maxRetries: 3,
    });
    await connection.confirmTransaction(
      {
        signature: sig,
        blockhash: latest.blockhash,
        lastValidBlockHeight: latest.lastValidBlockHeight,
      },
      "confirmed"
    );
    console.log(`  ${label} sig=${sig}`);
    return sig;
  }

  async function ensureLut(proofAddresses) {
    if (!sharedLutAddress) {
      // recentSlot must be fresh; retry once if the slot ages out.
      for (let attempt = 0; attempt < 5; attempt++) {
        // Prefer a processed tip slot; createLookupTable rejects slots that are
        // too old relative to the leader (common with lagged finalized reads).
        const slot = await connection.getSlot("processed");
        const [createLutIx, lutAddress] =
          AddressLookupTableProgram.createLookupTable({
            authority: payer.publicKey,
            payer: payer.publicKey,
            recentSlot: Math.max(0, slot - 2),
          });
        try {
          await sendV0([createLutIx], `create LUT ${lutAddress.toBase58()}`);
          sharedLutAddress = lutAddress;
          break;
        } catch (err) {
          const logs = err?.transactionLogs?.join(" ") || String(err);
          if (!logs.includes("not a recent slot") || attempt === 4) throw err;
          console.log("  stale LUT slot, retrying...");
          await new Promise((r) => setTimeout(r, 400));
        }
      }
    }

    const lutAccountBefore = await connection.getAddressLookupTable(
      sharedLutAddress
    );
    const existing = new Set(
      (lutAccountBefore.value?.state.addresses || []).map((a) => a.toBase58())
    );
    const missing = proofAddresses.filter((a) => !existing.has(a.toBase58()));
    if (missing.length > 0) {
      await sendV0(
        [
          AddressLookupTableProgram.extendLookupTable({
            payer: payer.publicKey,
            authority: payer.publicKey,
            lookupTable: sharedLutAddress,
            addresses: missing,
          }),
        ],
        `extend LUT (+${missing.length})`
      );
      await new Promise((r) => setTimeout(r, 2000));
    }

    const lutAccount = await connection.getAddressLookupTable(sharedLutAddress);
    if (!lutAccount.value) {
      throw new Error(`Failed to fetch LUT account ${sharedLutAddress.toBase58()}`);
    }
    sharedUmiLut = {
      publicKey: fromWeb3JsPublicKey(sharedLutAddress),
      addresses: lutAccount.value.state.addresses.map((a) =>
        fromWeb3JsPublicKey(a)
      ),
    };
    return sharedUmiLut;
  }

  for (const t of targets) {
    const newUri = `${base}/${t.index}.json`;
    console.log(`\nUpdating #${t.index} ${t.assetId} ...`);
    const assetWithProof = await loadAssetWithProof(umi, rpc, t.assetId);
    console.log(
      `  current uri: ${assetWithProof.metadata.uri}\n  leafOwner: ${assetWithProof.leafOwner}`
    );

    // Skip if already pointing at the new base.
    if ((assetWithProof.metadata.uri || "").startsWith(base)) {
      console.log(`  already on new metadata base, skipping`);
      continue;
    }

    const builder = updateMetadata(umi, {
      leafOwner: assetWithProof.leafOwner,
      leafDelegate: assetWithProof.leafDelegate,
      merkleTree: assetWithProof.merkleTree,
      root: assetWithProof.root,
      nonce: assetWithProof.nonce,
      index: assetWithProof.index,
      proof: assetWithProof.proof,
      currentMetadata: assetWithProof.metadata,
      authority: umi.identity,
      collectionMint,
      collectionMetadata,
      updateArgs: {
        uri: some(newUri),
      },
    });

    const proofAddresses = assetWithProof.proof.map((p) => toWeb3JsPublicKey(p));
    const umiLut = await ensureLut(proofAddresses);

    const result = await builder
      .useV0()
      .setAddressLookupTables([umiLut])
      .sendAndConfirm(umi, { confirm: { commitment: "confirmed" } });
    console.log(`Updated #${t.index}. sig=${bs58.encode(result.signature)}`);
  }

  console.log(
    "\nDone. Wait a bit for DAS/Crossmint refresh, then re-check asset pages."
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
