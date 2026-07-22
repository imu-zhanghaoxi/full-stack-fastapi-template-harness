import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Loader2,
  XCircle,
} from "lucide-react"

import { formatToolName, toolIcon, toolPreview } from "@/lib/researchUtils"
import type { ResearchMessage } from "@/types/research"

type ToolBlockProps = {
  message: Extract<ResearchMessage, { role: "tool" }>
  onToggle: (toolUseId: string) => void
}

export function ToolBlock({ message, onToggle }: ToolBlockProps) {
  const preview = toolPreview(message.toolInput)

  return (
    <div
      className="rounded-md border bg-muted/20 text-sm"
      data-testid={`research-tool-${message.toolName}`}
    >
      <button
        type="button"
        className="flex w-full items-center gap-2 px-3 py-2 text-left"
        onClick={() => onToggle(message.toolUseId)}
      >
        <span aria-hidden>{toolIcon(message.toolName)}</span>
        <span className="font-medium">{formatToolName(message.toolName)}</span>
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
          {preview}
        </span>
        {message.loading ? (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" />
        ) : message.isError ? (
          <XCircle className="h-4 w-4 shrink-0 text-destructive" />
        ) : (
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
        )}
        <ChevronDown
          className={`h-4 w-4 shrink-0 transition-transform ${
            message.expanded ? "rotate-180" : ""
          }`}
        />
      </button>
      {message.expanded ? (
        <div className="space-y-2 border-t px-3 py-2 text-xs">
          <div>
            <div className="mb-1 font-medium text-muted-foreground">Input</div>
            <pre className="overflow-x-auto whitespace-pre-wrap rounded bg-background p-2">
              {JSON.stringify(message.toolInput, null, 2)}
            </pre>
          </div>
          {message.result ? (
            <div>
              <div className="mb-1 flex items-center gap-2 font-medium text-muted-foreground">
                <BookOpen className="h-3 w-3" />
                Result
                {message.resultChars ? (
                  <span>({message.resultChars.toLocaleString()} chars)</span>
                ) : null}
                {message.preview ? (
                  <span className="text-amber-600">preview only</span>
                ) : null}
                {message.truncated ? (
                  <span className="text-amber-600">
                    truncated — use deep_read
                  </span>
                ) : null}
              </div>
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded bg-background p-2">
                {message.result}
              </pre>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
