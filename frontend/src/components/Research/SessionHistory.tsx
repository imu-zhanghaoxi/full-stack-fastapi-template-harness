import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Check, Pencil, Trash2, X } from "lucide-react"
import { useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  deleteResearchSession,
  fetchResearchSessions,
  type ResearchSessionSummary,
  updateResearchSessionTitle,
} from "@/lib/researchApi"

const PAGE_SIZE = 10

type SessionHistoryProps = {
  activeSessionId: string | null
  onSelect: (session: ResearchSessionSummary) => void
}

export function SessionHistory({
  activeSessionId,
  onSelect,
}: SessionHistoryProps) {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState("")
  const [debouncedSearch, setDebouncedSearch] = useState("")
  const [page, setPage] = useState(0)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState("")

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim())
      setPage(0)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [search])

  const { data, isLoading } = useQuery({
    queryKey: ["research-sessions", debouncedSearch, page],
    queryFn: () =>
      fetchResearchSessions({
        skip: page * PAGE_SIZE,
        limit: PAGE_SIZE,
        q: debouncedSearch || undefined,
      }),
  })

  const sessions = data?.data ?? []
  const total = data?.count ?? 0
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const handleDelete = async (event: React.MouseEvent, sessionId: string) => {
    event.stopPropagation()
    await deleteResearchSession(sessionId)
    await queryClient.invalidateQueries({ queryKey: ["research-sessions"] })
  }

  const startEdit = (
    event: React.MouseEvent,
    session: ResearchSessionSummary,
  ) => {
    event.stopPropagation()
    setEditingId(session.id)
    setEditTitle(session.title)
  }

  const cancelEdit = (event: React.MouseEvent) => {
    event.stopPropagation()
    setEditingId(null)
    setEditTitle("")
  }

  const saveEdit = async (event: React.MouseEvent, sessionId: string) => {
    event.stopPropagation()
    const title = editTitle.trim()
    if (!title) return
    await updateResearchSessionTitle(sessionId, title)
    setEditingId(null)
    setEditTitle("")
    await queryClient.invalidateQueries({ queryKey: ["research-sessions"] })
  }

  return (
    <div
      className="flex w-72 shrink-0 flex-col gap-3 rounded-lg border p-3"
      data-testid="research-session-history"
    >
      <div>
        <h2 className="text-sm font-semibold">History</h2>
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search sessions..."
          className="mt-2 h-8 text-xs"
          data-testid="research-session-search"
        />
      </div>

      {isLoading ? (
        <p className="text-xs text-muted-foreground">Loading...</p>
      ) : sessions.length === 0 ? (
        <p className="text-xs text-muted-foreground">No sessions found.</p>
      ) : (
        <div className="flex max-h-[50vh] flex-col gap-1 overflow-y-auto">
          {sessions.map((session) => (
            <div
              key={session.id}
              data-testid={`research-session-item-${session.id}`}
              onClick={() => {
                if (editingId !== session.id) onSelect(session)
              }}
              className={`group cursor-pointer rounded-md px-2 py-2 text-left text-xs hover:bg-muted ${
                activeSessionId === session.id ? "bg-muted" : ""
              }`}
            >
              {editingId === session.id ? (
                <div
                  className="flex items-center gap-1"
                  onClick={(e) => e.stopPropagation()}
                >
                  <Input
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="h-7 text-xs"
                    data-testid="research-session-title-input"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={(e) => saveEdit(e, session.id)}
                  >
                    <Check className="h-3 w-3" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={cancelEdit}
                  >
                    <X className="h-3 w-3" />
                  </Button>
                </div>
              ) : (
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="line-clamp-2 font-medium">
                      {session.title}
                    </div>
                    {session.updated_at ? (
                      <div className="mt-1 text-[10px] text-muted-foreground">
                        {new Date(session.updated_at).toLocaleString()}
                      </div>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 opacity-0 group-hover:opacity-100">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6"
                      onClick={(e) => startEdit(e, session)}
                      aria-label="Edit title"
                    >
                      <Pencil className="h-3 w-3" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6"
                      onClick={(e) => handleDelete(e, session.id)}
                      aria-label="Delete session"
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {total > PAGE_SIZE ? (
        <div className="flex items-center justify-between gap-2 border-t pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page === 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            data-testid="research-session-prev-page"
          >
            Prev
          </Button>
          <span className="text-xs text-muted-foreground">
            {page + 1} / {totalPages}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page + 1 >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            data-testid="research-session-next-page"
          >
            Next
          </Button>
        </div>
      ) : null}
    </div>
  )
}
