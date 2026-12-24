import {test} from 'node:test';
import assert from 'node:assert/strict';
import {displayDate} from '../public/display-dates.js';
test('fecha de pieza y fecha de recepción usan español; solo el instante cambia de zona',()=>{
  assert.equal(displayDate('2026-10-21',{timeZone:'America/Los_Angeles'}),'21 oct 2026');
  assert.equal(displayDate('2026-10-21',{timeZone:'Asia/Tokyo'}),'21 oct 2026');
  assert.match(displayDate('2026-10-21T08:00:00Z',{timeZone:'Europe/Madrid'}),/21 oct 2026.*10:00/);
  for(const bad of [null,'x','2026-02-30','2026-13-01'])assert.equal(displayDate(bad),'');
});
