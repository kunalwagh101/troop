import { launch } from './browser.mjs';
const b = await launch();
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.setContent('<h1 style="font:700 40px system-ui">hello</h1>');
await p.screenshot({ path: '/tmp/probe.png' });
await b.close();
console.log('chromium launch + screenshot OK');
