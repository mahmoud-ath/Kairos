"use client";

import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { formatCompactDate, formatMonthDay } from "@/lib/dates";
import type { CorrelationPoint } from "@/lib/stats";

function chartData(points: readonly CorrelationPoint[], today: string) {
  return points.map((point) => ({
    ...point,
    label: formatMonthDay(point.date),
    shortLabel: formatCompactDate(point.date, today),
  }));
}

function CorrelationTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: CorrelationPoint & { label: string } }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0].payload;
  return (
    <div className="rounded-md border border-border bg-popover px-2.5 py-1.5 text-xs shadow-sm">
      <p className="font-medium">{point.label}</p>
      <p className="text-muted-foreground">{point.tasks} task completions</p>
      <p className="text-muted-foreground">{point.habits} habit check-ins</p>
    </div>
  );
}

/**
 * Task completions and habit check-ins on one timeline.
 *
 * Bars are tasks (read against the left axis), the line is habits — two
 * different units, so the shape of co-movement is what to read here, not the
 * absolute heights.
 */
export function CorrelationChart({
  points,
  today,
}: {
  points: readonly CorrelationPoint[];
  today: string;
}) {
  const data = chartData(points, today);

  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
          />
          <YAxis
            allowDecimals={false}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
          />
          <Tooltip content={<CorrelationTooltip />} cursor={{ fill: "hsl(var(--accent))" }} />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          <Bar
            dataKey="tasks"
            name="Tasks completed"
            fill="hsl(var(--primary))"
            radius={[3, 3, 0, 0]}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="habits"
            name="Habit check-ins"
            stroke="#8b5cf6"
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
