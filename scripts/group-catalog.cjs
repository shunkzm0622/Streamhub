const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const start = html.indexOf('const approvedChannelNames =');
const end = html.indexOf('const defaultCatalogOrigin =', start);
const serversStart = html.indexOf('function serversFor(');
const serversEnd = html.indexOf('function isFavorite(', serversStart);
if ([start, end, serversStart, serversEnd].includes(-1)) throw Error('Channel grouping anchors missing');
const groupChannels = new Function(
  html.slice(start, end) + html.slice(serversStart, serversEnd) + '; return groupSourceChannels;'
)();

function groupCatalog(catalog) {
  const items = catalog.map(channel => {
    const servers = [...new Map(channel.servers.map(server => {
      const url = new URL(server.url).href;
      return [url, {...server, url}];
    })).values()];
    return {...channel, servers, url:servers[0].url, kind:'video'};
  });
  return groupChannels(items).map(({url, kind, ...channel}) => channel);
}

if (require.main === module) {
  const target = path.join(__dirname, '../iptv_channels_grouped.json');
  const catalog = JSON.parse(fs.readFileSync(target, 'utf8'));
  fs.writeFileSync(target, JSON.stringify(groupCatalog(catalog)) + '\n');
}

module.exports = groupCatalog;
