import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Download } from "lucide-react"
import { useEffect, useState } from "react"

import { CitationList } from "@/components/Research/CitationList"
import { MessageTimeline } from "@/components/Research/MessageTimeline"
import { PlanPanel } from "@/components/Research/PlanPanel"
import { SessionHistory } from "@/components/Research/SessionHistory"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import useCustomToast from "@/hooks/useCustomToast"
import { useResearchWebSocket } from "@/hooks/useResearchWebSocket"
import {
  exportResearchDocx,
  fetchResearchConfig,
  fetchResearchSession,
  parseResearchSessionCitations,
  parseResearchSessionTurns,
  type ResearchSessionSummary,
} from "@/lib/researchApi"

export function ResearchChat() {
  const {
    messages,
    citations,
    researchPlan,
    pendingQuestion,
    connected,
    busy,
    sessionId,
    finalAnswer,
    turnCount,
    sendQuery,
    answerQuestion,
    toggleToolExpanded,
    startNewChat,
    loadConversation,
  } = useResearchWebSocket()
  const [input, setInput] = useState("")
  const [exporting, setExporting] = useState(false)
  const queryClient = useQueryClient()
  const { showErrorToast, showSuccessToast } = useCustomToast()

  const { data: config } = useQuery({
    queryKey: ["research-config"],
    queryFn: fetchResearchConfig,
  })

  const handleSubmit = () => {
    if (!sendQuery(input)) return
    setInput("")
  }

  const handleSelectSession = async (session: ResearchSessionSummary) => {
    try {
      const detail = await fetchResearchSession(session.id)
      loadConversation(
        parseResearchSessionTurns(detail.turns),
        parseResearchSessionCitations(detail.citations),
        detail.id,
      )
    } catch {
      showErrorToast("Could not load session")
    }
  }

  const handleExport = async () => {
    const markdown =
      finalAnswer ||
      [...messages].reverse().find((m) => m.role === "assistant")?.content
    if (!markdown) {
      showErrorToast("Nothing to export yet")
      return
    }
    setExporting(true)
    try {
      const blob = await exportResearchDocx(markdown, "research-report")
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement("a")
      anchor.href = url
      anchor.download = "research-report.docx"
      anchor.click()
      URL.revokeObjectURL(url)
      showSuccessToast("DOCX exported")
    } catch (error) {
      showErrorToast(error instanceof Error ? error.message : "Export failed")
    } finally {
      setExporting(false)
    }
  }

  useEffect(() => {
    if (!busy && finalAnswer) {
      const timer = window.setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ["research-sessions"] })
      }, 500)
      return () => window.clearTimeout(timer)
    }
  }, [busy, finalAnswer, queryClient])

  const inputDisabled = busy || !connected || Boolean(pendingQuestion)

  return (
    <div
      className="flex h-[calc(100vh-12rem)] gap-4"
      data-testid="research-page"
    >
      <SessionHistory
        activeSessionId={sessionId}
        onSelect={handleSelectSession}
      />

      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Research</h1>
            <p className="text-sm text-muted-foreground">
              Deep web research powered by DeepSeek
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {config?.memory_enabled ? (
                <span
                  className="rounded-full bg-blue-100 px-2 py-0.5 text-xs text-blue-800 dark:bg-blue-900/40 dark:text-blue-200"
                  data-testid="research-memory-badge"
                >
                  memory on
                </span>
              ) : null}
              {config?.skills_enabled ? (
                <span
                  className="rounded-full bg-purple-100 px-2 py-0.5 text-xs text-purple-800 dark:bg-purple-900/40 dark:text-purple-200"
                  data-testid="research-skills-badge"
                >
                  skills on ({config.skills_count})
                </span>
              ) : null}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                connected
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200"
                  : "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200"
              }`}
              data-testid="research-connection-status"
            >
              {connected ? "connected" : "reconnecting"}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExport}
              disabled={exporting || busy}
              data-testid="research-export-button"
            >
              <Download className="mr-1 h-4 w-4" />
              {exporting ? "Exporting..." : "Export DOCX"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={startNewChat}
              disabled={busy}
              data-testid="research-new-chat-button"
            >
              New chat
            </Button>
          </div>
        </div>

        <PlanPanel plan={researchPlan} />

        <div
          className="flex-1 overflow-y-auto rounded-lg border p-4"
          data-testid="research-messages"
        >
          {messages.length === 0 ? (
            <p className="mb-3 text-sm text-muted-foreground">
              Ask a research question to get started. Sessions are saved to your
              account automatically after each completed answer.
            </p>
          ) : null}
          <MessageTimeline
            messages={messages}
            pendingQuestion={pendingQuestion}
            onAnswerQuestion={answerQuestion}
            onToggleTool={toggleToolExpanded}
            busy={busy}
          />
        </div>

        {turnCount > 0 && finalAnswer ? (
          <div
            className="text-xs text-muted-foreground"
            data-testid="research-stats"
          >
            {turnCount} turns · {citations.length} sources
          </div>
        ) : null}

        <CitationList citations={citations} />

        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            handleSubmit()
          }}
        >
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              pendingQuestion
                ? "Answer the question above to continue..."
                : "What would you like to research?"
            }
            disabled={inputDisabled}
            data-testid="research-query-input"
          />
          <Button
            type="submit"
            disabled={inputDisabled || !input.trim()}
            data-testid="research-send-button"
          >
            {busy ? "Researching..." : "Send"}
          </Button>
        </form>
      </div>
    </div>
  )
}
