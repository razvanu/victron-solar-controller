#!/usr/bin/env node
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const file = path.resolve(__dirname, '../integrations/luna2000-display/flows/luna2000-cerbo-display.json');
const nodes = JSON.parse(fs.readFileSync(file, 'utf8'));
const byId = id => nodes.find(n => n.id === id);

// Display only: the virtual battery is the single Victron node, HA is only read.
assert.deepStrictEqual(nodes.filter(n => n.type.startsWith('victron')).map(n => n.type), ['victron-virtual']);
assert.deepStrictEqual([...new Set(nodes.map(n => n.type))].sort(),
  ['function', 'http request', 'inject', 'tab', 'victron-virtual']);
const battery = byId('luna-display-battery');
assert.strictEqual(battery.device, 'battery');
assert.strictEqual(battery.start_disconnected, true);
assert.strictEqual(battery.default_values, false);
const tab = nodes.find(n => n.type === 'tab');
assert.strictEqual(tab.env.find(e => e.name === 'LUNA_HA_TOKEN').value, '');

function runner(id, flowStore, envStore) {
  const ctx = {};
  const store = o => ({ get: k => o[k], set: (k, v) => { o[k] = v; } });
  const node = { status: s => { node.last = s; } };
  const fn = new Function('msg', 'flow', 'node', 'env', 'context', byId(id).func);
  return { node, run: msg => fn(msg, store(flowStore), node, { get: k => envStore[k] }, store(ctx)) };
}
const ENV = { LUNA_HA_URL: 'http://ha.test:8123/', LUNA_HA_TOKEN: 'dummy' };

function cycle(values, opts = {}) {
  const flow = opts.flow || {};
  const requests = runner('luna-display-request', flow, ENV).run({})[0];
  const collect = opts.collect || runner('luna-display-collect', flow, ENV);
  let out = null;
  for (const r of requests) {
    const [state, unit, status = 200, ts = new Date().toISOString()] = values[r.luna.role];
    out = collect.run({ luna: r.luna, statusCode: status,
      payload: { state, last_updated: ts, attributes: { unit_of_measurement: unit } } }) || out;
  }
  return { out, flow, requests, status: collect.node.last };
}
const GOOD = { soc: ['57', '%'], power: ['-480', 'W'], voltage: ['385.2', 'V'] };

// Requests are GET only, one per entity.
let r = cycle(GOOD);
assert.strictEqual(r.requests.length, 3);
for (const q of r.requests) {
  assert.strictEqual(q.method, 'GET');
  assert.match(q.url, /^http:\/\/ha\.test:8123\/api\/states\/sensor\./);
}
// Values first, presence second; no BMS limit is ever published.
assert.deepStrictEqual(r.out[0][0].payload, { '/Soc': 57, '/Dc/0/Power': -480, '/Dc/0/Voltage': 385.2,
  '/Dc/0/Current': -1.25, '/System/NrOfCellsPerBattery': null });
assert.deepStrictEqual(r.out[0][1], { connected: true });
assert.ok(!Object.keys(r.out[0][0].payload).some(k => k.includes('Info')));
assert.ok(r.flow.luna_last_good > 0);

// kW is converted, zero power is valid.
assert.strictEqual(cycle({ ...GOOD, power: ['1.5', 'kW'] }).out[0][0].payload['/Dc/0/Power'], 1500);
assert.strictEqual(cycle({ ...GOOD, power: ['0', 'W'] }).out[0][0].payload['/Dc/0/Current'], 0);

// Bad data publishes nothing and does not refresh the last-good time.
const old = new Date(Date.now() - 7 * 3600e3).toISOString();
for (const bad of [
  { soc: ['unavailable', '%'] }, { soc: ['', '%'] }, { soc: ['101', '%'] }, { soc: ['57', '%', 401] },
  { power: ['unknown', 'W'] }, { power: ['5', 'A'] }, { power: ['30000', 'W'] }, { voltage: ['0', 'V'] },
  { soc: ['57', '%', 200, old], power: ['0', 'W', 200, old], voltage: ['385', 'V', 200, old] }
]) {
  const x = cycle({ ...GOOD, ...bad });
  assert.strictEqual(x.out, null, JSON.stringify(bad));
  assert.strictEqual(x.flow.luna_last_good, undefined);
  assert.strictEqual(x.status.fill, 'red');
}

// A late reply from an older cycle is ignored.
const c = runner('luna-display-collect', {}, ENV);
c.run({ luna: { cycle: 2, role: 'soc', expected: 3 }, statusCode: 200, payload: {} });
assert.strictEqual(c.run({ luna: { cycle: 1, role: 'power', expected: 3 }, statusCode: 200, payload: {} }), null);

// Offline after 3 minutes without good data; still online before that.
const tick = age => runner('luna-display-request', { luna_last_good: Date.now() - age }, ENV).run({})[1];
assert.strictEqual(tick(60e3), null);
assert.deepStrictEqual(tick(200e3), { connected: false });

// Missing token: no request at all.
assert.strictEqual(runner('luna-display-request', {}, { ...ENV, LUNA_HA_TOKEN: '' }).run({})[0], null);
console.log('PASS: LUNA2000 display flow is read-only, validated and goes offline without data');
