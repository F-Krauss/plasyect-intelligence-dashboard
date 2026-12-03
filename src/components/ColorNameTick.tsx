import React from 'react';

export const wrapColorName = (name: string): string[] => {
  const tokens = String(name).trim().split(/\s+/).flatMap(word => word.match(/.{1,22}/gu) || []);
  const lines: string[] = [];
  for (const token of tokens) {
    const last = lines.length - 1;
    if (last >= 0 && lines[last].length + token.length + 1 <= 22) lines[last] += ` ${token}`;
    else lines.push(token);
  }
  return lines.length ? lines : ['Sin color'];
};

export const ColorNameTick: React.FC<{ x?: number; y?: number; payload?: { value?: string | number } }> = ({ x = 0, y = 0, payload }) => {
  const name = String(payload?.value ?? '');
  const lines = wrapColorName(name);
  return (
    <g transform={`translate(${x},${y})`}>
      <title>{name}</title>
      <text x={-8} textAnchor="end" fill="#475569" fontSize={11} fontFamily="monospace">
        {lines.map((line, index) => <tspan key={index} x={-8} dy={index === 0 ? 4 - (lines.length - 1) * 7 : 14}>{line}</tspan>)}
      </text>
    </g>
  );
};
