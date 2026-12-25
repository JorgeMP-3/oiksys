import T from "./es.js";
const day = 86400_000;
export const hasReading = value => typeof value === "number" && Number.isFinite(value);
export const reading = value => hasReading(value) ? new Intl.NumberFormat("es-ES").format(value) : T.numbers.noReading;

export function metricDelta(comparison, sentiment = "higher-good") {
  const {current, previous} = comparison ?? {};
  if (!hasReading(current)) return {text:T.numbers.noReading, tone:"missing"};
  if (!hasReading(previous) || previous <= 0) return {text:T.numbers.noPrevious, tone:"missing"};
  const percent = (current - previous) / previous * 100;
  if (!Number.isFinite(percent)) return {text:T.numbers.noReading, tone:"missing"};
  const neutral = percent === 0 || sentiment === "neutral";
  return {
    text:new Intl.NumberFormat("es", {maximumFractionDigits:1, signDisplay:"exceptZero"}).format(percent) + " %",
    tone:neutral ? "neutral" : (percent > 0) === (sentiment === "higher-good") ? "good" : "bad",
    direction:neutral ? "minus" : percent > 0 ? "up" : "down",
  };
}

const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value ?? "") && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
export const shiftDate = (value, days) => new Date(Date.parse(value) + days * day).toISOString().slice(0,10);
export function previousPeriod(from, to) {
  if (!validDate(from) || !validDate(to)) return null;
  const days = (Date.parse(to) - Date.parse(from)) / day + 1;
  return days >= 1 && days <= 180 ? {compare_from:shiftDate(from,-days), compare_to:shiftDate(from,-1)} : null;
}
export function periodPreset(days, to) {
  const from = shiftDate(to,1-days);
  return {from, to, ...previousPeriod(from,to)};
}

// Each period keeps its dates. Relative positions are laid over each other, not calendar dates.
export function comparisonSeries(series) {
  const step = series.granularity === "week" ? 7 * day : day;
  const lines = ["current","previous"].map(key => {
    const points = series[key] ?? [], first = points[0]?.date ?? points[0]?.period?.from;
    return points.map((point,index) => {
      const date = point.date ?? point.period?.from;
      const slot = validDate(first) && validDate(date) ? Math.round((Date.parse(date)-Date.parse(first))/step) : index;
      return {point, slot, value:point.metrics?.total};
    });
  });
  const values = lines.flat().map(p=>p.value).filter(hasReading);
  const max = Math.max(1,...values), slots = Math.max(1,...lines.flat().map(p=>p.slot+1));
  return {max, slots, hasReadings:values.length > 0, lines:lines.map(points => {
    const segments = [];let segment = [], last;
    for (const point of points) {
      if (!hasReading(point.value) || (last !== undefined && point.slot !== last+1)) {
        if (segment.length) segments.push(segment);segment = [];
      }
      if (hasReading(point.value)) segment.push({...point, x:48+point.slot*574/Math.max(slots-1,1), y:180-point.value/max*150});
      last = point.slot;
    }
    if (segment.length) segments.push(segment);
    return segments;
  })};
}
