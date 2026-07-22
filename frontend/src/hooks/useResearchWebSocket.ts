import { useCallback, useEffect, useRef, useState } from "react"

import type {
  Citation,
  PendingUserQuestion,
  ResearchMessage,
  ResearchPlan,
} from "@/types/research"

function researchWsUrl(token: string): string {
  const apiUrl = import.meta.env.VITE_API_URL || "http://localhost:8000"
  const wsBase = apiUrl.replace(/^http/, "ws")
  return `${wsBase}/api/v1/research/ws?token=${encodeURIComponent(token)}`
}

export function useResearchWebSocket() {
  const [messages, setMessages] = useState<ResearchMessage[]>([])
  const [citations, setCitations] = useState<Citation[]>([])
  const [researchPlan, setResearchPlan] = useState<ResearchPlan | null>(null)
  const [pendingQuestion, setPendingQuestion] =
    useState<PendingUserQuestion | null>(null)
  const [connected, setConnected] = useState(false)
  const [busy, setBusy] = useState(false)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [finalAnswer, setFinalAnswer] = useState("")
  const [turnCount, setTurnCount] = useState(0)
  const wsRef = useRef<WebSocket | null>(null)
  const assistantIdRef = useRef<string | null>(null)
  const reconnectTimerRef = useRef<number | null>(null)
  const pendingNewChatRef = useRef(false)

  const appendAssistantDelta = useCallback((text: string) => {
    setMessages((prev) => {
      const id = assistantIdRef.current
      if (!id) {
        const newId = crypto.randomUUID()
        assistantIdRef.current = newId
        return [...prev, { id: newId, role: "assistant", content: text }]
      }
      return prev.map((m) =>
        m.id === id && m.role === "assistant"
          ? { ...m, content: m.content + text }
          : m,
      )
    })
  }, [])

  const updateToolResult = useCallback(
    (
      toolUseId: string,
      data: {
        result?: string
        resultChars?: number
        preview?: boolean
        isError?: boolean
        truncated?: boolean
      },
    ) => {
      setMessages((prev) =>
        prev.map((m) => {
          if (m.role !== "tool" || m.toolUseId !== toolUseId) return m
          return {
            ...m,
            result: data.result,
            resultChars: data.resultChars,
            preview: data.preview,
            isError: data.isError,
            truncated: data.truncated,
            loading: false,
          }
        }),
      )
    },
    [],
  )

  const connect = useCallback(() => {
    const token = localStorage.getItem("access_token")
    if (!token) return
    if (wsRef.current?.readyState === WebSocket.OPEN) return

    const ws = new WebSocket(researchWsUrl(token))
    wsRef.current = ws

    ws.onopen = () => setConnected(true)
    ws.onclose = () => {
      setConnected(false)
      setBusy(false)
      wsRef.current = null
      reconnectTimerRef.current = window.setTimeout(connect, 3000)
    }
    ws.onerror = () => setConnected(false)

    ws.onmessage = (ev) => {
      let event: { type: string; data?: Record<string, unknown> }
      try {
        event = JSON.parse(ev.data)
      } catch {
        return
      }

      const { type, data = {} } = event

      if (type === "text_delta") {
        appendAssistantDelta(String(data.text ?? ""))
      } else if (type === "status") {
        const message = String(data.message ?? "Working...")
        if (message.includes("Research started")) return
        setMessages((prev) => [
          ...prev,
          { id: crypto.randomUUID(), role: "status", content: message },
        ])
      } else if (type === "tool_use") {
        const toolUseId = String(data.tool_use_id ?? crypto.randomUUID())
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: "tool",
            toolUseId,
            toolName: String(data.tool_name ?? "unknown"),
            toolInput: (data.tool_input as Record<string, unknown>) ?? {},
            expanded: false,
            loading: true,
          },
        ])
      } else if (type === "tool_result") {
        updateToolResult(String(data.tool_use_id ?? ""), {
          result: String(data.result ?? ""),
          resultChars: Number(data.result_chars ?? 0),
          preview: Boolean(data.preview),
          isError: Boolean(data.is_error),
          truncated: Boolean(data.truncated),
        })
      } else if (type === "citation") {
        const citation = data as unknown as Citation
        if (citation.url) {
          setCitations((prev) => {
            if (prev.some((c) => c.url === citation.url)) return prev
            return [...prev, citation]
          })
        }
      } else if (type === "plan_update") {
        setResearchPlan(data as unknown as ResearchPlan)
      } else if (type === "user_question") {
        const questionId = crypto.randomUUID()
        const question = String(data.question ?? "")
        const options = (data.options as PendingUserQuestion["options"]) ?? []
        setPendingQuestion({
          id: questionId,
          toolUseId: String(data.tool_use_id ?? ""),
          question,
          options,
        })
        setMessages((prev) => [
          ...prev,
          {
            id: questionId,
            role: "user_question",
            toolUseId: String(data.tool_use_id ?? ""),
            question,
            options,
          },
        ])
      } else if (type === "error") {
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: "status",
            content: `Error: ${String(data.message ?? "unknown")}`,
          },
        ])
        setBusy(false)
        assistantIdRef.current = null
        setPendingQuestion(null)
      } else if (type === "done") {
        setBusy(false)
        assistantIdRef.current = null
        setPendingQuestion(null)
        const answer = String(data.final_answer ?? "")
        setFinalAnswer(answer)
        setTurnCount(Number(data.turn_count ?? 0))
        if (typeof data.session_id === "string") {
          setSessionId(data.session_id)
        }
        const doneCitations = data.citations as Citation[] | undefined
        if (doneCitations?.length) {
          setCitations(doneCitations)
        }
      }
    }
  }, [appendAssistantDelta, updateToolResult])

  useEffect(() => {
    connect()
    return () => {
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current)
      }
      wsRef.current?.close()
    }
  }, [connect])

  const sendQuery = useCallback((query: string) => {
    const trimmed = query.trim()
    if (
      !trimmed ||
      !wsRef.current ||
      wsRef.current.readyState !== WebSocket.OPEN
    ) {
      return false
    }

    const newChat = pendingNewChatRef.current
    pendingNewChatRef.current = false

    setMessages((prev) => [
      ...prev,
      { id: crypto.randomUUID(), role: "user", content: trimmed },
    ])
    setBusy(true)
    setFinalAnswer("")
    assistantIdRef.current = null
    if (newChat) {
      setCitations([])
      setResearchPlan(null)
      setSessionId(null)
    }
    wsRef.current.send(JSON.stringify({ query: trimmed, new_chat: newChat }))
    return true
  }, [])

  const answerQuestion = useCallback((answer: string) => {
    const trimmed = answer.trim()
    if (
      !trimmed ||
      !wsRef.current ||
      wsRef.current.readyState !== WebSocket.OPEN
    ) {
      return false
    }

    setPendingQuestion(null)
    setMessages((prev) =>
      prev.map((m) =>
        m.role === "user_question" && !m.answered
          ? { ...m, answered: trimmed }
          : m,
      ),
    )
    setMessages((prev) => [
      ...prev,
      { id: crypto.randomUUID(), role: "user", content: trimmed },
    ])
    wsRef.current.send(JSON.stringify({ answer: trimmed }))
    return true
  }, [])

  const toggleToolExpanded = useCallback((toolUseId: string) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.role === "tool" && m.toolUseId === toolUseId
          ? { ...m, expanded: !m.expanded }
          : m,
      ),
    )
  }, [])

  const startNewChat = useCallback(() => {
    setMessages([])
    setCitations([])
    setResearchPlan(null)
    setFinalAnswer("")
    setTurnCount(0)
    setSessionId(null)
    setPendingQuestion(null)
    assistantIdRef.current = null
    setBusy(false)
    pendingNewChatRef.current = true
  }, [])

  const loadConversation = useCallback(
    (
      turns: Array<{ query: string; final_answer: string }>,
      loadedCitations: Citation[],
      loadedSessionId: string,
    ) => {
      const restored: ResearchMessage[] = []
      for (const turn of turns) {
        restored.push({
          id: crypto.randomUUID(),
          role: "user",
          content: turn.query,
        })
        restored.push({
          id: crypto.randomUUID(),
          role: "assistant",
          content: turn.final_answer,
        })
      }
      setMessages(restored)
      setCitations(loadedCitations)
      setSessionId(loadedSessionId)
      setFinalAnswer(turns.length ? turns[turns.length - 1].final_answer : "")
      setResearchPlan(null)
      setPendingQuestion(null)
      pendingNewChatRef.current = false
    },
    [],
  )

  return {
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
  }
}
