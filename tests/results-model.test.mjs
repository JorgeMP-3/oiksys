import {test} from "node:test";
import assert from "node:assert/strict";
import {metricDelta, previousPeriod, periodPreset, comparisonSeries, reading} from "../public/results-model.js";

test("metricDelta gives the sign, the rounding and the tone: more is good, unless lower is better or the metric is neutral",()=>{
  assert.deepEqual(metricDelta({current:198,previous:176}),{text:"+12,5 %",tone:"good",direction:"up"});
  assert.deepEqual(metricDelta({current:64,previous:71}),{text:"-9,9 %",tone:"bad",direction:"down"});
  assert.deepEqual(metricDelta({current:0,previous:4}),{text:"-100 %",tone:"bad",direction:"down"});
  assert.deepEqual(metricDelta({current:4,previous:4}),{text:"0 %",tone:"neutral",direction:"minus"});
  assert.equal(metricDelta({current:8,previous:10},"lower-good").tone,"good");
  assert.deepEqual(metricDelta({current:12,previous:10},"neutral"),{text:"+20 %",tone:"neutral",direction:"minus"});
});

test("with no base from before no percentage is invented, and a missing read is never zero",()=>{
  for(const previous of [0,null,undefined,NaN,Infinity])assert.deepEqual(metricDelta({current:12,previous}),{text:"Sin periodo anterior",tone:"missing"});
  for(const current of [null,undefined,NaN,Infinity,"12"])assert.deepEqual(metricDelta({current,previous:10}),{text:"Sin lectura",tone:"missing"});
  assert.equal(metricDelta({current:0,previous:0}).text,"Sin periodo anterior");
  assert.equal(reading(0),"0");assert.equal(reading(null),"Sin lectura");
});

test("inclusive presets and an equivalent previous period, whatever the clock change",()=>{
  assert.deepEqual(periodPreset(7,"2026-10-26"),{from:"2026-10-20",to:"2026-10-26",compare_from:"2026-10-13",compare_to:"2026-10-19"});
  assert.deepEqual(periodPreset(28,"2026-10-26"),{from:"2026-09-29",to:"2026-10-26",compare_from:"2026-09-01",compare_to:"2026-09-28"});
  assert.deepEqual(previousPeriod("2024-03-01","2024-03-01"),{compare_from:"2024-02-29",compare_to:"2024-02-29"});
  for(const days of [7,28,90,180]){
    const range=periodPreset(days,"2026-03-30");
    assert.equal((Date.parse(range.to)-Date.parse(range.from))/86400_000+1,days);
    assert.equal((Date.parse(range.compare_to)-Date.parse(range.compare_from))/86400_000+1,days);
  }
  for(const [from,to] of [["2026-02-30","2026-03-01"],["2026-10-26","2026-10-25"],["2026-01-01","2026-06-30"],["","2026-10-26"]])assert.equal(previousPeriod(from,to),null);
});

test("the series share a scale, keep zeros and split at the missing reads",()=>{
  const point=(date,total)=>({date,metrics:{total}}),series={granularity:"week",current:[point("2026-10-05",4),point("2026-10-12",null),point("2026-10-19",8)],previous:[point("2026-09-07",2),point("2026-09-14",6),point("2026-09-21",0)]};
  const original=structuredClone(series),graph=comparisonSeries(series);
  assert.equal(graph.max,8);assert.equal(graph.slots,3);
  assert.deepEqual(graph.lines[0].map(segment=>segment.length),[1,1]);
  assert.equal(graph.lines[0][0][0].x,graph.lines[1][0][0].x);
  assert.equal(graph.lines[0][1][0].y,30);assert.equal(graph.lines[1][0][2].y,180);
  assert.deepEqual(series,original);
  const gap=comparisonSeries({granularity:"day",current:[point("2026-10-01",2),point("2026-10-03",3)],previous:[]});
  assert.equal(gap.slots,3);assert.equal(gap.lines[0].length,2);
  const missing=comparisonSeries({current:[point("2026-10-01",null)],previous:[]});
  assert.equal(missing.hasReadings,false);assert.deepEqual(missing.lines,[[],[]]);
});
