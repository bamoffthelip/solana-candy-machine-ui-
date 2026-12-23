/**
 * Per-project mint settings for Unify cNFT flows (mint UI + airdrop).
 * Chain defaults (RPC, authority key) stay in env; project-specific URIs and display live here.
 */

export type ProjectAttribute = { trait_type: string; value: string };

/** On-chain royalty recipient; shares across the list must sum to 100. */
export type ProjectRoyaltyCreator = {
  address: string;
  share: number;
};

export type ProjectMintConfig = {
  /** URL segment, e.g. /mint/unify */
  id: string;
  title: string;
  description: string;
  mediaUrl: string;
  mediaType?: "image" | "video";
  attributes: ProjectAttribute[];
  /**
   * Partner or campaign copy shown on the claim page and in the claim email.
   * Deliberately kept out of `description` and `attributes`, which are written
   * into NFT metadata: wallet spam filters read that metadata, a flag there can
   * follow the shared collection and creator across every campaign, and cNFT
   * metadata cannot be quietly corrected afterwards.
   */
  promoNote?: string;
  /** Base URI for metadata JSON folder (trailing slash optional; we append /{index}.json). */
  metadataBaseUri: string;
  /** NFT name on-chain; {index} is replaced with the metadata index. */
  nftNameTemplate: string;
  symbol: string;
  /** Optional: override env CNFT_COLLECTION for this project. */
  collectionMint?: string;
  /** Optional: override env CNFT_MERKLE_TREE for this project. */
  merkleTree?: string;
  /**
   * Secondary-sale royalty in basis points (1000 = 10%). Defaults to 0 when omitted.
   * Marketplace-honored on Solana; not fully protocol-enforced everywhere.
   */
  sellerFeeBasisPoints?: number;
  /**
   * Royalty recipients written into mint metadata. When omitted, the mint path
   * falls back to the mint authority at 100% share (existing Unify behavior).
   */
  royaltyCreators?: ProjectRoyaltyCreator[];
  /** First index to use for metadata filenames when server assigns the next index (env can override). */
  defaultStartMetadataIndex: number;
  /**
   * Highest metadata index that exists in `metadataBaseUri` (inclusive).
   * Claims stop once the counter passes it, so a campaign can never mint an
   * NFT whose `{index}.json` would 404. Omit for an uncapped campaign.
   */
  maxMetadataIndex?: number;
};

// Must match the `image` inside the pinned metadata JSON, or the claim page
// previews one picture while the minted NFT shows another.
const DEFAULT_MEDIA =
  process.env.NEXT_PUBLIC_DEFAULT_MINT_MEDIA ||
  "https://cyan-certain-rodent-24.mypinata.cloud/ipfs/bafybeicelhcjrnahrame62vuiskwpfuugcpbklukxzuxr3itos5tnmepwe";

const DEFAULT_METADATA_BASE =
  process.env.NEXT_PUBLIC_CNFT_METADATA_URI ||
  process.env.CNFT_METADATA_URI ||
  "https://cyan-certain-rodent-24.mypinata.cloud/ipfs/bafybeih5t3kalgg2hhc73aekty7pjbgxd7egk3pjln63brl3batl7u72yy";
  

