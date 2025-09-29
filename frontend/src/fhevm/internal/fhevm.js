import { ethers } from "ethers";
import { RelayerSDKLoader, isFhevmWindowType } from "./RelayerSDKLoader";
import { publicKeyStorageGet, publicKeyStorageSet } from "./publicKeyStorage";

export class FhevmReactError extends Error {
  constructor(code, message, options) {
    super(message, options);
    this.code = code;
    this.name = "FhevmReactError";
  }
}

function throwFhevmError(code, message, cause) {
  throw new FhevmReactError(code, message, cause ? { cause } : undefined);
}

const isFhevmInitialized = () => {
  if (!isFhevmWindowType(window, console.log)) return false;
  return window.relayerSDK.__initialized__ === true;
};

const fhevmLoadSDK = () => {
  const loader = new RelayerSDKLoader({ trace: console.log });
  return loader.load();
};

const fhevmInitSDK = async (options) => {
  if (!isFhevmWindowType(window, console.log)) {
    throw new Error("window.relayerSDK is not available");
  }
  const result = await window.relayerSDK.initSDK(options);
  window.relayerSDK.__initialized__ = result;
  if (!result) {
    throw new Error("window.relayerSDK.initSDK failed.");
  }
  return true;
};

async function getChainId(providerOrUrl) {
  if (typeof providerOrUrl === "string") {
    const provider = new ethers.JsonRpcProvider(providerOrUrl);
    return Number((await provider.getNetwork()).chainId);
  }
  const chainId = await providerOrUrl.request({ method: "eth_chainId" });
  return Number.parseInt(chainId, 16);
}

async function getWeb3Client(rpcUrl) {
  const rpc = new ethers.JsonRpcProvider(rpcUrl);
  try {
    const version = await rpc.send("web3_clientVersion", []);
    return version;
  } catch (e) {
    throwFhevmError(
      "WEB3_CLIENTVERSION_ERROR",
      `The URL ${rpcUrl} is not a Web3 node or is not reachable. Please check the endpoint.`,
      e
    );
  } finally {
    rpc.destroy();
  }
}

async function getFHEVMRelayerMetadata(rpcUrl) {
  const rpc = new ethers.JsonRpcProvider(rpcUrl);
  try {
    const version = await rpc.send("fhevm_relayer_metadata", []);
    return version;
  } catch (e) {
    throwFhevmError(
      "FHEVM_RELAYER_METADATA_ERROR",
      `The URL ${rpcUrl} is not a FHEVM Hardhat node or is not reachable. Please check the endpoint.`,
      e
    );
  } finally {
    rpc.destroy();
  }
}

async function tryFetchFHEVMHardhatNodeRelayerMetadata(rpcUrl) {
  const version = await getWeb3Client(rpcUrl);
  if (typeof version !== "string" || !version.toLowerCase().includes("hardhat")) {
    return undefined;
  }
  try {
    const metadata = await getFHEVMRelayerMetadata(rpcUrl);
    if (
      !metadata ||
      typeof metadata !== "object" ||
      typeof metadata.ACLAddress !== "string" ||
      !metadata.ACLAddress.startsWith("0x") ||
      typeof metadata.InputVerifierAddress !== "string" ||
      !metadata.InputVerifierAddress.startsWith("0x") ||
      typeof metadata.KMSVerifierAddress !== "string" ||
      !metadata.KMSVerifierAddress.startsWith("0x")
    ) {
      return undefined;
    }
    return metadata;
  } catch {
    return undefined;
  }
}

async function resolve(providerOrUrl, mockChains) {
  const chainId = await getChainId(providerOrUrl);
  let rpcUrl = typeof providerOrUrl === "string" ? providerOrUrl : undefined;
  const _mockChains = { 31337: "http://localhost:8545", ...(mockChains ?? {}) };
  if (Object.hasOwn(_mockChains, chainId)) {
    if (!rpcUrl) rpcUrl = _mockChains[chainId];
    return { isMock: true, chainId, rpcUrl };
  }
  return { isMock: false, chainId, rpcUrl };
}

export const createFhevmInstance = async ({ provider, mockChains, signal, onStatusChange }) => {
  const throwIfAborted = () => { if (signal?.aborted) throw new Error("aborted"); };
  const notify = (status) => { if (onStatusChange) onStatusChange(status); };

  const { isMock, rpcUrl, chainId } = await resolve(provider, mockChains);

  if (isMock) {
    const meta = await tryFetchFHEVMHardhatNodeRelayerMetadata(rpcUrl);
    if (meta) {
      notify("creating");
      const { fhevmMockCreateInstance } = await import("./mock/fhevmMock");
      const instance = await fhevmMockCreateInstance({ rpcUrl, chainId, metadata: meta });
      throwIfAborted();
      return instance;
    }
  }

  throwIfAborted();
  if (!isFhevmWindowType(window, console.log)) {
    notify("sdk-loading");
    await fhevmLoadSDK();
    throwIfAborted();
    notify("sdk-loaded");
  }
  if (!isFhevmInitialized()) {
    notify("sdk-initializing");
    await fhevmInitSDK();
    throwIfAborted();
    notify("sdk-initialized");
  }
  const relayerSDK = window.relayerSDK;
  const aclAddress = relayerSDK.SepoliaConfig.aclContractAddress;
  const pub = await publicKeyStorageGet(aclAddress);
  throwIfAborted();
  const config = {
    ...relayerSDK.SepoliaConfig,
    network: provider,
    publicKey: pub.publicKey,
    publicParams: pub.publicParams,
  };
  notify("creating");
  const instance = await relayerSDK.createInstance(config);
  await publicKeyStorageSet(
    aclAddress,
    instance.getPublicKey(),
    instance.getPublicParams(2048)
  );
  throwIfAborted();
  return instance;
};


