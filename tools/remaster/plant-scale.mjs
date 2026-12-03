// A high-density planting pass may not grow taller just to fill gaps. This
// check consumes world-unit measurements, not screenshot or projection size.
export function checkPlantScale(receipt, limits) {
  const positive = n => Number.isFinite(n) && n > 0;
  if (!receipt?.model || receipt.restored !== true || receipt.shot !== 'plant-scale.png' ||
      !Number.isInteger(receipt.measurements) || receipt.measurements < 1 ||
      ![receipt.unitHeight, receipt.p90, receipt.max].every(positive) || receipt.p90 > receipt.max ||
      ![limits?.p90ToUnit, limits?.maxToUnit].every(positive) || limits.p90ToUnit > limits.maxToUnit)
    throw Error('Missing infantry-relative planting evidence');
  const p90 = receipt.p90 / receipt.unitHeight, max = receipt.max / receipt.unitHeight;
  if (p90 > limits.p90ToUnit || max > limits.maxToUnit)
    throw Error(`Oversized planting against ${receipt.model}: P90 ${p90.toFixed(3)}, max ${max.toFixed(3)}`);
  return { p90, max };
}
