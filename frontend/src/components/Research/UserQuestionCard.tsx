import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { PendingUserQuestion } from "@/types/research"

type UserQuestionCardProps = {
  question: PendingUserQuestion
  onAnswer: (answer: string) => void
  disabled?: boolean
}

export function UserQuestionCard({
  question,
  onAnswer,
  disabled = false,
}: UserQuestionCardProps) {
  const [customAnswer, setCustomAnswer] = useState("")
  const [showCustom, setShowCustom] = useState(false)

  if (question.answered) {
    return (
      <div
        className="rounded-lg border border-primary/30 bg-primary/5 p-4 text-sm"
        data-testid="research-user-question-answered"
      >
        <div className="mb-1 font-medium">Your answer</div>
        <div>{question.answered}</div>
      </div>
    )
  }

  return (
    <div
      className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm dark:border-amber-800 dark:bg-amber-950/30"
      data-testid="research-user-question"
    >
      <div className="mb-3 font-medium">{question.question}</div>
      <div className="flex flex-col gap-2">
        {question.options.map((option) => (
          <Button
            key={option.label}
            type="button"
            variant="outline"
            className="h-auto justify-start whitespace-normal px-3 py-2 text-left"
            disabled={disabled}
            onClick={() => onAnswer(option.label)}
          >
            <div>
              <div>{option.label}</div>
              {option.description ? (
                <div className="text-xs font-normal text-muted-foreground">
                  {option.description}
                </div>
              ) : null}
            </div>
          </Button>
        ))}
        {!showCustom ? (
          <Button
            type="button"
            variant="ghost"
            disabled={disabled}
            onClick={() => setShowCustom(true)}
          >
            Other — type your own answer
          </Button>
        ) : (
          <div className="flex gap-2">
            <Input
              value={customAnswer}
              onChange={(e) => setCustomAnswer(e.target.value)}
              placeholder="Type your answer..."
              disabled={disabled}
              data-testid="research-user-question-custom-input"
              onKeyDown={(e) => {
                if (e.key === "Enter" && customAnswer.trim()) {
                  onAnswer(customAnswer)
                }
              }}
            />
            <Button
              type="button"
              disabled={disabled || !customAnswer.trim()}
              onClick={() => onAnswer(customAnswer)}
              data-testid="research-user-question-submit"
            >
              Send
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
