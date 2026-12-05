const fs = require('node:fs/promises');
const {createHash} = require('node:crypto');
const dns = require('node:dns/promises');
const http = require('node:http');
const https = require('node:https');
const {BlockList, isIP} = require('node:net');

const sampleLimit = 64 * 1024;
const historyLimit = 4;
const workers = 20;
const deadline = 10_000;
const blocked = new BlockList();
for (const [address, mask] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10],
  ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16],
  ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
  ['224.0.0.0', 4], ['240.0.0.0', 4]
]) blocked.addSubnet(address, mask);

const addresses = new Map();

async function resolveIPv4(host) {
  if (isIP(host)) return isIP(host) === 4 && !blocked.check(host) ? host : undefined;
  if (!addresses.has(host)) {
    addresses.set(host, dns.resolve4(host).then(found => found.find(address => !blocked.check(address)), () => undefined));
  }
  return addresses.get(host);
}

async function readPrefix(rawUrl, signal, redirects = 0) {
  const url = new URL(rawUrl);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password ||
      (url.port && url.port !== (url.protocol === 'https:' ? '443' : '80'))) return null;
  const address = await resolveIPv4(url.hostname);
  if (!address) return null;
  const transport = url.protocol === 'https:' ? https : http;
  const response = await new Promise((resolve, reject) => {
    const request = transport.get(url, {
      signal,
      agent: false,
      family: 4,
      lookup: (_host, _options, callback) => callback(null, address, 4),
      headers: {'Accept-Encoding': 'identity'}
    }, resolve);
    request.once('error', reject);
  });
  if ([301, 302, 303, 307, 308].includes(response.statusCode)) {
    response.destroy();
    if (!response.headers.location || redirects === 4) return null;
    return readPrefix(new URL(response.headers.location, url), signal, redirects + 1);
  }
  if (response.statusCode !== 200 && response.statusCode !== 206) {
    response.destroy();
    return null;
  }

  const chunks = [];
  let size = 0;
  try {
    for await (const chunk of response) {
      const prefix = chunk.subarray(0, sampleLimit - size);
      chunks.push(prefix);
      size += prefix.length;
      if (size === sampleLimit) break;
    }
  } catch (error) {
    if (!size) throw error;
  } finally {
    response.destroy();
  }
  return {url, bytes: Buffer.concat(chunks, size)};
}

function isMedia(bytes) {
  if (bytes.length < 12) return false;
  const box = bytes.toString('ascii', 4, 8);
  return ['ftyp', 'styp', 'moof'].includes(box) ||
    (bytes.length > 188 && bytes[0] === 0x47 && bytes[188] === 0x47) ||
    bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) ||
    bytes.toString('ascii', 0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0);
}

// 2 means media bytes were received, 1 means only the playback manifest was verified.
async function probeStream(rawUrl, read = readPrefix) {
  const signal = AbortSignal.timeout(deadline);
  let grade = 0;
  try {
    let url = new URL(rawUrl);
    for (let level = 0; level < 3; level++) {
      const response = await read(url, signal);
      if (!response?.bytes.length) return grade;
      if (isMedia(response.bytes)) return 2;
      const text = response.bytes.toString('utf8').replace(/^\uFEFF/, '').trimStart();
      if (/<MPD(?:\s|>)/i.test(text) && /<Representation(?:\s|>)/i.test(text)) return 1;
      if (!/^#EXTM3U\b/.test(text) || !/^#EXT-X-/m.test(text)) return grade;

      const lines = text.split(/\r?\n/).map(line => line.trim());
      const candidates = lines.filter(line => line && !line.startsWith('#'));
      if (!candidates.length) return grade;
      grade = 1;
      const master = lines.some(line => line.startsWith('#EXT-X-STREAM-INF:'));
      url = new URL(master ? candidates[0] : candidates.at(-1), response.url);
    }
  } catch {
    // Keep manifest evidence if the media segment could not be retrieved.
  }
  return grade;
}

const urlKey = url => createHash('sha256').update(url).digest('hex');
const recentGrade = samples => samples?.at(-1) ?? 0;
const stability = samples => {
  if (!samples?.length) return 0;
  const playable = samples.filter(grade => grade === 2).length;
  return (playable + 1) / (samples.length + 2);
};

function sortServers(servers, history) {
  return [...servers].sort((a, b) => {
    const left = history[urlKey(a.url)], right = history[urlKey(b.url)];
    if (!recentGrade(left) && !recentGrade(right)) return 0;
    return recentGrade(right) - recentGrade(left) ||
      Number(b.url.startsWith('https:')) - Number(a.url.startsWith('https:')) ||
      stability(right) - stability(left);
  });
}

async function rankCatalog(catalog, history, probe = probeStream) {
  const multi = catalog.filter(channel => channel.servers.length > 1);
  const urls = [...new Set(multi.flatMap(channel => channel.servers.map(server => server.url)))];
  const samples = new Map();
  let cursor = 0;
  await Promise.all(Array.from({length: Math.min(workers, urls.length)}, async () => {
    while (cursor < urls.length) {
      const url = urls[cursor++];
      samples.set(url, await probe(url));
    }
  }));

  const playable = [...samples.values()].filter(grade => grade === 2).length;
  const manifest = [...samples.values()].filter(grade => grade === 1).length;
  if (!playable && !manifest) {
    return {catalog, history, checked: urls.length, playable, manifest, reordered: 0};
  }

  const nextHistory = {};
  for (const url of urls) {
    const key = urlKey(url);
    nextHistory[key] = [...(history[key] || []), samples.get(url)].slice(-historyLimit);
  }
  let reordered = 0;
  const sorted = catalog.map(channel => {
    if (channel.servers.length < 2 || channel.servers.every(server => samples.get(server.url) === 0)) return channel;
    const servers = sortServers(channel.servers, nextHistory);
    if (servers.some((server, index) => server !== channel.servers[index])) reordered++;
    return {...channel, servers};
  });
  return {catalog: sorted, history: nextHistory, checked: urls.length, playable, manifest, reordered};
}

async function main() {
  const catalogPath = process.argv[2] || 'iptv_channels_grouped.json';
  const historyPath = process.argv[3] || 'server-health.json';
  const [catalog, history] = await Promise.all([
    fs.readFile(catalogPath, 'utf8').then(JSON.parse),
    fs.readFile(historyPath, 'utf8').then(JSON.parse).catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return {};
    })
  ]);
  const result = await rankCatalog(catalog, history);
  if (result.reordered) await fs.writeFile(catalogPath, JSON.stringify(result.catalog) + '\n');
  if (result.history !== history) await fs.writeFile(historyPath, JSON.stringify(result.history) + '\n');
  console.log(`Server checks: ${result.checked} URLs; ${result.playable} returned media, ${result.manifest} returned a manifest only; reordered ${result.reordered} channels.`);
}

if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });

module.exports = {probeStream, rankCatalog, readPrefix};
