// The only styles compiled into the receiver. The input never reaches a CSS compiler.
export const classes = new Set(`
  [overflow-wrap:anywhere] border-b border-b-2 border-black border-l border-t-2 break-words
  flex flex-1 font-bold font-medium font-semibold gap-[5mm] gap-x-[5mm] gap-x-[8mm]
  grid grid-cols-2 grid-cols-[1fr_55mm] grid-cols-[minmax(0,1fr)_55mm] grid-flow-col
  grid-rows-[repeat(18,11mm)] grid-rows-[repeat(4,10mm)] h-[10mm] h-[11mm] h-[14mm]
  h-[20mm] h-full hidden items-center leading-tight mb-[4mm] mb-[5mm] min-w-0 p-4 p-6
  pb-2 pb-[3mm] pr-[4mm] print:block print:hidden px-2 px-[6mm] py-[3mm] py-[4mm]
  shrink-0 text-2xl text-3xl text-4xl text-5xl text-6xl text-7xl text-8xl text-center
  text-sm text-xl w-[48mm] w-full wrap-anywhere
`.trim().split(/\s+/));