export const PROJECTS: Record<string, ProjectMintConfig> = {
  unify: {
    id: "unify",
    title: "Unify Promo cNFT",
    description:
      "A compressed NFT for community campaigns, event rewards, and promotional engagement.",
    mediaUrl: DEFAULT_MEDIA,
    attributes: [
      { trait_type: "Campaign", value: "Unify Promo" },
      { trait_type: "Tier", value: "Community" },
      { trait_type: "Type", value: "cNFT" },
      { trait_type: "Network", value: "Solana" },
    ],
    metadataBaseUri: DEFAULT_METADATA_BASE,
    nftNameTemplate: "Unify NFT #{index}",
    symbol: "UNIFY",
    defaultStartMetadataIndex: 13,
    maxMetadataIndex: 200,
  },
  demo: {
    id: "demo",
    title: "Demo Campaign cNFT",
    description: "Example second project: swap media, attributes, and metadata base for another drop.",
    mediaUrl: DEFAULT_MEDIA,
    attributes: [
      { trait_type: "Campaign", value: "Demo" },
      { trait_type: "Type", value: "cNFT" },
    ],
    metadataBaseUri: DEFAULT_METADATA_BASE,
    nftNameTemplate: "Demo Promo #{index}",
    symbol: "DEMO",
    defaultStartMetadataIndex: 0,
  },
  unifygenesispromo: {
    id: "unifygenesispromo",
    title: "Unify Genesis Promo cNFT",
    description:
      "Free commemorative compressed NFT for the Unify Genesis Promo. First-claim wins #1.",
    mediaUrl:
      process.env.NEXT_PUBLIC_UNIFY_GENESIS_MEDIA || DEFAULT_MEDIA,
    attributes: [
      { trait_type: "Campaign", value: "Unify Genesis Promo" },
      { trait_type: "Edition", value: "Genesis" },
      { trait_type: "Type", value: "cNFT" },
      { trait_type: "Network", value: "Solana" },
    ],
    promoNote: "In partnership with Epstain.",
    metadataBaseUri:
      process.env.NEXT_PUBLIC_UNIFY_GENESIS_METADATA_URI || DEFAULT_METADATA_BASE,
    nftNameTemplate: "Unify Genesis Promo #{index}",
    symbol: "UNIFY",
    defaultStartMetadataIndex: 1,
    // Limited edition: indexes 1..100 only.
    maxMetadataIndex: 100,
  },
  "zan-dubin-nft": {
    id: "zan-dubin-nft",
    title: "Zan Dubin Protocol NFT",
    description:
      "A free digital collectible celebrating the power of consistent practice. Inspired by a fifteen-minute-per-day dance philosophy, this NFT tells the story of how small daily actions can lead to meaningful growth, confidence, and progress.",
    mediaUrl: process.env.NEXT_PUBLIC_ZAN_DUBIN_MEDIA || DEFAULT_MEDIA,
    mediaType: "video",
    attributes: [
      { trait_type: "Campaign", value: "Zan Dubin Protocol" },
      { trait_type: "Edition", value: "Practice" },
      { trait_type: "Type", value: "cNFT" },
      { trait_type: "Network", value: "Solana" },
    ],
    promoNote:
      "Free NFT digital collectible · Free wallet created for you · No crypto experience required",
    metadataBaseUri:
      process.env.NEXT_PUBLIC_ZAN_DUBIN_METADATA_URI || DEFAULT_METADATA_BASE,
    nftNameTemplate: "ZDP NFT #{index}",
    symbol: "UNIFY",
    collectionMint: "EiyrsSte4E6MkpQG2SMNZXr3Aj3X9cRH7Zmq1A4HHPbj",
    // 10% secondary royalty → Zan Dubin's wallet (no ZDP mints yet when added).
    sellerFeeBasisPoints: 1000,
    royaltyCreators: [
      {
        address: "7eHQNRGso5JcrYVCFoTSRagTtXdjbbmwsAsrRvJ73eYf",
        share: 100,
      },
    ],
    defaultStartMetadataIndex: 1,
    maxMetadataIndex: 100,
  },
};

export function listProjectIds(): string[] {
  return Object.keys(PROJECTS);
}

export function getProjectConfig(projectId: string): ProjectMintConfig | undefined {
  return PROJECTS[projectId];
}

/** Fallback when an unknown id is used (still mints with shared env chain settings). */
export function getProjectConfigOrFallback(projectId: string): ProjectMintConfig {
  const existing = PROJECTS[projectId];
  if (existing) return existing;
  return {
    id: projectId,
    title: `Unify ${projectId} cNFT`,
    description:
      "Compressed promotional NFT. Add this id to src/lib/project-config.ts for full branding.",
    mediaUrl: DEFAULT_MEDIA,
    attributes: [
      { trait_type: "Project", value: projectId },
      { trait_type: "Type", value: "cNFT" },
    ],
    metadataBaseUri: DEFAULT_METADATA_BASE,
    nftNameTemplate: `Unify ${projectId} #{index}`,
    symbol: "UNIFY",
    defaultStartMetadataIndex: 0,
  };
}

export function formatNftName(template: string, index: number): string {
  return template.replace(/\{index\}/g, String(index));
}
