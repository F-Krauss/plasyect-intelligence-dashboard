import type { ProductionTurn } from '../types';

export const computeWorkingHours = (activeTurns: ProductionTurn[]): number => {
    if (!activeTurns.length) return 16;
    const toMinutes = (t: string) => {
      const [h, m] = t.split(':').map(Number);
      return h * 60 + (m || 0);
    };
    // Union of scheduled minutes avoids counting gaps and overlapping shifts twice.
    const scheduled = new Set<number>();
    for (const turn of activeTurns) {
      const start = toMinutes(turn.startTime);
      const end = toMinutes(turn.endTime);
      const duration = (end - start + 1440) % 1440 + 1;
      for (let minute = 0; minute < duration; minute++) scheduled.add((start + minute) % 1440);
    }
    return scheduled.size / 60;
  };

