export function formatToolName(name: string): string {
  return name.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
}

export function toolPreview(toolInput: Record<string, unknown>): string {
  if (typeof toolInput.query === "string") return `"${toolInput.query}"`
  if (typeof toolInput.question === "string") return `"${toolInput.question}"`
  if (typeof toolInput.url === "string") {
    try {
      const url = new URL(toolInput.url)
      return url.hostname + url.pathname.slice(0, 30)
    } catch {
      return toolInput.url.slice(0, 50)
    }
  }
  if (typeof toolInput.cached_path === "string") return "reading cached page"
  if (typeof toolInput.title === "string") return toolInput.title
  if (typeof toolInput.section === "string")
    return `section: ${toolInput.section}`
  return JSON.stringify(toolInput).slice(0, 60)
}

export function toolIcon(toolName: string): string {
  const icons: Record<string, string> = {
    search_web: "🔍",
    fetch_url: "🌐",
    deep_read: "📖",
    cite_source: "📜",
    academic_search: "🎓",
    news_search: "📰",
    research_plan: "📋",
    ask_user: "❓",
  }
  return icons[toolName] ?? "⚙️"
}
