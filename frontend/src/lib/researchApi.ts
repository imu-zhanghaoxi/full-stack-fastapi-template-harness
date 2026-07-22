import axios from "axios"

import {
  ApiError,
  OpenAPI,
  ResearchService,
  type ResearchConfig,
  type ResearchSessionPublic,
  type ResearchSessionsPublic,
} from "@/client"
import type { Citation } from "@/types/research"

export type ResearchSessionSummary = ResearchSessionPublic
export type ResearchSessionDetail = ResearchSessionPublic
export type { ResearchConfig, ResearchSessionsPublic as ResearchSessionsResponse }

export type ResearchTurn = {
  query: string
  final_answer: string
}

export function parseResearchSessionTurns(
  turns: ResearchSessionPublic["turns"],
): ResearchTurn[] {
  return (turns ?? []).map((turn) => ({
    query: String(turn.query ?? ""),
    final_answer: String(turn.final_answer ?? ""),
  }))
}

export function parseResearchSessionCitations(
  citations: ResearchSessionPublic["citations"],
): Citation[] {
  return (citations ?? []).map((citation) => ({
    url: String(citation.url ?? ""),
    title: String(citation.title ?? ""),
    snippet: citation.snippet ? String(citation.snippet) : undefined,
  }))
}

export async function fetchResearchConfig(): Promise<ResearchConfig> {
  return ResearchService.researchConfig()
}

export async function fetchResearchSessions(params?: {
  skip?: number
  limit?: number
  q?: string
}): Promise<ResearchSessionsPublic> {
  return ResearchService.listSessions({
    skip: params?.skip,
    limit: params?.limit,
    q: params?.q,
  })
}

export async function fetchResearchSession(
  sessionId: string,
): Promise<ResearchSessionDetail> {
  return ResearchService.readSession({ sessionId })
}

export async function updateResearchSessionTitle(
  sessionId: string,
  title: string,
): Promise<ResearchSessionSummary> {
  return ResearchService.updateSession({
    sessionId,
    requestBody: { title },
  })
}

export async function deleteResearchSession(sessionId: string): Promise<void> {
  await ResearchService.removeSession({ sessionId })
}

/** Binary download — generated client types Blob but axios needs responseType. */
export async function exportResearchDocx(
  markdown: string,
  title?: string,
): Promise<Blob> {
  const base = OpenAPI.BASE || ""
  const token =
    typeof OpenAPI.TOKEN === "function"
      ? await OpenAPI.TOKEN({ url: "", method: "POST", path: {} })
      : OpenAPI.TOKEN || ""

  try {
    const response = await axios.post(
      `${base}/api/v1/research/export/docx`,
      { markdown, title },
      {
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          "Content-Type": "application/json",
        },
        responseType: "blob",
      },
    )
    return response.data
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.data instanceof Blob) {
      const text = await error.response.data.text()
      try {
        const parsed = JSON.parse(text) as { detail?: unknown }
        const detail = parsed.detail
        throw new Error(typeof detail === "string" ? detail : "Export failed")
      } catch (parseError) {
        if (parseError instanceof Error && parseError.message !== "Export failed") {
          throw new Error("Export failed")
        }
        throw parseError
      }
    }
    if (error instanceof ApiError) {
      throw new Error(error.message)
    }
    throw error
  }
}
