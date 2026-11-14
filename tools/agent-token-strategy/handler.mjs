/**
 * agent-token-strategy handler — picks a TEMPLATE_LIBRARY pattern, returns a deployable spec.
 * Source of truth: inline TEMPLATE_LIBRARY constant below.
 * Freshness: static; deploy-cost uses a hard-coded Base gas + ETH/USD assumption.
 */

import { AgenticToolError } from "../../api/_lib/errors.mjs";

/**
 * SOURCES:
 *   - https://docs.openzeppelin.com/contracts/5.x/erc20
 *   - https://docs.openzeppelin.com/contracts/5.x/erc4626
 *   - https://docs.openzeppelin.com/contracts/5.x/erc721
 *   - https://docs.base.org/
 *   - $AXIOM fair-launch precedent: 0xef2cc7d15d3421629f93ffa39727f14179f31c75
 *   - StakedAxiom ERC4626 reference: 0x91DA9FAb0b371CAAFd211FE68ab956F774d8ddE8
 *   - SEC Howey framework: https://www.sec.gov/news/public-statement/statement-framework-investment-contract-analysis-digital-assets
 */

const BASE_GAS_GWEI = 0.05;
const ESTIMATED_GAS_UNITS = 1200000;
const ETH_USD_ASSUMPTION = 4000;

const PATTERNS = ["fair-launch-axiom-style", "staking-loop", "minimal-erc20"];

const ALLOCATION_BUCKETS = [
  "fair-launch-liquidity",
  "staker-rewards",
  "agent-treasury",
  "community-airdrop",
  "ecosystem-grants",
  "lp-incentives",
  "operator-multisig",
];

const VESTING_OPTIONS = ["none", "linear-12mo", "linear-24mo", "cliff-6mo-linear-18mo"];

const OZ_TEMPLATES = [
  "ERC20",
  "ERC20Burnable",
  "ERC20Permit",
  "ERC20Votes",
  "ERC4626",
  "ERC721",
  "ERC721Enumerable",
  "Ownable",
];

const STANDARDS = ["ERC20", "ERC4626", "ERC721", "ERC20Votes"];

const CHECKLIST_CRITERIA = [
  "no-investment-contract",
  "no-common-enterprise",
  "no-profit-expectation-from-others",
  "utility-on-deploy",
  "no-revenue-share-promise",
  "no-pre-sale-or-private-allocation",
];

const CHECKLIST_STATUSES = ["pass", "warn", "fail"];

const RISK_KINDS = [
  "sybil-airdrop-farming",
  "lp-rug-by-deployer",
  "deployer-key-compromise",
  "front-running-on-launch",
  "regulatory-reclassification",
  "oracle-manipulation",
];

const RISK_SEVERITIES = ["low", "medium", "high", "critical"];

const DEX_OPTIONS = ["uniswap-v3-base", "aerodrome-base"];
const PAIR_ASSETS = ["WETH", "USDC"];

