export type Citation = {
  url: string
  title: string
  snippet?: string
}

export type ResearchTask = {
  id: string
  title: string
  details?: string
  status: "pending" | "in_progress" | "completed"
  findings?: string
}

export type ResearchPlan = {
  tasks: ResearchTask[]
  completed_count: number
  total_count: number
  is_complete?: boolean
}

export type UserQuestionOption = {
  label: string
  description?: string
}

export type PendingUserQuestion = {
  id: string
  toolUseId: string
  question: string
  options: UserQuestionOption[]
  answered?: string
}

export type ResearchMessage =
  | { id: string; role: "user"; content: string }
  | { id: string; role: "assistant"; content: string }
  | { id: string; role: "status"; content: string }
  | {
      id: string
      role: "tool"
      toolUseId: string
      toolName: string
      toolInput: Record<string, unknown>
      result?: string
      resultChars?: number
      preview?: boolean
      isError?: boolean
      truncated?: boolean
      expanded: boolean
      loading: boolean
    }
  | {
      id: string
      role: "user_question"
      toolUseId: string
      question: string
      options: UserQuestionOption[]
      answered?: string
    }
