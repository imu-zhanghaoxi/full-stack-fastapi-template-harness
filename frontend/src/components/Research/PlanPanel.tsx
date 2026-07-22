import { Circle, CircleDot, Dot } from "lucide-react"

import type { ResearchPlan } from "@/types/research"

type PlanPanelProps = {
  plan: ResearchPlan | null
}

function statusIcon(status: string) {
  if (status === "completed") return <Dot className="h-4 w-4 fill-current" />
  if (status === "in_progress") return <CircleDot className="h-4 w-4" />
  return <Circle className="h-4 w-4" />
}

export function PlanPanel({ plan }: PlanPanelProps) {
  if (!plan?.tasks?.length) return null

  const completed = plan.completed_count ?? 0
  const total = plan.total_count ?? plan.tasks.length
  const progress = total > 0 ? Math.round((completed / total) * 100) : 0

  return (
    <div
      className="rounded-lg border bg-muted/30 p-4"
      data-testid="research-plan-panel"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Research Plan</h2>
        <span className="text-xs text-muted-foreground">
          {completed}/{total} completed
        </span>
      </div>
      <div className="mb-3 h-2 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full bg-primary transition-all"
          style={{ width: `${progress}%` }}
        />
      </div>
      <ul className="space-y-2">
        {plan.tasks.map((task) => (
          <li
            key={task.id}
            className="flex items-start gap-2 text-sm"
            data-testid={`research-plan-task-${task.status}`}
          >
            <span className="mt-0.5 text-muted-foreground">
              {statusIcon(task.status)}
            </span>
            <div className="min-w-0 flex-1">
              <div className="font-medium">{task.title}</div>
              {task.findings ? (
                <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                  {task.findings}
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
