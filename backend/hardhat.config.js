require("@nomicfoundation/hardhat-toolbox");
require("@fhevm/hardhat-plugin");

// Resolve deployment accounts from environment variables
// Supports either PRIVATE_KEY or MNEMONIC (+ optional DEPLOYER_INDEX)
const normalizePrivateKey = (pk) => (pk && pk.startsWith("0x") ? pk : pk ? `0x${pk}` : pk);
const deployerIndex = Number.isFinite(parseInt(process.env.DEPLOYER_INDEX, 10))
  ? parseInt(process.env.DEPLOYER_INDEX, 10)
  : 0;

function resolveSepoliaAccounts() {
  const privateKey = process.env.PRIVATE_KEY && process.env.PRIVATE_KEY.trim();
  if (privateKey) {
    return [normalizePrivateKey(privateKey)];
  }
  const mnemonic = process.env.MNEMONIC && process.env.MNEMONIC.trim();
  if (mnemonic) {
    return { mnemonic, initialIndex: deployerIndex };
  }
  // No accounts provided; Hardhat will error at runtime if a tx is attempted
  return undefined;
}

module.exports = {
  solidity: {
    version: "0.8.27",
    settings: {
      metadata: {
        bytecodeHash: "none",
      },
      optimizer: {
        enabled: true,
        runs: 800,
      },
      evmVersion: "cancun",
    },
  },
  networks: {
    localhost: {
      url: "http://127.0.0.1:8545",
    },
    anvil: {
      url: "http://localhost:8545",
      chainId: 31337,
    },
    // Optional: public Sepolia for reference; Relayer SDK uses SepoliaConfig on frontend
    sepolia: {
      url: process.env.SEPOLIA_RPC_URL || "https://sepolia.infura.io/v3/zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz",
      chainId: 11155111,
      accounts: resolveSepoliaAccounts(),
    },
  },
};

