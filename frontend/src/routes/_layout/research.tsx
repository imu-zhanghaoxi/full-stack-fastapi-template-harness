import { createFileRoute } from "@tanstack/react-router"

import { ResearchChat } from "@/components/Research/ResearchChat"

export const Route = createFileRoute("/_layout/research")({
  component: ResearchPage,
})

function ResearchPage() {
  return <ResearchChat />
}
