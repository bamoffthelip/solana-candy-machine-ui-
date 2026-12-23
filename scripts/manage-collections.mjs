/**
 * Update the shared Unify collection NFT metadata and/or create a dedicated
 * Zan Dubin Protocol collection NFT on Solana using CNFT_AUTHORITY_SECRET_KEY.
 *
 * Defaults to --dry-run (no mainnet writes). Pass --broadcast to execute.
 *
 * Usage:
 *   node scripts/manage-collections.mjs \
 *     --update-shared-uri https://cyan-certain-rodent-24.mypinata.cloud/ipfs/<CID>/unify-collection.json \
 *     --create-zdp-uri https://cyan-certain-rodent-24.mypinata.cloud/ipfs/<CID>/zdp-collection.json \
 *     [--broadcast]
 */

import fs from "node:fs";
import path from "node:path";
import bs58 from "bs58";
import { createUmi } from "@metaplex-foundation/umi-bundle-defaults";
import {
  createSignerFromKeypair,
  generateSigner,
  percentAmount,
  publicKey,
  signerIdentity,
} from "@metaplex-foundation/umi";
import {
  createNft,
  fetchMetadataFromSeeds,
  mplTokenMetadata,
  updateV1,
} from "@metaplex-foundation/mpl-token-metadata";

const SHARED_COLLECTION_MINT =
  process.env.CNFT_COLLECTION || "DVaJS3FNBHvrWvZAEFNyNoi67ZqzJJ7gUoX6abHrQsM";

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const rawLine of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

function parseArgs(argv) {
  const opts = {
    broadcast: false,
    updateSharedUri: "",
    createZdpUri: "",
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--broadcast") opts.broadcast = true;
    else if (arg === "--dry-run") opts.broadcast = false;
    else if (arg === "--update-shared-uri") opts.updateSharedUri = argv[++i] || "";
    else if (arg === "--create-zdp-uri") opts.createZdpUri = argv[++i] || "";
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return opts;
}

function decodeSecretKey(raw) {
  const trimmed = raw.trim();
  if (trimmed.startsWith("[")) {
    return Uint8Array.from(JSON.parse(trimmed));
  }
  return bs58.decode(trimmed);
}

async function verifyUri(label, uri) {
  const res = await fetch(uri);
  if (!res.ok) {
    throw new Error(`${label} URI returned HTTP ${res.status}: ${uri}`);
  }
  const json = await res.json();
  console.log(`[verified ${label}] name="${json.name}" symbol="${json.symbol}" image=${json.image}`);
  return json;
}

async function main() {
  loadEnvLocal();
  const opts = parseArgs(process.argv.slice(2));

  if (!opts.updateSharedUri && !opts.createZdpUri) {
    console.error(
      "Provide at least one of --update-shared-uri <url> or --create-zdp-uri <url>"
    );
    process.exit(1);
  }

  const rpcUrl = (process.env.SOLANA_RPC_URL || "").trim();
  const secretRaw = (process.env.CNFT_AUTHORITY_SECRET_KEY || "").trim();
  if (!rpcUrl || !secretRaw) {
    throw new Error("SOLANA_RPC_URL and CNFT_AUTHORITY_SECRET_KEY must be set in .env.local");
  }

  const umi = createUmi(rpcUrl).use(mplTokenMetadata());
  const keypair = umi.eddsa.createKeypairFromSecretKey(decodeSecretKey(secretRaw));
  const authority = createSignerFromKeypair(umi, keypair);
  umi.use(signerIdentity(authority));

  console.log(`Mode: ${opts.broadcast ? "BROADCAST (MAINNET)" : "DRY-RUN (no writes)"}`);
  console.log(`Authority: ${authority.publicKey}`);

  if (opts.updateSharedUri) {
    await verifyUri("shared-collection", opts.updateSharedUri);
    const mintPk = publicKey(SHARED_COLLECTION_MINT);
    const current = await fetchMetadataFromSeeds(umi, { mint: mintPk });
    console.log(
      `[shared-collection] Current on-chain: mint=${SHARED_COLLECTION_MINT} name="${current.name}" symbol="${current.symbol}" uri="${current.uri}"`
    );
    console.log(
      `[shared-collection] Planned on-chain: name="Unify Collection" symbol="UNIFY" uri="${opts.updateSharedUri}"`
    );

    if (opts.broadcast) {
      const tx = await updateV1(umi, {
        mint: mintPk,
        authority,
        data: {
          ...current,
          name: "Unify Collection",
          symbol: "UNIFY",
          uri: opts.updateSharedUri,
        },
      }).sendAndConfirm(umi);
      console.log(`[shared-collection] UPDATED! sig=${bs58.encode(tx.signature)}`);
    }
  }

  if (opts.createZdpUri) {
    await verifyUri("zdp-collection", opts.createZdpUri);
    console.log(
      `[zdp-collection] Planned new collection NFT: name="Zan Dubin Protocol" symbol="ZDP" isCollection=true sellerFeeBasisPoints=1000 uri="${opts.createZdpUri}"`
    );

    if (opts.broadcast) {
      const collectionMint = generateSigner(umi);
      const tx = await createNft(umi, {
        mint: collectionMint,
        name: "Zan Dubin Protocol",
        symbol: "ZDP",
        uri: opts.createZdpUri,
        sellerFeeBasisPoints: percentAmount(10, 2),
        isCollection: true,
        isMutable: true,
      }).sendAndConfirm(umi);
      console.log(`[zdp-collection] CREATED! mint=${collectionMint.publicKey}`);
      console.log(`[zdp-collection] sig=${bs58.encode(tx.signature)}`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
