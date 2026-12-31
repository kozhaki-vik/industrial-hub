import assert from 'node:assert/strict';
import { isBlockedIp, resolveAndValidateHost } from '../electron/ssrfGuard.js';
import { sanitizePathForLog } from '../src/utils/safeLog.js';

const blockedIps = [
  '0.0.0.0',
  '0.1.2.3',
  '10.0.0.1',
  '10.255.255.255',
  '100.64.0.1',
  '100.127.255.254',
  '127.0.0.1',
  '127.5.5.5',
  '169.254.169.254',
  '172.16.0.1',
  '172.31.255.254',
  '192.0.0.1',
  '192.0.2.1',
  '192.168.1.1',
  '198.18.0.1',
  '198.51.100.5',
  '203.0.113.9',
  '224.0.0.1',
  '240.0.0.1',
  '255.255.255.255',
  '::',
  '::1',
  '0:0:0:0:0:0:0:1',
  '::ffff:127.0.0.1',
  '::ffff:169.254.169.254',
  '::ffff:7f00:1',
  '::ffff:1.1.1.1',
  '64:ff9b::127.0.0.1',
  '2001:db8::1',
  'fc00::1',
  'fd12:3456:789a::1',
  'fe80::1',
  'ff02::1',
  'not-an-ip'
];

for (const ip of blockedIps) {
  assert.equal(isBlockedIp(ip), true, `Expected ${ip} to be blocked`);
}

const allowedIps = ['1.1.1.1', '8.8.8.8', '140.82.121.3', '2606:4700:4700::1111'];
for (const ip of allowedIps) {
  assert.equal(isBlockedIp(ip), false, `Expected ${ip} to be allowed`);
}

// Mixed DNS result must fail closed
await assert.rejects(
  () => resolveAndValidateHost('rebind.example', async () => [
    { address: '1.1.1.1', family: 4 },
    { address: '169.254.169.254', family: 4 }
  ]),
  /Private address blocked/
);

const okResolved = await resolveAndValidateHost('public.example', async () => [
  { address: '1.1.1.1', family: 4 }
]);
assert.deepEqual(okResolved, { address: '1.1.1.1', family: 4 });

// Path sanitization
assert.equal(
  sanitizePathForLog('file:///C:/Users/dimav/AppData/Local/IndustrialHub/dist/index.html#/clan'),
  'file:///C:/Users/<user>/AppData/Local/IndustrialHub/dist/index.html#/clan'
);
assert.equal(
  sanitizePathForLog('C:\\Users\\Alice\\Desktop\\log.txt'),
  'C:\\Users\\<user>\\Desktop\\log.txt'
);
assert.equal(
  sanitizePathForLog('/home/bob/.config/app'),
  '/home/<user>/.config/app'
);

console.log('test-security-03.mjs PASSED (all IPv4/IPv6 SSRF, DNS pinning & path sanitization checks OK)');
