"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type GoalChartRow = {
  name: string;
  completed: number;
  open: number;
  percent: number;
};

function GoalTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: GoalChartRow }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const goal = payload[0].payload;
  return (
    <div className="rounded-md border border-border bg-popover px-2.5 py-1.5 text-xs shadow-sm">
      <p className="font-medium">{goal.name}</p>
      <p className="text-muted-foreground">
        {goal.completed} done · {goal.open} open · {goal.percent}%
      </p>
    </div>
  );
}

/**
 * Stacked horizontal bars: done vs open tasks per goal.
 *
 * Height follows the number of goals so labels never overlap.
 */
export function GoalProgressChart({ goals }: { goals: readonly GoalChartRow[] }) {
  const height = Math.max(180, goals.length * 44);

  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={[...goals]}
          layout="vertical"
          margin={{ top: 4, right: 16, bottom: 0, left: 8 }}
        >
          <CartesianGrid horizontal={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
          <XAxis
            type="number"
            allowDecimals={false}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
          />
          <YAxis
            type="category"
            dataKey="name"
            width={116}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
          />
          <Tooltip content={<GoalTooltip />} cursor={{ fill: "hsl(var(--accent))" }} />
          <Bar
            dataKey="completed"
            name="Done"
            stackId="goal"
            fill="hsl(var(--primary))"
            radius={[3, 0, 0, 3]}
            isAnimationActive={false}
          />
          <Bar
            dataKey="open"
            name="Open"
            stackId="goal"
            fill="hsl(var(--muted-foreground))"
            fillOpacity={0.35}
            radius={[0, 3, 3, 0]}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
