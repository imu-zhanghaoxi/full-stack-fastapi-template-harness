import { expect, test } from "@playwright/test"

const mockWebSocketScript = () => {
  class MockWebSocket {
    static OPEN = 1
    readyState = MockWebSocket.OPEN
    onopen: (() => void) | null = null
    onmessage: ((ev: { data: string }) => void) | null = null
    onclose: (() => void) | null = null

    constructor(_url: string) {
      setTimeout(() => this.onopen?.(), 0)
    }

    send(data: string) {
      const msg = JSON.parse(data) as { query?: string; answer?: string }
      if (msg.answer !== undefined) {
        this.awaitingAnswer = false
        setTimeout(() => {
          this.onmessage?.({
            data: JSON.stringify({
              type: "text_delta",
              data: { text: "Thanks for clarifying." },
            }),
          })
          this.onmessage?.({
            data: JSON.stringify({
              type: "done",
              data: {
                final_answer: "Thanks for clarifying.",
                citations: [],
                turn_count: 2,
                session_id: "mock-session",
              },
            }),
          })
        }, 50)
        return
      }

      const query = msg.query ?? ""
      setTimeout(() => {
        this.onmessage?.({
          data: JSON.stringify({
            type: "status",
            data: { message: "Research started" },
          }),
        })
        this.onmessage?.({
          data: JSON.stringify({
            type: "plan_update",
            data: {
              tasks: [
                {
                  id: "1",
                  title: "Search sources",
                  status: "in_progress",
                  findings: "",
                },
              ],
              completed_count: 0,
              total_count: 1,
            },
          }),
        })
        this.onmessage?.({
          data: JSON.stringify({
            type: "tool_use",
            data: {
              tool_use_id: "tool-1",
              tool_name: "search_web",
              tool_input: { query },
            },
          }),
        })
        this.onmessage?.({
          data: JSON.stringify({
            type: "tool_result",
            data: {
              tool_use_id: "tool-1",
              tool_name: "search_web",
              result: "Found 3 relevant pages about the topic.",
              result_chars: 42,
              preview: false,
              is_error: false,
              truncated: false,
            },
          }),
        })
        if (query.toLowerCase().includes("clarify")) {
          this.awaitingAnswer = true
          this.onmessage?.({
            data: JSON.stringify({
              type: "user_question",
              data: {
                tool_use_id: "ask-1",
                question: "Which region should I focus on?",
                options: [
                  { label: "North America", description: "US and Canada" },
                  { label: "Europe", description: "EU and UK" },
                ],
              },
            }),
          })
          return
        }
        this.onmessage?.({
          data: JSON.stringify({
            type: "text_delta",
            data: { text: `Mock answer about ${query}` },
          }),
        })
        this.onmessage?.({
          data: JSON.stringify({
            type: "done",
            data: {
              final_answer: `Mock answer about ${query}`,
              citations: [
                {
                  url: "https://example.com/docs",
                  title: "Example Docs",
                  snippet: "Reference material",
                },
              ],
              turn_count: 1,
              session_id: "mock-session",
            },
          }),
        })
      }, 50)
    }

    close() {}
  }

  window.WebSocket = MockWebSocket as unknown as typeof WebSocket
}

test("Research page is accessible from sidebar", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("link", { name: "Research" }).click()
  await page.waitForURL("/research")
  await expect(page.getByTestId("research-page")).toBeVisible()
  await expect(page.getByRole("heading", { name: "Research" })).toBeVisible()
})

test("Research chat UI is ready", async ({ page }) => {
  await page.addInitScript(mockWebSocketScript)
  await page.goto("/research")

  await expect(page.getByTestId("research-query-input")).toBeVisible()
  await expect(page.getByTestId("research-send-button")).toBeVisible()
  await expect(page.getByTestId("research-connection-status")).toContainText(
    "connected",
    { timeout: 5000 },
  )
})

test("User can send a research query and see response", async ({ page }) => {
  await page.addInitScript(mockWebSocketScript)
  await page.goto("/research")

  await expect(page.getByTestId("research-connection-status")).toContainText(
    "connected",
    { timeout: 5000 },
  )

  await page.getByTestId("research-query-input").fill("What is FastAPI?")
  await page.getByTestId("research-send-button").click()

  await expect(page.getByTestId("research-messages")).toContainText(
    "What is FastAPI?",
  )
  await expect(page.getByTestId("research-plan-panel")).toBeVisible()
  await expect(page.getByTestId("research-tool-search_web")).toBeVisible()
  await expect(page.getByTestId("research-messages")).toContainText(
    "Mock answer about What is FastAPI?",
    { timeout: 5000 },
  )
  await expect(page.getByTestId("research-citations")).toContainText(
    "Example Docs",
  )
})

test("User can answer ask_user questions", async ({ page }) => {
  await page.addInitScript(mockWebSocketScript)
  await page.goto("/research")

  await page
    .getByTestId("research-query-input")
    .fill("Please clarify market scope")
  await page.getByTestId("research-send-button").click()

  await expect(page.getByTestId("research-user-question")).toBeVisible({
    timeout: 5000,
  })
  await page.getByRole("button", { name: "Europe" }).click()

  await expect(page.getByTestId("research-user-question-answered")).toBeVisible(
    {
      timeout: 5000,
    },
  )
  await expect(page.getByTestId("research-messages")).toContainText(
    "Thanks for clarifying.",
    { timeout: 5000 },
  )
})

test("Tool block expands to show result details", async ({ page }) => {
  await page.addInitScript(mockWebSocketScript)
  await page.goto("/research")

  await page.getByTestId("research-query-input").fill("Expand tool test")
  await page.getByTestId("research-send-button").click()

  const tool = page.getByTestId("research-tool-search_web")
  await expect(tool).toBeVisible({ timeout: 5000 })
  await tool.click()
  await expect(page.getByText("Found 3 relevant pages")).toBeVisible()
})

test("New chat clears the conversation", async ({ page }) => {
  await page.addInitScript(mockWebSocketScript)
  await page.goto("/research")

  await page.getByTestId("research-query-input").fill("First question")
  await page.getByTestId("research-send-button").click()
  await expect(page.getByTestId("research-messages")).toContainText(
    "First question",
  )

  await page.getByTestId("research-new-chat-button").click()
  await expect(page.getByTestId("research-messages")).not.toContainText(
    "First question",
  )
})

test("Research page shows session history panel", async ({ page }) => {
  await page.addInitScript(mockWebSocketScript)
  await page.goto("/research")
  await expect(page.getByTestId("research-session-history")).toBeVisible()
  await expect(page.getByTestId("research-session-search")).toBeVisible()
})

test("Export DOCX button is visible", async ({ page }) => {
  await page.addInitScript(mockWebSocketScript)
  await page.goto("/research")
  await expect(page.getByTestId("research-export-button")).toBeVisible()
})