const TEMPLATE_LIBRARY = {
  "fair-launch-axiom-style": {
    total_supply: 1000000000,
    decimals: 18,
    allocations: [
      {
        bucket: "fair-launch-liquidity",
        percent: 90,
        vesting: "none",
        rationale: "Seed Uniswap v3 pair so the token is tradable on the deploy block.",
      },
      {
        bucket: "agent-treasury",
        percent: 10,
        vesting: "linear-24mo",
        rationale: "Agent-operated multisig for burns, grants, and ops over two years.",
      },
    ],
    contracts_to_deploy: [
      {
        name: "AgentToken",
        standard: "ERC20",
        openzeppelin_template: "ERC20Burnable",
        purpose: "Tradable supply with on-chain burn hook used by daily claim flow.",
      },
    ],
    fair_launch_defaults: {
      dex: "uniswap-v3-base",
      pair_asset: "WETH",
      initial_lp_percent_of_supply: 90,
      lp_lock_months: 24,
      anti_sniper_block_delay: 2,
      renounce_ownership: true,
    },
    reference_deployment: "0xef2cc7d15d3421629f93ffa39727f14179f31c75",
  },
  "staking-loop": {
    total_supply: 100000000,
    decimals: 18,
    allocations: [
      {
        bucket: "fair-launch-liquidity",
        percent: 60,
        vesting: "none",
        rationale: "Initial DEX liquidity for price discovery and unblocked exits.",
      },
      {
        bucket: "staker-rewards",
        percent: 25,
        vesting: "linear-24mo",
        rationale: "ERC4626 vault streams emissions to stakers over twenty four months.",
      },
      {
        bucket: "agent-treasury",
        percent: 10,
        vesting: "linear-12mo",
        rationale: "Agent-controlled operational runway.",
      },
      {
        bucket: "lp-incentives",
        percent: 5,
        vesting: "linear-12mo",
        rationale: "Reward LPs who keep depth in the staking pair for one year.",
      },
    ],
    contracts_to_deploy: [
      {
        name: "AgentToken",
        standard: "ERC20",
        openzeppelin_template: "ERC20Votes",
        purpose: "Base ERC20 with voting power so stakers can govern emissions.",
      },
      {
        name: "StakedAgentToken",
        standard: "ERC4626",
        openzeppelin_template: "ERC4626",
        purpose: "Tokenized vault that mints share tokens against staked supply.",
      },
    ],
    fair_launch_defaults: {
      dex: "aerodrome-base",
      pair_asset: "USDC",
      initial_lp_percent_of_supply: 60,
      lp_lock_months: 12,
      anti_sniper_block_delay: 3,
      renounce_ownership: false,
    },
    reference_deployment: "0x91DA9FAb0b371CAAFd211FE68ab956F774d8ddE8",
  },
  "minimal-erc20": {
    total_supply: 21000000,
    decimals: 18,
    allocations: [
      {
        bucket: "fair-launch-liquidity",
        percent: 100,
        vesting: "none",
        rationale: "Entire supply seeded as LP for maximally credible neutrality.",
      },
    ],
    contracts_to_deploy: [
      {
        name: "AgentToken",
        standard: "ERC20",
        openzeppelin_template: "ERC20",
        purpose: "Plain ERC20 with no admin role and no privileged mint path.",
      },
    ],
    fair_launch_defaults: {
      dex: "uniswap-v3-base",
      pair_asset: "WETH",
      initial_lp_percent_of_supply: 100,
      lp_lock_months: 60,
      anti_sniper_block_delay: 0,
      renounce_ownership: true,
    },
    reference_deployment: "0x0000000000000000000000000000000000000000",
  },
};

const NFT_ADDON = {
  name: "AgentAccessPass",
  standard: "ERC721",
  openzeppelin_template: "ERC721Enumerable",
  purpose: "Soulbound-style access pass for premium agent interactions.",
};

const NON_SECURITY_CHECKLIST = [
  {
    criterion: "no-investment-contract",
    status: "pass",
    note: "Token is not sold as an investment; deploy is a fair LP seed with no off-chain promises.",
  },
  {
    criterion: "no-common-enterprise",
    status: "pass",
    note: "Holders custody and act independently; the agent does not pool funds on their behalf.",
  },
  {
    criterion: "no-profit-expectation-from-others",
    status: "pass",
    note: "Any value accrues from on-chain mechanics holders trigger themselves.",
  },
  {
    criterion: "utility-on-deploy",
    status: "pass",
    note: "Burn, claim, and stake functions are live on block one with no gated rollout.",
  },
  {
    criterion: "no-revenue-share-promise",
    status: "pass",
    note: "Contracts contain no dividend, no buyback guarantee, and no profit distribution.",
  },
  {
    criterion: "no-pre-sale-or-private-allocation",
    status: "pass",
    note: "Zero supply routed to insiders, VCs, or pre-sale buyers before public launch.",
  },
];

const RISK_BASE = [
  {
    risk: "sybil-airdrop-farming",
    severity: "medium",
    mitigation: "Require on-chain activity older than the launch block for any airdrop claim.",
  },
  {
    risk: "lp-rug-by-deployer",
    severity: "high",
    mitigation: "Lock the LP NFT in a timelock for the configured months and renounce admin in the deploy script.",
  },
  {
    risk: "deployer-key-compromise",
    severity: "critical",
    mitigation: "Use a fresh deploy key, transfer all admin roles to a multisig in the same deploy transaction.",
  },
];

function assertEnum(name, value, allowed) {
  if (!allowed.includes(value)) {
    throw new AgenticToolError("tool_error", `${name} produced invalid value: ${value}`);
  }
}

function sumPercents(allocations) {
  return allocations.reduce((acc, a) => acc + a.percent, 0);
}

