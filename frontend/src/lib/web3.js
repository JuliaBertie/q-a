import { ethers } from 'ethers'
import abi from '../contracts/QaaPlatform.json'
import addresses from '../contracts/contract-address.json'
import { createFhevmInstance } from '../fhevm/internal/fhevm'
import { GenericStringInMemoryStorage } from '../fhevm/GenericStringStorage'
import { FhevmDecryptionSignature } from '../fhevm/FhevmDecryptionSignature'

export async function getProvider() {
  if (!window.ethereum) throw new Error('no wallet')
  const provider = new ethers.BrowserProvider(window.ethereum)
  return provider
}

export async function getSigner() {
  const provider = await getProvider()
  await provider.send('eth_requestAccounts', [])
  return await provider.getSigner()
}

export async function getContract() {
  const signer = await getSigner()
  const address = addresses.QaaPlatform
  if (!address) throw new Error('contract not deployed')
  return new ethers.Contract(address, abi, signer)
}

// ------- FHEVM helpers for QaaPlatform encrypted score -------

export async function getFhevm() {
  const provider = await getProvider()
  const eip1193 = provider.provider
  const controller = new AbortController()
  const instance = await createFhevmInstance({ provider: eip1193, signal: controller.signal })
  return { instance, provider }
}

export async function decryptQuestionScore(handle) {
  const { instance, provider } = await getFhevm()
  const signer = await provider.getSigner()
  const c = await getContract()
  const sig = await FhevmDecryptionSignature.loadOrSign(
    instance,
    [await c.getAddress()],
    signer,
    new GenericStringInMemoryStorage()
  )
  if (!sig) throw new Error('failed to get decryption signature')
  const res = await instance.userDecrypt(
    [{ handle, contractAddress: await c.getAddress() }],
    sig.privateKey,
    sig.publicKey,
    sig.signature,
    sig.contractAddresses,
    sig.userAddress,
    sig.startTimestamp,
    sig.durationDays
  )
  return res[handle]
}

export async function incOrDecQuestionScore(questionId, value) {
  const { instance, provider } = await getFhevm()
  const signer = await provider.getSigner()
  const c = await getContract()
  const input = instance.createEncryptedInput(await c.getAddress(), await signer.getAddress())
  const abs = Math.abs(value)
  input.add32(abs)
  const enc = await input.encrypt()
  if (value >= 0) {
    const tx = await c.incQuestionScore(questionId, enc.handles[0], enc.inputProof)
    return tx.wait()
  } else {
    const tx = await c.decQuestionScore(questionId, enc.handles[0], enc.inputProof)
    return tx.wait()
  }
}


