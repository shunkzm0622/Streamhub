const fs = require('node:fs');
const groupCatalog = require('./group-catalog.cjs');
const [base, file, mode = 'import'] = process.argv.slice(2);
const html = fs.readFileSync('index.html', 'utf8');
const fields = html.slice(html.indexOf('const urlFieldKeys ='), html.indexOf('let sources ='));
const parser = html.slice(html.indexOf('function isHttpLink('), html.indexOf('function addSource('));
if (!fields.includes('const groupKeys') || !parser.includes('function parseJSON(')) throw Error('Parser anchors missing');
const parse = new Function(fields + parser + '; return parseContent;')();
const body = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').trim();
if (mode !== 'reference' && !/^(?:#EXTM3U\b|[\[{])/i.test(body)) throw Error('Expected M3U or JSON playlist');
const incoming = mode === 'reference' ? [] : parse(body, base).filter(
  item => item.kind !== 'image' && item.url !== base && !/\.json(?:[?#]|$)/i.test(item.url)
);
if (mode === 'import' && !incoming.length) throw Error('No valid video entries');
const crypto = require('node:crypto');
const checksum = value => crypto.createHash('sha256').update(value).digest('hex');
const statePath = 'source-checks.json';
const state = fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath)) : {};
const content = mode === 'reference' ? body : JSON.stringify(
  [...new Set(incoming.map(item => JSON.stringify([item.url, item.name, item.group, item.logo])))].sort()
);
const fingerprint = checksum(content);
const previous = state[base]?.fingerprint;
if (previous === fingerprint) {
  console.log('Source unchanged');
  process.exit(0);
}
state[base] = {fingerprint, changedAt: new Date().toISOString()};
fs.writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n');
if (mode !== 'import') process.exit(0);
const target = 'iptv_channels_grouped.json';
const catalog = JSON.parse(fs.readFileSync(target));
const seen = new Set(catalog.flatMap(channel => channel.servers.map(server => server.url)));
const added = [];
for (const item of incoming) {
  if (seen.has(item.url)) continue;
  seen.add(item.url);
  const group = ['JSON', 'Khác'].includes(item.group) ? 'Xoilac' : item.group;
  const id = 'url-' + checksum(item.url).slice(0, 24);
  catalog.push({id, name:item.name, group, logo:item.logo, servers:[{name:'Server 1', url:item.url}]});
  added.push({name:item.name, group, logo:item.logo, url:item.url});
}
if (added.length) {
  fs.writeFileSync(target, JSON.stringify(groupCatalog(catalog)) + '\n');
  const legacy = JSON.parse(fs.readFileSync('channels.json'));
  fs.writeFileSync('channels.json', JSON.stringify([...legacy, ...added], null, 2) + '\n');
}
console.log('New stream URLs:', added.length);
