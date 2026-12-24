import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dayGroup,displayRelativeDate} from '../public/display-dates.js';

test('Hoy/Ayer compare the local calendar, also when the clocks change and on crossing midnight',()=>{
  const options={now:new Date('2026-10-25T23:30:00Z'),timeZone:'Europe/Madrid'};
  assert.equal(dayGroup('2026-10-26',options),'Hoy');
  assert.equal(dayGroup('2026-10-25T22:30:00Z',options),'Ayer');
  assert.equal(displayRelativeDate('2026-10-25T22:30:00Z',options),'Ayer, 23:30');
  assert.equal(displayRelativeDate('2026-10-26',options),'Hoy');
  assert.equal(dayGroup('2026-10-24',options),'Anteriores');
  assert.equal(displayRelativeDate('2026-10-24',options),'24 oct 2026');
  assert.equal(dayGroup('2026-10-27',options),'Próximamente');
  assert.equal(dayGroup('2026-10-25T22:30:00Z',{...options,timeZone:'America/Los_Angeles'}),'Hoy');
  for(const value of [null,'x','2026-02-30']){
    assert.equal(dayGroup(value,options),'Sin fecha');
    assert.equal(displayRelativeDate(value,options),'');
  }
});
