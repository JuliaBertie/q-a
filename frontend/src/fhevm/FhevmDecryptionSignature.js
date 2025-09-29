import { ethers } from "ethers";

function _timestampNow() { return Math.floor(Date.now() / 1000); }

class FhevmDecryptionSignatureStorageKey {
  constructor(instance, contractAddresses, userAddress, publicKey) {
    if (!ethers.isAddress(userAddress)) throw new TypeError(`Invalid address ${userAddress}`);
    const sorted = contractAddresses.slice().sort();
    const emptyEIP712 = instance.createEIP712(publicKey ?? ethers.ZeroAddress, sorted, 0, 0);
    const hash = ethers.TypedDataEncoder.hash(
      emptyEIP712.domain,
      { UserDecryptRequestVerification: emptyEIP712.types.UserDecryptRequestVerification },
      emptyEIP712.message
    );
    this.contractAddresses = sorted;
    this.userAddress = userAddress;
    this.key = `${userAddress}:${hash}`;
  }
}

export class FhevmDecryptionSignature {
  constructor(parameters) {
    this.publicKey = parameters.publicKey;
    this.privateKey = parameters.privateKey;
    this.signature = parameters.signature;
    this.startTimestamp = parameters.startTimestamp;
    this.durationDays = parameters.durationDays;
    this.userAddress = parameters.userAddress;
    this.contractAddresses = parameters.contractAddresses;
    this.eip712 = parameters.eip712;
  }
  toJSON() {
    return {
      publicKey: this.publicKey,
      privateKey: this.privateKey,
      signature: this.signature,
      startTimestamp: this.startTimestamp,
      durationDays: this.durationDays,
      userAddress: this.userAddress,
      contractAddresses: this.contractAddresses,
      eip712: this.eip712,
    };
  }
  static fromJSON(json) { const data = typeof json === "string" ? JSON.parse(json) : json; return new FhevmDecryptionSignature(data); }
  isValid() { return _timestampNow() < this.startTimestamp + this.durationDays * 24 * 60 * 60; }
  async saveToGenericStringStorage(storage, instance, withPublicKey) {
    try {
      const value = JSON.stringify(this);
      const storageKey = new FhevmDecryptionSignatureStorageKey(
        instance,
        this.contractAddresses,
        this.userAddress,
        withPublicKey ? this.publicKey : undefined
      );
      await storage.setItem(storageKey.key, value);
    } catch {}
  }
  static async loadFromGenericStringStorage(storage, instance, contractAddresses, userAddress, publicKey) {
    try {
      const storageKey = new FhevmDecryptionSignatureStorageKey(
        instance,
        contractAddresses,
        userAddress,
        publicKey
      );
      const result = await storage.getItem(storageKey.key);
      if (!result) return null;
      try {
        const kps = FhevmDecryptionSignature.fromJSON(result);
        if (!kps.isValid()) return null;
        return kps;
      } catch {
        return null;
      }
    } catch {
      return null;
    }
  }
  static async new(instance, contractAddresses, publicKey, privateKey, signer) {
    try {
      const userAddress = await signer.getAddress();
      const startTimestamp = _timestampNow();
      const durationDays = 365;
      const eip712 = instance.createEIP712(publicKey, contractAddresses, startTimestamp, durationDays);
      const signature = await signer.signTypedData(
        eip712.domain,
        { UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification },
        eip712.message
      );
      return new FhevmDecryptionSignature({
        publicKey,
        privateKey,
        contractAddresses,
        startTimestamp,
        durationDays,
        signature,
        eip712,
        userAddress,
      });
    } catch {
      return null;
    }
  }
  static async loadOrSign(instance, contractAddresses, signer, storage, keyPair) {
    const userAddress = await signer.getAddress();
    const cached = await FhevmDecryptionSignature.loadFromGenericStringStorage(
      storage,
      instance,
      contractAddresses,
      userAddress,
      keyPair?.publicKey
    );
    if (cached) return cached;
    const { publicKey, privateKey } = keyPair ?? instance.generateKeypair();
    const sig = await FhevmDecryptionSignature.new(
      instance,
      contractAddresses,
      publicKey,
      privateKey,
      signer
    );
    if (!sig) return null;
    await sig.saveToGenericStringStorage(storage, instance, Boolean(keyPair?.publicKey));
    return sig;
  }
}


