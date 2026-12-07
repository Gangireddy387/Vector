import os from 'node:os';

/** Adapters that are not the network the computer is actually on (virtual machines, containers, VPN tunnels). */
const VIRTUAL_ADAPTER = /virtual|vmware|vbox|hyper-v|vethernet|docker|wsl|loopback|tailscale|zerotier|bluetooth|tap|tun|utun|veth|br-/i;

/** Home and office ranges, most common first. */
const rank = (address) => {
  if (address.startsWith('192.168.')) return 0;
  if (address.startsWith('10.')) return 1;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(address)) return 2;
  return 3;
};

/**
 * This computer's addresses on the networks it is connected to (IPv4, no loopback), best guess first: a real adapter in a
 * home/office range before virtual ones. `interfaces` is injectable for tests.
 */
export function thisComputerAddresses(interfaces = os.networkInterfaces()) {
  const found = [];
  for (const [name, addresses] of Object.entries(interfaces)) {
    for (const entry of addresses ?? []) {
      const family = typeof entry.family === 'string' ? entry.family : `IPv${entry.family}`;
      if (family !== 'IPv4' || entry.internal || entry.address.startsWith('169.254.')) continue;
      found.push({ name, address: entry.address, virtual: VIRTUAL_ADAPTER.test(name) });
    }
  }
  return found.sort((a, b) => Number(a.virtual) - Number(b.virtual) || rank(a.address) - rank(b.address));
}

/** The address other computers on the same network would use to reach this one, or `null` when offline. */
export const thisComputerIp = (interfaces) => thisComputerAddresses(interfaces)[0]?.address ?? null;
