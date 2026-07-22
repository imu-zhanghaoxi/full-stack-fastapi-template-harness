import type { ResearchMessage } from "@/types/research"

import { ToolBlock } from "./ToolBlock"
import { UserQuestionCard } from "./UserQuestionCard"

type MessageTimelineProps = {
  messages: ResearchMessage[]
  pendingQuestion: { id: string } | null
  onAnswerQuestion: (answer: string) => void
  onToggleTool: (toolUseId: string) => void
  busy: boolean
}

export function MessageTimeline({
  messages,
  pendingQuestion,
  onAnswerQuestion,
  onToggleTool,
  busy,
}: MessageTimelineProps) {
  return (
    <div className="space-y-3">
      {messages.map((message) => {
        if (message.role === "user") {
          return (
            <div
              key={message.id}
              data-testid="research-message-user"
              className="ml-auto max-w-[85%] rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground"
            >
              {message.content}
            </div>
          )
        }

        if (message.role === "assistant") {
          return (
            <div
              key={message.id}
              data-testid="research-message-assistant"
              className="max-w-[85%] whitespace-pre-wrap text-sm"
            >
              {message.content}
            </div>
          )
        }

        if (message.role === "status") {
          return (
            <div
              key={message.id}
              data-testid="research-message-status"
              className="text-xs text-muted-foreground"
            >
              {message.content}
            </div>
          )
        }

        if (message.role === "tool") {
          return (
            <ToolBlock
              key={message.id}
              message={message}
              onToggle={onToggleTool}
            />
          )
        }

        if (message.role === "user_question") {
          const isActive =
            pendingQuestion?.id === message.id && !message.answered
          return (
            <UserQuestionCard
              key={message.id}
              question={message}
              onAnswer={onAnswerQuestion}
              disabled={!isActive || busy}
            />
          )
        }

        return null
      })}
    </div>
  )
}
