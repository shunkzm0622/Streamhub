const fs = require('node:fs');
const base = process.env.SOURCE_URL;
const html = fs.readFileSync('index.html', 'utf8');
const fields = html.slice(html.indexOf('const urlFieldKeys ='), html.indexOf('let sources ='));
const parser = html.slice(html.indexOf('function isHttpLink('), html.indexOf('function addSource('));
if (!fields.includes('const groupKeys') || !parser.includes('function parseJSON(')) throw Error('Parser anchors missing');
const parse = new Function(fields + parser + '; return parseJSON;')();
const remote = JSON.parse(fs.readFileSync('/tmp/xoilac.json', 'utf8').replace(/^\uFEFF/, ''));
const incoming = parse(remote, base).filter(x => x.kind !== 'image' && x.url !== base && !/\.json(?:[?#]|$)/i.test(x.url));
if (!incoming.length) throw Error('No valid video entries; channels.json unchanged');
const crypto = require('node:crypto');
const target = 'iptv_channels_grouped.json';
const catalog = JSON.parse(fs.readFileSync(target));
const seen = new Set(catalog.flatMap(channel => channel.servers.map(server => server.url)));
const added = [];
for (const item of incoming) {
  if (seen.has(item.url)) continue;
  seen.add(item.url);
  const group = ['JSON', 'Khác'].includes(item.group) ? 'Xoilac' : item.group;
  const id = 'url-' + crypto.createHash('sha256').update(item.url).digest('hex').slice(0, 24);
  catalog.push({id, name:item.name, group, logo:item.logo, servers:[{name:'Server 1', url:item.url}]});
  added.push({name:item.name, group, logo:item.logo, url:item.url});
}
if (added.length) {
  fs.writeFileSync(target, JSON.stringify(catalog) + '\n');
  const legacy = JSON.parse(fs.readFileSync('channels.json'));
  fs.writeFileSync('channels.json', JSON.stringify([...legacy, ...added], null, 2) + '\n');
}
console.log('New stream URLs:', added.length);
