const fs = require('fs');
const path = require('path');

async function main() {
  const signers = await ethers.getSigners();
  const deployer = signers[0];
  console.log('Deployer:', deployer.address);

  const name = 'QAA';
  const symbol = 'QAA';
  const initialSupply = ethers.parseUnits('1000000', 18);

  const QaaPlatform = await ethers.getContractFactory('QaaPlatform');
  const contract = await QaaPlatform.deploy(name, symbol, initialSupply);
  await contract.waitForDeployment();

  const address = await contract.getAddress();
  console.log('QaaPlatform deployed at:', address);

  // 导出 ABI 与地址到前端
  const artifactsPath = path.join(__dirname, '..', 'artifacts', 'contracts', 'QaaPlatform.sol', 'QaaPlatform.json');
  const abiJson = JSON.parse(fs.readFileSync(artifactsPath, 'utf8'));
  const frontendDir = path.join(__dirname, '..', '..', 'frontend', 'src', 'contracts');
  fs.mkdirSync(frontendDir, { recursive: true });
  fs.writeFileSync(path.join(frontendDir, 'QaaPlatform.json'), JSON.stringify(abiJson.abi, null, 2));
  fs.writeFileSync(path.join(frontendDir, 'contract-address.json'), JSON.stringify({ QaaPlatform: address }, null, 2));

  // 给前几个账号一些测试代币
  const mintAmount = ethers.parseUnits('10000', 18);
  for (let i = 1; i < Math.min(signers.length, 6); i++) {
    const to = await signers[i].getAddress();
    const tx = await contract.mint(to, mintAmount);
    await tx.wait();
    console.log('Minted to', to);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});


