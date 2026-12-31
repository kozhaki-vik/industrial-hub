import net from 'net';
import dns from 'dns';

function ipv4ToInt(ip) {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (let i = 0; i < 4; i++) {
    if (!/^\d+$/.test(parts[i])) return null;
    const oct = Number(parts[i]);
    if (!Number.isInteger(oct) || oct < 0 || oct > 255) return null;
    value = (value * 256) + oct;
  }
  return value >>> 0;
}

const BLOCKED_IPV4_CIDRS = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4]
].map(([base, prefix]) => {
  const mask = prefix === 0 ? 0 : ((0xffffffff << (32 - prefix)) >>> 0);
  return { net: (ipv4ToInt(base) & mask) >>> 0, mask };
});

function isBlockedIpv4(ip) {
  const n = ipv4ToInt(ip);
  if (n === null) return true;
  for (const cidr of BLOCKED_IPV4_CIDRS) {
    if (((n & cidr.mask) >>> 0) === cidr.net) return true;
  }
  return false;
}

function expandIpv6(rawIp) {
  let ip = rawIp.trim().toLowerCase();
  const zoneIdx = ip.indexOf('%');
  if (zoneIdx >= 0) ip = ip.slice(0, zoneIdx);

  // Convert trailing dotted-quad IPv4 portion (e.g. ::ffff:127.0.0.1) to two 16-bit hextets
  const lastColon = ip.lastIndexOf(':');
  if (lastColon >= 0 && ip.includes('.')) {
    const v4Part = ip.slice(lastColon + 1);
    const v4Int = ipv4ToInt(v4Part);
    if (v4Int === null) return null;
    const hi = ((v4Int >>> 16) & 0xffff).toString(16);
    const lo = (v4Int & 0xffff).toString(16);
    ip = `${ip.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const dblParts = ip.split('::');
  if (dblParts.length > 2) return null;

  let head = dblParts[0] ? dblParts[0].split(':') : [];
  let tail = dblParts.length === 2 && dblParts[1] ? dblParts[1].split(':') : [];

  let groups;
  if (dblParts.length === 2) {
    const missing = 8 - (head.length + tail.length);
    if (missing < 1) return null;
    groups = [...head, ...Array(missing).fill('0'), ...tail];
  } else {
    if (head.length !== 8) return null;
    groups = head;
  }

  const parsed = [];
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    parsed.push(parseInt(g, 16));
  }
  return parsed.length === 8 ? parsed : null;
}

function isBlockedIpv6(ip) {
  const g = expandIpv6(ip);
  if (!g) return true;

  const isAllZero = g.every((x) => x === 0);
  if (isAllZero) return true; // ::/128

  const isLoopback = g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0 && g[6] === 0 && g[7] === 1;
  if (isLoopback) return true; // ::1/128

  // ::ffff:0:0/96 (IPv4-mapped IPv6 — unconditionally blocked per security policy)
  if (g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0xffff) {
    return true;
  }

  // 64:ff9b::/96 (NAT64)
  if (g[0] === 0x0064 && g[1] === 0xff9b && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0) {
    return true;
  }

  // 100::/64 (discard-only)
  if (g[0] === 0x0100 && g[1] === 0 && g[2] === 0 && g[3] === 0) {
    return true;
  }

  // 2001:db8::/32 (documentation)
  if (g[0] === 0x2001 && g[1] === 0x0db8) {
    return true;
  }

  // fc00::/7 (Unique Local Address fc00–fdff)
  if ((g[0] & 0xfe00) === 0xfc00) return true;

  // fe80::/10 (Link-local fe80–febf)
  if ((g[0] & 0xffc0) === 0xfe80) return true;

  // ff00::/8 (Multicast)
  if ((g[0] & 0xff00) === 0xff00) return true;

  return false;
}

export function isBlockedIp(rawIp) {
  if (typeof rawIp !== 'string') return true;
  let ip = rawIp.trim();
  if (ip.startsWith('[') && ip.endsWith(']')) {
    ip = ip.slice(1, -1);
  }
  const zoneIdx = ip.indexOf('%');
  const cleanForVersion = zoneIdx >= 0 ? ip.slice(0, zoneIdx) : ip;
  const family = net.isIP(cleanForVersion);
  if (family === 4) return isBlockedIpv4(cleanForVersion);
  if (family === 6) return isBlockedIpv6(ip);
  return true; // fail closed
}

export async function resolveAndValidateHost(rawHostname, lookupFn = dns.promises.lookup) {
  if (typeof rawHostname !== 'string' || !rawHostname.trim()) {
    throw new Error('Invalid hostname');
  }
  let host = rawHostname.trim();
  if (host.startsWith('[') && host.endsWith(']')) {
    host = host.slice(1, -1);
  }
  const family = net.isIP(host);
  if (family === 4 || family === 6) {
    if (isBlockedIp(host)) {
      throw new Error('Private address blocked');
    }
    return { address: host, family };
  }

  const records = await lookupFn(host, { all: true, verbatim: true });
  if (!Array.isArray(records) || records.length === 0) {
    throw new Error('DNS lookup failed');
  }
  for (const rec of records) {
    if (!rec || !rec.address || isBlockedIp(rec.address)) {
      throw new Error('Private address blocked');
    }
  }
  return { address: records[0].address, family: records[0].family || net.isIP(records[0].address) };
}
