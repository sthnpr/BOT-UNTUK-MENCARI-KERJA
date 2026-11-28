import { spawn, spawnSync } from 'node:child_process';
import dns from 'node:dns/promises';
import { Resolver } from 'node:dns/promises';

const PORT = Number(process.env.PORT) || 3001;
const LOCAL_URL = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForLocalServer(maxAttempts = 20) {
  for (let i = 0; i < maxAttempts; i++) {
    try {
      const res = await fetch(`${LOCAL_URL}/api/health`);
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        console.log(`[OK] Server LamarFlow aktif di ${LOCAL_URL} (multiUser=${Boolean(data.multiUser)})`);
        return true;
      }
    } catch {
      // retry
    }
    await sleep(500);
  }
  console.error(`[ERROR] Server LamarFlow belum merespons di ${LOCAL_URL}. Pastikan tidak ada error di jendela LamarFlow-API.`);
  return false;
}

async function waitForTunnelDns(hostname) {
  const cfResolver = new Resolver();
  cfResolver.setServers(['1.1.1.1', '8.8.8.8']);

  let cfResolved = false;
  let osResolved = false;

  console.log(`\n[INFO] Menunggu DNS Cloudflare aktif untuk ${hostname} (jangan buka link dulu, ~5-20 detik)...`);

  for (let attempt = 1; attempt <= 15; attempt++) {
    await sleep(2000);

    if (!cfResolved) {
      try {
        const addrs = await cfResolver.resolve4(hostname);
        if (addrs.length > 0) cfResolved = true;
      } catch {
        // still propagating
      }
    }

    if (!osResolved) {
      try {
        const addrs = await dns.lookup(hostname);
        if (addrs?.address) osResolved = true;
      } catch {
        // OS / ISP DNS not ready yet
      }
    }

    if (osResolved) {
      console.log(`\n==================================================================`);
      console.log(`  LINK PUBLIK SIAP DIBUKA SEKARANG!`);
      console.log(`  Publik (share ke teman) : https://${hostname}`);
      console.log(`  Lokal di laptop ini     : http://localhost:${PORT}`);
      console.log(`==================================================================\n`);
      return;
    }

    if (attempt % 3 === 0) {
      console.log(`  ...masih sinkronisasi DNS (${attempt * 2} detik)`);
    }
  }

  console.log(`\n==================================================================`);
  console.log(`  LINK PUBLIK TERBUAT: https://${hostname}`);
  console.log(`  Lokal di laptop ini : http://localhost:${PORT}`);
  console.log(`==================================================================`);
  if (cfResolved && !osResolved) {
    console.log(`\n[PERHATIAN — DNS ISP TERDETEKSI LAMBAT / MEMBLOKIR trycloudflare.com]`);
    console.log(`DNS Cloudflare (1.1.1.1) SUDAH AKTIF, tapi DNS Wi-Fi/ISP kamu masih NXDOMAIN.`);
    console.log(`Solusi cepat (pilih salah satu):`);
    console.log(`  1. Di Chrome, buka: chrome://settings/security -> nyalakan "Use secure DNS" -> pilih "Cloudflare (1.1.1.1)"`);
    console.log(`  2. Atau tutup ini & jalankan: deploy-public-backup.bat (pakai domain alternatif anti-blokir ISP)\n`);
  } else {
    console.log(`\n[INFO] Tunggu 10-15 detik lalu klik Reload di browser. Jika masih NXDOMAIN, jalankan: deploy-public-backup.bat\n`);
  }
}

function hasGlobalCloudflared() {
  const cmd = process.platform === 'win32' ? 'where' : 'which';
  const res = spawnSync(cmd, ['cloudflared'], { stdio: 'ignore' });
  return res.status === 0;
}

async function main() {
  const ready = await waitForLocalServer();
  if (!ready) process.exit(1);

  const useGlobal = hasGlobalCloudflared();
  const command = useGlobal ? 'cloudflared' : process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const args = useGlobal
    ? ['tunnel', '--url', LOCAL_URL, '--protocol', 'http2']
    : ['-y', 'cloudflared', 'tunnel', '--url', LOCAL_URL, '--protocol', 'http2'];

  console.log(`[INFO] Menjalankan Cloudflare Tunnel (${useGlobal ? 'global' : 'npx'}, protokol HTTP/2)...`);

  const child = spawn(command, args, {
    stdio: ['inherit', 'pipe', 'pipe'],
    shell: process.platform === 'win32' && !useGlobal,
  });

  let tunnelHostFound = '';

  const onChunk = (buf) => {
    const text = buf.toString();
    process.stdout.write(text);
    if (!tunnelHostFound) {
      const m = text.match(/https:\/\/([a-z0-9-]+\.trycloudflare\.com)/i);
      if (m) {
        tunnelHostFound = m[1];
        waitForTunnelDns(tunnelHostFound).catch(() => {});
      }
    }
  };

  child.stdout.on('data', onChunk);
  child.stderr.on('data', onChunk);

  child.on('exit', (code) => {
    console.log(`\n[INFO] Tunnel berhenti (kode ${code ?? 0}).`);
    process.exit(code ?? 0);
  });

  process.on('SIGINT', () => {
    child.kill('SIGINT');
    process.exit(0);
  });
}

main();
