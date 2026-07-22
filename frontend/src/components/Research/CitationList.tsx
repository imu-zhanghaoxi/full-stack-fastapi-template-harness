import type { Citation } from "@/types/research"

type CitationListProps = {
  citations: Citation[]
}

export function CitationList({ citations }: CitationListProps) {
  if (citations.length === 0) return null

  return (
    <div
      className="rounded-lg border bg-muted/30 p-4"
      data-testid="research-citations"
    >
      <h2 className="mb-2 text-sm font-semibold">
        Sources ({citations.length})
      </h2>
      <ol className="space-y-2 text-sm">
        {citations.map((citation, index) => (
          <li key={`${citation.url}-${index}`} className="flex gap-2">
            <span className="text-muted-foreground">{index + 1}.</span>
            <div className="min-w-0">
              <a
                href={citation.url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-primary hover:underline"
              >
                {citation.title || citation.url}
              </a>
              {citation.snippet ? (
                <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                  {citation.snippet}
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}