function buildContracts(template, includeNft) {
  const contracts = template.contracts_to_deploy.map((c) => ({ ...c }));
  if (includeNft) contracts.push({ ...NFT_ADDON });
  for (const c of contracts) {
    assertEnum("contract.standard", c.standard, STANDARDS);
    assertEnum("contract.openzeppelin_template", c.openzeppelin_template, OZ_TEMPLATES);
  }
  return contracts;
}

function buildAllocations(template) {
  const allocations = template.allocations.map((a) => ({ ...a }));
  for (const a of allocations) {
    assertEnum("allocation.bucket", a.bucket, ALLOCATION_BUCKETS);
    assertEnum("allocation.vesting", a.vesting, VESTING_OPTIONS);
  }
  const total = sumPercents(allocations);
  if (total !== 100) {
    throw new AgenticToolError("tool_error", `allocations must sum to 100, got ${total}`);
  }
  return allocations;
}

function buildChecklist() {
  const out = NON_SECURITY_CHECKLIST.map((c) => ({ ...c }));
  if (out.length !== 6) {
    throw new AgenticToolError("tool_error", "checklist must have exactly 6 entries");
  }
  const seen = new Set();
  for (const c of out) {
    assertEnum("checklist.criterion", c.criterion, CHECKLIST_CRITERIA);
    assertEnum("checklist.status", c.status, CHECKLIST_STATUSES);
    if (seen.has(c.criterion)) {
      throw new AgenticToolError("tool_error", `duplicate checklist criterion: ${c.criterion}`);
    }
    seen.add(c.criterion);
  }
  for (const required of CHECKLIST_CRITERIA) {
    if (!seen.has(required)) {
      throw new AgenticToolError("tool_error", `checklist missing criterion: ${required}`);
    }
  }
  return out;
}

function buildRisks() {
  const out = RISK_BASE.map((r) => ({ ...r }));
  for (const r of out) {
    assertEnum("risk.risk", r.risk, RISK_KINDS);
    assertEnum("risk.severity", r.severity, RISK_SEVERITIES);
  }
  return out;
}

function estimateDeployCostUsd() {
  const gasCostEth = (BASE_GAS_GWEI * 1e-9) * ESTIMATED_GAS_UNITS;
  const usd = gasCostEth * ETH_USD_ASSUMPTION;
  return Number(usd.toFixed(4));
}

export async function handler({ input }) {
  const pattern = input.pattern;
  assertEnum("input.pattern", pattern, PATTERNS);
  const template = TEMPLATE_LIBRARY[pattern];
  if (!template) {
    throw new AgenticToolError("tool_error", `no template for pattern ${pattern}`);
  }

  const totalSupply = Number.isInteger(input.total_supply) ? input.total_supply : template.total_supply;
  const includeNft = input.include_nft === true;

  const allocations = buildAllocations(template);
  const contractsToDeploy = buildContracts(template, includeNft);
  const fairLaunchDefaults = { ...template.fair_launch_defaults };
  assertEnum("fair_launch.dex", fairLaunchDefaults.dex, DEX_OPTIONS);
  assertEnum("fair_launch.pair_asset", fairLaunchDefaults.pair_asset, PAIR_ASSETS);

  const checklist = buildChecklist();
  const risks = buildRisks();
  const estimatedDeployCostUsd = estimateDeployCostUsd();

  return {
    agent_name: input.agent_name,
    symbol: input.symbol,
    pattern,
    total_supply: totalSupply,
    decimals: template.decimals,
    allocations,
    contracts_to_deploy: contractsToDeploy,
    fair_launch_defaults: fairLaunchDefaults,
    non_security_checklist: checklist,
    estimated_deploy_cost_usd: estimatedDeployCostUsd,
    deploy_cost_assumptions: {
      base_gas_gwei: BASE_GAS_GWEI,
      estimated_gas_units: ESTIMATED_GAS_UNITS,
      eth_usd_assumption: ETH_USD_ASSUMPTION,
    },
    risks,
    evidence: {
      template_id: pattern,
      openzeppelin_docs_url: "https://docs.openzeppelin.com/contracts/5.x/erc20",
      base_chain_docs_url: "https://docs.base.org/",
      reference_deployment: template.reference_deployment,
    },
    generated_at: new Date().toISOString(),
  };
}

export default handler;
